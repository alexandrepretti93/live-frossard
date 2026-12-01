// Utilitarios compartilhados entre overlay.js e control.js
//
// Tempo real via Server-Sent Events (EventSource) - o navegador reconecta
// sozinho se a conexao cair, sem precisarmos reimplementar isso.
// Acoes do painel vao por um POST simples para /api/action.

// Faixa de capitao: "C" num quadradinho dourado (mesmo raciocinio dos
// cartoes - nao usar emoji, ver comentario abaixo). E o selo preferencial:
// sempre o primeiro entre os icones do jogador (antes de cartao/gol).
function captainBadgeHtml(isCaptain) {
  return isCaptain ? '<span class="captain-badge">C</span>' : "";
}

// Pendurado (so GALO, ver checkbox "Pendurado" na aba Escalacoes): jogador
// com 2 amarelos acumulados - mais um e fica suspenso no proximo jogo.
// player.hanging = true e marcado pelo operador; o selo SO aparece enquanto
// o jogador esta na escalacao (titular, ou quando entra - o objeto dele
// inteiro, com hanging, e copiado pra la na substituicao; ver
// renderLineup). Dois desenhos, ambos SVG inline (nao emoji - mesmo
// motivo dos cartoes: sem depender de fonte colorida no OBS):
//  - "P": DOIS cartoes sem cor (branco/cinza, como os dois amarelos da
//    foto de referencia, mas sem o amarelo) com um P no da frente;
//  - "S" (suspenso): se o jogador pendurado LEVA amarelo (ou o 2o amarelo)
//    nesse jogo, vira TRES cartoes sem cor com um S em vermelho - o
//    cartao dado no jogo continua aparecendo normalmente depois dos selos.
//    Vermelho direto NAO troca pra S (so amarelo/2o amarelo).
function isSuspendedNext(hanging, card) {
  return !!hanging && (card === "yellow" || card === "yellow2");
}

var HANG_CARD_STROKE = 'stroke="#15171c" stroke-width="1"';
function hangCardRect(x, y, rot, fill) {
  return '<rect x="' + x + '" y="' + y + '" width="15" height="22" rx="2.6" fill="' + fill + '" ' + HANG_CARD_STROKE +
    ' transform="rotate(' + rot + ' ' + (x + 7.5) + ' ' + (y + 11) + ')"/>';
}
function hangLetter(cx, cy, rot, letter, fill) {
  return '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" font-family="Poppins, Arial, sans-serif" font-weight="900" font-size="17" fill="' + fill + '"' +
    ' transform="rotate(' + rot + ' ' + cx + ' ' + (cy - 5) + ')">' + letter + '</text>';
}

// opts.onlySuspended: usado na linha reduzida de quem SAIU (so o S importa
// la, o P nao - ele ja nao esta mais em campo).
function hangingBadgeHtml(hanging, card, onlySuspended) {
  if (!hanging) return "";
  if (isSuspendedNext(hanging, card)) {
    // Mesmo desenho do P (cartao da frente branco inclinado + cartao cinza
    // atras, a direita) com UM cartao a mais, a direita, e o S vermelho no
    // cartao da frente.
    return '<span class="hang-badge hang-s" title="Suspenso pro proximo jogo">' +
      '<svg viewBox="0 0 46 28" width="46" height="28" aria-hidden="true">' +
      hangCardRect(26, 4, 24, "#9a9ea6") +
      hangCardRect(16, 3.5, 14, "#bfc3ca") +
      hangCardRect(6, 3, -8, "#ffffff") +
      hangLetter(13.5, 20.2, -8, "S", "#e5342b") +
      '</svg></span>';
  }
  if (onlySuspended) return "";
  return '<span class="hang-badge hang-p" title="Pendurado">' +
    '<svg viewBox="0 0 36 28" width="36" height="28" aria-hidden="true">' +
    hangCardRect(16, 3.5, 14, "#bfc3ca") +
    hangCardRect(6, 3, -8, "#ffffff") +
    hangLetter(13.5, 20.2, -8, "P", "#15171c") +
    '</svg></span>';
}

// Lesao: circulo vermelho com uma cruz branca, desenhado 100% em CSS
// (::before/::after em shared.css/overlay.css) - nao e emoji nem imagem,
// pra nao depender de fonte colorida nem de asset extra. So aparece na
// linha reduzida de quem SAIU numa substituicao (ver renderLineup).
function injuryBadgeHtml(injured) {
  return injured ? '<span class="injury-badge"></span>' : "";
}

// Cartoes sao desenhados como quadradinhos coloridos via CSS, nao com
// emoji unicode: em algumas instalacoes do OBS (Chromium embutido sem
// fonte de emoji colorida) o emoji vira um glifo enorme e estoura o
// layout. Um <span> com background-color sempre renderiza igual.
function cardBadgeHtml(cardType) {
  if (cardType === "yellow") return '<span class="card-badge yellow"></span>';
  if (cardType === "red") return '<span class="card-badge red"></span>';
  if (cardType === "yellow2") return '<span class="card-badge yellow"></span><span class="card-badge red"></span>';
  return "";
}

// Bola de gol: imagem (nao emoji - mesmo motivo do cartao: fonte de
// emoji colorida pode nao existir dentro do OBS/CEF e virar um glifo
// enorme/quebrado). Com mais de 1 gol, mostra uma bola so + "xN" (em vez
// de enfileirar N bolas e estourar o layout).
var GOAL_BALL_IMG = '<img class="goal-badge" src="assets/goal-ball.png" alt="" />';
var OWNGOAL_BALL_IMG = '<img class="goal-badge" src="assets/owngoal-ball.png" alt="" />';

function goalBadgeHtml(goals) {
  if (!goals) return "";
  if (goals === 1) return GOAL_BALL_IMG;
  return GOAL_BALL_IMG + '<span class="goal-count">×' + goals + '</span>';
}

// Gol contra: bola vermelha (imagem separada), sempre depois dos gols a
// favor na ordem dos icones (cartao, gol a favor, gol contra).
function ownGoalBadgeHtml(ownGoals) {
  if (!ownGoals) return "";
  if (ownGoals === 1) return OWNGOAL_BALL_IMG;
  return OWNGOAL_BALL_IMG + '<span class="goal-count">×' + ownGoals + '</span>';
}

// ---------------------------------------------------------------------------
// Helpers de DOM usados pelo overlay.js pra desenhar uma escalacao. Ficam
// aqui (compartilhado) pra nao duplicar a logica de ordem dos icones/selos.
function renderLineup(listElId, team) {
  const el = document.getElementById(listElId);
  if (!el) return;
  el.innerHTML = "";
  team.lineup.forEach((p) => {
    const row = document.createElement("div");
    row.className = "lineup-row";

    const isCaptain = team.captainNumber !== null && team.captainNumber !== undefined && p.number === team.captainNumber;
    const mainIcons = hangingBadgeHtml(p.hanging, p.card) + captainBadgeHtml(isCaptain) + cardBadgeHtml(p.card) + goalBadgeHtml(p.goals) + ownGoalBadgeHtml(p.ownGoals);
    let html =
      '<div class="lineup-row-main">' +
      '<span class="lineup-num">' + p.number + '</span>' +
      (p.subInfo && p.subInfo.length ? '<span class="lineup-arrow-in">&#8593;</span>' : "") +
      '<span class="lineup-name">' + escapeHtml(p.name) + '</span>' +
      '<span class="lineup-card">' + mainIcons + '</span>' +
      '</div>';

    // Substituicao: fica marcada permanentemente na propria escalacao (em
    // vez de um aviso temporario), com o nome de quem saiu numa linha
    // menor logo abaixo - junto com os icones (cartao/gol) que esse
    // jogador tinha, na mesma escala reduzida. p.subInfo e uma LISTA: se
    // o jogador que esta em campo agora entrou no lugar de alguem que, por
    // sua vez, tinha entrado no lugar de outro antes, as duas saidas
    // aparecem aqui - lado a lado na mesma linha (quebrando pra uma
    // segunda linha sozinha se nao couber), nao uma sobrescrevendo a outra.
    // O ".lineup-row-sub" e sempre desenhado, mesmo sem nenhuma
    // substituicao ainda (entriesHtml vazio nesse caso) - o CSS reserva
    // a altura dele via min-height desde o inicio (ver overlay.css). Isso
    // garante que os 11 titulares ja ocupem o retangulo inteiro da
    // escalacao desde o começo, e que confirmar uma substituicao no meio
    // do jogo NAO redimensione/realinhe as outras linhas (o espaco ja
    // estava reservado).
    const entriesHtml = (p.subInfo && p.subInfo.length) ? p.subInfo.map((info) => {
      const subIcons = hangingBadgeHtml(info.outHanging, info.outCard, true) + cardBadgeHtml(info.outCard) + goalBadgeHtml(info.outGoals) + ownGoalBadgeHtml(info.outOwnGoals) + injuryBadgeHtml(info.outInjured);
      return '<span class="lineup-sub-entry">' +
        '<span class="lineup-arrow-out">&#8595;</span>' +
        '<span class="lineup-sub-name">' + escapeHtml(info.outName) + '</span>' +
        '<span class="lineup-sub-icons">' + subIcons + '</span>' +
        '</span>';
    }).join("") : "";
    html += '<div class="lineup-row-sub">' + entriesHtml + '</div>';

    row.innerHTML = html;
    el.appendChild(row);
  });
}

// Banco (reservas): so os nomes, sem numero, separados por um ponto
// centralizado (nao um "." normal - ver .bench-dot no overlay.css). A
// fonte some/aparece sozinha (bench-lvl-1/2/3) conforme quantos jogadores
// tem no banco, pra tentar caber todo mundo no retangulo (que tem altura
// fixa - ver default-state.js). team.bench e a mesma lista "ao vivo" que
// SUBSTITUTION ja mantem certa (ver server.js): quando alguem do banco
// entra em campo ele sai desse array; se a substituicao for desfeita, ele
// volta pro mesmo lugar - entao so precisamos desenhar o array, sem
// nenhuma logica extra aqui.
function renderBench(listElId, team) {
  const el = document.getElementById(listElId);
  if (!el) return;
  const bench = (team && team.bench) || [];
  el.classList.remove("bench-lvl-1", "bench-lvl-2", "bench-lvl-3", "bench-lvl-4");
  const lvl = bench.length > 10 ? "bench-lvl-4" : bench.length > 8 ? "bench-lvl-3" : bench.length > 6 ? "bench-lvl-2" : "bench-lvl-1";
  el.classList.add(lvl);
  el.innerHTML = "";
  bench.forEach((p, i) => {
    if (i > 0) {
      const dot = document.createElement("span");
      dot.className = "bench-dot";
      dot.textContent = "•"; // ponto centralizado (middle dot), nao "."
      el.appendChild(dot);
    }
    const name = document.createElement("span");
    name.className = "bench-name";
    name.textContent = p.name;
    el.appendChild(name);
  });
}

// ---------------------------------------------------------------------------
// Cronometro: o servidor (server.js) so guarda o "estado logico" (rodando
// ou nao, desde quando, quanto ja tinha acumulado antes) - o relogio em si
// (contar segundo a segundo na tela) e calculado aqui, no cliente, e cada
// pagina (overlay.js/control.js) chama isso dentro do seu proprio
// setInterval pra atualizar o texto a cada ~250ms sem depender de nenhum
// evento novo vindo do servidor.
function computeTimerSeconds(timer) {
  if (!timer) return 0;
  let secs = timer.baseSeconds || 0;
  if (timer.running && timer.startedAt) secs += (Date.now() - timer.startedAt) / 1000;
  return Math.max(0, Math.floor(secs));
}

function formatTimerClock(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

// Pre-jogo: segundos que faltam ate timer.kickoffAt (epoch ms absoluto, ver
// TIMER_SET_KICKOFF em server.js). null = horario ainda nao definido.
// Arredonda pra cima pra chegar em 00:00:00 exatamente na hora do jogo.
function computePreSeconds(timer) {
  if (!timer || !timer.kickoffAt) return null;
  return Math.max(0, Math.ceil((timer.kickoffAt - Date.now()) / 1000));
}

// HH:MM:SS (ex: 01:29:59) - sempre com horas, pra "01:30" nao ser confundido
// com 1min30s.
function formatCountdown(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return "--:--:--";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

// HH:MM do kickoff no horario de Brasilia (pra mostrar/preencher no painel).
function formatKickoffBRT(kickoffAt) {
  if (!kickoffAt) return "";
  const d = new Date(kickoffAt - 3 * 3600 * 1000);
  return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
}

function timerPeriodLabel(period) {
  if (period === "PRE") return "PRÉ-JOGO";
  if (period === "2T") return "2º";
  if (period === "HT") return "INTERVALO";
  return "1º";
}

function setShieldImg(imgEl, url) {
  if (!imgEl) return;
  if (url) {
    imgEl.src = url;
    imgEl.style.display = "";
  } else {
    imgEl.removeAttribute("src");
    imgEl.style.display = "none";
  }
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}
