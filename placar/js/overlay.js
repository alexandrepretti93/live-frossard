// Ids dos blocos que tem posicao configuravel via state.layout
const LAYOUT_IDS = ["lineupHome", "lineupAway", "benchHome", "benchAway", "coachHome", "coachAway", "timer", "scoreboard"];

// Encolhe/estica o #stage (que continua fixo em 1920x1080 por dentro)
// pra ele preencher a janela/tela atual, mantendo a proporcao 16:9. Sem
// isso, se a janela/tela nao for exatamente 1920x1080 (ex: testando
// direto no navegador com F11, num monitor de outra resolucao), sobra
// um espaco em branco enorme ao redor - o canvas fica "pequeno" no
// canto. No OBS (Fonte de Navegador configurada pra 1920x1080) a escala
// sempre da 1:1, entao isso nao muda nada la.
function fitStage() {
  const stage = document.getElementById("stage");
  if (!stage) return;
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  stage.style.transform = "scale(" + scale + ")";
}
window.addEventListener("resize", fitStage);
fitStage();

function applyLayout(layout) {
  LAYOUT_IDS.forEach((id) => {
    const el = document.getElementById(id);
    const cfg = layout[id];
    if (!el || !cfg) return;
    el.style.left = cfg.x + "%";
    el.style.top = cfg.y + "%";
    el.style.width = cfg.w + "%";
    el.style.height = cfg.h + "%";
    el.style.display = cfg.visible === false ? "none" : "";
  });
}

// renderLineup / setShieldImg / escapeHtml moram em shared.js.

const BENCH_PAD_TOP_PX = 8; // bate com o padding-top de ".bench" no overlay.css
const BENCH_PAD_BOTTOM_PX = 4; // bate com o padding-bottom de ".bench"
const BENCH_MIN_PX = 36; // altura minima do bloco do banco (~1 linha) - evita
                          // uma tarja fina demais quando sobra pouca gente
                          // no banco (ex: quase todo mundo ja foi
                          // substituido)

// Encolhe o bloco do banco (reservas) pra caber so o conteudo de verdade,
// em vez de sempre ocupar a altura MAXIMA configurada na aba Layout
// (pensada pro pior caso: banco cheio, 12 reservas com nomes compridos - ver
// benchHome/Away em default-state.js). Sem isso sobra um vao vazio cada vez
// maior entre a ultima linha de reservas e a barra do tecnico sempre que o
// banco tem menos gente que o pior caso - o que e o normal (banco comeca
// com so 7, e so diminui conforme as substituicoes acontecem ao vivo) - a
// pedido: "diminuir a margem ate o tecnico... quando rolar as
// substituicoes, vai ficar um espaço muito grande".
//
// A altura configurada continua sendo o TETO: nunca deixamos o bloco maior
// que isso, entao o "pior caso" (times com banco cheio/nomes compridos,
// testado contra os 20 times de squads.json) segue com a mesma folga de
// sempre - so quem tem menos reservas que ganha um bloco menor, mais colado
// no conteudo de verdade.
function adjustBenchCoachFit(side, layout) {
  const benchEl = document.getElementById("bench" + side);
  const listEl = document.getElementById("bench" + side + "List");
  const coachEl = document.getElementById("coach" + side);
  const benchCfg = layout && layout["bench" + side];
  const coachCfg = layout && layout["coach" + side];
  if (!benchEl || !listEl || !coachEl || !benchCfg || !coachCfg) return;

  const benchTopPx = (benchCfg.y / 100) * 1080;
  const benchCeilingPx = (benchCfg.h / 100) * 1080;
  const coachTopPx = (coachCfg.y / 100) * 1080;
  // Sobreposicao/encaixe original entre banco e tecnico (o +0.2% usado na
  // pilha, ou 0 se um dia mudar) - calculado a partir da propria config,
  // pra manter o mesmo encaixe "sem vao" nao importa o valor usado no
  // layout.
  const overlapPx = benchTopPx + benchCeilingPx - coachTopPx;

  // listEl.scrollHeight so e confiavel aqui porque, nesse momento, o
  // ".bench" (pai) acabou de ser colocado na altura MAXIMA configurada por
  // applyLayout() (chamado logo antes) - ou seja, igual ou maior que o
  // conteudo real, entao nada fica cortado/clampado na medicao (ver
  // metodologia de teste no historico do projeto: medir scrollHeight com o
  // pai ja encolhido mascara corte de verdade).
  const contentPx = listEl.scrollHeight;
  const idealPx = Math.min(
    Math.max(contentPx + BENCH_PAD_TOP_PX + BENCH_PAD_BOTTOM_PX, BENCH_MIN_PX),
    benchCeilingPx
  );

  benchEl.style.height = idealPx + "px";
  coachEl.style.top = benchTopPx + idealPx - overlapPx + "px";
}

// Tamanho padrao (px) do escudo no titulo da escalacao - bate com o
// width/height de ".lineup-shield" no overlay.css. state.shieldScale (%)
// multiplica esse valor, por time - existe pra compensar escudos com
// detalhes (ex: a estrela do Atletico-MG) que fazem o brasao em si ficar
// pequeno dentro do quadrado da imagem: da pra aumentar so aquele escudo
// ali na aba Layout, sem mexer no arquivo da imagem.
const SHIELD_BASE_PX = 34;
// A barra branca do titulo (.lineup-title, ver overlay.css) agora tem
// altura FIXA (58px, padding vertical 8px cada lado) - ela nunca mais
// cresce, nem quando o escudo e aumentado. Esses dois valores precisam
// bater exatamente com o CSS. SHIELD_MAX_PX e o maior tamanho de escudo
// (em px) que cabe dentro dessa barra sem estica-la - e o teto real do
// recurso "Aumentar escudo" da aba Layout, seja qual for a % pedida.
const SHIELD_TITLE_BAR_HEIGHT_PX = 58;
const SHIELD_TITLE_PAD_V_PX = 8;
const SHIELD_MAX_PX = SHIELD_TITLE_BAR_HEIGHT_PX - SHIELD_TITLE_PAD_V_PX * 2;
function applyShieldScale(imgEl, scalePercent) {
  if (!imgEl) return;
  const scale = (scalePercent || 100) / 100;
  const size = Math.min(Math.round(SHIELD_BASE_PX * scale), SHIELD_MAX_PX);
  imgEl.style.width = size + "px";
  imgEl.style.height = size + "px";
}

// Cronometro: guardamos o ultimo state.timer recebido (via SSE) e
// redesenhamos o relogio sozinhos a cada ~250ms (ver setInterval no fim
// do arquivo) - assim ele conta segundo a segundo na tela sem depender de
// nenhum evento novo vindo do servidor (que so muda o estado "logico":
// play/pause/ajuste - ver server.js e computeTimerSeconds em shared.js).
let lastTimerState = null;
function renderTimer() {
  const timer = lastTimerState;
  const el = document.getElementById("timer");
  if (!timer || !el) return;
  const periodEl = document.getElementById("timerPeriod");
  const clockEl = document.getElementById("timerClock");
  const stopEl = document.getElementById("timerStoppage");
  const isHalftime = timer.period === "HT";
  const isPre = timer.period === "PRE";
  el.classList.toggle("timerBlock--halftime", isHalftime);
  el.classList.toggle("timerBlock--pre", isPre);
  periodEl.textContent = timerPeriodLabel(timer.period);
  if (isPre) {
    // Pre-jogo: contagem regressiva HH:MM:SS ate o horario do jogo (sem
    // acrescimo). Ver TIMER_SET_KICKOFF em server.js.
    clockEl.style.display = "";
    clockEl.textContent = formatCountdown(computePreSeconds(timer));
    stopEl.style.display = "none";
  } else if (isHalftime) {
    clockEl.style.display = "none";
    stopEl.style.display = "none";
  } else {
    clockEl.style.display = "";
    clockEl.textContent = formatTimerClock(computeTimerSeconds(timer));
    // stoppage agora e UM SO valor (nao mais por tempo) - vale pro
    // periodo atual seja ele qual for (ver server.js/TIMER_SET_STOPPAGE).
    const stoppage = timer.stoppage;
    if (stoppage) {
      stopEl.textContent = "+" + stoppage;
      stopEl.style.display = "";
    } else {
      stopEl.style.display = "none";
    }
  }
}

// A pilula do cronometro e estreita (so cabe "1º 00:00"); no pre-jogo o
// conteudo e maior ("PRÉ-JOGO 01:29:59"), entao alargamos a pilula so
// enquanto estiver nesse modo, mantendo o MESMO centro da posicao
// configurada na aba Layout. Roda depois do applyLayout (que reseta a
// largura pro valor configurado).
const TIMER_PRE_MIN_WIDTH_PX = 400;
function fitTimerForPre(layout) {
  const el = document.getElementById("timer");
  const cfg = layout && layout.timer;
  if (!el || !cfg || !lastTimerState || lastTimerState.period !== "PRE") return;
  const widthPx = (cfg.w / 100) * 1920;
  if (widthPx >= TIMER_PRE_MIN_WIDTH_PX) return;
  const centerPx = ((cfg.x + cfg.w / 2) / 100) * 1920;
  el.style.width = TIMER_PRE_MIN_WIDTH_PX + "px";
  el.style.left = centerPx - TIMER_PRE_MIN_WIDTH_PX / 2 + "px";
}

// ----------------------------------------------------------------- placar
const SB_W = 784;
let sbScore = { home: null, away: null };
let sbHold = false; // segura a troca do numero durante o comeco da animacao
let lastState = null;

function sbText(id, value, sizeBig, h, shrink) {
  const el = document.getElementById(id);
  const s = String(value);
  el.textContent = s;
  const size = sizeBig ? 78 : 66;
  const sy = h / (size * 0.64);
  const sx = (sizeBig ? 1.05 : 1) * (shrink && s.length > 1 ? 0.72 : 1);
  el.setAttribute("font-size", size);
  el.setAttribute("transform", "translate(" + el.getAttribute("x") + " " + el.getAttribute("y") + ") scale(" + sx + " " + sy + ") translate(" + (-el.getAttribute("x")) + " " + (-el.getAttribute("y")) + ")");
}
function abbrOf(t) {
  return (t.abbr || t.name || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
}
function isGalo(t) {
  const nb = (t.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return String(t.abbr || "").toUpperCase() === "CAM" || /\/CAM\.png/i.test(t.shieldUrl || "") ||
    ["GALO", "ATLETICO", "ATLETICOMG", "CLUBEATLETICOMINEIRO"].includes(nb);
}
// Escudo do Galo e desenhado maior: a estrela deixa o brasao "menor" dentro
// da imagem, entao a parte sem a estrela precisa ficar do tamanho dos outros.
function sbShield(id, t, side) {
  const el = document.getElementById(id);
  const url = t.shieldUrl || "";
  el.setAttribute("href", url);
  if (isGalo(t)) {
    el.setAttribute("width", 119.5); el.setAttribute("height", 119.5);
    el.setAttribute("x", side === "H" ? -7.8 : 672.3); el.setAttribute("y", 38.5);
  } else {
    el.setAttribute("width", 104); el.setAttribute("height", 108);
    el.setAttribute("x", side === "H" ? 0 : 680); el.setAttribute("y", 48);
  }
}
function renderScoreboard(state) {
  const sb = state.score || { home: 0, away: 0 };
  sbText("sbAbbrH", abbrOf(state.teams.home), false, 47);
  sbText("sbAbbrA", abbrOf(state.teams.away), false, 47);
  sbShield("sbShH", state.teams.home, "H");
  sbShield("sbShA", state.teams.away, "A");
  if (!sbHold) {
    sbText("sbScoreH", sb.home, true, 64, true);
    sbText("sbScoreA", sb.away, true, 64, true);
  }
  // escala pela largura do bloco (px no canvas 1920)
  const cfg = state.layout.scoreboard;
  if (cfg) document.getElementById("sbInner").style.transform = "scale(" + ((cfg.w / 100) * 1920 / SB_W) + ")";
}

// ------------------------------------------------------- animacoes de gol
const FX_TOTAL = 3.6;
let fxRunning = false;
let lastFxId = undefined; // undefined = ainda nao recebeu o 1o estado
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);

const SOUNDS = {
  galo: new Audio("assets/audio/gol-galo.mp3"),
  deles: new Audio("assets/audio/gol-deles.mp3"),
  rodada: new Audio("assets/audio/gol-rodada.mp3")
};
function playSound(kind) {
  const a = SOUNDS[kind];
  if (!a) return;
  try { a.currentTime = 0; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}
// Navegadores so liberam som depois de um clique na pagina
function updateSoundHint() {
  const locked = !(navigator.userActivation && navigator.userActivation.hasBeenActive);
  document.getElementById("soundHint").style.display = locked ? "block" : "none";
}
setInterval(updateSoundHint, 500);
updateSoundHint();
window.addEventListener("pointerdown", () => {
  Object.values(SOUNDS).forEach((a) => {
    a.muted = true;
    const p = a.play();
    if (p && p.then) p.then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
    else a.muted = false;
  });
  updateSoundHint();
});

function fxSetup(fx, state) {
  const box = document.getElementById("sbFx");
  const home = state.teams.home, away = state.teams.away;
  if (fx.kind === "galo") {
    const g = isGalo(home) ? home : away;
    box.innerHTML = '<div id="fxBg" style="inset:0;background:repeating-linear-gradient(115deg,#000 0 40px,#1d1d1d 40px 80px);border:4px solid #ffc40c"></div>' +
      '<div class="t" id="fxTx" style="color:#ffc40c;padding-left:60px">GOL DO GALO!</div>' +
      '<img id="fxA" class="sh" style="left:26px" src="' + g.shieldUrl + '"><img id="fxB" class="sh" style="right:26px" src="' + g.shieldUrl + '">';
  } else if (fx.kind === "deles") {
    const o = fx.side === "home" ? home : away;
    box.innerHTML = '<div id="fxBg" style="inset:0;background:#3a3a3a;border:4px solid #d6141c"></div>' +
      '<div class="t" id="fxTx" style="color:#fff">GOL DELES</div>' +
      '<img id="fxA" class="sh" style="left:40px" src="' + o.shieldUrl + '"><img id="fxB" class="sh" style="right:40px" src="' + o.shieldUrl + '">';
  } else {
    box.innerHTML = '<div id="fxBg" style="left:120px;width:520px;top:4px;height:92px;background:#fff;border-radius:46px;border:5px solid #ffc40c"></div>' +
      '<div id="fxTx" class="t" style="color:#d6141c;font-size:38px;padding-left:76px">GOL NA RODADA</div>' +
      '<img id="fxA" src="assets/ball.png" style="left:140px;top:13px;width:74px;height:74px">';
  }
}
function fxFrame(fx, t) {
  const box = document.getElementById("sbFx"), bar = document.getElementById("sbBar");
  const g = (id) => document.getElementById(id);
  const on = t > 0.3 && t < 3.3;
  box.style.display = on ? "block" : "none";
  bar.style.visibility = on && t > 0.7 && t < 2.9 ? "hidden" : "visible";
  const inn = easeOut((t - 0.3) / 0.4), out = easeOut((t - 2.9) / 0.4);
  const clip = 50 * (1 - inn) + 50 * out;
  box.style.clipPath = "inset(0 " + clip + "% 0 " + clip + "%)";
  const tx = g("fxTx"), A = g("fxA"), B = g("fxB");
  if (!tx) return;
  if (fx.kind === "rodada") {
    const r = easeOut((t - 0.4) / 0.8);
    A.style.transform = "translateX(" + (-200 * (1 - r)) + "px) rotate(" + (-540 * (1 - r)) + "deg) scale(" + (1 + 0.08 * Math.sin(t * 9)) + ")";
    tx.style.opacity = clamp01((t - 0.9) / 0.3);
  } else {
    const s = easeOut((t - 0.6) / 0.5);
    tx.style.transform = "scale(" + (2.2 - 1.2 * s + (fx.kind === "galo" && t > 1.1 ? 0.05 * Math.sin(t * 14) : 0)) + ")";
    tx.style.opacity = s;
    [A, B].forEach((e, n) => {
      e.style.transform = fx.kind === "galo"
        ? "rotate(" + ((n ? -1 : 1) * 360 * (1 - s)) + "deg) scale(" + (s * (1 + 0.1 * Math.sin(t * 10))) + ")"
        : "scale(" + s + ")";
    });
    if (fx.kind === "galo") g("fxBg").style.borderColor = Math.floor(t * 6) % 2 ? "#fff" : "#ffc40c";
  }
}
function playFx(fx, state) {
  if (fxRunning) return; // ja tem uma animacao rodando - ignora o clique duplo
  fxRunning = true;
  sbHold = fx.kind !== "rodada"; // placar novo so aparece depois que a faixa cobre
  fxSetup(fx, state);
  if (fx.sound !== false) playSound(fx.kind);
  const t0 = performance.now();
  function tick(now) {
    const t = (now - t0) / 1000;
    if (sbHold && t > 0.8) { sbHold = false; if (lastState) renderScoreboard(lastState); }
    if (t >= FX_TOTAL) {
      document.getElementById("sbFx").style.display = "none";
      document.getElementById("sbBar").style.visibility = "visible";
      sbHold = false; fxRunning = false;
      if (lastState) renderScoreboard(lastState);
      return;
    }
    fxFrame(fx, t);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
let lastStopId = undefined;
function handleStop(state) {
  const id = state.soundStop || null;
  if (lastStopId === undefined) { lastStopId = id; return; }
  if (id === lastStopId) return;
  lastStopId = id;
  Object.values(SOUNDS).forEach((a) => { try { a.pause(); a.currentTime = 0; } catch (e) {} });
}
function handleFx(state) {
  const fx = state.goalFx;
  const id = fx ? fx.id : null;
  if (lastFxId === undefined) { lastFxId = id; return; } // 1o estado: nao toca efeito antigo
  if (id === lastFxId) return;
  lastFxId = id;
  if (fx && Date.now() - fx.ts < 6000) playFx(fx, state);
}

function render(state) {
  lastState = state;
  handleStop(state);
  handleFx(state);
  renderScoreboard(state);
  document.getElementById("lineupHomeTitle").textContent = state.teams.home.name;
  document.getElementById("lineupAwayTitle").textContent = state.teams.away.name;

  document.getElementById("coachHomeText").textContent = "TÉC. " + (state.teams.home.coach || "").toUpperCase();
  document.getElementById("coachAwayText").textContent = "TÉC. " + (state.teams.away.coach || "").toUpperCase();

  setShieldImg(document.getElementById("lineupShieldHomeImg"), state.teams.home.shieldUrl);
  setShieldImg(document.getElementById("lineupShieldAwayImg"), state.teams.away.shieldUrl);
  applyShieldScale(document.getElementById("lineupShieldHomeImg"), state.shieldScale && state.shieldScale.home);
  applyShieldScale(document.getElementById("lineupShieldAwayImg"), state.shieldScale && state.shieldScale.away);

  renderLineup("lineupHomeList", state.teams.home);
  renderLineup("lineupAwayList", state.teams.away);

  renderBench("benchHomeList", state.teams.home);
  renderBench("benchAwayList", state.teams.away);

  lastTimerState = state.timer;
  renderTimer();

  applyLayout(state.layout);
  fitTimerForPre(state.layout);
  // Depois do applyLayout (que reseta banco/tecnico pro tamanho/posicao
  // configurados na aba Layout) - encolhe o banco pro conteudo real e sobe
  // o tecnico junto, ver comentario da funcao.
  adjustBenchCoachFit("Home", state.layout);
  adjustBenchCoachFit("Away", state.layout);
}

connectSocket((state) => {
  render(state);
});

// Ticking do cronometro independente do SSE (ver renderTimer acima) -
// 250ms e frequente o bastante pro segundo trocar na hora certa (visto
// pelo espectador) sem gastar CPU a toa.
setInterval(renderTimer, 250);
