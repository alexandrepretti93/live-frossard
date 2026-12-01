// Ids dos blocos que tem posicao configuravel via state.layout
const LAYOUT_IDS = ["lineupHome", "lineupAway", "benchHome", "benchAway", "coachHome", "coachAway", "timer"];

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

function render(state) {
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
