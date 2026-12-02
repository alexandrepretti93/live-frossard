let state = null;
let sock = null;
let squads = {}; // elencos salvos por codigo de time (ver squads.json/server.js) - sincronizado junto com "state" via SSE

// ----- selecoes locais (nao vao pro servidor ate confirmar) - agora uma
// por LADO (home/away), ja que os dois times ficam visiveis ao mesmo
// tempo (sem alternar com um botao "Casa"/"Fora" como antes). -----
let cardNumber = { home: null, away: null };
let cardType = { home: "yellow", away: "yellow" };
let goalNumber = { home: null, away: null };
let subOutNumber = { home: null, away: null };
let subInNumber = { home: null, away: null };
let layoutSelected = "lineupHome";
let dragState = null; // {id, offsetX, offsetY} enquanto arrasta

// ============================================================= util
function $(id) { return document.getElementById(id); }
function cap(side) { return side === "home" ? "Home" : "Away"; }
function setValueIfNotFocused(el, val) {
  if (document.activeElement === el) return;
  if (el.value !== String(val)) el.value = val;
}

// ============================================================= boot
sock = connectSocket(
  (s, sq) => {
    state = s;
    squads = sq || {};
    renderAll();
  },
  (status) => {
    // status "online"/"offline" - agora reflete a conexao de verdade (via
    // shared.js), inclusive voltando a mostrar "reconectando" se a
    // conexao cair/travar no meio do jogo, em vez de ficar preso pra
    // sempre em "conectado" mesmo depois de ter morrido.
    if (status === "online") {
      $("connDot").textContent = "conectado";
      $("connDot").className = "conn online";
    } else {
      $("connDot").textContent = "reconectando...";
      $("connDot").className = "conn offline";
    }
  }
);

function renderAll() {
  renderTeamHeaders();
  renderLiveCaptainSelect("home");
  renderLiveCaptainSelect("away");
  renderCardGrid("home");
  renderCardGrid("away");
  renderGoalGrid("home");
  renderGoalGrid("away");
  renderSubGrids("home");
  renderSubGrids("away");
  renderEventLog();
  if (!isSetupFocused()) renderSetupIfNeeded();
  refreshTeamPresetSelects();
  if (!dragState) renderLayoutCanvas();
  renderShieldScaleInputs();
  renderTimerPanel();
  renderScorePanel();
}

// ============================================================= placar
function renderScorePanel() {
  ["home", "away"].forEach((side) => {
    const c = cap(side), t = state.teams[side];
    $("scoreName" + c).textContent = t.name || (side === "home" ? "CASA" : "FORA");
    setValueIfNotFocused($("scoreInput" + c), (state.score || {})[side] || 0);
    $("fxSound" + c).checked = !(state.fxSound && state.fxSound[side] === false);
  });
  $("fxSoundRodada").checked = !(state.fxSound && state.fxSound.rodada === false);
}
// Playerzinho: mostra o som que esta tocando no overlay (estimado pelo
// horario do clique + duracao do arquivo) e deixa parar no meio.
const SND_FILES = { galo: "assets/audio/gol-galo.mp3", deles: "assets/audio/gol-deles.mp3", rodada: "assets/audio/gol-rodada.mp3" };
const SND_NAMES = { galo: "Gol do Galo", deles: "Gol deles", rodada: "Gol na rodada" };
const sndDur = {};
Object.keys(SND_FILES).forEach((k) => {
  const a = new Audio(); a.preload = "metadata";
  a.addEventListener("loadedmetadata", () => { sndDur[k] = a.duration; });
  a.src = SND_FILES[k];
});
function fmtT(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function renderSndPlayer() {
  const fx = state.goalFx, box = $("sndPlayer");
  const dur = fx && sndDur[fx.kind];
  const el = fx ? (Date.now() - fx.ts) / 1000 : 0;
  const stopped = fx && state.soundStop && parseInt(state.soundStop, 10) > fx.ts;
  const show = fx && fx.sound !== false && dur && el < dur && !(stopped);
  box.hidden = !show;
  if (!show) return;
  $("sndPlayerName").textContent = "🔊 " + SND_NAMES[fx.kind];
  $("sndBarFill").style.width = Math.min(100, (el / dur) * 100) + "%";
  $("sndPlayerTime").textContent = fmtT(el) + " / " + fmtT(dur);
}
setInterval(renderSndPlayer, 250);
$("sndStopBtn").addEventListener("click", () => {
  sock.send("SOUND_STOP", {});
  $("sndPlayer").hidden = true;
});

["home", "away"].forEach((side) => {
  const c = cap(side);
  const cur = () => Number((state.score || {})[side]) || 0;
  $("goalFx" + c).addEventListener("click", () => sock.send("GOAL_FX", { kind: "goal", team: side }));
  $("scoreMinus" + c).addEventListener("click", () => sock.send("SCORE_SET", { team: side, value: cur() - 1 }));
  $("scorePlus" + c).addEventListener("click", () => sock.send("SCORE_SET", { team: side, value: cur() + 1 }));
  $("scoreInput" + c).addEventListener("change", () => sock.send("SCORE_SET", { team: side, value: $("scoreInput" + c).value }));
});
[["home", "fxSoundHome"], ["away", "fxSoundAway"], ["rodada", "fxSoundRodada"]].forEach(([key, id]) => {
  $(id).addEventListener("change", () => sock.send("FX_SOUND_SET", { key, on: $(id).checked }));
});
$("roundGoalBtn").addEventListener("click", () => sock.send("GOAL_FX", { kind: "rodada" }));

// ============================================================= cronometro
// O relogio (MM:SS) atualiza sozinho a cada ~250ms via setInterval no fim
// deste bloco, sem depender de um "state" novo vindo do servidor (ver
// computeTimerSeconds/formatTimerClock em shared.js - mesma logica usada
// no overlay). renderTimerPanel() (chamado a cada renderAll, ou seja a
// cada mudanca real de estado) cuida do que NAO muda sozinho a cada
// segundo: qual tempo esta selecionado, o texto do botao Iniciar/Pausar,
// e os campos de acrescimo (sem sobrescrever o que o operador esta
// digitando - ver setValueIfNotFocused).
function renderTimerPanel() {
  const timer = state.timer;
  if (!timer) return;
  document.querySelectorAll("#timerPeriodSeg .segBtn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.period === timer.period);
  });
  // Pre-jogo: esconde os controles do jogo (iniciar/zerar/definir tempo/
  // acrescimo) e mostra o campo "Jogo comeca as".
  const isPre = timer.period === "PRE";
  document.querySelectorAll(".timerLiveOnly").forEach((el) => { el.hidden = isPre; });
  $("timerPreRow").hidden = !isPre;
  setValueIfNotFocused($("timerKickoff"), formatKickoffBRT(timer.kickoffAt));
  const playBtn = $("timerPlayPauseBtn");
  if (timer.period === "HT") {
    playBtn.textContent = "▶ Iniciar";
    playBtn.disabled = true;
  } else {
    playBtn.disabled = false;
    playBtn.textContent = timer.running ? "⏸ Pausar" : "▶ Iniciar";
  }
  // stoppage agora e UM SO valor (nao mais por tempo) - ver server.js/TIMER_SET_STOPPAGE.
  setValueIfNotFocused($("timerStoppage"), timer.stoppage != null ? timer.stoppage : "");
  renderTimerClock();
}

function renderTimerClock() {
  const timer = state && state.timer;
  const el = $("timerBigClock");
  if (!timer || !el) return;
  el.textContent = timer.period === "HT" ? "INTERVALO"
    : timer.period === "PRE" ? formatCountdown(computePreSeconds(timer))
    : formatTimerClock(computeTimerSeconds(timer));
}

document.querySelectorAll("#timerPeriodSeg .segBtn").forEach((btn) => {
  btn.addEventListener("click", () => {
    sock.send("TIMER_SET_PERIOD", { period: btn.dataset.period });
  });
});

$("timerKickoffBtn").addEventListener("click", () => {
  sock.send("TIMER_SET_KICKOFF", { time: $("timerKickoff").value });
});
$("timerKickoffClearBtn").addEventListener("click", () => {
  $("timerKickoff").value = "";
  sock.send("TIMER_SET_KICKOFF", { time: "" });
});

$("timerPlayPauseBtn").addEventListener("click", () => {
  if (!state || !state.timer) return;
  sock.send(state.timer.running ? "TIMER_PAUSE" : "TIMER_START", {});
});

$("timerResetBtn").addEventListener("click", () => {
  // "Zerar": zera o relogio E limpa o acrescimo junto (server.js/TIMER_RESET) -
  // nao muda o periodo selecionado (1oT/2oT/Intervalo continua o mesmo).
  sock.send("TIMER_RESET", {});
});

$("timerSetBtn").addEventListener("click", () => {
  const minutes = Number($("timerSetMin").value) || 0;
  const seconds = Number($("timerSetSec").value) || 0;
  sock.send("TIMER_SET_TIME", { minutes, seconds });
  $("timerSetMin").value = "";
  $("timerSetSec").value = "";
});

// Acrescimo: UM SO campo agora (nao mais por tempo) - vale pro periodo
// atual, seja ele qual for (a pedido).
$("timerStoppageBtn").addEventListener("click", () => {
  const val = $("timerStoppage").value;
  sock.send("TIMER_SET_STOPPAGE", { minutes: val === "" ? null : Number(val) });
});
$("timerStoppageClearBtn").addEventListener("click", () => {
  $("timerStoppage").value = "";
  sock.send("TIMER_SET_STOPPAGE", { minutes: null });
});

// Ticking independente do SSE - so o relogio em si (o resto do painel so
// muda quando um "state" novo chega, via renderAll -> renderTimerPanel).
setInterval(renderTimerClock, 250);

// Escala (%) do escudo dentro do titulo da escalacao, por time - ajuste
// simples pra compensar escudos com detalhes (ex: a estrela do
// Atletico-MG) que fazem o brasao em si ficar pequeno dentro do quadrado
// da imagem, sem precisar reprocessar o arquivo do escudo.
function renderShieldScaleInputs() {
  const ss = state.shieldScale || { home: 100, away: 100 };
  setValueIfNotFocused($("shieldScaleHome"), ss.home != null ? ss.home : 100);
  setValueIfNotFocused($("shieldScaleAway"), ss.away != null ? ss.away : 100);
}

["home", "away"].forEach((side) => {
  $("shieldScale" + cap(side)).addEventListener("change", () => {
    const val = Number($("shieldScale" + cap(side)).value);
    if (!val || val <= 0) return;
    sock.send("SHIELD_SCALE_SET", { team: side, scale: val });
  });
});

// Capitao: fica na aba Ao Vivo (nao em Escalacoes) de proposito - assim o
// operador nunca precisa passar pelo botao "Salvar time" (que reescreve
// lineup/bench do zero, zerando cartao/gol/substituicao em andamento) so
// pra trocar a faixa durante o jogo. Atualiza a cada estado novo (nao so
// uma vez), pra refletir na hora uma troca automatica por substituicao.
function renderLiveCaptainSelect(side) {
  const sel = $("liveCaptain" + cap(side));
  if (!sel || document.activeElement === sel) return;
  const team = state.teams[side];
  sel.innerHTML = '<option value="">Nenhum</option>';
  team.lineup.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.number;
    opt.textContent = p.number + " - " + p.name;
    sel.appendChild(opt);
  });
  sel.value = (team.captainNumber !== null && team.captainNumber !== undefined) ? String(team.captainNumber) : "";
}

["home", "away"].forEach((side) => {
  $("liveCaptain" + cap(side)).addEventListener("change", () => {
    const val = $("liveCaptain" + cap(side)).value;
    sock.send("CAPTAIN_SET", { team: side, number: val === "" ? null : Number(val) });
  });
});

// ============================================== modal: ordem na escalacao
// Numa substituicao, quem entra herda a POSICAO (o indice no array) de
// quem saiu - faz sentido na maioria das vezes, mas pode ficar estranho
// taticamente (ex: um zagueiro que entrou no lugar do atacante titular
// fica "por ultimo", como se fosse o atacante). Esse modal deixa o
// operador arrastar os titulares pra reordenar - tudo fica LOCAL (nao
// manda nada pro servidor a cada arrasto) e so aplica de uma vez, num
// unico envio, ao clicar em "Confirmar mudancas". "Cancelar"/fechar
// descarta tudo sem tocar no estado real. Move o "bloco" inteiro do
// jogador (numero, nome, cartao, gol, subInfo - quem ele substituiu) je
// que e o objeto inteiro que muda de posicao no array, nao so o nome.
const ORDER_ROW_H = 44; // precisa bater com CSS: .lineupOrderDragRow height 40px + 4px de gap
let orderModalTeam = null; // "home" | "away" | null (modal fechado)
let orderModalPlayers = []; // copia local da ORDEM (array de referencias aos players) sendo editada

function openLineupOrderModal(side) {
  orderModalTeam = side;
  orderModalPlayers = state.teams[side].lineup.slice();
  $("lineupOrderModalTitle").textContent = "Ordem na escalação — " + (state.teams[side].name || (side === "home" ? "Casa" : "Fora"));
  renderOrderModalList();
  $("lineupOrderModal").classList.remove("hidden");
}

function closeLineupOrderModal() {
  orderModalTeam = null;
  orderModalPlayers = [];
  $("lineupOrderModal").classList.add("hidden");
}

function renderOrderModalList() {
  const list = $("lineupOrderModalList");
  list.style.height = (orderModalPlayers.length * ORDER_ROW_H - 4) + "px";
  list.innerHTML = "";
  orderModalPlayers.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "lineupOrderDragRow";
    row.style.top = (idx * ORDER_ROW_H) + "px";
    row.dataset.number = String(p.number);
    row.tabIndex = 0;
    const lastSub = p.subInfo && p.subInfo.length ? p.subInfo[p.subInfo.length - 1] : null;
    const subHint = lastSub ? '<span class="subHint">no lugar de ' + escapeHtml(lastSub.outName) + '</span>' : "";
    row.innerHTML =
      '<span class="handle">⠿⠿</span>' +
      '<span class="pos">' + (idx + 1) + 'ª</span>' +
      '<span class="num">' + p.number + '</span>' +
      '<span class="name">' + escapeHtml(p.name) + '</span>' +
      subHint;
    attachOrderRowDrag(row);
    // Acessibilidade / alternativa ao arrasto (teclado, ou touch sem
    // gesto de arrastar): com a linha focada, seta pra cima/baixo troca
    // de posicao com a vizinha - mesmo mecanismo do arrasto, so que em
    // "degraus" de 1 posicao por vez.
    row.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
      ev.preventDefault();
      const from = orderModalPlayers.findIndex((pl) => String(pl.number) === row.dataset.number);
      const to = ev.key === "ArrowUp" ? from - 1 : from + 1;
      if (to < 0 || to >= orderModalPlayers.length) return;
      const [moved] = orderModalPlayers.splice(from, 1);
      orderModalPlayers.splice(to, 0, moved);
      renderOrderModalList();
      list.children[to].focus();
    });
    list.appendChild(row);
  });
}

function attachOrderRowDrag(row) {
  row.addEventListener("pointerdown", (ev) => {
    if (ev.button !== undefined && ev.button !== 0) return; // so botao esquerdo do mouse (touch/caneta nao tem "button")
    ev.preventDefault();
    const list = $("lineupOrderModalList");
    const startY = ev.clientY;
    let currentIdx = orderModalPlayers.findIndex((p) => String(p.number) === row.dataset.number);
    const startTop = currentIdx * ORDER_ROW_H;
    row.classList.add("dragging");
    row.setPointerCapture(ev.pointerId);

    function onMove(mv) {
      const maxTop = (orderModalPlayers.length - 1) * ORDER_ROW_H;
      let newTop = startTop + (mv.clientY - startY);
      if (newTop < 0) newTop = 0;
      if (newTop > maxTop) newTop = maxTop;
      row.style.top = newTop + "px";

      const targetIdx = Math.max(0, Math.min(orderModalPlayers.length - 1, Math.round(newTop / ORDER_ROW_H)));
      if (targetIdx !== currentIdx) {
        const [moved] = orderModalPlayers.splice(currentIdx, 1);
        orderModalPlayers.splice(targetIdx, 0, moved);
        currentIdx = targetIdx;
        // reposiciona (com transicao suave) so as OUTRAS linhas - a que
        // esta sendo arrastada segue o pointer direto, sem transition.
        Array.from(list.children).forEach((child) => {
          if (child === row) return;
          const idx = orderModalPlayers.findIndex((p) => String(p.number) === child.dataset.number);
          child.style.top = (idx * ORDER_ROW_H) + "px";
          const posEl = child.querySelector(".pos");
          if (posEl) posEl.textContent = (idx + 1) + "ª";
        });
        const posEl = row.querySelector(".pos");
        if (posEl) posEl.textContent = (currentIdx + 1) + "ª";
      }
    }

    function onUp(up) {
      row.style.top = (currentIdx * ORDER_ROW_H) + "px";
      row.classList.remove("dragging");
      try { row.releasePointerCapture(up.pointerId); } catch (e) { /* ja pode ter sido liberado */ }
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
    }

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
  });
}

["home", "away"].forEach((side) => {
  $("lineupOrderBtn" + cap(side)).addEventListener("click", () => openLineupOrderModal(side));
});
$("lineupOrderModalClose").addEventListener("click", closeLineupOrderModal);
$("lineupOrderModalCancel").addEventListener("click", closeLineupOrderModal);
$("lineupOrderModal").addEventListener("click", (ev) => {
  if (ev.target.id === "lineupOrderModal") closeLineupOrderModal(); // clique fora da caixa (no fundo escurecido)
});
$("lineupOrderModalConfirm").addEventListener("click", () => {
  if (!orderModalTeam) return;
  sock.send("LINEUP_ORDER_SET", { team: orderModalTeam, order: orderModalPlayers.map((p) => p.number) });
  closeLineupOrderModal();
});

function isSetupFocused() {
  const pane = $("tab-setup");
  return pane.contains(document.activeElement) && document.activeElement !== pane;
}

// ============================================================= tabs
document.querySelectorAll(".tabBtn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tabBtn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tabPane").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $("tab-" + btn.dataset.tab).classList.add("active");
    // NAO chama nada pra "recarregar" a aba Escalações aqui - ela e 100%
    // controlada localmente (dropdown/Outros/drag/Salvar) depois do 1o
    // carregamento (ver renderSetupIfNeeded). Um bug antigo chamava
    // fillSetupFromState() de novo toda vez que voltava nessa aba, o que
    // reconstruia teamEdit a partir do estado da PARTIDA AO VIVO (so tem
    // lineup/bench, nunca notInSquad) - isso apagava visualmente quem
    // estava em "Não relacionados" (e qualquer edicao ainda nao salva)
    // sem querer, so por trocar de aba e voltar.
    if (btn.dataset.tab === "layout") renderLayoutCanvas();
  });
});

// ============================================================= topo
function renderTeamHeaders() {
  $("teamColHeaderHome").textContent = state.teams.home.name || "CASA";
  $("teamColHeaderAway").textContent = state.teams.away.name || "FORA";
}

$("resetBtn").addEventListener("click", () => {
  if (confirm("Isso vai apagar as escalações e os eventos da partida atual, voltando pro time de exemplo. Confirmar?")) {
    sock.send("MATCH_RESET", {});
  }
});

// Vermelho direto ou 2o amarelo = expulso: some das listas de cartao/gol/
// substituicao (sai de campo pro resto do jogo, nao ha mais nada a fazer
// com ele). Volta a aparecer normalmente se o cartao for desfeito.
function isSentOff(p) {
  return p.card === "red" || p.card === "yellow2";
}

function playerIcons(p, isCaptain) {
  const icons =
    (p.hanging ? " " + hangingBadgeHtml(p.hanging, p.card) : "") +
    (isCaptain ? " " + captainBadgeHtml(true) : "") +
    (p.card ? " " + cardBadgeHtml(p.card) : "") +
    (p.goals ? " " + goalBadgeHtml(p.goals) : "") +
    (p.ownGoals ? " " + ownGoalBadgeHtml(p.ownGoals) : "");
  return icons;
}

// ============================================================= cartao
["home", "away"].forEach((side) => {
  $("cardTypeSeg" + cap(side)).addEventListener("click", (e) => {
    const btn = e.target.closest(".segBtn");
    if (!btn) return;
    cardType[side] = btn.dataset.card;
    $("cardTypeSeg" + cap(side)).querySelectorAll(".segBtn").forEach((b) => b.classList.toggle("active", b === btn));
  });

  $("cardConfirm" + cap(side)).addEventListener("click", () => {
    if (cardNumber[side] === null) return;
    sock.send("CARD", { team: side, number: cardNumber[side], cardType: cardType[side] });
    cardNumber[side] = null;
    $("cardConfirm" + cap(side)).disabled = true;
  });
});

function renderCardGrid(side) {
  const grid = $("cardPlayerGrid" + cap(side));
  grid.innerHTML = "";
  state.teams[side].lineup.filter((p) => !isSentOff(p)).forEach((p) => {
    const chip = document.createElement("div");
    chip.className = "playerChip" + (p.number === cardNumber[side] ? " selected" : "");
    chip.innerHTML = '<span class="num">' + p.number + '</span>' + escapeHtml(p.name) + playerIcons(p, p.number === state.teams[side].captainNumber);
    chip.addEventListener("click", () => {
      cardNumber[side] = p.number;
      renderCardGrid(side);
      $("cardConfirm" + cap(side)).disabled = false;
    });
    grid.appendChild(chip);
  });
  $("cardConfirm" + cap(side)).disabled = cardNumber[side] === null;
}

// ============================================================= gol
["home", "away"].forEach((side) => {
  $("goalConfirm" + cap(side)).addEventListener("click", () => {
    if (goalNumber[side] === null) return;
    const ownGoal = $("goalOwnCheck" + cap(side)).checked;
    sock.send("GOAL", { team: side, number: goalNumber[side], ownGoal });
    goalNumber[side] = null;
    $("goalOwnCheck" + cap(side)).checked = false;
    updateGoalConfirmLabel(side);
    $("goalConfirm" + cap(side)).disabled = true;
  });

  $("goalOwnCheck" + cap(side)).addEventListener("change", () => updateGoalConfirmLabel(side));
});

function updateGoalConfirmLabel(side) {
  $("goalConfirm" + cap(side)).textContent = $("goalOwnCheck" + cap(side)).checked ? "⚽ Marcar gol contra" : "⚽ Marcar gol";
}

function renderGoalGrid(side) {
  const grid = $("goalPlayerGrid" + cap(side));
  grid.innerHTML = "";
  state.teams[side].lineup.filter((p) => !isSentOff(p)).forEach((p) => {
    const chip = document.createElement("div");
    chip.className = "playerChip" + (p.number === goalNumber[side] ? " selected" : "");
    chip.innerHTML = '<span class="num">' + p.number + '</span>' + escapeHtml(p.name) + playerIcons(p, p.number === state.teams[side].captainNumber);
    chip.addEventListener("click", () => {
      goalNumber[side] = p.number;
      renderGoalGrid(side);
      $("goalConfirm" + cap(side)).disabled = false;
    });
    grid.appendChild(chip);
  });
  $("goalConfirm" + cap(side)).disabled = goalNumber[side] === null;
}

// ============================================================= substituicao
["home", "away"].forEach((side) => {
  $("subConfirm" + cap(side)).addEventListener("click", () => {
    if (subOutNumber[side] === null || subInNumber[side] === null) return;
    const injured = $("subInjuredCheck" + cap(side)).checked;
    sock.send("SUBSTITUTION", { team: side, outNumber: subOutNumber[side], inNumber: subInNumber[side], injured });
    subOutNumber[side] = null;
    subInNumber[side] = null;
    $("subInjuredCheck" + cap(side)).checked = false;
    $("subConfirm" + cap(side)).disabled = true;
  });
});

function renderSubGrids(side) {
  const outGrid = $("subOutGrid" + cap(side));
  outGrid.innerHTML = "";
  state.teams[side].lineup.filter((p) => !isSentOff(p)).forEach((p) => {
    const chip = document.createElement("div");
    chip.className = "playerChip" + (p.number === subOutNumber[side] ? " selected" : "");
    chip.innerHTML = '<span class="num">' + p.number + '</span>' + escapeHtml(p.name) + playerIcons(p, p.number === state.teams[side].captainNumber);
    chip.addEventListener("click", () => { subOutNumber[side] = p.number; renderSubGrids(side); updateSubConfirm(side); });
    outGrid.appendChild(chip);
  });

  const inGrid = $("subInGrid" + cap(side));
  inGrid.innerHTML = "";
  state.teams[side].bench.forEach((p) => {
    const chip = document.createElement("div");
    chip.className = "playerChip" + (p.number === subInNumber[side] ? " selected" : "");
    chip.innerHTML = '<span class="num">' + p.number + '</span>' + escapeHtml(p.name);
    chip.addEventListener("click", () => { subInNumber[side] = p.number; renderSubGrids(side); updateSubConfirm(side); });
    inGrid.appendChild(chip);
  });
  updateSubConfirm(side);
}

function updateSubConfirm(side) {
  $("subConfirm" + cap(side)).disabled = !(subOutNumber[side] !== null && subInNumber[side] !== null);
}

// ============================================================= eventos
function renderEventLog() {
  const log = $("eventLog");
  log.innerHTML = "";
  if (state.events.length === 0) {
    log.innerHTML = '<div class="eventRow" style="opacity:.5">Nenhum evento ainda</div>';
    return;
  }
  state.events.forEach((e) => {
    const row = document.createElement("div");
    row.className = "eventRow";
    const teamLabel = e.team === "home" ? state.teams.home.name : state.teams.away.name;
    let html;
    if (e.type === "card") {
      html = escapeHtml(teamLabel + " · " + e.number + " " + e.name + " ") + cardBadgeHtml(e.cardType);
    } else if (e.type === "goal") {
      html = e.ownGoal
        ? escapeHtml(teamLabel + " · " + e.number + " " + e.name + " ") + ownGoalBadgeHtml(1) + " GOL CONTRA"
        : escapeHtml(teamLabel + " · " + e.number + " " + e.name + " ") + goalBadgeHtml(1) + " GOL";
    } else {
      html = escapeHtml(teamLabel + " · " + e.inNumber + " " + e.inName + " ↑ / ↓ " + e.outNumber + " " + e.outName) +
        (e.injured ? " " + injuryBadgeHtml(true) + escapeHtml(" LESIONADO") : "");
    }
    row.innerHTML = "<span>" + html + "</span>";
    const rm = document.createElement("button");
    rm.textContent = "↩ Desfazer";
    rm.title = "Reverte essa ação (ex: VAR cancelou o cartão/gol, ou desfaz a substituição)";
    rm.addEventListener("click", () => {
      if (confirm("Desfazer esse evento? Isso reverte a ação (cartão/gol/substituição) do jogador.")) {
        sock.send("EVENT_UNDO", { id: e.id });
      }
    });
    row.appendChild(rm);
    log.appendChild(row);
  });
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str == null ? "" : String(str);
  return d.innerHTML;
}

// ============================================================= escalacoes / setup
//
// Elenco = titulares + reservas + "nao relacionados" de um time,
// guardado num arquivo separado (squads.json, ver server.js) e vinculado
// a um CODIGO de time (o mesmo dos presets da Serie A, tipo "CAM"; times
// "Outros" cadastrados na hora ganham um codigo "CUSTOM-...", ver
// generateCustomSquadCode). A ideia e o operador ir montando o elenco
// completo de cada time aos poucos, jogo a jogo - trocando gente entre
// banco/nao-relacionados em vez de redigitar tudo toda semana.
//
// teamEdit[side] = {lineup, bench, notInSquad} e a copia LOCAL (arrays
// de {number, name}) sendo editada nessa aba - so vira JSON de verdade
// (elenco + partida ao vivo) quando o operador clica em "Salvar". As 3
// caixas (.squadBox) sao drag-and-drop: dá pra reordenar dentro da
// mesma caixa E pra mover um jogador de uma caixa pra outra (o "bloco"
// inteiro - numero e nome - anda junto, ver attachSquadCardDrag).
let teamEdit = {
  home: { lineup: [], bench: [], notInSquad: [] },
  away: { lineup: [], bench: [], notInSquad: [] }
};
// Codigo do elenco atualmente vinculado a cada lado (null = "Outros",
// nao vinculado a nenhum elenco salvo - Salvar so aplica na tela).
let activeSquadCode = { home: null, away: null };
const SQUAD_ROW_H = 40; // precisa bater com CSS: .squadCard height 36px + margem

// Times do Brasileirão Série A: escolher no dropdown carrega o ELENCO
// salvo desse time (se ja tiver algum - ver squads.json), ou so
// nome/escudo na primeira vez. O dropdown tambem ganha uma 2a faixa com
// os times "Outros" que o operador ja cadastrou (ver populateTeamPresetSelect).
const SERIE_A_TEAMS = [
  { name: "ATHLETICO", code: "CAP" },
  { name: "GALO", code: "CAM" },
  { name: "BAHIA", code: "BAH" },
  { name: "BOTAFOGO", code: "BOT" },
  { name: "CHAPECOENSE", code: "CHA" },
  { name: "CORINTHIANS", code: "COR" },
  { name: "CORITIBA", code: "CFC" },
  { name: "CRUZEIRO", code: "CEC" },
  { name: "FLAMENGO", code: "FLA" },
  { name: "FLUMINENSE", code: "FLU" },
  { name: "GRÊMIO", code: "GRE" },
  { name: "INTER", code: "INT" },
  { name: "MIRASSOL", code: "MIR" },
  { name: "PALMEIRAS", code: "PAL" },
  { name: "BRAGANTINO", code: "RBB" },
  { name: "REMO", code: "REM" },
  { name: "SANTOS", code: "SAN" },
  { name: "SÃO PAULO", code: "SAO" },
  { name: "VASCO", code: "VAS" },
  { name: "VITÓRIA", code: "VIT" }
];

// Nome atual de um preset fixo da Serie A: se ja existe elenco salvo pra
// esse codigo, usa o NOME SALVO (que o operador pode ter renomeado, ex:
// time que caiu e foi substituido por outro no mesmo "slot") - so cai no
// nome padrao (hardcoded) se esse codigo nunca foi salvo ainda. Isso e o
// que faz o dropdown acompanhar sozinho quando o operador troca nome +
// escudo de um preset e clica Salvar, em vez de ficar preso no nome
// original pra sempre.
function currentPresetName(t) {
  const saved = squads[t.code];
  return (saved && saved.name) ? saved.name : t.name;
}

function populateTeamPresetSelect(selectEl) {
  selectEl.innerHTML = '<option value="">— selecionar time —</option>';
  // GALO sempre primeiro (time da casa do programa) - o resto em ordem
  // alfabética pelo nome ATUAL (ver currentPresetName).
  const galo = SERIE_A_TEAMS.find((t) => t.code === "CAM");
  const rest = SERIE_A_TEAMS.filter((t) => t.code !== "CAM")
    .sort((a, b) => currentPresetName(a).localeCompare(currentPresetName(b), "pt-BR"));
  const ordered = galo ? [galo, ...rest] : rest;
  ordered.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t.code;
    opt.textContent = currentPresetName(t);
    selectEl.appendChild(opt);
  });

  const customCodes = Object.keys(squads)
    .filter((code) => squads[code] && squads[code].isCustom)
    .sort((a, b) => (squads[a].label || "").localeCompare(squads[b].label || "", "pt-BR"));
  if (customCodes.length) {
    const group = document.createElement("optgroup");
    group.label = "Outros times cadastrados";
    customCodes.forEach((code) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = squads[code].label || squads[code].name || code;
      group.appendChild(opt);
    });
    selectEl.appendChild(group);
  }
}

// Chamado em todo renderAll(): reconstroi as opções (pra incluir times
// "Outros" recem-cadastrados) e garante que o dropdown mostra sempre o
// time REALMENTE vinculado a esse lado agora - assim fica claro pro
// operador que, se ele mudar nome/técnico/escudo e clicar em Salvar, vai
// salvar justamente NESSE elenco (nao ficar "solto").
//
// IMPORTANTE: usa a classe ".squadTeamPreset" (so os 2 dropdowns de
// time da aba Escalações), NAO ".teamPresetSelect" - essa 2a classe e so
// de ESTILO (CSS) e tambem esta nos dropdowns de CAPITAO da aba Ao Vivo
// (#liveCaptainHome/Away, que listam JOGADORES titulares, nao times). Um
// bug anterior usava ".teamPresetSelect" aqui e sobrescrevia o dropdown
// de capitao com a lista de times.
function refreshTeamPresetSelects() {
  document.querySelectorAll(".squadTeamPreset").forEach((sel) => {
    if (document.activeElement === sel) return; // nao mexe enquanto o operador esta escolhendo
    const side = sel.dataset.team;
    populateTeamPresetSelect(sel);
    sel.value = activeSquadCode[side] || "";
    // Reaplica o hint/botao "Excluir elenco" tambem - logo apos salvar um
    // elenco NOVO (preset pela 1a vez, ou "Outros"+checkbox), o hint e
    // renderizado uma vez na hora com o objeto "squads" local ainda
    // desatualizado (o SQUAD_SAVE e fire-and-forget - so quando o
    // broadcast SSE volta e que "squads" reflete o elenco de verdade).
    // Sem isso aqui, o hint ficava preso mostrando o CODE cru (em vez do
    // rotulo) e o botao "Excluir elenco" nunca aparecia sozinho.
    renderSquadLinkHint(side);
  });
}

document.querySelectorAll(".squadTeamPreset").forEach((sel) => {
  sel.addEventListener("change", () => {
    const code = sel.value;
    const side = sel.dataset.team;
    if (!code) return; // "— selecionar time —" nao faz nada sozinho (ver botao "Outros")
    applySquadToEditForm(side, code);
  });
});

// Carrega o elenco salvo do time "code" pro formulario de edicao desse
// lado - inclusive quando ainda NAO existe elenco salvo (1a vez que
// alguem escolhe esse preset): nesse caso so preenche nome/escudo (igual
// o comportamento antigo) e comeca com as 3 caixas vazias, prontas pra
// montar o elenco pela 1a vez.
function applySquadToEditForm(side, code) {
  const c = cap(side);
  const squad = squads[code];
  const presetInfo = SERIE_A_TEAMS.find((t) => t.code === code);
  activeSquadCode[side] = code;

  if (squad) {
    $("setupName" + c).value = squad.name || (presetInfo ? presetInfo.name : "");
    $("setupCoach" + c).value = squad.coach || "";
    $("setupAbbr" + c).value = squad.abbr || (presetInfo && code.length === 3 ? code : ($("setupName" + c).value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3));
    const preview = $("shieldPreview" + c);
    if (squad.shieldUrl) { preview.src = squad.shieldUrl; preview.dataset.pending = squad.shieldUrl; }
    else { preview.removeAttribute("src"); delete preview.dataset.pending; }
    teamEdit[side] = {
      lineup: squad.lineup.map(copyRosterPlayer),
      bench: squad.bench.map(copyRosterPlayer),
      notInSquad: (squad.notInSquad || []).map(copyRosterPlayer)
    };
  } else {
    $("setupName" + c).value = presetInfo ? presetInfo.name : "";
    $("setupCoach" + c).value = "";
    $("setupAbbr" + c).value = presetInfo && code.length === 3 ? code : "";
    const preview = $("shieldPreview" + c);
    if (presetInfo) {
      const url = "assets/shields/" + code + ".png";
      preview.src = url;
      preview.dataset.pending = url;
    } else {
      preview.removeAttribute("src");
      delete preview.dataset.pending;
    }
    teamEdit[side] = { lineup: [], bench: [], notInSquad: [] };
  }
  $("squadAddCheck" + c).checked = false;
  renderAllSquadBoxes(side);
  renderSquadLinkHint(side);
}

// Botao "Outros": reseta esse lado pra um template em branco (numeros
// 1-11 titulares / 12-22 reservas, nomes vazios, sem escudo) - NAO
// vinculado a nenhum elenco salvo. Clicar de novo descarta o que foi
// digitado e volta pro template limpo outra vez (de proposito - e um
// "reset", nao uma edicao que se acumula).
document.querySelectorAll("[data-other]").forEach((btn) => {
  btn.addEventListener("click", () => resetToOutros(btn.dataset.other));
});

// Botao "Excluir elenco": apaga do banco (squads.json) o elenco
// atualmente vinculado a esse lado - tanto faz se e um preset da Serie A
// (o time continua na lista principal, so esquece titulares/reservas/
// nao-relacionados salvos, como se nunca tivesse sido salvo) ou um
// "Outros" cadastrado (nesse caso some da lista tambem, ja que o
// dropdown so lista "Outros" que existem em squads.json). NAO mexe na
// partida ao vivo em si - so no elenco lembrado pra proxima vez.
document.querySelectorAll("[data-delete-squad]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const side = btn.dataset.deleteSquad;
    const code = activeSquadCode[side];
    if (!code || !squads[code]) return;
    const label = squads[code].label || squads[code].name || code;
    const aviso = squads[code].isCustom
      ? "Excluir o elenco de \"" + label + "\"? Isso apaga titulares, reservas e não relacionados salvos, e remove esse time da lista (ele é \"Outros\"). A partida ao vivo atual não muda."
      : "Excluir o elenco salvo de \"" + label + "\"? Isso apaga titulares, reservas e não relacionados salvos - o time continua na lista, só sem elenco lembrado. A partida ao vivo atual não muda.";
    if (!confirm(aviso)) return;
    sock.send("SQUAD_DELETE", { code });
    // Atualiza local na hora (nao espera o proximo broadcast SSE) pra o
    // dropdown/hint refletirem a exclusao imediatamente.
    delete squads[code];
    resetToOutros(side);
  });
});

function resetToOutros(side) {
  const c = cap(side);
  activeSquadCode[side] = null;
  $("setupName" + c).value = "";
  $("setupCoach" + c).value = "";
  $("setupAbbr" + c).value = "";
  const preview = $("shieldPreview" + c);
  preview.removeAttribute("src");
  delete preview.dataset.pending;
  $("squadAddCheck" + c).checked = false;

  const lineup = [];
  for (let n = 1; n <= 11; n++) lineup.push({ number: n, name: "" });
  const bench = [];
  for (let n = 12; n <= 22; n++) bench.push({ number: n, name: "" });
  teamEdit[side] = { lineup, bench, notInSquad: [] };

  document.querySelectorAll('.squadTeamPreset[data-team="' + side + '"]').forEach((sel) => { sel.value = ""; });
  renderAllSquadBoxes(side);
  renderSquadLinkHint(side);
}

// Texto pequeno deixando claro se esse lado esta vinculado a um elenco
// salvo (e a quem) ou "solto" (Outros) - e onde a caixinha "Adicionar ao
// Selecionar Time" aparece (so faz sentido quando NAO ha elenco vinculado).
function renderSquadLinkHint(side) {
  const c = cap(side);
  const el = $("squadLinkHint" + c);
  const addRow = $("squadAddRow" + c);
  const delBtn = $("deleteSquad" + c);
  if (!el || !addRow) return;
  const code = activeSquadCode[side];
  if (!code) {
    el.textContent = "Não vinculado a nenhum elenco salvo — \"Salvar\" só aplica na tela/overlay (a não ser que marque \"Adicionar ao Selecionar Time\" abaixo).";
    el.className = "squadLinkHint unlinked";
    addRow.style.display = "flex";
    if (delBtn) delBtn.style.display = "none";
  } else {
    const label = (squads[code] && (squads[code].label || squads[code].name)) ||
      (SERIE_A_TEAMS.find((t) => t.code === code) || {}).name || code;
    el.textContent = "Vinculado ao elenco salvo de " + label + " — \"Salvar\" atualiza esse elenco.";
    el.className = "squadLinkHint linked";
    addRow.style.display = "none";
    // O botao "Excluir elenco" so aparece quando ja existe elenco GRAVADO
    // pra esse codigo (squads[code]) - selecionar um preset da Serie A
    // pela 1a vez (sem elenco salvo ainda) vincula o codigo mas nao ha
    // nada pra apagar ainda.
    if (delBtn) delBtn.style.display = squads[code] ? "" : "none";
  }
}

function renderSetupIfNeeded() {
  // So faz sentido rodar uma vez, no 1o carregamento - dai em diante essa
  // aba e 100% controlada localmente (dropdown/Outros/drag/Salvar), nunca
  // mais reescrita por um state remoto (senao bagunçaria o operador no
  // meio de uma edicao).
  if (!renderSetupIfNeeded._done) {
    fillSetupFromState();
    renderSetupIfNeeded._done = true;
  }
}

function fillSetupFromState() {
  ["home", "away"].forEach((side) => {
    const t = state.teams[side];
    const c = cap(side);
    $("setupName" + c).value = t.name;
    $("setupCoach" + c).value = t.coach;
    $("setupAbbr" + c).value = t.abbr || "";
    if (t.shieldUrl) { $("shieldPreview" + c).src = t.shieldUrl; $("shieldPreview" + c).dataset.pending = t.shieldUrl; }
    teamEdit[side] = {
      lineup: t.lineup.map(copyRosterPlayer),
      bench: t.bench.map(copyRosterPlayer),
      notInSquad: []
    };
    renderAllSquadBoxes(side);
    renderSquadLinkHint(side);
  });
}

// --------------------------------------------------- caixas (drag and drop)
function squadListEl(side, list) {
  return $("squadBox" + cap(side) + "-" + list);
}

function renderAllSquadBoxes(side) {
  ["lineup", "bench", "notInSquad"].forEach((list) => renderSquadBox(side, list));
}

// Copia de um jogador pro formulario de edicao: {number, name} + hanging
// (pendurado) quando marcado.
function copyRosterPlayer(p) {
  return { number: p.number, name: p.name, ...(p.hanging ? { hanging: true } : {}) };
}

function renderSquadBox(side, list) {
  const box = squadListEl(side, list);
  if (!box) return;
  const players = teamEdit[side][list];
  box.style.height = Math.max(players.length * SQUAD_ROW_H - 4, 0) + "px";
  box.innerHTML = "";
  players.forEach((p, idx) => box.appendChild(buildSquadCard(side, list, p, idx)));
  updateSquadFullClass(side);
}

// So reposiciona (top/altura) sem recriar os cartoes - usado DURANTE um
// arrasto, pra nao destruir o elemento que esta com o pointer capture.
function repositionSquadBoxLite(side, list, excludePlayer) {
  const box = squadListEl(side, list);
  if (!box) return;
  const arr = teamEdit[side][list];
  box.style.height = Math.max(arr.length * SQUAD_ROW_H - 4, 0) + "px";
  const nodes = Array.from(box.children);
  arr.forEach((p, i) => {
    if (p === excludePlayer) return; // essa e a linha sendo arrastada - segue o pointer direto, nao o indice
    const node = nodes.find((n) => n.__player === p);
    if (node) node.style.top = (i * SQUAD_ROW_H) + "px";
  });
  updateSquadFullClass(side);
}

function updateSquadFullClass(side) {
  const box = squadListEl(side, "lineup");
  if (box) box.classList.toggle("full", teamEdit[side].lineup.length >= 11);
}

function flashSquadBoxFull(side) {
  const box = squadListEl(side, "lineup");
  if (!box) return;
  box.classList.add("rejectFlash");
  clearTimeout(box.__flashTimer);
  box.__flashTimer = setTimeout(() => box.classList.remove("rejectFlash"), 220);
}

function buildSquadCard(side, list, player, idx) {
  const row = document.createElement("div");
  row.className = "squadCard";
  row.style.top = (idx * SQUAD_ROW_H) + "px";
  row.dataset.list = list;
  row.__player = player;

  const handle = document.createElement("span");
  handle.className = "handle";
  handle.textContent = "⠿⠿";

  const numInput = document.createElement("input");
  numInput.type = "text";
  numInput.className = "squadNum";
  numInput.placeholder = "nº";
  numInput.value = player.number;
  numInput.addEventListener("input", () => { player.number = numInput.value; });

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "squadName";
  nameInput.placeholder = "nome do jogador";
  nameInput.value = player.name;
  nameInput.addEventListener("input", () => { player.name = nameInput.value; });

  const rmBtn = document.createElement("button");
  rmBtn.type = "button";
  rmBtn.className = "rmBtn";
  rmBtn.title = "Remover";
  rmBtn.textContent = "✕";
  rmBtn.addEventListener("click", () => {
    const arr = teamEdit[side][row.dataset.list];
    const i = arr.indexOf(player);
    if (i !== -1) arr.splice(i, 1);
    renderSquadBox(side, row.dataset.list);
  });

  row.appendChild(handle);
  row.appendChild(numInput);
  row.appendChild(nameInput);
  // Checkbox "Pendurado" (2 amarelos) - em qualquer time, so em titulares/
  // reservas (nao relacionado nao entra em campo). O selo so aparece no
  // overlay enquanto o jogador estiver em campo (ver hangingBadgeHtml).
  if (list !== "notInSquad") {
    const hangLabel = document.createElement("label");
    hangLabel.className = "hangCheck";
    hangLabel.title = "Pendurado: já tem 2 amarelos (mais um = suspenso no próximo jogo)";
    const hangInput = document.createElement("input");
    hangInput.type = "checkbox";
    hangInput.checked = !!player.hanging;
    hangInput.addEventListener("change", () => {
      if (hangInput.checked) player.hanging = true; else delete player.hanging;
    });
    hangLabel.appendChild(hangInput);
    hangLabel.appendChild(document.createTextNode("Pendurado"));
    row.appendChild(hangLabel);
  }
  row.appendChild(rmBtn);

  attachSquadCardDrag(row, side, player);
  return row;
}

// Descobre em qual das 3 caixas (lineup/bench/notInSquad) um Y de tela
// cai - se estiver "no vao" entre duas (ou acima/abaixo de tudo), usa a
// mais proxima pelo centro em vez de nao escolher nenhuma.
function boxUnderPointer(side, y) {
  const lists = ["lineup", "bench", "notInSquad"];
  const rects = lists.map((list) => ({ list, rect: squadListEl(side, list).getBoundingClientRect() }));
  for (const { list, rect } of rects) {
    if (y >= rect.top && y <= rect.bottom) return list;
  }
  let best = rects[0].list, bestDist = Infinity;
  rects.forEach(({ list, rect }) => {
    const mid = (rect.top + rect.bottom) / 2;
    const d = Math.abs(y - mid);
    if (d < bestDist) { bestDist = d; best = list; }
  });
  return best;
}

// O motor de drag-and-drop: reordena DENTRO da caixa atual e tambem
// transfere o jogador pra OUTRA caixa quando o pointer cruza pra ela -
// nos dois casos e o mesmo objeto {number,name} que muda de posicao
// (nunca clonado), entao numero+nome sempre andam juntos. So o handle
// (⠿⠿) inicia o arrasto - o resto do cartao continua clicavel pra editar
// numero/nome normalmente.
function attachSquadCardDrag(row, side, player) {
  const handle = row.querySelector(".handle");
  handle.addEventListener("pointerdown", (ev) => {
    if (ev.button !== undefined && ev.button !== 0) return;
    ev.preventDefault();
    let currentList = row.dataset.list;
    const grabOffsetY = ev.clientY - row.getBoundingClientRect().top;
    row.classList.add("dragging");
    handle.setPointerCapture(ev.pointerId);

    function onMove(mv) {
      let targetList = boxUnderPointer(side, mv.clientY);

      // Teto de 11 titulares: recusa ENTRAR em "lineup" vindo de outra
      // caixa se ja estiver cheia (reordenar DENTRO dela continua livre,
      // ja que nao muda a quantidade).
      if (targetList !== currentList && targetList === "lineup" && teamEdit[side].lineup.length >= 11) {
        flashSquadBoxFull(side);
        targetList = currentList;
      }

      if (targetList !== currentList) {
        const fromArr = teamEdit[side][currentList];
        const oldIdx = fromArr.indexOf(player);
        if (oldIdx !== -1) fromArr.splice(oldIdx, 1);
        repositionSquadBoxLite(side, currentList, player);

        const toBox = squadListEl(side, targetList);
        const toRect = toBox.getBoundingClientRect();
        let insertAt = Math.round((mv.clientY - grabOffsetY - toRect.top) / SQUAD_ROW_H);
        insertAt = Math.max(0, Math.min(teamEdit[side][targetList].length, insertAt));
        teamEdit[side][targetList].splice(insertAt, 0, player);

        toBox.appendChild(row);
        row.dataset.list = targetList;
        currentList = targetList;
        repositionSquadBoxLite(side, targetList, player);
      }

      const box = squadListEl(side, currentList);
      const rect = box.getBoundingClientRect();
      const arr = teamEdit[side][currentList];
      let desiredTop = mv.clientY - grabOffsetY - rect.top;
      const maxTop = Math.max(0, (arr.length - 1) * SQUAD_ROW_H);
      desiredTop = Math.max(0, Math.min(maxTop, desiredTop));

      const rawIdx = Math.max(0, Math.min(arr.length - 1, Math.round(desiredTop / SQUAD_ROW_H)));
      const idxNow = arr.indexOf(player);
      if (rawIdx !== idxNow && idxNow !== -1) {
        arr.splice(idxNow, 1);
        arr.splice(rawIdx, 0, player);
        repositionSquadBoxLite(side, currentList, player);
      }

      row.style.top = desiredTop + "px";
    }

    function onUp(up) {
      const arr = teamEdit[side][currentList];
      const idx = Math.max(0, arr.indexOf(player));
      row.style.top = (idx * SQUAD_ROW_H) + "px";
      row.classList.remove("dragging");
      try { handle.releasePointerCapture(up.pointerId); } catch (e) { /* ja pode ter sido liberado */ }
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
    }

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
  });
}

document.querySelectorAll("[data-add]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const side = btn.dataset.team;
    const list = btn.dataset.add; // "lineup" | "bench" | "notInSquad"
    if (list === "lineup" && teamEdit[side].lineup.length >= 11) {
      flashSquadBoxFull(side);
      return;
    }
    teamEdit[side][list].push({ number: "", name: "" });
    renderSquadBox(side, list);
  });
});

document.querySelectorAll("input[type=file]").forEach((input) => {
  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const c = input.id.includes("Home") ? "Home" : "Away";
      $("shieldPreview" + c).src = reader.result;
      $("shieldPreview" + c).dataset.pending = reader.result;
    };
    reader.readAsDataURL(file);
  });
});

// --------------------------------------------------- criar time "Outros" novo
// Mesma normalizacao usada no servidor (server.js: nameBaseKey) - so pra
// achar colisao de nome (ex: duas pessoas cadastrando "América") e gerar
// um codigo/rotulo unicos ("América(1)", "América(2)") ANTES de mandar
// pro servidor - o servidor confia nesse codigo (ele so sanitiza/valida
// o resto do payload).
function nameBaseKey(name) {
  return String(name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}
function existingCustomCount(baseKey) {
  return Object.values(squads).filter((s) => s && s.isCustom && nameBaseKey(s.name) === baseKey).length;
}
function generateCustomSquadCode(name) {
  const baseKey = nameBaseKey(name) || "TIME";
  return "CUSTOM-" + baseKey + "-" + (existingCustomCount(baseKey) + 1);
}
// A 1a vez que um nome e cadastrado, o rotulo fica limpo (sem sufixo) -
// so ganha "(1)", "(2)"... a partir da 2a vez que o MESMO nome (depois
// de normalizado) aparecer, pra diferenciar (ex: duas equipes chamadas
// "América" viram "América" e "América(1)", nao "América(1)" e
// "América(2)" como era antes).
function computeCustomLabel(name) {
  const baseKey = nameBaseKey(name) || "TIME";
  const existing = existingCustomCount(baseKey);
  return existing === 0 ? (name || "Time") : (name || "Time") + "(" + existing + ")";
}

document.querySelectorAll("[data-save]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const side = btn.dataset.save;
    const c = cap(side);

    if (teamEdit[side].lineup.length > 11) {
      alert("Os titulares não podem passar de 11 (hoje tem " + teamEdit[side].lineup.length + "). Mova o excedente pra Reservas ou Não relacionados antes de salvar.");
      return;
    }

    const fields = {
      name: $("setupName" + c).value.trim(),
      coach: $("setupCoach" + c).value.trim(),
      abbr: $("setupAbbr" + c).value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || $("setupName" + c).value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3)
    };
    const shieldPending = $("shieldPreview" + c).dataset.pending;
    if (shieldPending) fields.shieldUrl = shieldPending;
    sock.send("TEAM_UPDATE", { team: side, fields });

    const lineup = cleanRosterForMatch(teamEdit[side].lineup);
    const bench = cleanRosterForMatch(teamEdit[side].bench);
    sock.send("LINEUP_SET", { team: side, lineup, bench });

    // Elenco (squads.json): so grava se esse lado estiver vinculado a um
    // codigo - preset ja escolhido no dropdown, OU "Outros" com a
    // caixinha "Adicionar ao Selecionar Time" marcada (nesse caso cria
    // um codigo novo agora). Sem isso (Outros sem marcar a caixinha), a
    // mudanca fica so na tela/overlay - nao mexe em squads.json.
    let code = activeSquadCode[side];
    let isCustomCreate = false;
    if (!code && $("squadAddCheck" + c).checked) {
      code = generateCustomSquadCode(fields.name);
      isCustomCreate = true;
    }
    if (code) {
      // Rotulo mostrado no dropdown:
      // - "Outros" sendo criado agora: calcula o rotulo com sufixo de
      //   desempate (Nome / Nome(1) / Nome(2)...) - ver computeCustomLabel.
      // - "Outros" ja existente sendo apenas re-salvo (roster/tecnico
      //   editado, por ex.): mantem o rotulo (com o sufixo) que ja foi
      //   atribuido na criacao - nao recalcula, senao duas equipes com o
      //   mesmo nome base perderiam a distincao toda vez que uma delas
      //   fosse salva de novo.
      // - preset FIXO da Serie A (nunca e "custom"): o rotulo sempre
      //   acompanha o campo Nome atual - e o que permite renomear um
      //   time (ex: um que caiu foi substituido por outro no mesmo slot)
      //   e o dropdown seguir junto, em vez de ficar preso no nome
      //   original pra sempre.
      const isExistingCustom = !isCustomCreate && squads[code] && squads[code].isCustom;
      const label = isCustomCreate
        ? computeCustomLabel(fields.name)
        : isExistingCustom
          ? (squads[code].label || fields.name)
          : fields.name;
      sock.send("SQUAD_SAVE", {
        code,
        name: fields.name,
        label,
        coach: fields.coach,
        abbr: fields.abbr,
        shieldUrl: fields.shieldUrl || (squads[code] && squads[code].shieldUrl) || "",
        isCustom: isCustomCreate || (squads[code] && squads[code].isCustom) || false,
        lineup: teamEdit[side].lineup,
        bench: teamEdit[side].bench,
        notInSquad: teamEdit[side].notInSquad
      });
      activeSquadCode[side] = code;
      renderSquadLinkHint(side);
    }
  });
});

// Formato que a PARTIDA AO VIVO espera (com os campos de cartao/gol/
// substituicao zerados) - diferente do formato do ELENCO (so
// {number,name}, ver SQUAD_SAVE acima).
function cleanRosterForMatch(list) {
  return list
    .map((p) => ({ number: Number(p.number), name: String(p.name || "").trim(), hanging: !!p.hanging }))
    .filter((p) => p.name && !isNaN(p.number))
    .map((p) => ({ number: p.number, name: p.name, ...(p.hanging ? { hanging: true } : {}), card: null, goals: 0, ownGoals: 0, subbedOut: false, subInfo: null }));
}

// ============================================================= layout
const LAYOUT_LABELS = {
  lineupHome: "Escalação Casa", lineupAway: "Escalação Fora",
  benchHome: "Banco Casa", benchAway: "Banco Fora",
  coachHome: "Técnico Casa", coachAway: "Técnico Fora",
  timer: "Cronômetro", scoreboard: "Placar"
};

function renderLayoutCanvas() {
  const canvas = $("layoutCanvas");
  canvas.innerHTML = "";
  Object.keys(state.layout).forEach((id) => {
    const cfg = state.layout[id];
    const box = document.createElement("div");
    box.className = "layoutBox" + (id === layoutSelected ? " selected" : "") + (cfg.visible === false ? " hiddenBlock" : "");
    box.style.left = cfg.x + "%";
    box.style.top = cfg.y + "%";
    box.style.width = cfg.w + "%";
    box.style.height = cfg.h + "%";
    box.textContent = LAYOUT_LABELS[id] || id;
    box.addEventListener("pointerdown", (e) => startDrag(e, id, box));
    box.addEventListener("click", () => selectLayoutBlock(id));
    canvas.appendChild(box);
  });
  if (layoutSelected) fillInspector(layoutSelected);
}

function selectLayoutBlock(id) {
  layoutSelected = id;
  $("layoutSelName").textContent = LAYOUT_LABELS[id] || id;
  renderLayoutCanvas();
}

function fillInspector(id) {
  const cfg = state.layout[id];
  if (!cfg) return;
  $("layoutSelName").textContent = LAYOUT_LABELS[id] || id;
  setValueIfNotFocused($("layoutX"), cfg.x);
  setValueIfNotFocused($("layoutY"), cfg.y);
  setValueIfNotFocused($("layoutW"), cfg.w);
  setValueIfNotFocused($("layoutH"), cfg.h);
  $("layoutVisible").checked = cfg.visible !== false;
}

["layoutX", "layoutY", "layoutW", "layoutH"].forEach((fieldId) => {
  $(fieldId).addEventListener("change", () => {
    if (!layoutSelected) return;
    const map = { layoutX: "x", layoutY: "y", layoutW: "w", layoutH: "h" };
    const fields = {};
    fields[map[fieldId]] = Number($(fieldId).value);
    sock.send("LAYOUT_SET", { id: layoutSelected, fields });
  });
});

$("layoutVisible").addEventListener("change", () => {
  if (!layoutSelected) return;
  sock.send("LAYOUT_SET", { id: layoutSelected, fields: { visible: $("layoutVisible").checked } });
});

// Importante: NAO reconstruimos o #layoutCanvas (innerHTML) durante o
// arraste. Isso destruiria o elemento que capturou o ponteiro (pointer
// capture) e travaria o drag no meio do movimento. Em vez disso, so
// atualizamos o style do proprio box e os campos do inspector.
function startDrag(e, id, box) {
  e.preventDefault();
  selectLayoutBlockNoRebuild(id, box);
  const canvasRect = $("layoutCanvas").getBoundingClientRect();
  const startX = e.clientX, startY = e.clientY;
  const startCfgX = state.layout[id].x, startCfgY = state.layout[id].y;
  dragState = { id, box, canvasRect, startX, startY, startCfgX, startCfgY };
  box.setPointerCapture(e.pointerId);
  box.addEventListener("pointermove", onDrag);
  box.addEventListener("pointerup", endDrag);
}

function selectLayoutBlockNoRebuild(id, box) {
  layoutSelected = id;
  document.querySelectorAll(".layoutBox").forEach((b) => b.classList.remove("selected"));
  box.classList.add("selected");
  fillInspector(id);
}

function onDrag(e) {
  if (!dragState) return;
  const { canvasRect, id, startX, startY, startCfgX, startCfgY, box } = dragState;
  const deltaXPercent = ((e.clientX - startX) / canvasRect.width) * 100;
  const deltaYPercent = ((e.clientY - startY) / canvasRect.height) * 100;
  const cfg = state.layout[id];
  const x = Math.max(0, Math.min(100 - cfg.w, startCfgX + deltaXPercent));
  const y = Math.max(0, Math.min(100 - cfg.h, startCfgY + deltaYPercent));
  cfg.x = Math.round(x * 10) / 10;
  cfg.y = Math.round(y * 10) / 10;
  box.style.left = cfg.x + "%";
  box.style.top = cfg.y + "%";
  setValueIfNotFocused($("layoutX"), cfg.x);
  setValueIfNotFocused($("layoutY"), cfg.y);
}

function endDrag(e) {
  if (!dragState) return;
  const { id, box } = dragState;
  box.removeEventListener("pointermove", onDrag);
  box.removeEventListener("pointerup", endDrag);
  const cfg = state.layout[id];
  sock.send("LAYOUT_SET", { id, fields: { x: cfg.x, y: cfg.y } });
  dragState = null;
}
