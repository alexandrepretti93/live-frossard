// Substitui o server.js: o estado fica no localStorage e as abas se avisam pelo evento "storage".
// Gerado a partir de server.js e default-state.js.
window.connectSocket = (function () {
// Estado padrao da transmissao. Isso e clonado toda vez que o servidor
// inicia sem um state.json salvo (primeira execucao), ou quando alguem
// aperta "Resetar partida" no painel.
//
// Versao "lite": sem placar, cronometro, curtidas/inscritos, logo ou
// sigla - so escalacoes (com nome/escudo/tecnico) + cartao/gol/gol
// contra/substituicao + eventos. Se um dia quiser essas outras coisas de
// volta, e so pedir - o modelo de dados foi simplificado de proposito
// pra essa versao.

function samplePlayer(number, name) {
  // subInfo: preenchido quando esse jogador ENTROU no lugar de outro
  // (substituicao). Fica guardado no proprio jogador (nao so no log de
  // eventos) pra escalacao mostrar isso permanentemente, nao so por uns
  // segundos num "ticker".
  return { number, name, card: null, goals: 0, ownGoals: 0, subbedOut: false, subInfo: null };
}

// Sobe esse numero toda vez que os valores de layout.lineupHome/Away ou
// benchHome/Away (x/y/w/h) forem recalibrados aqui (ex: pra corrigir corte
// de texto). server.js usa isso pra saber que um state.json salvo antes
// dessa calibragem esta desatualizado NESSES blocos especificos, e
// reaplica o valor novo automaticamente ao carregar - sem isso, quem ja
// tem uma partida salva (state.json) nunca recebe as correcoes de layout
// feitas depois, mesmo baixando uma versao nova do programa (json salvo
// sempre "vence" o default, exceto por essa migracao pontual). Blocos que
// a pessoa reposicionou manualmente pela aba Layout tambem sao afetados -
// e o preco de garantir que os consertos cheguem em quem so troca os
// arquivos e reabre.
const LAYOUT_VERSION = 7;

const defaultState = {
  layoutVersion: LAYOUT_VERSION,
  teams: {
    home: {
      name: "INTER",
      abbr: "INT",
      shieldUrl: "",
      coach: "Paulo Pezzolano",
      captainNumber: null,
      lineup: [
        samplePlayer(23, "M.Cunha"),
        samplePlayer(15, "Bruno Gomes"),
        samplePlayer(3, "Maripán"),
        samplePlayer(25, "Mercado"),
        samplePlayer(28, "Vitinho"),
        samplePlayer(8, "Bruno Henrique"),
        samplePlayer(5, "Villagra"),
        samplePlayer(35, "Aguirre"),
        samplePlayer(7, "Carbonero"),
        samplePlayer(26, "Bernabei"),
        samplePlayer(10, "Alan Patrick")
      ],
      bench: [
        samplePlayer(1, "Rochet"),
        samplePlayer(2, "Igor Torres"),
        samplePlayer(14, "Clayton"),
        samplePlayer(29, "Ricardo Mathias"),
        samplePlayer(30, "Gabriel"),
        samplePlayer(6, "Rogel"),
        samplePlayer(16, "Thiago Maia")
      ]
    },
    away: {
      name: "GALO",
      abbr: "CAM",
      shieldUrl: "",
      coach: "Eduardo Domínguez",
      captainNumber: null,
      lineup: [
        samplePlayer(22, "Everson"),
        samplePlayer(2, "Natanael"),
        samplePlayer(4, "Ruan"),
        samplePlayer(40, "Vitão"),
        samplePlayer(6, "Lodi"),
        samplePlayer(25, "Pérez"),
        samplePlayer(39, "Cissé"),
        samplePlayer(36, "Pascini"),
        samplePlayer(11, "Bernard"),
        samplePlayer(27, "Minda"),
        samplePlayer(18, "Borbas")
      ],
      bench: [
        samplePlayer(24, "Everton Ribeiro"),
        samplePlayer(9, "Deyverson"),
        samplePlayer(28, "Cuello"),
        samplePlayer(17, "Alan Franco"),
        samplePlayer(20, "Fausto Vera"),
        samplePlayer(1, "Rafael"),
        samplePlayer(13, "Guilherme Arana")
      ]
    }
  },
  events: [],
  // Posicao/tamanho (em % do canvas 1920x1080) de cada bloco dinamico.
  // Mesma posicao de quando o overlay tinha cronometro/placar/etc - so
  // ficaram os blocos que sobraram (escalacoes + tecnicos).
  layout: {
    // lineupHome/Away ficaram um pouco mais baixos (79.7 -> 72.0) pra abrir
    // espaco pro bloco novo "banco" (reservas) entre a escalacao e a barra
    // do tecnico - sem esse espaco vago, os titulares seguem no mesmo
    // lugar/tamanho de sempre (so ganharam ~8% a menos de altura, quase
    // imperceptivel com so 11 linhas).
    // lineupHome/Away cresceram de novo (73.3 -> 74.6) tirando altura do
    // bloco do tecnico (coachHome/Away, 5 -> 3.7%) - o texto do tecnico e
    // sempre 1 linha soh e sobrava bastante respiro vertical ali (~27px
    // dos 54px da barra nao eram usados por texto nenhum), entao doamos
    // parte pra escalacao, que e quem realmente precisava. Isso corrige
    // (de vez, com uma folga de verdade - nao so raspando) o corte do
    // ultimo titular numa substituicao quando o banco tem muita gente.
    // lineupHome/Away subiram bastante (12.6/12.7 -> 2.4/2.5), quase na
    // mesma altura do cronometro - fechando o vao vazio que sobrava acima
    // da escalacao (a pedido, com print mostrando o espaco perdido dos
    // dois lados do cronometro). coachHome/Away (posicao E tamanho) NAO
    // mudaram.
    //
    // A altura (h) do lineup foi ajustada de novo desde entao (chegou a
    // 82.6%, depois 76.0%, agora 76.9%) - na 1a tentativa de "subir a
    // escalacao" demos TODO o espaco ganho em cima pra ela, e sobrou
    // espaco demais (o texto do ultimo titular ficava com uma folga
    // enorme antes da linha dourada - ver print "Cassierra"). ~77% e bem
    // perto do valor que ja tinha sido calibrado com cuidado antes
    // (74.6%, testado a fundo contra o pior caso - 11 titulares
    // substituidos de uma vez) soh que comecando mais em cima, entao
    // mantem a mesma folga real por linha sem desperdicar altura.
    lineupHome: { x: 0, y: 2.4, w: 22.4, h: 76.9, visible: true },
    lineupAway: { x: 76.5, y: 2.5, w: 22.4, h: 76.9, visible: true },
    // benchHome/Away NAO se sobrepoe ao lineup acima (encosta exato, sem os
    // -0.2% de sobreposicao usados nas outras juncoes da pilha) - aqui a
    // sobreposicao escondia de proposito a linha dourada nova (o fundo do
    // banco, desenhado por cima, cobria o border-bottom do lineup).
    //
    // Altura calibrada com cuidado (chegou a 15.2/15.4%, depois 13.4/13.6,
    // agora 14.3/14.5) - a rodada anterior tinha dado espaco demais pro
    // banco (sobrava muito ar em volta do texto, mesmo centralizado) bem
    // na mesma hora em que o overlay.css passou a usar uma fonte SO (nao
    // encolhe mais por quantidade de reservas - a pedido) com o texto
    // alinhado no TOPO do retangulo (nao mais centralizado) em vez de
    // encolher a fonte pra caber. 14.3/14.5% foi testado contra os 20
    // times salvos em squads.json (bancos de 12, o caso mais cheio) - da
    // folga positiva em TODOS, inclusive os times com os nomes mais
    // compridos (ex: "José Luis Rodríguez"). Se um dia squads.json ganhar
    // nomes ainda mais compridos que isso, o unico jeito de nunca cortar
    // (dado que a fonte nao encolhe mais) e aumentar essa altura de novo -
    // ver teste em /tmp (bench_clip_check.js, nao fica no pacote final).
    benchHome: { x: 0, y: 79.3, w: 22.4, h: 14.3, visible: true },
    benchAway: { x: 76.5, y: 79.4, w: 22.4, h: 14.5, visible: true },
    coachHome: { x: 0, y: 93.4, w: 22.4, h: 3.7, visible: true },
    coachAway: { x: 76.5, y: 93.7, w: 22.4, h: 3.7, visible: true },
    // Cronometro (novo) - posicao inicial so uma estimativa (centro-topo,
    // por cima de onde costuma ficar o placar no fundo estatico) - ajuste
    // fino e pela aba Layout mesmo, arrastando ate bater com a arte de
    // voces.
    timer: { x: 44, y: 2.2, w: 12, h: 4.6, visible: true },
    // Placar (novo): fica logo abaixo do cronometro. A arte interna tem
    // proporcao fixa (784x130) e escala pela LARGURA (w); h so serve pra
    // caixinha na aba Layout.
    scoreboard: { x: 29.4, y: 4.3, w: 41.2, h: 12, visible: true }
  },
  // Placar da partida (mudado pelos botoes de gol ou na mao, no painel)
  score: { home: 0, away: 0 },
  // Ultimo efeito de gol pedido pelo painel - o overlay toca a animacao
  // quando o id muda. {id, ts, kind: "galo"|"deles"|"rodada", side}
  goalFx: null,
  // Som ligado/desligado em cada botao de gol (padrao: ligado)
  fxSound: { home: true, away: true, rodada: true },
  // Sobe quando o painel aperta "Parar som" - o overlay pausa os audios
  soundStop: null,
  // Cronometro da partida - contagem feita no CLIENTE (overlay.js/
  // control.js, ver computeTimerSeconds em shared.js) a partir de
  // baseSeconds + startedAt, pra atualizar a cada segundo sem precisar
  // o servidor empurrar estado toda hora. O servidor so guarda o "estado
  // logico" (rodando ou nao, desde quando, quanto tinha acumulado).
  timer: {
    period: "PRE", // "PRE" (pre-jogo, contagem regressiva) | "1T" | "2T" | "HT" (intervalo)
    running: false,
    baseSeconds: 0, // segundos acumulados ate a ultima pausa/ajuste manual
    startedAt: null, // epoch ms de quando foi dado play (null = pausado)
    // Acrescimo (minutos) - UM SO valor, nao mais por tempo: vale pro
    // periodo atual, seja 1oT ou 2oT (a pedido - "nao precisam ser por
    // tempo, se definir la ele adiciona independente"). null/undefined =
    // nao preenchido ainda, e nesse caso NAO aparece "+X" nenhum no
    // overlay. So e limpo por "Limpar" (painel) ou junto com "Zerar"
    // (TIMER_RESET, que zera o relogio E o acrescimo juntos).
    stoppage: null,
    // Pre-jogo: horario de inicio do jogo (epoch ms, absoluto) - o overlay
    // mostra a contagem regressiva ate esse instante (ver
    // computePreSeconds em shared.js). null = ainda nao definido.
    kickoffAt: null
  },
  // Escala do escudo dentro do titulo da escalacao, em % (100 = tamanho
  // padrao). Existe pra compensar escudos com detalhes que "roubam"
  // espaco do brasao dentro do recorte quadrado da imagem (ex: a estrela
  // do Atletico-MG deixa o brasao em si menor dentro do quadrado) - ajustavel
  // na aba Layout, por time.
  shieldScale: { home: 100, away: 100 }
};



const seedSquads = {
  "CAM": {
    "code": "CAM",
    "name": "GALO",
    "label": "GALO",
    "coach": "Eduardo Domínguez",
    "shieldUrl": "assets/shields/CAM.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 22,
        "name": "Everson"
      },
      {
        "number": 21,
        "name": "Franco"
      },
      {
        "number": 4,
        "name": "Ruan"
      },
      {
        "number": 14,
        "name": "V. Hugo"
      },
      {
        "number": 6,
        "name": "Lodi"
      },
      {
        "number": 15,
        "name": "Castaño"
      },
      {
        "number": 8,
        "name": "Maycon"
      },
      {
        "number": 7,
        "name": "Fred"
      },
      {
        "number": 11,
        "name": "Bernard"
      },
      {
        "number": 28,
        "name": "Cuello"
      },
      {
        "number": 9,
        "name": "Cassierra"
      }
    ],
    "bench": [
      {
        "number": 1,
        "name": "G.Delfim"
      },
      {
        "number": 2,
        "name": "Natanael"
      },
      {
        "number": 23,
        "name": "Preciado"
      },
      {
        "number": 40,
        "name": "Vitão"
      },
      {
        "number": 36,
        "name": "Pascini"
      },
      {
        "number": 25,
        "name": "T.Perez"
      },
      {
        "number": 5,
        "name": "Alexsander"
      },
      {
        "number": 39,
        "name": "Cissé"
      },
      {
        "number": 27,
        "name": "A.Minda"
      },
      {
        "number": 19,
        "name": "Reinier"
      },
      {
        "number": 92,
        "name": "Dudu"
      },
      {
        "number": 18,
        "name": "Borbas"
      }
    ],
    "notInSquad": []
  },
  "FLA": {
    "code": "FLA",
    "name": "FLAMENGO",
    "label": "FLAMENGO",
    "coach": "Leonardo Jardim",
    "shieldUrl": "assets/shields/FLA.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Rossi"
      },
      {
        "number": 2,
        "name": "Varela"
      },
      {
        "number": 13,
        "name": "Danilo"
      },
      {
        "number": 3,
        "name": "Léo Ortiz"
      },
      {
        "number": 6,
        "name": "Ayrton Lucas"
      },
      {
        "number": 20,
        "name": "Paquetá"
      },
      {
        "number": 5,
        "name": "Pulgar"
      },
      {
        "number": 15,
        "name": "Carrascal"
      },
      {
        "number": 10,
        "name": "De Arrascaeta"
      },
      {
        "number": 16,
        "name": "Samuel Lino"
      },
      {
        "number": 9,
        "name": "Pedro"
      }
    ],
    "bench": [
      {
        "number": 49,
        "name": "Dyogo Alves"
      },
      {
        "number": 42,
        "name": "Andrew"
      },
      {
        "number": 61,
        "name": "João Souza"
      },
      {
        "number": 77,
        "name": "Johnny Góes"
      },
      {
        "number": 22,
        "name": "Emerson Royal"
      },
      {
        "number": 21,
        "name": "Jorginho"
      },
      {
        "number": 52,
        "name": "Evertton Araújo"
      },
      {
        "number": 8,
        "name": "Saúl Ñíguez"
      },
      {
        "number": 99,
        "name": "Lorran"
      },
      {
        "number": 19,
        "name": "Gonzalo Plata"
      },
      {
        "number": 7,
        "name": "Luiz Araújo"
      },
      {
        "number": 27,
        "name": "Bruno Henrique"
      }
    ],
    "notInSquad": []
  },
  "PAL": {
    "code": "PAL",
    "name": "PALMEIRAS",
    "label": "PALMEIRAS",
    "coach": "Abel Ferreira",
    "shieldUrl": "assets/shields/PAL.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Carlos Mig."
      },
      {
        "number": 4,
        "name": "Giay"
      },
      {
        "number": 15,
        "name": "Gomez"
      },
      {
        "number": 2,
        "name": "Barboza"
      },
      {
        "number": 40,
        "name": "Allan"
      },
      {
        "number": 17,
        "name": "Marlon Fre."
      },
      {
        "number": 8,
        "name": "Pereira"
      },
      {
        "number": 56,
        "name": "Arthur Gab."
      },
      {
        "number": 18,
        "name": "Mauricio"
      },
      {
        "number": 42,
        "name": "López"
      },
      {
        "number": 9,
        "name": "Vitor Roque"
      }
    ],
    "bench": [
      {
        "number": 14,
        "name": "Marcelo Lomba"
      },
      {
        "number": 26,
        "name": "Murilo"
      },
      {
        "number": 3,
        "name": "Bruno Fuchs"
      },
      {
        "number": 12,
        "name": "Khellven"
      },
      {
        "number": 50,
        "name": "Luis Pacheco"
      },
      {
        "number": 32,
        "name": "Emiliano Martínez"
      },
      {
        "number": 30,
        "name": "Lucas Evangelista"
      },
      {
        "number": 45,
        "name": "Erick Belé"
      },
      {
        "number": 7,
        "name": "Felipe Anderson"
      },
      {
        "number": 37,
        "name": "Riquelme Fillipi"
      },
      {
        "number": 11,
        "name": "Jhon Arias"
      },
      {
        "number": 39,
        "name": "Heittor"
      }
    ],
    "notInSquad": []
  },
  "CEC": {
    "code": "CEC",
    "name": "CRUZEIRO",
    "label": "CRUZEIRO",
    "coach": "Artur Jorge",
    "shieldUrl": "assets/shields/CEC.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 81,
        "name": "Otávio Costa"
      },
      {
        "number": 23,
        "name": "Fagner"
      },
      {
        "number": 34,
        "name": "Jonathan J."
      },
      {
        "number": 15,
        "name": "Fabrício B."
      },
      {
        "number": 25,
        "name": "Villalba"
      },
      {
        "number": 8,
        "name": "Gerson"
      },
      {
        "number": 29,
        "name": "Romero"
      },
      {
        "number": 99,
        "name": "Arroyo"
      },
      {
        "number": 10,
        "name": "Pereira"
      },
      {
        "number": 20,
        "name": "Wesley"
      },
      {
        "number": 19,
        "name": "Kaio Jorge"
      }
    ],
    "bench": [
      {
        "number": 1,
        "name": "Cássio"
      },
      {
        "number": 43,
        "name": "João Marcelo"
      },
      {
        "number": 27,
        "name": "Gabriel Rojas"
      },
      {
        "number": 12,
        "name": "William"
      },
      {
        "number": 16,
        "name": "Lucas Silva"
      },
      {
        "number": 5,
        "name": "Zé Lucas"
      },
      {
        "number": 7,
        "name": "Matheus Henrique"
      },
      {
        "number": 70,
        "name": "Kaique Kenji"
      },
      {
        "number": 9,
        "name": "Bruno Rodrigues"
      },
      {
        "number": 67,
        "name": "João Costa"
      },
      {
        "number": 22,
        "name": "Néiser Villarreal"
      },
      {
        "number": 97,
        "name": "Luciano Rodríguez"
      }
    ],
    "notInSquad": []
  },
  "COR": {
    "code": "COR",
    "name": "CORINTHIANS",
    "label": "CORINTHIANS",
    "coach": "Fernando Diniz",
    "shieldUrl": "assets/shields/COR.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 51,
        "name": "Kauê"
      },
      {
        "number": 20,
        "name": "Milans"
      },
      {
        "number": 13,
        "name": "Gustavo He."
      },
      {
        "number": 3,
        "name": "Gabriel Pa."
      },
      {
        "number": 26,
        "name": "Angileri"
      },
      {
        "number": 29,
        "name": "Allan"
      },
      {
        "number": 14,
        "name": "Raniele"
      },
      {
        "number": 37,
        "name": "Kaio Cesar"
      },
      {
        "number": 7,
        "name": "Bidon"
      },
      {
        "number": 19,
        "name": "Carrilo"
      },
      {
        "number": 18,
        "name": "Pedro Raul"
      }
    ],
    "bench": [
      {
        "number": 40,
        "name": "Felipe Longo"
      },
      {
        "number": 4,
        "name": "João Pedro Tchoca"
      },
      {
        "number": 55,
        "name": "Iago Machado"
      },
      {
        "number": 46,
        "name": "Hugo"
      },
      {
        "number": 35,
        "name": "Charles"
      },
      {
        "number": 54,
        "name": "Bahia"
      },
      {
        "number": 23,
        "name": "Matheus Pereira"
      },
      {
        "number": 80,
        "name": "Alex Santana"
      },
      {
        "number": 77,
        "name": "Jesse Lingard"
      },
      {
        "number": 61,
        "name": "Dieguinho"
      },
      {
        "number": 56,
        "name": "Gui Negão"
      },
      {
        "number": 10,
        "name": "Memphis Depay"
      }
    ],
    "notInSquad": []
  },
  "CFC": {
    "code": "CFC",
    "name": "CORITIBA",
    "label": "CORITIBA",
    "coach": "Fernando Seabra",
    "shieldUrl": "assets/shields/CFC.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Pedro Mori."
      },
      {
        "number": 44,
        "name": "JP Chermont"
      },
      {
        "number": 23,
        "name": "Cóser"
      },
      {
        "number": 55,
        "name": "Jacy"
      },
      {
        "number": 26,
        "name": "Bruno Melo"
      },
      {
        "number": 19,
        "name": "Gómez"
      },
      {
        "number": 21,
        "name": "Thiago San."
      },
      {
        "number": 7,
        "name": "Lavega"
      },
      {
        "number": 10,
        "name": "Josué"
      },
      {
        "number": 77,
        "name": "Lopes"
      },
      {
        "number": 32,
        "name": "Pedro Rocha"
      }
    ],
    "bench": [
      {
        "number": 13,
        "name": "Keiller"
      },
      {
        "number": 3,
        "name": "Maicon"
      },
      {
        "number": 4,
        "name": "Rodrigo Moledo"
      },
      {
        "number": 6,
        "name": "Felipe Jonatan"
      },
      {
        "number": 16,
        "name": "João Almeida"
      },
      {
        "number": 86,
        "name": "Lucas Taverna"
      },
      {
        "number": 50,
        "name": "Tissi"
      },
      {
        "number": 88,
        "name": "Fernando Sobral"
      },
      {
        "number": 28,
        "name": "Fabinho"
      },
      {
        "number": 99,
        "name": "Rodrigo Rodrigues"
      },
      {
        "number": 78,
        "name": "Renato Marques"
      },
      {
        "number": 18,
        "name": "Paulo Roberto"
      }
    ],
    "notInSquad": []
  },
  "BOT": {
    "code": "BOT",
    "name": "BOTAFOGO",
    "label": "BOTAFOGO",
    "coach": "Rodrigo Bellão",
    "shieldUrl": "assets/shields/BOT.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 12,
        "name": "Batista"
      },
      {
        "number": 2,
        "name": "Vitinho"
      },
      {
        "number": 34,
        "name": "Gabriel Ju."
      },
      {
        "number": 5,
        "name": "Ferraresi"
      },
      {
        "number": 13,
        "name": "Telles"
      },
      {
        "number": 25,
        "name": "Allan"
      },
      {
        "number": 6,
        "name": "Medina"
      },
      {
        "number": 88,
        "name": "Edenilson"
      },
      {
        "number": 10,
        "name": "Montoro"
      },
      {
        "number": 59,
        "name": "Kauan Toledo"
      },
      {
        "number": 9,
        "name": "Danilo"
      }
    ],
    "bench": [
      {
        "number": 62,
        "name": "Cléber Lucas"
      },
      {
        "number": 32,
        "name": "Rhyan"
      },
      {
        "number": 21,
        "name": "Marçal"
      },
      {
        "number": 4,
        "name": "Mateo Ponte"
      },
      {
        "number": 42,
        "name": "Kadu Santos"
      },
      {
        "number": 91,
        "name": "Domingos Andrade"
      },
      {
        "number": 75,
        "name": "Huguinho"
      },
      {
        "number": 23,
        "name": "Santiago Rodríguez"
      },
      {
        "number": 11,
        "name": "Matheus Martins"
      },
      {
        "number": 77,
        "name": "Lucas Villalba"
      },
      {
        "number": 7,
        "name": "Júnior Santos"
      },
      {
        "number": 37,
        "name": "Kadir Barría"
      }
    ],
    "notInSquad": []
  },
  "CAP": {
    "code": "CAP",
    "name": "ATHLETICO",
    "label": "ATHLETICO",
    "coach": "Odair Hellmann",
    "shieldUrl": "assets/shields/CAP.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 23,
        "name": "Santos"
      },
      {
        "number": 25,
        "name": "Dantas"
      },
      {
        "number": 4,
        "name": "Dias"
      },
      {
        "number": 33,
        "name": "Aguirre"
      },
      {
        "number": 29,
        "name": "Benavidez"
      },
      {
        "number": 14,
        "name": "Luiz Gustavo"
      },
      {
        "number": 16,
        "name": "Jádson"
      },
      {
        "number": 7,
        "name": "Mendoza"
      },
      {
        "number": 21,
        "name": "Leozinho"
      },
      {
        "number": 8,
        "name": "João Cruz"
      },
      {
        "number": 9,
        "name": "Viveros"
      }
    ],
    "bench": [
      {
        "number": 1,
        "name": "Mycael"
      },
      {
        "number": 3,
        "name": "Léo"
      },
      {
        "number": 22,
        "name": "Carlos Terán"
      },
      {
        "number": 2,
        "name": "Gilberto Junior"
      },
      {
        "number": 5,
        "name": "Felipinho"
      },
      {
        "number": 27,
        "name": "Juan Portilla"
      },
      {
        "number": 47,
        "name": "Chiqueti"
      },
      {
        "number": 10,
        "name": "Bruno Zapelli"
      },
      {
        "number": 53,
        "name": "Dudu"
      },
      {
        "number": 18,
        "name": "Kerwin Vargas"
      },
      {
        "number": 19,
        "name": "Jorge Rivaldo"
      },
      {
        "number": 70,
        "name": "Renan Peixoto"
      }
    ],
    "notInSquad": []
  },
  "RBB": {
    "code": "RBB",
    "name": "BRAGANTINO",
    "label": "BRAGANTINO",
    "coach": "Vagner Mancini",
    "shieldUrl": "assets/shields/RBB.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 18,
        "name": "Volpi"
      },
      {
        "number": 23,
        "name": "Sant'Anna"
      },
      {
        "number": 14,
        "name": "Pedro Henr."
      },
      {
        "number": 16,
        "name": "Marques"
      },
      {
        "number": 29,
        "name": "Capixaba"
      },
      {
        "number": 7,
        "name": "Eric Ramires"
      },
      {
        "number": 20,
        "name": "Rodriguinho"
      },
      {
        "number": 32,
        "name": "Herrera"
      },
      {
        "number": 21,
        "name": "Lucas Barb."
      },
      {
        "number": 17,
        "name": "Vinicinho"
      },
      {
        "number": 9,
        "name": "Pitta"
      }
    ],
    "bench": [
      {
        "number": 1,
        "name": "Cleiton"
      },
      {
        "number": 4,
        "name": "Alix"
      },
      {
        "number": 2,
        "name": "Guzmán Rodríguez"
      },
      {
        "number": 34,
        "name": "José Andrés Hurtado"
      },
      {
        "number": 6,
        "name": "Gabriel"
      },
      {
        "number": 5,
        "name": "Fabinho"
      },
      {
        "number": 35,
        "name": "Matheus Fernandes"
      },
      {
        "number": 15,
        "name": "Ignacio Sosa"
      },
      {
        "number": 22,
        "name": "Gustavo Neves"
      },
      {
        "number": 41,
        "name": "Yuri Alves"
      },
      {
        "number": 30,
        "name": "Henry Mosquera"
      },
      {
        "number": 8,
        "name": "Eduardo Sasha"
      }
    ],
    "notInSquad": []
  },
  "GRE": {
    "code": "GRE",
    "name": "GRÊMIO",
    "label": "GRÊMIO",
    "coach": "Luís Castro",
    "shieldUrl": "assets/shields/GRE.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Weverton"
      },
      {
        "number": 27,
        "name": "Diego Caito"
      },
      {
        "number": 82,
        "name": "Wallace"
      },
      {
        "number": 3,
        "name": "Wagner Leo."
      },
      {
        "number": 23,
        "name": "Marlon"
      },
      {
        "number": 8,
        "name": "Noriega"
      },
      {
        "number": 21,
        "name": "Teté"
      },
      {
        "number": 20,
        "name": "Villasanti"
      },
      {
        "number": 10,
        "name": "Krovinovic"
      },
      {
        "number": 9,
        "name": "Amuzu"
      },
      {
        "number": 22,
        "name": "Braithwaite"
      }
    ],
    "bench": [
      {
        "number": 12,
        "name": "Gabriel Grando"
      },
      {
        "number": 43,
        "name": "Luis Eduardo"
      },
      {
        "number": 2,
        "name": "Fabián Balbuena"
      },
      {
        "number": 54,
        "name": "Pedro Gabriel"
      },
      {
        "number": 14,
        "name": "Marcos Rocha"
      },
      {
        "number": 15,
        "name": "Danilo Barbosa"
      },
      {
        "number": 37,
        "name": "Gabriel Mec"
      },
      {
        "number": 77,
        "name": "Jovane Cabral"
      },
      {
        "number": 99,
        "name": "José Enamorado"
      },
      {
        "number": 7,
        "name": "Cristian Pavón"
      },
      {
        "number": 30,
        "name": "Matheus Nascimento"
      },
      {
        "number": 95,
        "name": "Carlos Vinícius"
      }
    ],
    "notInSquad": []
  },
  "SAN": {
    "code": "SAN",
    "name": "SANTOS",
    "label": "SANTOS",
    "coach": "Cuca",
    "shieldUrl": "assets/shields/SAN.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 77,
        "name": "Brazão"
      },
      {
        "number": 18,
        "name": "Igor Vinic."
      },
      {
        "number": 15,
        "name": "Arão"
      },
      {
        "number": 14,
        "name": "Luan Peres"
      },
      {
        "number": 31,
        "name": "Escobar"
      },
      {
        "number": 5,
        "name": "João Schmidt"
      },
      {
        "number": 48,
        "name": "Gustavinho"
      },
      {
        "number": 11,
        "name": "Rony"
      },
      {
        "number": 10,
        "name": "Neymar"
      },
      {
        "number": 22,
        "name": "Barreal"
      },
      {
        "number": 9,
        "name": "Gabriel Ba."
      }
    ],
    "bench": [
      {
        "number": 34,
        "name": "João Paulo"
      },
      {
        "number": 42,
        "name": "João Alencar"
      },
      {
        "number": 26,
        "name": "João Ananias"
      },
      {
        "number": 27,
        "name": "Davizinho"
      },
      {
        "number": 81,
        "name": "Samuel Pierri"
      },
      {
        "number": 28,
        "name": "Christian Oliva"
      },
      {
        "number": 8,
        "name": "Gabriel Bontempo"
      },
      {
        "number": 16,
        "name": "Thaciano"
      },
      {
        "number": 30,
        "name": "Miguelito"
      },
      {
        "number": 21,
        "name": "Moisés"
      },
      {
        "number": 17,
        "name": "Gustavo Caballero"
      },
      {
        "number": 32,
        "name": "Benjamín Rollheiser"
      }
    ],
    "notInSquad": []
  },
  "MIR": {
    "code": "MIR",
    "name": "MIRASSOL",
    "label": "MIRASSOL",
    "coach": "Rafael Guanaes",
    "shieldUrl": "assets/shields/MIR.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 22,
        "name": "Walter"
      },
      {
        "number": 44,
        "name": "Gabriel"
      },
      {
        "number": 3,
        "name": "Machado"
      },
      {
        "number": 24,
        "name": "João Victor"
      },
      {
        "number": 32,
        "name": "Cazonatti"
      },
      {
        "number": 55,
        "name": "Igor Formiga"
      },
      {
        "number": 25,
        "name": "Neto Moura"
      },
      {
        "number": 6,
        "name": "Reinaldo"
      },
      {
        "number": 33,
        "name": "Eduardo"
      },
      {
        "number": 77,
        "name": "Alesson"
      },
      {
        "number": 30,
        "name": "Bruno Santos"
      }
    ],
    "bench": [
      {
        "number": 23,
        "name": "Alex Muralha"
      },
      {
        "number": 2,
        "name": "Lucas Oliveira"
      },
      {
        "number": 12,
        "name": "Victor Luís"
      },
      {
        "number": 20,
        "name": "Daniel Borges"
      },
      {
        "number": 80,
        "name": "Wallisson"
      },
      {
        "number": 5,
        "name": "Japa"
      },
      {
        "number": 7,
        "name": "Shaylon"
      },
      {
        "number": 10,
        "name": "Chico Kim"
      },
      {
        "number": 17,
        "name": "Fernandinho"
      },
      {
        "number": 19,
        "name": "Gustavo Silva"
      },
      {
        "number": 96,
        "name": "Carlos Eduardo"
      },
      {
        "number": 9,
        "name": "André Luis"
      }
    ],
    "notInSquad": []
  },
  "FLU": {
    "code": "FLU",
    "name": "FLUMINENSE",
    "label": "FLUMINENSE",
    "coach": "Marcão",
    "shieldUrl": "assets/shields/FLU.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Fábio"
      },
      {
        "number": 2,
        "name": "Samuel Xav."
      },
      {
        "number": 4,
        "name": "Ignácio"
      },
      {
        "number": 3,
        "name": "Silva"
      },
      {
        "number": 6,
        "name": "Renê"
      },
      {
        "number": 8,
        "name": "Martinelli"
      },
      {
        "number": 35,
        "name": "Hércules"
      },
      {
        "number": 17,
        "name": "Canobbio"
      },
      {
        "number": 10,
        "name": "Ganso"
      },
      {
        "number": 30,
        "name": "Soteldo"
      },
      {
        "number": 7,
        "name": "Hulk"
      }
    ],
    "bench": [
      {
        "number": 98,
        "name": "Vitor Eudes"
      },
      {
        "number": 29,
        "name": "Julián Millán"
      },
      {
        "number": 44,
        "name": "Jemmes"
      },
      {
        "number": 13,
        "name": "Guilherme Arana"
      },
      {
        "number": 46,
        "name": "Júlio Fidelis"
      },
      {
        "number": 94,
        "name": "Otávio"
      },
      {
        "number": 16,
        "name": "Nonato"
      },
      {
        "number": 11,
        "name": "Jefferson Savarino"
      },
      {
        "number": 28,
        "name": "Riquelme"
      },
      {
        "number": 90,
        "name": "Kevin Serna"
      },
      {
        "number": 14,
        "name": "Germán Cano"
      },
      {
        "number": 19,
        "name": "Rodrigo Castillo"
      }
    ],
    "notInSquad": []
  },
  "REM": {
    "code": "REM",
    "name": "REMO",
    "label": "REMO",
    "coach": "Léo Condé",
    "shieldUrl": "assets/shields/REM.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 88,
        "name": "Marcelo Ra."
      },
      {
        "number": 79,
        "name": "Marcelinho"
      },
      {
        "number": 13,
        "name": "Marlon"
      },
      {
        "number": 18,
        "name": "Tchamba"
      },
      {
        "number": 6,
        "name": "Marlon"
      },
      {
        "number": 55,
        "name": "Zé Ricardo"
      },
      {
        "number": 28,
        "name": "Zé Welison"
      },
      {
        "number": 22,
        "name": "Pikachu"
      },
      {
        "number": 15,
        "name": "Vitor Bueno"
      },
      {
        "number": 7,
        "name": "Jajá"
      },
      {
        "number": 19,
        "name": "Taliari"
      }
    ],
    "bench": [
      {
        "number": 94,
        "name": "Ygor Vinhas"
      },
      {
        "number": 97,
        "name": "Ivan"
      },
      {
        "number": 4,
        "name": "Matheus Felipe"
      },
      {
        "number": 27,
        "name": "Zé Ivaldo"
      },
      {
        "number": 5,
        "name": "Léo Andrade"
      },
      {
        "number": 2,
        "name": "Matheus Alexandre"
      },
      {
        "number": 14,
        "name": "Leonel Picco"
      },
      {
        "number": 26,
        "name": "David Braga"
      },
      {
        "number": 8,
        "name": "Patrick"
      },
      {
        "number": 11,
        "name": "Alef Manga"
      },
      {
        "number": 21,
        "name": "Antonio Galeano"
      },
      {
        "number": 9,
        "name": "Gabriel Poveda"
      }
    ],
    "notInSquad": []
  },
  "CHA": {
    "code": "CHA",
    "name": "CHAPECOENSE",
    "label": "CHAPECOENSE",
    "coach": "Rafael Lacerda",
    "shieldUrl": "assets/shields/CHA.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 98,
        "name": "Anderson"
      },
      {
        "number": 5,
        "name": "Heitor"
      },
      {
        "number": 3,
        "name": "Doma"
      },
      {
        "number": 21,
        "name": "Kauan Faria"
      },
      {
        "number": 91,
        "name": "Bruno Pach."
      },
      {
        "number": 77,
        "name": "Borrero"
      },
      {
        "number": 27,
        "name": "Camilo"
      },
      {
        "number": 88,
        "name": "Yago Felipe"
      },
      {
        "number": 7,
        "name": "Marcinho"
      },
      {
        "number": 9,
        "name": "Túlio Edua."
      },
      {
        "number": 10,
        "name": "Giovanni A."
      }
    ],
    "bench": [
      {
        "number": 30,
        "name": "Matheus Aurélio"
      },
      {
        "number": 15,
        "name": "Rafael Thyere"
      },
      {
        "number": 12,
        "name": "Fernando"
      },
      {
        "number": 26,
        "name": "Everton"
      },
      {
        "number": 16,
        "name": "Bruno Matias"
      },
      {
        "number": 19,
        "name": "David Antunes"
      },
      {
        "number": 80,
        "name": "Miguel Carvalho"
      },
      {
        "number": 31,
        "name": "Maurício Garcez"
      },
      {
        "number": 97,
        "name": "Ênio"
      },
      {
        "number": 70,
        "name": "Rubens"
      },
      {
        "number": 29,
        "name": "Franco Rossi"
      },
      {
        "number": 18,
        "name": "Neto Pessoa"
      }
    ],
    "notInSquad": []
  },
  "SAO": {
    "code": "SAO",
    "name": "SÃO PAULO",
    "label": "SÃO PAULO",
    "coach": "Dorival Júnior",
    "shieldUrl": "assets/shields/SAO.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 23,
        "name": "Rafael"
      },
      {
        "number": 19,
        "name": "Lucas Ramon"
      },
      {
        "number": 22,
        "name": "Duarte"
      },
      {
        "number": 35,
        "name": "Sabino"
      },
      {
        "number": 12,
        "name": "Iago"
      },
      {
        "number": 29,
        "name": "Pablo Maia"
      },
      {
        "number": 94,
        "name": "Danielzinho"
      },
      {
        "number": 37,
        "name": "Artur"
      },
      {
        "number": 10,
        "name": "Luciano"
      },
      {
        "number": 80,
        "name": "Cauly"
      },
      {
        "number": 9,
        "name": "Calleri"
      }
    ],
    "bench": [
      {
        "number": 31,
        "name": "Carlos Coronel"
      },
      {
        "number": 54,
        "name": "Luis Osorio"
      },
      {
        "number": 18,
        "name": "Wendell"
      },
      {
        "number": 20,
        "name": "Aurélio Buta"
      },
      {
        "number": 28,
        "name": "Newton"
      },
      {
        "number": 48,
        "name": "Djhordney"
      },
      {
        "number": 8,
        "name": "Marcos Antônio"
      },
      {
        "number": 46,
        "name": "Pedro Ferreira"
      },
      {
        "number": 11,
        "name": "Ferreirinha"
      },
      {
        "number": 34,
        "name": "Tetê"
      },
      {
        "number": 17,
        "name": "André Silva"
      },
      {
        "number": 43,
        "name": "Gustavo Santana"
      }
    ],
    "notInSquad": []
  },
  "VIT": {
    "code": "VIT",
    "name": "VITÓRIA",
    "label": "VITÓRIA",
    "coach": "Jair Ventura",
    "shieldUrl": "assets/shields/VIT.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Lucas Arca."
      },
      {
        "number": 2,
        "name": "Britez"
      },
      {
        "number": 25,
        "name": "Cacá"
      },
      {
        "number": 36,
        "name": "Cândido"
      },
      {
        "number": 13,
        "name": "Ramon"
      },
      {
        "number": 15,
        "name": "Walace"
      },
      {
        "number": 88,
        "name": "Zé Vitor"
      },
      {
        "number": 33,
        "name": "Erick"
      },
      {
        "number": 10,
        "name": "Matheuzinho"
      },
      {
        "number": 12,
        "name": "Tarzia"
      },
      {
        "number": 91,
        "name": "René"
      }
    ],
    "bench": [
      {
        "number": 71,
        "name": "Yuri Sena"
      },
      {
        "number": 18,
        "name": "Kauan"
      },
      {
        "number": 26,
        "name": "Edenilson"
      },
      {
        "number": 83,
        "name": "Jamerson"
      },
      {
        "number": 98,
        "name": "Mateus Silva"
      },
      {
        "number": 6,
        "name": "Emmanuel Martínez"
      },
      {
        "number": 8,
        "name": "Tomás Pochettino"
      },
      {
        "number": 7,
        "name": "Marinho"
      },
      {
        "number": 11,
        "name": "Osvaldo"
      },
      {
        "number": 79,
        "name": "Renato Kayzer"
      },
      {
        "number": 23,
        "name": "Fabri"
      },
      {
        "number": 9,
        "name": "Alex Bruno"
      }
    ],
    "notInSquad": []
  },
  "BAH": {
    "code": "BAH",
    "name": "BAHIA",
    "label": "BAHIA",
    "coach": "Rogério Ceni",
    "shieldUrl": "assets/shields/BAH.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Ronaldo"
      },
      {
        "number": 31,
        "name": "Gomez"
      },
      {
        "number": 33,
        "name": "David Duarte"
      },
      {
        "number": 21,
        "name": "Ramos Mingo"
      },
      {
        "number": 46,
        "name": "Juba"
      },
      {
        "number": 11,
        "name": "Nestor"
      },
      {
        "number": 5,
        "name": "Acevedo"
      },
      {
        "number": 14,
        "name": "Erick"
      },
      {
        "number": 99,
        "name": "Olivera"
      },
      {
        "number": 9,
        "name": "Veliz"
      },
      {
        "number": 16,
        "name": "Erick Pulga"
      }
    ],
    "bench": [
      {
        "number": 17,
        "name": "Guido Herrera"
      },
      {
        "number": 44,
        "name": "Marcos Victor"
      },
      {
        "number": 4,
        "name": "Kanu"
      },
      {
        "number": 3,
        "name": "Marco Moreno"
      },
      {
        "number": 66,
        "name": "Zé Guilherme"
      },
      {
        "number": 8,
        "name": "Caio Alexandre"
      },
      {
        "number": 6,
        "name": "Jean Lucas"
      },
      {
        "number": 23,
        "name": "Mateo Sanabria"
      },
      {
        "number": 77,
        "name": "Ruan Pablo"
      },
      {
        "number": 15,
        "name": "Michel Araújo"
      },
      {
        "number": 12,
        "name": "Willian José"
      },
      {
        "number": 27,
        "name": "Everaldo"
      }
    ],
    "notInSquad": []
  },
  "INT": {
    "code": "INT",
    "name": "INTER",
    "label": "INTER",
    "coach": "Paulo Pezzolano",
    "shieldUrl": "assets/shields/INT.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 23,
        "name": "Cunha"
      },
      {
        "number": 15,
        "name": "Bruno Gomes"
      },
      {
        "number": 25,
        "name": "Mercado"
      },
      {
        "number": 3,
        "name": "Maripán"
      },
      {
        "number": 35,
        "name": "Aguirre"
      },
      {
        "number": 5,
        "name": "Villagra"
      },
      {
        "number": 8,
        "name": "Bruno Henr."
      },
      {
        "number": 28,
        "name": "Vitinho"
      },
      {
        "number": 10,
        "name": "Alan Patrick"
      },
      {
        "number": 26,
        "name": "Bernabei"
      },
      {
        "number": 7,
        "name": "Carbonero"
      }
    ],
    "bench": [
      {
        "number": 52,
        "name": "Gabriel Vinícius"
      },
      {
        "number": 12,
        "name": "Anthoni"
      },
      {
        "number": 18,
        "name": "Juninho"
      },
      {
        "number": 4,
        "name": "Félix Torres"
      },
      {
        "number": 53,
        "name": "Luiz Felipe"
      },
      {
        "number": 16,
        "name": "Ronaldo"
      },
      {
        "number": 29,
        "name": "Thiago Maia"
      },
      {
        "number": 27,
        "name": "Paulinho Paula"
      },
      {
        "number": 17,
        "name": "Niclas Eliasson"
      },
      {
        "number": 30,
        "name": "Calebe"
      },
      {
        "number": 31,
        "name": "Allex"
      },
      {
        "number": 9,
        "name": "Alerrando"
      }
    ],
    "notInSquad": []
  },
  "VAS": {
    "code": "VAS",
    "name": "VASCO",
    "label": "VASCO",
    "coach": "Pedro Emanuel",
    "shieldUrl": "assets/shields/VAS.png",
    "isCustom": false,
    "lineup": [
      {
        "number": 1,
        "name": "Léo Jardim"
      },
      {
        "number": 96,
        "name": "Paulo Henr."
      },
      {
        "number": 46,
        "name": "Cuesta"
      },
      {
        "number": 30,
        "name": "Robert Renan"
      },
      {
        "number": 66,
        "name": "Cuiabano"
      },
      {
        "number": 5,
        "name": "Sosa"
      },
      {
        "number": 28,
        "name": "Adson"
      },
      {
        "number": 3,
        "name": "Tchê Tchê"
      },
      {
        "number": 23,
        "name": "Mendes"
      },
      {
        "number": 11,
        "name": "Gómez"
      },
      {
        "number": 7,
        "name": "David"
      }
    ],
    "bench": [
      {
        "number": 13,
        "name": "Daniel Fuzato"
      },
      {
        "number": 43,
        "name": "Lucas Freitas"
      },
      {
        "number": 80,
        "name": "Bruno André"
      },
      {
        "number": 6,
        "name": "Lucas Piton"
      },
      {
        "number": 82,
        "name": "Riquelme Avellar"
      },
      {
        "number": 2,
        "name": "José Luis Rodríguez"
      },
      {
        "number": 88,
        "name": "Cauan Barros"
      },
      {
        "number": 83,
        "name": "Ramon Rique"
      },
      {
        "number": 18,
        "name": "Marino Hinestroza"
      },
      {
        "number": 17,
        "name": "Nuno Moreira"
      },
      {
        "number": 9,
        "name": "Facundo Colidio"
      },
      {
        "number": 77,
        "name": "Claudio Spinelli"
      }
    ],
    "notInSquad": []
  }
};
const KEY = "tribuna-data";
const clone = (o) => JSON.parse(JSON.stringify(o));
let state, squads, listener = null;
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  state = d && d.state ? d.state : clone(defaultState);
  squads = d && d.squads ? d.squads : clone(seedSquads);
  // Estado salvo por uma versao anterior nao tem os campos do placar
  if (!state.score) state.score = { home: 0, away: 0 };
  if (!state.fxSound) state.fxSound = { home: true, away: true, rodada: true };
  if (state.soundStop === undefined) state.soundStop = null;
  if (!state.layout.scoreboard) state.layout.scoreboard = clone(defaultState.layout.scoreboard);
  ["home", "away"].forEach((s) => { if (state.teams[s].abbr === undefined) state.teams[s].abbr = ""; });
}
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify({ state, squads })); }
  catch (e) { alert("Nao deu para salvar (armazenamento cheio?). Use imagens de escudo menores."); }
}
function persistSquads() { persist(); }
function broadcast() { if (listener) listener(clone(state), clone(squads)); }

function nameBaseKey(name) {
  return String(name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // remove acentos (forma decomposta)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function pushEvent(evt) {
  state.events.unshift({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ts: Date.now(), ...evt });
  state.events = state.events.slice(0, 30);
}

// ---------------------------------------------------------------------------
// Acoes vindas do painel de controle
// ---------------------------------------------------------------------------
// O Galo e identificado pela sigla CAM, pelo escudo CAM.png ou pelo nome -
// em qualquer dos lados (mandante ou visitante).
function isGaloTeam(t) {
  if (!t) return false;
  const nb = nameBaseKey(t.name);
  return String(t.abbr || "").toUpperCase() === "CAM" || /\/CAM\.png/i.test(t.shieldUrl || "") ||
    ["GALO", "ATLETICO", "ATLETICOMG", "CLUBEATLETICOMINEIRO"].includes(nb);
}

function teamOf(key) {
  return state.teams[key];
}

// Vermelho direto ou 2o amarelo = expulso: sai de campo pro resto do jogo
// (nao pode tomar outro cartao, marcar gol nem ser substituido - o time
// simplesmente fica com um a menos). Volta a valer normalmente se o
// cartao for desfeito em "Desfazer".
function isSentOff(p) {
  return !!p && (p.card === "red" || p.card === "yellow2");
}

function handleAction(msg) {
  const { action, payload = {} } = msg;
  switch (action) {
    case "CARD": {
      const t = teamOf(payload.team);
      if (!t) return;
      const player = t.lineup.find((p) => p.number === payload.number);
      if (!player) return;
      if (isSentOff(player)) return; // ja expulso - nao da pra levar outro cartao
      const prevCard = player.card;
      player.card = payload.cardType;
      pushEvent({
        type: "card",
        team: payload.team,
        number: player.number,
        name: player.name,
        cardType: payload.cardType,
        prevCard // pra "Desfazer" no painel voltar exatamente pro estado anterior
      });
      break;
    }
    case "GOAL": {
      const t = teamOf(payload.team);
      if (!t) return;
      const player = t.lineup.find((p) => p.number === payload.number);
      if (!player) return;
      if (isSentOff(player)) return; // expulso nao marca gol
      const ownGoal = !!payload.ownGoal;
      if (ownGoal) player.ownGoals = (player.ownGoals || 0) + 1;
      else player.goals = (player.goals || 0) + 1;
      pushEvent({
        type: "goal",
        team: payload.team,
        number: player.number,
        name: player.name,
        ownGoal
      });
      break;
    }
    case "SUBSTITUTION": {
      const t = teamOf(payload.team);
      if (!t) return;
      const outIdx = t.lineup.findIndex((p) => p.number === payload.outNumber);
      const benchIdx = t.bench.findIndex((p) => p.number === payload.inNumber);
      if (outIdx === -1 || benchIdx === -1) return;
      const playerOut = t.lineup[outIdx];
      const playerIn = t.bench[benchIdx];
      if (isSentOff(playerOut)) return; // expulso ja saiu de campo, nao ha substituicao possivel
      const injured = !!payload.injured;
      // Snapshots completos (antes de mexer em nada) - usados tanto pra
      // "Desfazer" no painel quanto pro subInfo que fica gravado no
      // jogador que entrou (a escalacao mostra isso permanentemente).
      const outSnapshot = { ...playerOut };
      const inSnapshot = { ...playerIn };

      // Quem sai NAO volta pro banco (nao pode ser escalado de novo nessa
      // partida) - so sai da lista de reservas. Guardamos o indice
      // (benchIdx) no evento pra, se for desfeito, o titular que entrou
      // voltar exatamente pra mesma posicao no banco.
      t.bench.splice(benchIdx, 1);

      // Faixa de capitao: se quem saiu era o capitao, passa automaticamente
      // pra quem entrou no lugar dele.
      const capTransferred = t.captainNumber === playerOut.number;
      if (capTransferred) t.captainNumber = playerIn.number;

      // subInfo e uma LISTA (nao um objeto so): se o jogador que esta
      // saindo agora (playerOut) ja tinha entrado no lugar de outro antes
      // (playerOut.subInfo preenchido), a saida dele se soma a lista em
      // vez de substituir - assim a escalacao mostra a cadeia inteira
      // (ex: "saiu fulano" e "saiu beltrano" na mesma linha), nao so a
      // ultima substituicao daquele "slot".
      const newSubEntry = {
        outNumber: playerOut.number,
        outName: playerOut.name,
        outCard: playerOut.card,
        outHanging: !!playerOut.hanging, // pendurado: a linha reduzida de quem saiu ainda mostra o S (suspenso) se ele tomou amarelo
        outGoals: playerOut.goals || 0,
        outOwnGoals: playerOut.ownGoals || 0,
        outInjured: injured
      };
      const subInfoChain = Array.isArray(playerOut.subInfo) ? playerOut.subInfo.concat([newSubEntry]) : [newSubEntry];

      t.lineup.splice(outIdx, 1, {
        ...playerIn,
        subbedOut: false,
        subInfo: subInfoChain
      });
      pushEvent({
        type: "sub",
        team: payload.team,
        outNumber: playerOut.number,
        outName: playerOut.name,
        inNumber: playerIn.number,
        inName: playerIn.name,
        injured,
        capTransferred,
        benchIdx,
        outSnapshot,
        inSnapshot
      });
      break;
    }
    case "CAPTAIN_SET": {
      const t = teamOf(payload.team);
      if (!t) return;
      const num = payload.number === null || payload.number === undefined || payload.number === "" ? null : Number(payload.number);
      // So permite capitao entre os titulares atuais (ou null = nenhum) -
      // evita ficar com um numero "fantasma" que nao esta mais em campo.
      if (num !== null && !t.lineup.some((p) => p.number === num)) return;
      t.captainNumber = num;
      break;
    }
    case "LINEUP_ORDER_SET": {
      // Aplica de uma vez a nova ORDEM dos titulares, escolhida no modal
      // de arrastar-e-soltar do painel (control.js). payload.order e uma
      // lista dos NUMEROS dos jogadores na nova sequencia - so reordena o
      // array (cada jogador continua com seu proprio cartao/gol/subInfo,
      // ja que e o objeto inteiro que muda de posicao, nunca recriado).
      // Existe pra corrigir a posicao visual na escalacao quando uma
      // substituicao deixa alguem "fora do lugar" taticamente (ex: um
      // zagueiro que entrou no lugar do atacante titular).
      const t = teamOf(payload.team);
      if (!t) return;
      if (!Array.isArray(payload.order)) return;
      // Validacao: precisa ser uma permutacao EXATA dos titulares atuais
      // (mesma quantidade, mesmos numeros) - qualquer coisa diferente
      // (jogador sumindo/duplicado, numero que nao existe) e rejeitada
      // inteira, sem aplicar nada, pra nunca arriscar perder um titular.
      const currentNumbers = t.lineup.map((p) => p.number).sort((a, b) => a - b);
      const requestedNumbers = payload.order.map(Number).sort((a, b) => a - b);
      const sameSet = currentNumbers.length === requestedNumbers.length &&
        currentNumbers.every((n, idx) => n === requestedNumbers[idx]);
      if (!sameSet) return;
      const byNumber = new Map(t.lineup.map((p) => [p.number, p]));
      t.lineup = payload.order.map((n) => byNumber.get(Number(n)));
      break;
    }
    case "TEAM_UPDATE": {
      const t = teamOf(payload.team);
      if (!t) return;
      Object.assign(t, payload.fields);
      if (payload.fields && "abbr" in payload.fields) t.abbr = String(payload.fields.abbr || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
      break;
    }
    case "SCORE_SET": {
      // Muda o placar na mao (sem animacao/som) - gol anulado, correcao etc.
      const side = payload.team;
      if (side !== "home" && side !== "away") return;
      const v = Math.floor(Number(payload.value));
      if (!isFinite(v)) return;
      state.score[side] = Math.max(0, Math.min(99, v));
      break;
    }
    case "GOAL_FX": {
      // kind "goal": soma 1 no placar do lado (payload.team) E dispara a
      // animacao (Gol do Galo se o time for o Galo, senao Gol deles).
      // kind "rodada": so dispara o aviso de gol da rodada.
      let kind, side = null;
      if (payload.kind === "rodada") kind = "rodada";
      else if (payload.kind === "goal" && (payload.team === "home" || payload.team === "away")) {
        side = payload.team;
        state.score[side] = Math.min(99, (state.score[side] || 0) + 1);
        kind = isGaloTeam(state.teams[side]) ? "galo" : "deles";
      } else return;
      const sndKey = kind === "rodada" ? "rodada" : side;
      state.goalFx = { id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ts: Date.now(), kind, side, sound: state.fxSound[sndKey] !== false };
      break;
    }
    case "FX_SOUND_SET": {
      if (!["home", "away", "rodada"].includes(payload.key)) return;
      state.fxSound[payload.key] = !!payload.on;
      break;
    }
    case "SOUND_STOP": {
      state.soundStop = Date.now() + "-" + Math.random().toString(36).slice(2, 7);
      break;
    }
    case "LINEUP_SET": {
      const t = teamOf(payload.team);
      if (!t) return;
      if (Array.isArray(payload.lineup)) t.lineup = payload.lineup;
      if (Array.isArray(payload.bench)) t.bench = payload.bench;
      // Se o capitao atual nao existe mais nos titulares (foi removido/
      // editado na aba Escalacoes), limpa pra nao apontar pra ninguem.
      if (t.captainNumber !== null && t.captainNumber !== undefined && !t.lineup.some((p) => p.number === t.captainNumber)) {
        t.captainNumber = null;
      }
      break;
    }
    case "SQUAD_SAVE": {
      // Salva o ELENCO completo de um time (titulares + reservas + nao-
      // relacionados) num arquivo separado (squads.json), independente
      // da partida ao vivo - e o que faz o dropdown "Time (Serie A)" da
      // aba Escalacoes lembrar o elenco de cada time de um jogo pro
      // outro (em vez de redigitar tudo toda vez). O "code" (chave) e
      // decidido no CLIENTE (control.js), que ja recebe a lista de
      // elencos existentes via SSE e consegue evitar nome duplicado
      // (ver nameBaseKey acima) - aqui so validamos e gravamos.
      const code = String(payload.code || "").trim();
      if (!code) return; // sem code = modo "Outros" sem marcar a caixinha - nao salva elenco nenhum, so aplica na tela (ver LINEUP_SET/TEAM_UPDATE, que rodam sempre juntos no painel)
      const cleanRoster = (arr) => (Array.isArray(arr) ? arr : [])
        .map((p) => ({ number: Number(p.number), name: String(p.name || "").trim(), ...(p.hanging ? { hanging: true } : {}) }))
        .filter((p) => p.name && Number.isFinite(p.number));
      const lineup = cleanRoster(payload.lineup);
      const bench = cleanRoster(payload.bench);
      const notInSquad = cleanRoster(payload.notInSquad);
      // Regra dura: titulares nunca podem passar de 11 - reservas e
      // nao-relacionados nao tem limite nenhum.
      if (lineup.length > 11) return;
      squads[code] = {
        code,
        name: String(payload.name || "").trim(),
        label: String(payload.label || payload.name || code).trim(),
        coach: String(payload.coach || "").trim(),
        abbr: String(payload.abbr || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3),
        shieldUrl: payload.shieldUrl || "",
        isCustom: !!payload.isCustom,
        lineup,
        bench,
        notInSquad
      };
      persistSquads();
      break;
    }
    case "SQUAD_DELETE": {
      // Apaga um elenco salvo (preset da Serie A ou "Outros" cadastrado)
      // do banco (squads.json). Nao mexe na partida ao vivo em si (quem
      // ja esta escalado continua escalado) - so esquece o elenco
      // lembrado desse time pra a proxima vez. Pra um time "Outros"
      // customizado, isso tambem tira ele do dropdown (que e montado a
      // partir das chaves de squads.json com isCustom=true).
      const code = String(payload.code || "").trim();
      if (!code || !squads[code]) return;
      delete squads[code];
      persistSquads();
      break;
    }
    case "LAYOUT_SET": {
      state.layout[payload.id] = { ...state.layout[payload.id], ...payload.fields };
      break;
    }
    case "SHIELD_SCALE_SET": {
      // Escala (%) do escudo dentro do titulo da escalacao, por time -
      // compensa escudos com detalhes (ex: a estrela do Atletico-MG) que
      // deixam o brasao em si pequeno dentro do quadrado da imagem.
      const side = payload.team;
      if (side !== "home" && side !== "away") return;
      const val = Number(payload.scale);
      if (!isFinite(val) || val < 10 || val > 400) return;
      if (!state.shieldScale) state.shieldScale = { home: 100, away: 100 };
      state.shieldScale[side] = val;
      break;
    }
    case "EVENT_UNDO": {
      // Desfaz de verdade o efeito do evento (nao so tira ele da lista) -
      // pensado pro caso "VAR revisou": cancela cartao, remove gol, ou
      // volta a substituicao (jogador de novo em campo/no banco).
      const evt = state.events.find((e) => e.id === payload.id);
      if (evt) {
        const t = teamOf(evt.team);
        if (t) {
          // Cartao/gol de um jogador que JA SAIU numa substituicao nao esta
          // mais em lineup/bench - mas o dado dele continua guardado em
          // outros lugares (a linha "saiu" do titular que entrou:
          // lineup[].subInfo[]; e os snapshots dos eventos de substituicao,
          // que sao usados pra desfazer a troca). Desfazer so no objeto
          // "vivo" deixava esses lugares com o cartao/gol antigo: o jogador
          // continuava aparecendo com o cartao/S na linha de quem saiu, e se
          // a substituicao fosse desfeita depois ele voltava com o cartao
          // que ja tinha sido cancelado. Por isso aplicamos o desfazer em
          // TODOS os lugares onde esse numero aparece.
          const patchPlayerEverywhere = (number, onPlayer, onInfo) => {
            // "visited": as entradas de subInfo podem ser o MESMO objeto em
            // mais de um lugar (o concat() de SUBSTITUTION reaproveita as
            // entradas antigas) - sem isso o "-1 gol" seria aplicado 2x.
            const visited = new Set();
            const patchInfos = (p) => {
              if (p && Array.isArray(p.subInfo)) p.subInfo.forEach((info) => {
                if (info.outNumber === number && !visited.has(info)) { visited.add(info); onInfo(info); }
              });
            };
            const patchPlayer = (p) => {
              if (!p) return;
              if (p.number === number) onPlayer(p);
              patchInfos(p);
            };
            t.lineup.forEach(patchPlayer);
            t.bench.forEach(patchPlayer);
            state.events.forEach((e) => {
              if (e.type !== "sub" || e.team !== evt.team) return;
              patchPlayer(e.outSnapshot);
              patchPlayer(e.inSnapshot);
            });
          };
          if (evt.type === "card") {
            patchPlayerEverywhere(
              evt.number,
              (p) => { p.card = evt.prevCard || null; },
              (info) => { info.outCard = evt.prevCard || null; }
            );
          } else if (evt.type === "goal") {
            patchPlayerEverywhere(
              evt.number,
              (p) => {
                if (evt.ownGoal) p.ownGoals = Math.max(0, (p.ownGoals || 0) - 1);
                else p.goals = Math.max(0, (p.goals || 0) - 1);
              },
              (info) => {
                if (evt.ownGoal) info.outOwnGoals = Math.max(0, (info.outOwnGoals || 0) - 1);
                else info.outGoals = Math.max(0, (info.outGoals || 0) - 1);
              }
            );
          } else if (evt.type === "sub") {
            // Quem saiu nao ficou guardado no banco (regra: nao volta pro
            // banco sozinho) - entao pra desfazer, so precisamos achar o
            // titular atual (quem entrou) pra devolver o lugar, e reinserir
            // quem entrou de volta no banco na mesma posicao de antes.
            // outSnapshot ja e o slot inteiro de quem saiu, do jeito que
            // estava um instante antes desse evento - incluindo o subInfo
            // dele (pode ser null, se era um titular "original", ou uma
            // lista, se ele mesmo ja tinha entrado no lugar de outro antes).
            // NAO forcamos subInfo:null aqui, senao uma cadeia de
            // substituicoes anterior a essa seria apagada ao desfazer.
            const lineupIdx = t.lineup.findIndex((p) => p.number === evt.inNumber);
            if (lineupIdx !== -1 && evt.outSnapshot) {
              t.lineup.splice(lineupIdx, 1, { ...evt.outSnapshot, subbedOut: false });
            }
            if (evt.inSnapshot) {
              const insertAt = typeof evt.benchIdx === "number" ? evt.benchIdx : t.bench.length;
              t.bench.splice(insertAt, 0, { ...evt.inSnapshot });
            }
            // Se a faixa tinha passado automaticamente pra quem entrou (e
            // ninguem trocou o capitao manualmente depois disso), devolve
            // pro jogador que saiu.
            if (evt.capTransferred && t.captainNumber === evt.inNumber) {
              t.captainNumber = evt.outNumber;
            }
          }
        }
        state.events = state.events.filter((e) => e.id !== payload.id);
      }
      break;
    }
    // ----------------------------------------------------------------
    // Cronometro. O RELOGIO em si (contar segundo a segundo) roda no
    // CLIENTE (overlay.js/control.js, ver computeTimerSeconds em
    // shared.js) - aqui so guardamos o "estado logico": rodando ou nao,
    // desde quando (startedAt, epoch ms) e quanto ja tinha acumulado
    // antes disso (baseSeconds). Isso evita ter que empurrar update pro
    // overlay a cada segundo - o navegador calcula sozinho
    // baseSeconds + (agora - startedAt) enquanto running=true.
    case "TIMER_SET_PERIOD": {
      // Troca de tempo (1oT/2oT/Intervalo) sempre PAUSA e zera o relogio -
      // fica 100% na mao do operador decidir quando da o play de novo e
      // (se quiser) ajustar o tempo inicial daquele periodo em "Definir
      // tempo" - assim nunca corre o risco de continuar contando com o
      // tempo do periodo anterior por engano.
      const period = payload.period;
      if (period !== "PRE" && period !== "1T" && period !== "2T" && period !== "HT") return;
      state.timer.period = period;
      state.timer.running = false;
      state.timer.startedAt = null;
      state.timer.baseSeconds = 0;
      break;
    }
    case "TIMER_START": {
      // sem contagem no intervalo, e no pre-jogo o "relogio" e uma
      // contagem regressiva ate kickoffAt (nao tem play/pause)
      if (state.timer.period === "HT" || state.timer.period === "PRE") return;
      if (state.timer.running) return;
      state.timer.running = true;
      state.timer.startedAt = Date.now();
      break;
    }
    case "TIMER_PAUSE": {
      if (!state.timer.running) return;
      const elapsed = (Date.now() - (state.timer.startedAt || Date.now())) / 1000;
      state.timer.baseSeconds = Math.max(0, (state.timer.baseSeconds || 0) + elapsed);
      state.timer.running = false;
      state.timer.startedAt = null;
      break;
    }
    case "TIMER_SET_TIME": {
      // Ajuste manual (ex: corrigir pra bater com o telao do estadio) -
      // "minutes"/"seconds" sao o valor ABSOLUTO que o relogio deve
      // mostrar a partir de agora, nao um incremento. Se estiver
      // rodando, continua rodando a partir desse novo valor (nao pausa).
      const minutes = Math.max(0, Math.floor(Number(payload.minutes) || 0));
      const seconds = Math.max(0, Math.min(59, Math.floor(Number(payload.seconds) || 0)));
      state.timer.baseSeconds = minutes * 60 + seconds;
      if (state.timer.running) state.timer.startedAt = Date.now();
      break;
    }
    case "TIMER_SET_STOPPAGE": {
      // Acrescimo e UM SO valor (nao mais por tempo) - vale pro periodo
      // atual seja ele qual for. payload.minutes null/"" = apaga o
      // acrescimo (some o "+X" do overlay).
      const raw = payload.minutes;
      const minutes = raw === null || raw === undefined || raw === "" ? null : Math.max(0, Math.floor(Number(raw)));
      state.timer.stoppage = (minutes === null || Number.isNaN(minutes)) ? null : minutes;
      break;
    }
    case "TIMER_RESET": {
      // "Zerar": zera o relogio (igual TIMER_SET_PERIOD ja fazia) E limpa
      // o acrescimo junto - a unica diferenca pro TIMER_SET_PERIOD e que
      // essa NAO muda o periodo selecionado (1oT/2oT/Intervalo continua
      // o mesmo, so o relogio e o acrescimo voltam a zero/vazio).
      state.timer.running = false;
      state.timer.startedAt = null;
      state.timer.baseSeconds = 0;
      state.timer.stoppage = null;
      // No pre-jogo, "Zerar" tambem esquece o horario do jogo.
      if (state.timer.period === "PRE") state.timer.kickoffAt = null;
      break;
    }
    case "TIMER_SET_KICKOFF": {
      // Pre-jogo: horario em que a bola rola (payload.time = "HH:MM", hora de
      // BRASILIA - o Brasil nao tem horario de verao desde 2019, entao e
      // sempre UTC-3, independente do fuso configurado no PC). Guardamos o
      // instante ABSOLUTO (epoch ms) em state.timer.kickoffAt: o overlay e o
      // painel so fazem (kickoffAt - agora) a cada ~250ms, sem o servidor
      // empurrar nada por segundo. payload.time vazio/invalido = limpa.
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(payload.time || "").trim());
      if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
        state.timer.kickoffAt = null;
        break;
      }
      const BRT_OFFSET_MS = 3 * 3600 * 1000;
      const now = Date.now();
      const brt = new Date(now - BRT_OFFSET_MS); // campos UTC = relogio de Brasilia
      let target = Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), Number(m[1]), Number(m[2])) + BRT_OFFSET_MS;
      // O HH:MM pode cair "hoje" ou "amanha" (ex: 00:30 definido as 23h) - pega
      // a ocorrencia mais proxima de agora (janela de +-12h).
      const DAY = 24 * 3600 * 1000;
      if (target < now - DAY / 2) target += DAY;
      else if (target > now + DAY / 2) target -= DAY;
      state.timer.kickoffAt = target;
      break;
    }
    case "MATCH_RESET": {
      state = JSON.parse(JSON.stringify(defaultState));
      break;
    }
    default:
      console.warn("Acao desconhecida:", action);
      return;
  }
  persist();
  broadcast();
}


function connectSocket(onState, onStatusChange) {
  listener = onState;
  window.addEventListener("storage", (ev) => {
    if (ev.key === KEY || ev.key === null) { load(); broadcast(); }
  });
  setTimeout(() => { if (onStatusChange) onStatusChange("online"); load(); broadcast(); }, 0);
  return { send(action, payload) { load(); handleAction({ action, payload }); } };
}
load();
return connectSocket;
})();
