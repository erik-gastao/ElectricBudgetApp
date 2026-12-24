/* ================================================================
   Electric Budget — lógica do app (F1: persistência IndexedDB)
   Migrado do protótipo (prototipo-referencia/script.js):
   - toda entidade tem id UUID (SPEC §4.1)
   - Pagamento referencia clienteId (SPEC §4)
   - 'atrasado' é derivado, nunca persistido (SPEC §8.1)
   - datas sempre no fuso local do aparelho (SPEC §8.2)
   ================================================================ */

/* ── UTILS ── */

function novoId() {
  return (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
}

/* SPEC §8.2 — nunca toISOString() (converte pra UTC e vira o dia após ~21h no Brasil) */
function hojeLocal() {
  var d = new Date();
  var p = function(n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function mesAtualPrefixo() { return hojeLocal().slice(0, 7); }

function fmtBR(v) {
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* arredonda pra centavos — evita erro de float acumulado em valores
   monetários persistidos (SPEC §4/§8: nunca float impreciso) */
function round2(v) {
  return Math.round((Number(v) + Number.EPSILON) * 100) / 100;
}

/* Ícone do sprite (<symbol id="i-NOME"> em index.html). extra = classes
   a mais: 'sem-fundo' tira o preenchimento claro, 'sm' deixa pequeno. */
function icone(nome, extra) {
  return '<svg class="ico' + (extra ? ' ' + extra : '') + '" aria-hidden="true"><use href="#i-' + nome + '"/></svg>';
}

/* ── QUANTIDADE FRACIONADA ──
   Material vendido por metro raramente sai em número redondo: 0,25 m de
   cabo custa um quarto do metro, e cobrar 1 m inteiro inflava o orçamento.
   A qtd passa a aceitar fração de duas casas; quem é por unidade continua
   inteiro na prática (ninguém digita 0,5 tomada). */

/* limita a 2 casas e ao intervalo cobrável; vazio/zero volta pro mínimo */
function normQty(v) {
  var q = round2(parseFloat(String(v == null ? '' : v).replace(',', '.')));
  if (isNaN(q) || q <= 0) return 1;
  return q > 99999 ? 99999 : q;
}

/* 1 → "1" · 0.5 → "0,5" · 0.25 → "0,25" (sem casas inúteis) */
function fmtQty(v) {
  var q = Number(v) || 0;
  if (Math.abs(q - Math.round(q)) < 0.0005) return String(Math.round(q));
  return q.toFixed(2).replace(/0$/, '').replace('.', ',');
}

/* ── MÁSCARA MONETÁRIA ──
   O usuário digita só dígitos; o campo formata sozinho da direita pra
   esquerda (1 → 0,01 · 1250 → 12,50 · 132000 → 1.320,00). Substitui o
   type="number", que no Android abre teclado com ponto/vírgula ambíguos
   e aceita "1.5" querendo dizer "1,50". */

/* string mascarada → número (12 reais e 50 centavos = 12.5) */
function moedaParaNumero(str) {
  var digitos = String(str == null ? '' : str).replace(/\D/g, '');
  if (!digitos) return NaN;
  return parseInt(digitos, 10) / 100;
}

/* número → string mascarada, sem o "R$" (o rótulo do campo já diz) */
function numeroParaMoeda(v) {
  if (v == null || isNaN(v)) return '';
  return round2(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* handler de oninput. Cap em 7 dígitos inteiros (R$ 9.999.999,99). */
function mascaraMoeda(input) {
  var digitos = input.value.replace(/\D/g, '').slice(0, 9);
  input.value = digitos ? numeroParaMoeda(parseInt(digitos, 10) / 100) : '';
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function iniciais(nome) {
  return String(nome || '?').trim().split(/\s+/).slice(0, 2)
    .map(function(p) { return p[0] ? p[0].toUpperCase() : ''; }).join('');
}

/* ── FOTO DO CONTATO ──
   O @capacitor-community/contacts devolve a foto já como data URI pronta
   ("data:image/png;base64,…") e é a miniatura do contato, não a foto em
   tamanho cheio — alguns KB, cabe no IndexedDB junto do cliente.

   A string vai parar dentro de um atributo src montado por concatenação,
   então ela é validada contra o formato exato antes de ser usada: o dado
   vem da agenda do celular, que o app não controla, e um `"` solto ali
   viraria injeção de HTML no meio da lista de clientes. */
var _RE_FOTO = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;

function fotoCliente(c) {
  var f = c && c.foto;
  return (typeof f === 'string' && _RE_FOTO.test(f)) ? f : '';
}

/* Preenche um avatar já existente no HTML: foto quando houver, iniciais
   (ou `vazio`, p/ a lupa do picker) quando não. */
function pintarAvatar(el, c, vazio) {
  if (!el) return;
  var f = fotoCliente(c);
  if (f) {
    el.classList.add('com-foto');
    el.innerHTML = '<img src="' + f + '" alt="" />';
    return;
  }
  el.classList.remove('com-foto');
  if (vazio !== undefined) el.innerHTML = vazio; else el.textContent = iniciais(c && c.nome);
}

/* Mesma coisa para as listas, que montam o HTML de uma vez só. */
function avatarHtml(c, classe) {
  var cls = classe || 'avatar';
  var f = fotoCliente(c);
  return f
    ? '<div class="' + cls + ' com-foto"><img src="' + f + '" alt="" /></div>'
    : '<div class="' + cls + '">' + esc(iniciais(c && c.nome)) + '</div>';
}

var _meses = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
var _diasSemana = ['DOMINGO','SEGUNDA','TERÇA','QUARTA','QUINTA','SEXTA','SÁBADO'];
var _diasAbrev = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

var _prevScreen = 'screen-home';

function activeScreenId() {
  var el = document.querySelector('.screen.active');
  return el ? el.id : 'screen-home';
}

/* ── CHECK DE CONCLUSÃO ── overlay central, não bloqueia toque */
var _checkTimer = null;
function mostrarCheck(texto) {
  var c = document.getElementById('check-ok');
  if (!c) return;
  document.getElementById('check-ok-txt').textContent = texto;
  if (_checkTimer) clearTimeout(_checkTimer);
  c.classList.remove('show', 'sai');
  void c.offsetWidth;                       /* reinicia a animação se vier outro check */
  c.classList.add('show');
  _checkTimer = setTimeout(function() {
    c.classList.add('sai');
    _checkTimer = setTimeout(function() { c.classList.remove('show', 'sai'); }, 200);
  }, 450);
}

/* ── TOAST ── */
var _toastTimer = null;
function showToast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function() { t.classList.remove('show'); }, 2500);
}

/* ================================================================
   DIAGNÓSTICO — log persistente visível dentro do app

   O app roda no WebView do Android, onde não existe console acessível
   sem cabo USB + Chrome DevTools. Tudo que depende de plugin nativo
   (hoje: sincronização de contatos) falha em silêncio para o usuário.
   Este log grava cada passo dessas operações e a tela
   Meu Perfil › Diagnóstico permite ler, copiar e exportar depois.

   localStorage, e não IndexedDB, de propósito: é síncrono, então a
   entrada já está gravada mesmo que a operação seguinte trave ou
   derrube o WebView — que é justamente o caso que se quer diagnosticar.
   ================================================================ */

var DIAG_KEY = 'eb-diag-log';
var DIAG_MAX = 400;      /* entradas mantidas (as mais recentes) */
var DIAG_MAX_LEN = 700;  /* corte por entrada — protege a cota do localStorage */
var _diag = [];

(function carregarDiag() {
  try {
    var raw = localStorage.getItem(DIAG_KEY);
    _diag = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(_diag)) _diag = [];
  } catch (e) { _diag = []; }
})();

function diagGravar() {
  try { localStorage.setItem(DIAG_KEY, JSON.stringify(_diag)); }
  catch (e) { /* cota cheia ou aba privada: o log em memória segue valendo */ }
}

/* Serializa qualquer coisa sem quebrar em referência cíclica ou em
   objeto exótico devolvido por um plugin nativo. */
function diagValor(v) {
  if (v === undefined) return '';
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  if (v instanceof Error) return (v.name || 'Error') + ': ' + (v.message || '?');
  try { return JSON.stringify(v); } catch (e) { return String(v); }
}

function diag(msg, extra) {
  var linha = String(msg);
  if (arguments.length > 1) linha += ' ' + diagValor(extra);
  if (linha.length > DIAG_MAX_LEN) linha = linha.slice(0, DIAG_MAX_LEN) + '…';

  _diag.push({ t: new Date().toISOString(), m: linha });
  if (_diag.length > DIAG_MAX) _diag.splice(0, _diag.length - DIAG_MAX);
  diagGravar();
  console.log('[diag]', linha);
  if (activeScreenId() === 'screen-diagnostico') renderDiagnostico();
}

/* Quais plugins o Capacitor realmente registrou neste boot. Um plugin
   que não aparece aqui não foi instalado/sincronizado no projeto Android. */
function diagPlugins() {
  var P = window.Capacitor && window.Capacitor.Plugins;
  if (!P) return '(Capacitor ausente — rodando como PWA)';
  try { return Object.keys(P).join(', ') || '(nenhum)'; }
  catch (e) { return '(ilegível)'; }
}

function diagTexto() {
  var cab = [
    'Electric Budget — diagnóstico',
    'gerado em:  ' + new Date().toISOString(),
    'plataforma: ' + (capNativo() ? 'app nativo (Capacitor)' : 'navegador/PWA'),
    'plugins:    ' + diagPlugins(),
    'userAgent:  ' + navigator.userAgent,
    '─────────────────────────────────────────'
  ].join('\n');

  if (!_diag.length) return cab + '\n(nenhum evento registrado ainda)';
  return cab + '\n' + _diag.map(function(e) {
    return e.t.slice(11, 19) + '  ' + e.m;   /* só HH:MM:SS, a data está no cabeçalho */
  }).join('\n');
}

function renderDiagnostico() {
  var el = document.getElementById('diag-conteudo');
  if (el) el.textContent = diagTexto();
  var c = document.getElementById('diag-count');
  if (c) c.textContent = _diag.length + ' EVENTO(S) REGISTRADO(S)';
}

function copiarDiagnostico() {
  var falhou = function() { showToast('Não foi possível copiar. Use EXPORTAR.'); };
  if (!navigator.clipboard || !navigator.clipboard.writeText) { falhou(); return; }
  navigator.clipboard.writeText(diagTexto())
    .then(function() { showToast('Diagnóstico copiado.'); })
    .catch(falhou);
}

function exportarDiagnostico() {
  try {
    var blob = new Blob([diagTexto()], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'electric-budget-diagnostico-' + hojeLocal() + '.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
    showToast('Arquivo de diagnóstico gerado.');
  } catch (e) {
    console.error('exportarDiagnostico', e);
    showToast('Não foi possível gerar o arquivo.');
  }
}

function limparDiagnostico() {
  showConfirm('Apagar todo o log de diagnóstico?', function() {
    _diag = [];
    diagGravar();
    renderDiagnostico();
    showToast('Log limpo.');
  });
}

/* Botão da tela: roda o sync na hora e deixa o log aparecendo ao vivo. */
function diagRodarSync() {
  diag('── sync disparado manualmente pela tela de diagnóstico ──');
  sincronizarContatos(true).then(renderDiagnostico);
}

/* Erros que ninguém tratou também entram no log — inclusive os que
   acontecem no boot, antes de qualquer tela estar aberta. */
window.addEventListener('error', function(e) {
  diag('ERRO JS: ' + (e.message || '?') + ' @ '
     + String(e.filename || '?').split('/').pop() + ':' + (e.lineno || 0));
});
window.addEventListener('unhandledrejection', function(e) {
  diag('PROMISE REJEITADA:', e.reason instanceof Error ? e.reason : diagValor(e.reason));
});

/* ── CONFIRM ── */
var _confirmCb = null;
var _confirmCancelCb = null;
/* opts (opcional): { ok, cancelar, neutro } — rótulos dos botões; neutro tira
   o vermelho de "perigo" quando as duas escolhas são legítimas */
function showConfirm(msg, cb, cancelCb, opts) {
  opts = opts || {};
  document.getElementById('confirm-msg').textContent = msg;
  var bOk = document.getElementById('confirm-ok-btn');
  var bCancel = document.getElementById('confirm-cancel-btn');
  bOk.textContent = opts.ok || 'CONFIRMAR';
  bCancel.textContent = opts.cancelar || 'CANCELAR';
  bOk.classList.toggle('neutro', !!opts.neutro);
  document.getElementById('confirm-modal').classList.add('show');
  _confirmCb = cb;
  _confirmCancelCb = cancelCb || null;
}
function confirmOk() {
  document.getElementById('confirm-modal').classList.remove('show');
  var cb = _confirmCb;
  _confirmCb = null; _confirmCancelCb = null;
  if (cb) cb();
}
function confirmCancel() {
  document.getElementById('confirm-modal').classList.remove('show');
  var cb = _confirmCancelCb;
  _confirmCb = null; _confirmCancelCb = null;
  if (cb) cb();
}

/* ── MODAL DE TEXTO ──
   Substitui prompt(), que bloqueia o WebView do Capacitor.
   validar(valor) devolve string de erro, ou null se estiver ok. */
var _textoCb = null;
var _textoValidar = null;

function showTextoModal(titulo, valorInicial, validar, cb) {
  document.getElementById('texto-msg').textContent = titulo;
  var input = document.getElementById('texto-input');
  input.value = valorInicial || '';
  input.inputMode = 'text';
  document.getElementById('texto-erro').style.display = 'none';
  document.getElementById('texto-modal').classList.add('show');
  _textoCb = cb;
  _textoValidar = validar || null;
  setTimeout(function() { input.focus(); }, 50);
}
function textoOk() {
  var valor = document.getElementById('texto-input').value.trim();
  var erroEl = document.getElementById('texto-erro');
  var erro = _textoValidar ? _textoValidar(valor) : (valor ? null : 'Campo obrigatório.');
  if (erro) { erroEl.textContent = erro; erroEl.style.display = 'block'; return; }
  document.getElementById('texto-modal').classList.remove('show');
  var cb = _textoCb;
  _textoCb = null; _textoValidar = null;
  if (cb) cb(valor);
}
function textoCancel() {
  document.getElementById('texto-modal').classList.remove('show');
  _textoCb = null; _textoValidar = null;
}

/* ── MODAL VENCIMENTO (fluxo APROVAR — SPEC §8.1) ── */
var _vencCb = null;
/* opts (opcional): { titulo, botao, min } — sem opts é o fluxo APROVAR */
function showVencModal(cb, opts) {
  opts = opts || {};
  var input = document.getElementById('venc-input');
  input.value = '';
  input.min = opts.min || '';
  document.getElementById('venc-msg').textContent = opts.titulo || 'Data de vencimento do pagamento:';
  var btn = document.getElementById('venc-ok-btn');
  btn.textContent = opts.botao || 'APROVAR';
  btn.setAttribute('aria-label', opts.botao || 'Confirmar aprovação');
  document.getElementById('venc-erro').style.display = 'none';
  document.getElementById('venc-modal').classList.add('show');
  _vencCb = cb;
}
function vencOk() {
  var data = document.getElementById('venc-input').value;
  var min = document.getElementById('venc-input').min;
  var erro = document.getElementById('venc-erro');
  if (!data) { erro.textContent = 'Informe a data de vencimento.'; erro.style.display = 'block'; return; }
  if (min && data < min) {
    erro.textContent = 'Escolha uma data a partir de ' + min.split('-').reverse().join('/') + '.';
    erro.style.display = 'block'; return;
  }
  document.getElementById('venc-modal').classList.remove('show');
  if (_vencCb) _vencCb(data);
  _vencCb = null;
}
function vencCancel() {
  document.getElementById('venc-modal').classList.remove('show');
  _vencCb = null;
}

/* ================================================================
   ESTADO + PERSISTÊNCIA
   Fonte de verdade em memória, re-hidratada do IndexedDB na
   abertura. Toda mutação grava no banco; sucesso só é anunciado
   depois que a gravação resolve (SPEC §7.1).
   ================================================================ */

var clientes = [], materiais = [], agendamentos = [], pagamentos = [], orcamentos = [], arquivos = [];
var _dbOk = false;

var ERRO_SALVAR = 'Não foi possível salvar. Verifique o espaço do aparelho.';

function persistPut(store, obj, cb) {
  if (!_dbOk) {
    showToast('Armazenamento indisponível — alteração não será salva.');
    if (cb) cb();
    return;
  }
  dbPut(store, obj).then(function() { avisosMudaram(store, obj); if (cb) cb(); })
    .catch(function(e) { console.error('persistPut', store, e); showToast(ERRO_SALVAR); });
}

function persistDelete(store, id, cb) {
  if (!_dbOk) {
    showToast('Armazenamento indisponível — alteração não será salva.');
    if (cb) cb();
    return;
  }
  dbDelete(store, id).then(function() { avisosMudaram(store, id, true); if (cb) cb(); })
    .catch(function(e) { console.error('persistDelete', store, e); showToast(ERRO_SALVAR); });
}

/* ── CATÁLOGO INICIAL DE MATERIAIS ──
   Único seed que sobrou. Não é registro fictício: é uma lista de itens
   de eletricista que o usuário edita/apaga à vontade. Clientes, agenda,
   pagamentos e orçamentos nascem VAZIOS — nada de exemplo. */

var SEED_MATERIAIS = [
  { nome: 'Fio 2,5mm² Flexível',     unit: 'metro',   preco: 4.90,  cat: 'FIOS' },
  { nome: 'Fio 4mm² Flexível',       unit: 'metro',   preco: 7.20,  cat: 'FIOS' },
  { nome: 'Disjuntor 20A Bipolar',   unit: 'unidade', preco: 38.50, cat: 'DISJUNTORES' },
  { nome: 'Tomada 2P+T 10A',         unit: 'unidade', preco: 12.80, cat: 'TOMADAS' },
  { nome: 'Interruptor Simples',     unit: 'unidade', preco: 9.40,  cat: 'TOMADAS' },
  { nome: 'Eletroduto 3/4" Flexível',unit: 'metro',   preco: 3.15,  cat: 'FIOS' },
  { nome: 'Caixa de Passagem 4x4',   unit: 'unidade', preco: 5.60,  cat: 'OUTROS' }
];

function _comId(base) { return Object.assign({ id: novoId() }, base); }

/* ── LIMPEZA DOS DADOS DE EXEMPLO ──
   Apagar o seed do código não limpa quem JÁ abriu o app: os registros
   fictícios estão no IndexedDB do aparelho. A remoção roda uma vez no
   boot casando cada registro pela assinatura EXATA do antigo seed — se
   o usuário editou o registro, a assinatura não bate e nada é tocado. */

var DEMO_CLIENTES = [
  ['Carlos Mendonça',  '(55) 9 9812-3344'],
  ['Maria Aparecida',  '(55) 9 9701-5588'],
  ['Roberto Alves',    '(55) 9 9633-7721'],
  ['Fernanda Rocha',   '(55) 9 9455-0091'],
  ['João Paulo Souza', '(55) 9 9388-2267'],
  ['Ana Lima',         '(55) 9 9214-6630'],
  ['Pedro Costa',      '(55) 9 9960-1145'],
  ['Luciana Martins',  '(55) 9 9871-4409']
];

var DEMO_AGENDAMENTOS = [
  ['2026-06-30', '08:00', 'Instalação de quadro elétrico', 'Carlos Mendonça'],
  ['2026-06-30', '14:00', 'Vistoria pós-reforma',          'Roberto Alves'],
  ['2026-07-01', '09:30', 'Revisão geral – 3 cômodos',     'Maria Aparecida'],
  ['2026-07-01', '16:00', 'Instalação de tomadas',         'Fernanda Rocha']
];

var DEMO_PAGAMENTOS = [
  ['Instalação de quadro elétrico',      580.00,  '2026-06-26'],
  ['Rede elétrica – galpão',             1320.00, '2026-06-10'],
  ['Revisão geral – 3 cômodos',          270.00,  '2026-06-20'],
  ['Instalação de tomadas – escritório', 390.00,  '2026-06-28']
];

function _bateAssinatura(listas, valores) {
  for (var i = 0; i < listas.length; i++) {
    var ok = true;
    for (var j = 0; j < valores.length; j++) {
      if (String(listas[i][j]) !== String(valores[j])) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

function _ehClienteDemo(c) {
  return !!c && _bateAssinatura(DEMO_CLIENTES, [c.nome, c.telefone]);
}
function _ehAgendamentoDemo(a) {
  return !!a && _bateAssinatura(DEMO_AGENDAMENTOS, [a.data, a.hora, a.desc, a.cliente]);
}
function _ehPagamentoDemo(p) {
  return !!p && !p.orcamentoId
    && _bateAssinatura(DEMO_PAGAMENTOS, [p.servico, p.valor, p.dataVencimento]);
}

/* Monta a lista de exclusões a partir do que está no banco.
   Retorna [{ store, key }] pronto pro dbDeleteMany. */
function _alvosDemo(dados) {
  var alvos = [];
  dados.clientes.forEach(function(c) { if (_ehClienteDemo(c)) alvos.push({ store: 'clientes', key: c.id }); });
  dados.agendamentos.forEach(function(a) { if (_ehAgendamentoDemo(a)) alvos.push({ store: 'agendamentos', key: a.id }); });
  dados.pagamentos.forEach(function(p) { if (_ehPagamentoDemo(p)) alvos.push({ store: 'pagamentos', key: p.id }); });
  return alvos;
}

var DEMO_PREF_KEY = 'demo-limpo';

/* one-shot no boot — silencioso, roda antes do primeiro render */
function limparDadosExemploUmaVez() {
  if (!_dbOk) return Promise.resolve(0);
  return dbGet('preferencias', DEMO_PREF_KEY).then(function(pref) {
    if (pref && pref.value) return 0;
    return _removerDemo().then(function(n) {
      return dbPut('preferencias', { key: DEMO_PREF_KEY, value: 1 }).then(function() { return n; });
    });
  }).catch(function(e) { diag('demo: limpeza falhou →', e); return 0; });
}

function _removerDemo() {
  return Promise.all([dbAll('clientes'), dbAll('agendamentos'), dbAll('pagamentos')])
    .then(function(r) {
      var alvos = _alvosDemo({ clientes: r[0], agendamentos: r[1], pagamentos: r[2] });
      if (alvos.length === 0) return 0;
      return dbDeleteMany(alvos).then(function() {
        diag('demo: ' + alvos.length + ' registro(s) de exemplo removidos');
        return alvos.length;
      });
    });
}

/* botão no perfil — reexecuta mesmo com a flag já marcada */
function limparDadosExemplo() {
  if (!_dbOk) { showToast('Armazenamento indisponível.'); return; }
  showConfirm('Remover os clientes, compromissos e pagamentos de exemplo que vieram com o app?', function() {
    _removerDemo().then(function(n) {
      if (n === 0) { showToast('Nenhum dado de exemplo encontrado.'); return; }
      return loadAll().then(function() {
        refreshPickerBotoes();
        renderHome(); atualizarBadgeSino();
        showToast(n + ' registro(s) de exemplo removidos.');
      });
    }).catch(function(e) {
      console.error('limparDemo', e);
      showToast('Não foi possível remover os dados de exemplo.');
    });
  });
}

/* Seed idempotente: só semeia store vazio (SPEC §4.2) */
function seedIfEmpty() {
  return dbCount('materiais').then(function(n) {
    if (n === 0) return Promise.all(SEED_MATERIAIS.map(function(m) { return dbPut('materiais', _comId(m)); }));
  });
}

/* Degradação sem IndexedDB: app roda em memória e avisa (SPEC §7.1) */
function seedMemory() {
  clientes = [];
  materiais = SEED_MATERIAIS.map(_comId);
  agendamentos = [];
  pagamentos = [];
  orcamentos = [];
  arquivos = [];
}

function loadAll() {
  return Promise.all([
    dbAll('clientes'), dbAll('materiais'), dbAll('orcamentos'),
    dbAll('agendamentos'), dbAll('pagamentos'), dbAll('arquivos')
  ]).then(function(r) {
    clientes = r[0]; materiais = r[1]; orcamentos = r[2];
    agendamentos = r[3]; pagamentos = r[4]; arquivos = r[5];
  });
}

/* ── CLIENTES: helpers ── */

function clienteById(id) {
  for (var i = 0; i < clientes.length; i++) if (clientes[i].id === id) return clientes[i];
  return null;
}
function clienteNome(id) {
  var c = clienteById(id);
  return c ? c.nome : 'Cliente';
}

function clientePorNome(nome) {
  for (var i = 0; i < clientes.length; i++) if (clientes[i].nome === nome) return clientes[i];
  return null;
}

/* ── COMPROMISSO ↔ CLIENTE ──
   O compromisso guarda `clienteId` e, como reserva, o nome (`cliente`):
   o seletor aceita nome digitado sem cadastro, e backups antigos só têm
   o nome. Exibir e navegar sempre passam por aqui. */
function normNome(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function clienteDoAg(a) {
  if (!a) return null;
  if (a.clienteId) {
    var c = clienteById(a.clienteId);
    if (c) return c;
  }
  var alvo = normNome(a.cliente);
  if (!alvo) return null;
  for (var i = 0; i < clientes.length; i++) if (normNome(clientes[i].nome) === alvo) return clientes[i];
  return null;
}

function nomeClienteAg(a) {
  var c = a && a.clienteId ? clienteById(a.clienteId) : null;
  return c ? c.nome : ((a && a.cliente) || '');
}

/* Vincula pelo nome quem ainda não tem id (só com UM cliente de mesmo
   nome — homônimo fica sem vínculo) e atualiza o nome guardado de quem
   foi renomeado. Idempotente: roda em todo boot. Devolve o que mudou,
   pra gravar e reagendar as notificações (o texto leva o nome). */
function vincularAgendamentos(ags, clis) {
  var porNome = {}, porId = {};
  clis.forEach(function(c) {
    porId[c.id] = c;
    var k = normNome(c.nome);
    porNome[k] = porNome.hasOwnProperty(k) ? null : c;
  });
  var mudou = [];
  ags.forEach(function(a) {
    var c = a.clienteId ? porId[a.clienteId] : null;
    var vinculou = false;
    if (!c && !a.clienteId) {
      var k = normNome(a.cliente);
      c = (k && porNome.hasOwnProperty(k)) ? porNome[k] : null;
      if (c) { a.clienteId = c.id; vinculou = true; }
    }
    if (!c) return;
    if (a.cliente !== c.nome) { a.cliente = c.nome; vinculou = true; }
    if (vinculou) mudou.push(a);
  });
  return mudou;
}

/* aplica vincularAgendamentos no estado do app: grava e reagenda os
   lembretes nativos de quem mudou (o texto deles leva o nome) */
function sincronizarVinculoAgendamentos() {
  var mud = vincularAgendamentos(agendamentos, clientes);
  if (!mud.length) return Promise.resolve();
  diag('agenda: ' + mud.length + ' compromisso(s) vinculado(s)/renomeado(s)');
  mud.forEach(function(a) { if (!a.concluido && !a.naoAconteceu) agendarNotificacoesAg(a); });
  if (!_dbOk) return Promise.resolve();
  return dbPutMany(mud.map(function(a) { return { store: 'agendamentos', obj: a }; }))
    .catch(function(e) { diag('agenda: falha ao gravar vínculos', e); });
}

/* perfil do cliente: próximos em ordem crescente, passados do mais recente */
function compromissosDoCliente(c, ags, agoraMs) {
  var proximos = [], passados = [];
  agendamentosDoCliente(c, ags).forEach(function(a) {
    (dataHoraMs(a) >= agoraMs ? proximos : passados).push(a);
  });
  proximos.sort(function(x, y) { return dataHoraMs(x) - dataHoraMs(y); });
  passados.sort(function(x, y) { return dataHoraMs(y) - dataHoraMs(x); });
  return { proximos: proximos, passados: passados };
}

/* compromisso do orçamento: o em aberto mais próximo; sem nenhum em
   aberto, o mais recente (pra mostrar que o serviço já foi feito) */
function agendamentoDoOrcamento(orcId, ags) {
  var doOrc = ags.filter(function(a) { return a.orcamentoId === orcId; });
  if (!doOrc.length) return null;
  var abertos = doOrc.filter(function(a) { return !a.concluido && !a.naoAconteceu; });
  var base = abertos.length ? abertos : doOrc;
  base.sort(function(x, y) { return dataHoraMs(x) - dataHoraMs(y); });
  return abertos.length ? base[0] : base[base.length - 1];
}

/* exclusão em cascata: pelo id, ou pelo nome quando o compromisso não tem id */
function agendamentosDoCliente(c, ags) {
  var alvo = normNome(c.nome);
  return ags.filter(function(a) {
    return a.clienteId ? a.clienteId === c.id : normNome(a.cliente) === alvo;
  });
}

/* ================================================================
   PAGAMENTOS
   ================================================================ */

/* ── RECEBIMENTOS PARCIAIS ──
   Um pagamento tem `valor` (o combinado) e uma lista `recebimentos`
   [{ id, valor, data, forma }]. Recebido = soma da lista; saldo = valor −
   recebido; quitado quando o saldo zera. `p.status`/`p.dataPagamento`
   continuam existindo e são mantidos em sincronia, porque recibo,
   relatório e backup antigos leem esses campos.

   Registro anterior aos parciais não tem a lista: 'pago' vale como um
   recebimento cheio na data de pagamento. */

var EPS = 0.004;   /* tolerância de centavo nas comparações de saldo */

function recebimentosDe(p) {
  if (!p) return [];
  if (Array.isArray(p.recebimentos) && p.recebimentos.length) return p.recebimentos;
  if (p.status === 'pago') {
    return [{ id: p.id, valor: p.valor, data: p.dataPagamento || hojeLocal(), forma: p.forma || null }];
  }
  return [];
}

function totalRecebido(p) {
  return round2(recebimentosDe(p).reduce(function(s, r) { return s + (Number(r.valor) || 0); }, 0));
}

function saldoPagamento(p) {
  return round2((Number(p && p.valor) || 0) - totalRecebido(p));
}

/* única fonte do "a receber": só o saldo ainda em aberto de cada pagamento */
function totalEmAberto(lista) {
  return round2((lista || []).reduce(function(s, p) {
    var sd = saldoPagamento(p);
    return s + (sd > EPS ? sd : 0);
  }, 0));
}

function resumoAReceber(lista, hojeISO) {
  var limite = somaDiasISO(hojeISO, 7);
  var atrasados = 0, venceSemana = 0;
  (lista || []).forEach(function(p) {
    var st = statusPagamento(p);
    if (st === 'atrasado') atrasados++;
    else if (st === 'pendente' && p.dataVencimento &&
             p.dataVencimento >= hojeISO && p.dataVencimento <= limite) venceSemana++;
  });
  return { total: totalEmAberto(lista), atrasados: atrasados, venceSemana: venceSemana };
}

function ehParcial(p) {
  return totalRecebido(p) > EPS && saldoPagamento(p) > EPS;
}

/* 'atrasado' derivado no render — nunca salvo (SPEC §8.1) */
function statusPagamento(p) {
  if (saldoPagamento(p) <= EPS) return 'pago';
  return (p.dataVencimento && p.dataVencimento < hojeLocal()) ? 'atrasado' : 'pendente';
}

/* mantém os campos legados coerentes com a lista de recebimentos */
function sincronizarStatusPagamento(p) {
  var recs = Array.isArray(p.recebimentos) ? p.recebimentos : [];
  if (saldoPagamento(p) <= EPS) {
    p.status = 'pago';
    p.dataPagamento = recs.length
      ? recs.map(function(r) { return r.data; }).sort().pop()
      : (p.dataPagamento || hojeLocal());
    if (!p.forma && recs.length) p.forma = recs[recs.length - 1].forma || p.forma;
  } else {
    p.status = 'pendente';
    p.dataPagamento = null;
  }
  return p;
}

/* Prorrogar: muda o vencimento e guarda a PRIMEIRA data combinada, para o
   histórico não perder que o cliente já atrasou uma vez. */
function prorrogarVencimento(p, novaData) {
  var n = Object.assign({}, p);
  n.vencimentoOriginal = p.vencimentoOriginal || p.dataVencimento;
  n.dataVencimento = novaData;
  return n;
}

function amanhaLocal() {
  var d = new Date(); d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function prorrogarPagamento(id) {
  var idx = -1;
  for (var i = 0; i < pagamentos.length; i++) if (pagamentos[i].id === id) idx = i;
  if (idx < 0) return;
  showVencModal(function(data) {
    var novo = prorrogarVencimento(pagamentos[idx], data);
    persistPut('pagamentos', novo, function() {
      pagamentos[idx] = novo;
      showToast('Vencimento prorrogado para ' + data.split('-').reverse().join('/') + '.');
      renderPagamentos(); renderPaySummary(); renderHome(); atualizarBadgeSino();
      if (_orcDetalheId) renderOrcDetalhe();
      var tn = document.getElementById('screen-notificacoes');
      if (tn && tn.classList.contains('active')) renderNotificacoes();
    });
  }, { titulo: 'Nova data de vencimento:', botao: 'PRORROGAR', min: amanhaLocal() });
}

function linhaProrrogado(p) {
  if (!p.vencimentoOriginal || p.vencimentoOriginal === p.dataVencimento) return '';
  return '<div class="pay-prorrogado">Vence ' + String(p.dataVencimento).split('-').reverse().join('/')
    + ' · prorrogado de ' + p.vencimentoOriginal.split('-').reverse().join('/') + '</div>';
}

var _lblPag = { pendente: 'COBRAR AGORA', atrasado: 'ENVIAR AVISO', pago: 'VER RECIBO' };
var _btnPag = { pendente: 'cobrar', atrasado: 'aviso', pago: '' };

var _payExpandido = null;   /* id do cartão aberto (um por vez) */

function payAlternarCartao(id) {
  _payExpandido = _payExpandido === id ? null : id;
  renderPagamentos();
}

function renderPagamentos() {
  var list = document.getElementById('pay-list');
  if (!list) return;
  var activeChip = document.querySelector('#screen-pagamentos .filter-chip.active');
  var filtro = activeChip ? activeChip.textContent : 'TODOS';

  var items = pagamentos.filter(function(p) {
    if (filtro === 'TODOS') return true;
    if (filtro === 'ESTE MÊS') return (p.dataVencimento || '').indexOf(mesAtualPrefixo()) === 0;
    if (filtro === 'PARCIAL') return ehParcial(p);
    return statusPagamento(p) === filtro.toLowerCase();
  });

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum pagamento encontrado.</div>';
    return;
  }

  list.innerHTML = items.map(function(p) {
    var st = statusPagamento(p);
    var recebido = totalRecebido(p);
    var saldo = saldoPagamento(p);
    var parcial = ehParcial(p);

    var badges = '<span class="status-badge ' + st + '">' + st.toUpperCase() + '</span>';
    if (parcial) badges = '<span class="status-badge parcial">PARCIAL</span>' + badges;

    /* barra + linha de saldo só aparecem quando há algo recebido em aberto */
    var progresso = '';
    if (recebido > EPS) {
      var pct = Math.min(100, Math.round(recebido / (p.valor || 1) * 100));
      progresso = '<div class="pay-progress" aria-hidden="true"><div class="pay-progress-fill" style="width:' + pct + '%"></div></div>'
        + '<div class="pay-saldo-row">'
        +   '<span class="pay-saldo-ok">Recebido ' + fmtBR(recebido) + '</span>'
        +   (saldo > EPS ? '<span class="pay-saldo-falta">Falta ' + fmtBR(saldo) + '</span>' : '<span class="pay-saldo-ok">Quitado</span>')
        + '</div>';
    }

    var historico = '';
    var recs = Array.isArray(p.recebimentos) ? p.recebimentos : [];
    if (recs.length) {
      historico = '<div class="pay-recs">' + recs.map(function(r) {
        return '<div class="pay-rec-linha">'
          + '<span>' + String(r.data || '').split('-').reverse().join('/')
          + (r.forma ? ' · ' + esc(r.forma) : '') + '</span>'
          + '<span>' + fmtBR(r.valor) + '</span></div>';
      }).join('') + '</div>';
    }

    /* ação principal (amarela) + secundárias (contorno) — só aparecem ao tocar no cartão */
    var idq = '\'' + p.id + '\'';
    var sec = function(cls, fn, txt) { return '<button class="pay-sec ' + cls + '" onclick="' + fn + '(' + idq + ')">' + txt + '</button>'; };
    var principal, secundarias;
    if (st === 'pago') {
      principal = '<button class="pay-principal" onclick="verRecibo(' + idq + ')">VER RECIBO</button>';
      secundarias = recs.length ? sec('desfazer', 'desfazerRecebimento', 'DESFAZER ÚLTIMO') : '';
    } else {
      principal = '<button class="pay-principal" onclick="abrirReceber(' + idq + ')">REGISTRAR RECEBIMENTO</button>';
      secundarias = sec('cobrar', 'cobrarPagamento', _lblPag[st])
        + (st === 'atrasado' ? sec('prorrogar', 'prorrogarPagamento', 'PRORROGAR') : '')
        + sec('quitar', 'marcarPago', 'QUITAR ' + fmtBR(saldo))
        + (recebido > EPS ? sec('recibo', 'verRecibo', 'RECIBO PARCIAL') + sec('desfazer', 'desfazerRecebimento', 'DESFAZER ÚLTIMO') : '');
    }
    var aberto = _payExpandido === p.id;
    var botoes = principal + (secundarias ? '<div class="pay-sec-row">' + secundarias + '</div>' : '');

    /* situação ao lado do serviço: vence / venceu / pago em / falta */
    var dm = function(iso) { return String(iso || '').split('-').reverse().slice(0, 2).join('/'); };
    var ultimoRec = recs.length ? recs[recs.length - 1].data : '';
    var situacao = st === 'pago' ? (ultimoRec ? 'pago ' + dm(ultimoRec) : 'pago')
      : parcial && saldo > EPS ? 'falta ' + fmtBR(saldo)
      : p.dataVencimento ? (st === 'atrasado' ? 'venceu ' : 'vence ') + dm(p.dataVencimento)
      : '';
    var sub = esc(p.servico) + (situacao ? ' · ' + esc(situacao) : '');

    return '<div class="pay-item-card' + (aberto ? ' aberto' : '') + '" data-id="' + esc(p.id) + '" role="button" aria-expanded="' + aberto + '" '
      + 'onclick="payAlternarCartao(' + idq + ')">'
      + '<div class="pay-item-top">'
      + '<div class="pay-item-esq"><div class="pay-item-name">' + esc(clienteNome(p.clienteId)) + '</div>'
      + '<div class="pay-item-servico">' + sub + '</div></div>'
      + '<div class="pay-item-dir"><div class="pay-item-valor">' + fmtBR(p.valor) + '</div>'
      + '<div class="pay-item-selos">' + badges + '</div></div>'
      + '</div>'
      + progresso
      + (aberto ? '<div class="pay-item-acoes" onclick="event.stopPropagation()">'
        + linhaProrrogado(p) + historico + botoes + '</div>' : '')
      + '</div>';
  }).join('');
}

function renderPaySummary() {
  var hoje = hojeLocal();
  var d = new Date(); d.setDate(d.getDate() - 7);
  var p7 = function(n) { return String(n).padStart(2, '0'); };
  var seteAtras = d.getFullYear() + '-' + p7(d.getMonth() + 1) + '-' + p7(d.getDate());

  var semana = 0, mes = 0;
  pagamentos.forEach(function(p) {
    recebimentosDe(p).forEach(function(r) {
      if (!r.data) return;
      if (r.data >= seteAtras && r.data <= hoje) semana += Number(r.valor) || 0;
      if (r.data.indexOf(mesAtualPrefixo()) === 0) mes += Number(r.valor) || 0;
    });
  });
  var e1 = document.getElementById('pay-sum-semana'); if (e1) e1.textContent = relBR(semana);
  var e2 = document.getElementById('pay-sum-mes');    if (e2) e2.textContent = relBR(mes);

  /* com centavos, igual ao Início e ao relatório (mesmo número nas três telas) */
  var aberto = totalEmAberto(pagamentos);
  var e3 = document.getElementById('pay-sum-aberto'); if (e3) e3.textContent = relBR(aberto);
}

function filterPagamentos(el) {
  document.querySelectorAll('#screen-pagamentos .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
  renderPagamentos();
}

function selectForma(el) {
  document.querySelectorAll('#pay-forma-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
}

function selectStatusPag(el) {
  document.querySelectorAll('#pay-status-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
}

function salvarPagamento() {
  var clienteId = pickerClienteId('pay');
  var servico = document.getElementById('pay-servico-input').value.trim();
  var valorRaw = document.getElementById('pay-valor-input').value;
  var valor = moedaParaNumero(valorRaw);
  var data = document.getElementById('pay-data-input').value;
  var formaEl = document.querySelector('#pay-forma-row .filter-chip.active');
  var statusEl = document.querySelector('#pay-status-row .filter-chip.active');
  var erro = document.getElementById('pay-erro');

  if (!clienteId) { erro.textContent = 'Selecione um cliente.'; erro.style.display = 'block'; return; }
  if (!servico) { erro.textContent = 'Informe o serviço.'; erro.style.display = 'block'; return; }
  if (!valorRaw || isNaN(valor) || valor <= 0) { erro.textContent = 'Informe um valor válido.'; erro.style.display = 'block'; return; }
  /* parte de material (opcional): vazio = tudo mão de obra no relatório */
  var matRaw = document.getElementById('pay-material-input').value;
  var materialValor = matRaw ? moedaParaNumero(matRaw) : null;
  if (materialValor !== null && (isNaN(materialValor) || materialValor < 0 || materialValor > valor + EPS)) {
    erro.style.display = 'none';
    var matErro = document.getElementById('pay-material-erro');
    matErro.textContent = 'O material não pode passar do valor do pagamento.';
    matErro.style.display = 'flex';
    document.getElementById('pay-material-input').setAttribute('aria-invalid', 'true');
    return;
  }
  limparErroMaterial();
  if (!data) { erro.textContent = 'Informe o vencimento.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  var status = statusEl ? statusEl.textContent.toLowerCase() : 'pago';
  var pag = {
    id: novoId(),
    clienteId: clienteId,
    orcamentoId: null,
    servico: servico,
    valor: valor,
    materialValor: materialValor === null ? null : round2(materialValor),
    status: status,
    forma: formaEl ? formaEl.textContent : 'PIX',
    dataVencimento: data,
    dataPagamento: status === 'pago' ? hojeLocal() : null,
    recebimentos: status === 'pago'
      ? [{ id: novoId(), valor: valor, data: hojeLocal(), forma: formaEl ? formaEl.textContent : 'PIX' }]
      : []
  };

  pagamentos.unshift(pag);
  persistPut('pagamentos', pag, function() {
    showToast('Pagamento registrado!');
    setPickerCliente('pay', '');
    document.getElementById('pay-servico-input').value = '';
    document.getElementById('pay-valor-input').value = '';
    document.getElementById('pay-material-input').value = '';
    limparErroMaterial();
    document.getElementById('pay-data-input').value = '';
    document.querySelectorAll('#pay-forma-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
    document.querySelector('#pay-forma-row .filter-chip').classList.add('active');
    document.querySelectorAll('#pay-status-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
    document.querySelector('#pay-status-row .filter-chip').classList.add('active');
    if (voltaAoPerfilAposSalvar(_navStack)) {
      /* cobrança criada pelo perfil do cliente: volta pra ele (goTo re-renderiza) */
      navBack();
    } else {
      /* zera a pilha como troca de aba: o formulário não fica pro voltar */
      irParaAba('screen-pagamentos');
    }
  });
}

/* O formulário foi aberto por cima do perfil do cliente (NOVA COBRANÇA)? */
function voltaAoPerfilAposSalvar(pilha) {
  var n = pilha.length;
  return n >= 2 && pilha[n - 1] === 'screen-novo-pagamento' && pilha[n - 2] === 'screen-perfil-cliente';
}

/* erro do campo de material: some assim que o valor é corrigido */
function limparErroMaterial() {
  var e = document.getElementById('pay-material-erro');
  if (e) { e.style.display = 'none'; e.textContent = ''; }
  var i = document.getElementById('pay-material-input');
  if (i) i.removeAttribute('aria-invalid');
}

function pagamentoById(id) {
  for (var i = 0; i < pagamentos.length; i++) if (pagamentos[i].id === id) return pagamentos[i];
  return null;
}

/* ── BAIXA (total ou parcial) ──
   Toda baixa vira um item em p.recebimentos; quitar é só um recebimento
   do saldo inteiro. Assim "recebi 500 de 1100, faltam 600" e "recebi
   tudo" percorrem o mesmo caminho e o histórico nunca some. */

function aplicarRecebimento(p, valor, data, forma, aoTerminar) {
  if (!Array.isArray(p.recebimentos)) {
    /* migra o registro legado: 'pago' antigo vira o primeiro recebimento */
    p.recebimentos = (p.status === 'pago')
      ? [{ id: novoId(), valor: round2(p.valor), data: p.dataPagamento || hojeLocal(), forma: p.forma || null }]
      : [];
  }
  p.recebimentos.push({ id: novoId(), valor: round2(valor), data: data, forma: forma || null });
  sincronizarStatusPagamento(p);
  persistPut('pagamentos', p, function() {
    var saldo = saldoPagamento(p);
    showToast(saldo > EPS
      ? 'Recebido ' + fmtBR(valor) + ' · faltam ' + fmtBR(saldo)
      : 'Pagamento quitado!');
    if (saldo <= EPS) mostrarCheck('Pago!');
    renderPagamentos(); renderPaySummary(); renderHome(); atualizarBadgeSino();
    /* a baixa pode ter saído da tela do orçamento aprovado (ou da lista) —
       aquelas telas mostram saldo e precisam refletir na hora */
    if (_orcDetalheId) renderOrcDetalhe();
    renderListaOrcamentos();
    if (_perfilClienteAtivo()) renderPerfilCliente();
    if (aoTerminar) aoTerminar();
  });
}

/* QUITAR — baixa o saldo restante de uma vez (SPEC §8.1) */
function marcarPago(id) {
  var p = pagamentoById(id);
  if (!p) return;
  var saldo = saldoPagamento(p);
  if (saldo <= EPS) return;
  showConfirm('Confirmar recebimento de ' + fmtBR(saldo) + ' de ' + clienteNome(p.clienteId) + '?', function() {
    /* não fabrica forma: se veio de orçamento aprovado forma é null,
       e o recibo apenas omite o método em vez de mentir 'PIX' */
    aplicarRecebimento(p, saldo, hojeLocal(), p.forma || null);
  });
}

/* Desfaz o último recebimento — erro de digitação é o caso comum */
function desfazerRecebimento(id) {
  var p = pagamentoById(id);
  if (!p) return;
  if (!Array.isArray(p.recebimentos) || p.recebimentos.length === 0) {
    /* pago no modelo antigo: desfazer devolve o pagamento a pendente */
    if (p.status !== 'pago') return;
    showConfirm('Desfazer a baixa de ' + fmtBR(p.valor) + '?', function() {
      p.recebimentos = [];
      sincronizarStatusPagamento(p);
      persistPut('pagamentos', p, function() {
        showToast('Baixa desfeita.');
        renderPagamentos(); renderPaySummary(); renderHome(); atualizarBadgeSino();
        if (_orcDetalheId) renderOrcDetalhe();
        renderListaOrcamentos();
      });
    });
    return;
  }
  var ultimo = p.recebimentos[p.recebimentos.length - 1];
  showConfirm('Desfazer o recebimento de ' + fmtBR(ultimo.valor) + ' em '
    + String(ultimo.data || '').split('-').reverse().join('/') + '?', function() {
    p.recebimentos.pop();
    sincronizarStatusPagamento(p);
    persistPut('pagamentos', p, function() {
      showToast('Recebimento desfeito.');
      renderPagamentos(); renderPaySummary(); renderHome(); atualizarBadgeSino();
      if (_orcDetalheId) renderOrcDetalhe();
      renderListaOrcamentos();
    });
  });
}

/* ── MODAL DE RECEBIMENTO PARCIAL ── */

var _recebeId = null;

function abrirReceber(id) {
  var p = pagamentoById(id);
  if (!p) return;
  var modal = document.getElementById('receber-modal');
  if (!modal) { marcarPago(id); return; }
  _recebeId = id;

  var saldo = saldoPagamento(p);
  document.getElementById('receber-resumo').innerHTML =
    '<div class="receber-linha"><span>' + esc(clienteNome(p.clienteId)) + '</span><span></span></div>'
    + '<div class="receber-linha"><span>Total combinado</span><span>' + fmtBR(p.valor) + '</span></div>'
    + '<div class="receber-linha"><span>Já recebido</span><span>' + fmtBR(totalRecebido(p)) + '</span></div>'
    + '<div class="receber-linha destaque"><span>Falta</span><span>' + fmtBR(saldo) + '</span></div>';

  document.getElementById('receber-valor').value = numeroParaMoeda(saldo);
  document.getElementById('receber-data').value = hojeLocal();
  document.getElementById('receber-erro').style.display = 'none';

  /* pré-seleciona a forma que o pagamento já tem, se houver */
  var chips = document.querySelectorAll('#receber-forma-row .filter-chip');
  var achou = false;
  chips.forEach(function(c) {
    var on = !!p.forma && c.textContent === p.forma;
    c.classList.toggle('active', on);
    if (on) achou = true;
  });
  if (!achou && chips.length) chips[0].classList.add('active');

  modal.classList.add('show');
}

function selectFormaReceber(el) {
  document.querySelectorAll('#receber-forma-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
}

function receberOk() {
  var p = pagamentoById(_recebeId);
  var erro = document.getElementById('receber-erro');
  if (!p) { receberCancel(); return; }

  var bruto = document.getElementById('receber-valor').value;
  var valor = moedaParaNumero(bruto);
  var data = document.getElementById('receber-data').value;
  var formaEl = document.querySelector('#receber-forma-row .filter-chip.active');

  if (!bruto || isNaN(valor) || valor <= 0) {
    erro.textContent = 'Informe um valor válido.'; erro.style.display = 'block'; return;
  }
  if (valor - saldoPagamento(p) > EPS) {
    erro.textContent = 'Valor maior que o saldo em aberto (' + fmtBR(saldoPagamento(p)) + ').';
    erro.style.display = 'block'; return;
  }
  if (!data) { erro.textContent = 'Informe a data do recebimento.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  var forma = formaEl ? formaEl.textContent : null;
  var id = _recebeId;
  receberCancel();
  aplicarRecebimento(pagamentoById(id), valor, data, forma);
}

function receberCancel() {
  _recebeId = null;
  var m = document.getElementById('receber-modal');
  if (m) m.classList.remove('show');
}

/* COBRAR não muda status — só avisa o cliente via WhatsApp (SPEC §8.1) */
function telefoneWhatsApp(tel) {
  var digitos = String(tel || '').replace(/\D/g, '');
  if (!digitos) return null;
  /* número BR sem código do país (até 11 dígitos: DDD + 9 dígitos) → prefixa 55 */
  if (digitos.length <= 11) digitos = '55' + digitos;
  return digitos;
}

function cobrarPagamento(id) {
  var p = pagamentoById(id);
  if (!p) return;
  var c = clienteById(p.clienteId);
  var fone = c ? telefoneWhatsApp(c.telefone) : null;
  if (!fone) {
    showToast('Cliente sem telefone cadastrado.');
    return;
  }
  var parts = (p.dataVencimento || '').split('-');
  var vencFmt = parts.length === 3 ? parts[2] + '/' + parts[1] + '/' + parts[0] : '';
  var atrasado = statusPagamento(p) === 'atrasado';
  var saldo = saldoPagamento(p);
  /* num parcial cobrar o valor cheio soa como se o que já entrou tivesse
     sumido — a mensagem cobra o saldo e credita o que foi pago */
  var detalheParcial = ehParcial(p)
    ? ' (de ' + fmtBR(p.valor) + ', já recebi ' + fmtBR(totalRecebido(p)) + ')'
    : '';
  var msg = 'Olá, ' + (c.nome.split(' ')[0]) + '! '
    + (atrasado
        ? 'Passando para lembrar do pagamento de ' + fmtBR(saldo) + detalheParcial + ' referente a "' + p.servico + '", vencido em ' + vencFmt + '. '
        : 'Segue a cobrança de ' + fmtBR(saldo) + detalheParcial + ' referente a "' + p.servico + '", com vencimento em ' + vencFmt + '. ')
    + 'Qualquer dúvida estou à disposição. Obrigado!';
  window.open('https://wa.me/' + fone + '?text=' + encodeURIComponent(msg), '_blank');
}

/* ── ENTREGA DO PDF (§3 / F7) ──
   No navegador o par <a download> + window.open(blob:) resolve. No
   WebView do Android nenhum dos dois funciona: `download` é ignorado e
   blob: não é URL que outro app consiga abrir — por isso o PDF "não
   salvava nem abria" no APK. No nativo o arquivo vai pro disco pelo
   Filesystem e é aberto pelo FileOpener (FileProvider), com Share como
   plano B.

   Antes de gravar, o usuário confere/edita o nome do arquivo; o que for
   gravado fica registrado no store 'arquivos' e aparece na aba PDFs. */

function pluginFilesystem() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) || null;
}
function pluginFileOpener() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FileOpener) || null;
}
function pluginShare() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share) || null;
}
function pluginPdf() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.EbPdf) || null;
}

/* Envio do PDF pelo EbPdf (tipo application/pdf fixo — é o que faz o
   WhatsApp mostrar a miniatura da 1ª página no chat). APK antigo sem o
   plugin, ou falha nele, cai no Share do Capacitor. */
function enviarPdfNativo(uri, nomeArq, titulo) {
  var shareCapacitor = function() {
    var SH = pluginShare();
    if (!SH) return Promise.reject(new Error('Share ausente'));
    return SH.share({ title: nomeArq, url: uri, dialogTitle: titulo });
  };
  var EP = pluginPdf();
  if (!EP || typeof EP.compartilhar !== 'function') return shareCapacitor();
  return EP.compartilhar({ url: uri, titulo: titulo }).catch(function(e) {
    diag('pdf: EbPdf falhou, tentando Share', e);
    return shareCapacitor();
  });
}

/* ── NOME DO ARQUIVO ──
   Tira o que Android/FAT não aceitam em nome de arquivo. Sem isso uma
   barra vinda do nome do cliente vira "subpasta" e a escrita falha. */
function sanitizarNomeArq(nome) {
  var n = String(nome || '')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+/, '')
    .replace(/[\s.]+$/, '');
  return n.slice(0, 60);
}

/* "João da Silva" → "JoaoDaSilva": sem acento, sem espaço, só [A-Za-z0-9],
   para o nome não quebrar no WhatsApp nem no Android. */
function camelArquivo(txt) {
  return String(txt || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/).filter(Boolean)
    .map(function(p) { return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); })
    .join('').slice(0, 40);
}

/* Padrão pedido: NomeCliente_NomeServico_DDMMAAAA (sem .pdf). */
function nomePdfPadrao(cliente, servico, dataISO) {
  var d = String(dataISO || '').split('-');
  var data = d.length === 3 ? d[2] + d[1] + d[0] : '';
  return [camelArquivo(cliente) || 'Cliente', camelArquivo(servico) || 'Servico', data]
    .filter(Boolean).join('_');
}

var _arqNomeCb = null;

function showNomeArqModal(nomeSugerido, cb) {
  var inp = document.getElementById('arq-nome-input');
  var modal = document.getElementById('arq-nome-modal');
  if (!inp || !modal) { cb(sanitizarNomeArq(nomeSugerido) + '.pdf'); return; }
  _arqNomeCb = cb;
  inp.value = sanitizarNomeArq(nomeSugerido);
  document.getElementById('arq-nome-erro').style.display = 'none';
  modal.classList.add('show');
  setTimeout(function() { try { inp.focus(); inp.select(); } catch (e) {} }, 60);
}

function arqNomeOk() {
  var limpo = sanitizarNomeArq((document.getElementById('arq-nome-input') || {}).value);
  var erro = document.getElementById('arq-nome-erro');
  if (!limpo) {
    erro.textContent = 'Informe um nome válido para o arquivo.';
    erro.style.display = 'block';
    return;
  }
  var cb = _arqNomeCb; _arqNomeCb = null;
  document.getElementById('arq-nome-modal').classList.remove('show');
  if (cb) cb(limpo + '.pdf');
}

function arqNomeCancel() {
  _arqNomeCb = null;
  var m = document.getElementById('arq-nome-modal');
  if (m) m.classList.remove('show');
}

/* ── REGISTRO DOS PDFs GERADOS (aba PDFs) ──
   Guarda só metadado — o binário fica no disco do aparelho. */

function registrarArquivo(meta) {
  var anterior = null;
  for (var i = 0; i < arquivos.length; i++) {
    /* mesmo documento salvo com o mesmo nome → atualiza, não duplica */
    if (arquivos[i].nome === meta.nome && arquivos[i].refId === (meta.refId || null)) {
      anterior = arquivos[i];
      break;
    }
  }
  var reg = {
    id: anterior ? anterior.id : novoId(),
    nome: meta.nome,
    tipo: meta.tipo || 'documento',
    refId: meta.refId || null,
    label: meta.label || 'o arquivo',
    titulo: meta.titulo || meta.nome,
    uri: meta.uri || null,
    dir: meta.dir || null,
    path: meta.path || null,
    /* selo: impressão digital do estado que gerou o PDF. Enquanto ela não
       muda, o arquivo no disco continua correto e pode ser reaberto em vez
       de regerado (ver reciboSalvoDe). */
    selo: meta.selo || null,
    criadoEm: new Date().toISOString()
  };
  if (anterior) arquivos.splice(arquivos.indexOf(anterior), 1);
  arquivos.unshift(reg);
  if (_dbOk) dbPut('arquivos', reg).catch(function(e) { diag('arquivos: falha ao registrar', e); });
  return reg;
}

function arquivoById(id) {
  for (var i = 0; i < arquivos.length; i++) if (arquivos[i].id === id) return arquivos[i];
  return null;
}

/* meta: { tipo, refId, titulo } — usado pra registrar e pra regerar depois.
   meta.semPerguntar pula o modal do nome (regeração a partir da aba PDFs). */
function entregarPdf(doc, nomeArq, label, meta) {
  meta = meta || {};
  var seguir = function(nomeFinal) {
    var m = Object.assign({}, meta, { nome: nomeFinal, label: label });
    if (capNativo() && pluginFilesystem()) { entregarPdfNativo(doc, nomeFinal, label, m); return; }
    if (capNativo()) {
      diag('pdf: nativo sem plugin Filesystem — usando fallback web. Plugins: ' + diagPlugins());
    }
    entregarPdfWeb(doc, nomeFinal, label, m);
  };
  if (meta.semPerguntar) { seguir(sanitizarNomeArq(nomeArq) + '.pdf'); return; }
  showNomeArqModal(nomeArq, seguir);
}

function entregarPdfWeb(doc, nomeArq, label, meta) {
  registrarArquivo(Object.assign({}, meta || {}, { uri: null, dir: null, path: null }));
  function baixar() {
    try { doc.save(nomeArq); } catch (e) { showToast('Falha ao salvar PDF.'); }
  }
  showConfirm('Abrir ' + label + ' agora?', function() {
    try {
      var blob = doc.output('blob');
      var url = URL.createObjectURL(blob);
      var aba = window.open(url, '_blank');
      if (!aba) { baixar(); }               /* popup bloqueado → baixa */
      setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
    } catch (e) { baixar(); }
  }, baixar);                                /* recusou abrir → baixa mesmo assim */
}

/* Valores da enum Directory do @capacitor/filesystem — vão pela ponte em
   CAIXA ALTA; 'Documents' (como na API TypeScript) chega como diretório
   desconhecido e a escrita falha.

   A ordem é uma escada de degradação:
   · DOCUMENTS  → pasta pública Documentos, a que o usuário acha sozinho.
                  Pede permissão de armazenamento até a API 29 e pode ser
                  recusada pelo armazenamento com escopo.
   · EXTERNAL   → Android/data/<pkg>/files: não pede permissão nenhuma,
                  ainda é visível no gerenciador de arquivos.
   · CACHE      → sempre aceita; some quando o sistema limpa o cache.
   Todos os três são cobertos pelo file_paths.xml, então o FileProvider
   consegue entregar o content:// em qualquer um deles. */
var _PDF_DIRS = ['DOCUMENTS', 'EXTERNAL', 'CACHE'];

var _PDF_DIR_LABEL = {
  DOCUMENTS: 'na pasta Documentos',
  EXTERNAL: 'na pasta do app',
  CACHE: 'na área temporária do app'
};

/* ── PASTAS PRÓPRIAS NO APARELHO ──
   Antes cada PDF era gravado solto na raiz do diretório escolhido e se
   misturava ao resto (Downloads/Documentos). Agora cada tipo tem pasta:

     <Documentos>/Electric Budget/Orcamentos/orcamento-….pdf
     <Documentos>/Electric Budget/Recibos/recibo-….pdf

   O nome das pastas é ASCII de propósito: acento em caminho de arquivo
   ainda quebra gerenciador de arquivos e compartilhamento em alguns ROMs.
   `writeFile({recursive:true})` cria a árvore sozinho; `rename` NÃO cria,
   por isso a migração chama mkdir antes (ver organizarPdfsEmPastas). */
var PASTA_APP = 'Electric Budget';

var _PDF_SUBPASTA = { orcamento: 'Orcamentos', recibo: 'Recibos', documento: 'Documentos' };

function pastaDoTipo(tipo) {
  return PASTA_APP + '/' + (_PDF_SUBPASTA[tipo] || _PDF_SUBPASTA.documento);
}

function caminhoPdf(tipo, nomeArq) {
  return pastaDoTipo(tipo) + '/' + nomeArq;
}

/* onde o arquivo está, em português, para a aba PDFs e os avisos */
function ondeArquivo(a) {
  if (!a.dir) return 'gerado sob demanda';
  var base = _PDF_DIR_LABEL[a.dir] || 'no aparelho';
  return a.path ? base + ' › ' + pastaDoTipo(a.tipo) : base;
}

function _gravarPdfEm(FS, dirs, i, caminho, base64) {
  if (i >= dirs.length) return Promise.reject(new Error('nenhum diretório aceitou a escrita'));
  return FS.writeFile({ path: caminho, data: base64, directory: dirs[i], recursive: true })
    .then(function(r) { return { uri: r && r.uri, dir: dirs[i] }; })
    .catch(function(e) {
      diag('pdf: escrita em ' + dirs[i] + '/' + caminho + ' falhou', e);
      return _gravarPdfEm(FS, dirs, i + 1, caminho, base64);
    });
}

/* Migração dos PDFs antigos (F6.6) — os que foram gravados antes das
   pastas existirem não têm `path` e estão na raiz do diretório. Move um a
   um, em série; falha em qualquer um não interrompe os outros nem perde o
   registro, que segue apontando para o arquivo onde ele está hoje. */
function _moverArquivoParaPasta(FS, a) {
  var destino = caminhoPdf(a.tipo, a.nome);
  return FS.mkdir({ path: pastaDoTipo(a.tipo), directory: a.dir, recursive: true })
    .catch(function() { /* pasta já existe — o mkdir do Capacitor rejeita nesse caso */ })
    .then(function() {
      return FS.rename({ from: a.nome, to: destino, directory: a.dir, toDirectory: a.dir });
    })
    .then(function() { return FS.getUri({ path: destino, directory: a.dir }); })
    .then(function(r) {
      a.path = destino;
      if (r && r.uri) a.uri = r.uri;
      if (_dbOk) return dbPut('arquivos', a);
    })
    .catch(function(e) { diag('arquivos: não moveu "' + a.nome + '" para a pasta do app', e); });
}

function organizarPdfsEmPastas() {
  var FS = pluginFilesystem();
  if (!capNativo() || !FS || typeof FS.rename !== 'function') return Promise.resolve();
  var pendentes = arquivos.filter(function(a) { return a.uri && a.dir && !a.path; });
  if (pendentes.length === 0) return Promise.resolve();
  diag('arquivos: organizando ' + pendentes.length + ' PDF(s) nas pastas do app…');
  return pendentes.reduce(function(seq, a) {
    return seq.then(function() { return _moverArquivoParaPasta(FS, a); });
  }, Promise.resolve()).then(function() {
    var movidos = pendentes.filter(function(a) { return !!a.path; }).length;
    diag('arquivos: ' + movidos + '/' + pendentes.length + ' movido(s) para ' + PASTA_APP);
    if (activeScreenId() === 'screen-arquivos') renderArquivos();
  });
}

function entregarPdfNativo(doc, nomeArq, label, meta) {
  var FS = pluginFilesystem();
  var base64;
  try {
    /* jsPDF devolve "data:application/pdf;filename=…;base64,XXXX" — o
       Filesystem quer só o payload depois da vírgula. */
    base64 = String(doc.output('datauristring')).split(',')[1];
  } catch (e) {
    diag('pdf: falha ao serializar', e);
    showToast('Falha ao gerar o PDF.');
    return;
  }
  if (!base64) { showToast('Falha ao gerar o PDF.'); return; }

  var caminho = caminhoPdf((meta || {}).tipo, nomeArq);
  diag('pdf: gravando ' + caminho + ' (' + Math.round(base64.length * 0.75 / 1024) + ' KB)');

  _gravarPdfEm(FS, _PDF_DIRS, 0, caminho, base64).then(function(r) {
    diag('pdf: gravado em ' + r.dir + '/' + caminho + ' -> ' + r.uri);
    var reg = registrarArquivo(Object.assign({}, meta || {}, { uri: r.uri, dir: r.dir, path: caminho }));
    var onde = ondeArquivo(reg);
    showConfirm('PDF salvo ' + onde + ' como "' + nomeArq + '". Abrir ' + label + ' agora?',
      function() { abrirPdfNativo(r.uri, nomeArq, label); },
      function() { showToast('PDF salvo: ' + nomeArq); });
  }).catch(function(e) {
    diag('pdf: NÃO foi possível gravar', e);
    showToast('Não foi possível salvar o PDF no aparelho.');
  });
}

function abrirPdfNativo(uri, nomeArq, label) {
  var FO = pluginFileOpener();
  var compartilhar = function(motivo) {
    diag('pdf: abrindo via Share (' + motivo + ')');
    enviarPdfNativo(uri, nomeArq, 'Abrir ou enviar ' + label)
      .catch(function(e) {
        diag('pdf: Share falhou', e);
        showToast('PDF salvo: ' + nomeArq + '. Abra pelo gerenciador de arquivos.');
      });
  };
  if (!FO || typeof FO.open !== 'function') { compartilhar('FileOpener ausente'); return; }
  FO.open({ filePath: uri, contentType: 'application/pdf', openWithDefault: false })
    .then(function() { diag('pdf: aberto pelo FileOpener'); })
    .catch(function(e) {
      /* sem leitor de PDF instalado, ou o Intent foi recusado */
      diag('pdf: FileOpener falhou', e);
      compartilhar('FileOpener recusou');
    });
}

/* ================================================================
   ABA PDFs — biblioteca dos documentos gerados
   ================================================================ */

var _ARQ_BADGE = { orcamento: 'ORÇAMENTO', recibo: 'RECIBO', documento: 'PDF' };

function filterArquivos(el) {
  document.querySelectorAll('#screen-arquivos .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
  renderArquivos();
}

function renderArquivos() {
  var list = document.getElementById('arq-list');
  if (!list) return;
  var chip = document.querySelector('#screen-arquivos .filter-chip.active');
  var filtro = chip ? chip.textContent : 'TODOS';

  var itens = arquivos.filter(function(a) {
    if (filtro === 'ORÇAMENTOS') return a.tipo === 'orcamento';
    if (filtro === 'RECIBOS') return a.tipo === 'recibo';
    return true;
  }).slice().sort(function(a, b) { return String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')); });

  var cnt = document.getElementById('arq-count');
  if (cnt) cnt.textContent = itens.length + (itens.length === 1 ? ' ARQUIVO' : ' ARQUIVOS');

  if (itens.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum PDF gerado ainda.<br/>'
      + 'Os orçamentos e recibos que você salvar aparecem aqui.</div>';
    return;
  }

  list.innerHTML = itens.map(function(a) {
    var quando = String(a.criadoEm || '').slice(0, 10).split('-').reverse().join('/');
    var onde = ondeArquivo(a);
    return '<div class="arq-card">'
      + '<div class="arq-top">'
      +   '<span class="arq-nome">' + esc(a.nome) + '</span>'
      +   '<span class="arq-badge ' + esc(a.tipo) + '">' + (_ARQ_BADGE[a.tipo] || 'PDF') + '</span>'
      + '</div>'
      + '<div class="arq-sub">' + esc(a.titulo || '') + '</div>'
      + '<div class="arq-meta">' + quando + ' · ' + esc(onde) + '</div>'
      + '<div class="arq-btns">'
      +   '<button class="btn-sec btn-sm" onclick="abrirArquivo(\'' + a.id + '\')">' + icone('pdf', 'sem-fundo sm') + ' ABRIR</button>'
      +   '<button class="btn-sec btn-sm" onclick="compartilharArquivo(\'' + a.id + '\')">ENVIAR</button>'
      +   '<button class="btn-perigo btn-sm" onclick="excluirArquivo(\'' + a.id + '\')" aria-label="Excluir ' + esc(a.nome) + '">' + icone('apagar', 'sem-fundo sm') + '</button>'
      + '</div>'
      + '</div>';
  }).join('');
}

/* Regera o PDF a partir do registro de origem — é o caminho do PWA (onde
   não há arquivo em disco) e o plano B quando o arquivo foi apagado. */
function regerarArquivo(a) {
  if (a.tipo === 'orcamento') {
    var o = orcamentoById(a.refId);
    if (!o) { showToast('O orçamento de origem não existe mais.'); return false; }
    return gerarPdfOrcamento(o, a.nome);
  }
  if (a.tipo === 'recibo') {
    var p = pagamentoById(a.refId);
    if (!p) { showToast('O pagamento de origem não existe mais.'); return false; }
    verRecibo(p.id, a.nome, true);
    return true;
  }
  showToast('Não é possível reabrir este arquivo.');
  return false;
}

function abrirArquivo(id) {
  var a = arquivoById(id);
  if (!a) return;
  if (capNativo() && a.uri) { abrirPdfNativo(a.uri, a.nome, 'o PDF'); return; }
  regerarArquivo(a);
}

function compartilharArquivo(id) {
  var a = arquivoById(id);
  if (!a) return;
  if (capNativo() && a.uri && (pluginPdf() || pluginShare())) {
    enviarPdfNativo(a.uri, a.nome, 'Enviar ' + a.nome)
      .catch(function(e) { diag('arquivos: Share falhou', e); showToast('Não foi possível compartilhar.'); });
    return;
  }
  regerarArquivo(a);
}

function excluirArquivo(id) {
  var a = arquivoById(id);
  if (!a) return;
  showConfirm('Excluir "' + a.nome + '"? O arquivo sai do aparelho e da lista.', function() {
    var FS = pluginFilesystem();
    /* o arquivo pode já ter sido apagado por fora — falha ali não impede
       tirar o registro da lista */
    var apagarDisco = (capNativo() && FS && a.dir)
      ? FS.deleteFile({ path: a.path || a.nome, directory: a.dir }).catch(function(e) {
          diag('arquivos: não apagou do disco', e);
        })
      : Promise.resolve();

    apagarDisco.then(function() {
      arquivos = arquivos.filter(function(x) { return x.id !== id; });
      if (!_dbOk) { renderArquivos(); showToast('Removido da lista.'); return; }
      return dbDelete('arquivos', id).then(function() {
        renderArquivos();
        showToast('PDF excluído.');
      });
    }).catch(function(e) {
      console.error('excluirArquivo', e);
      showToast('Não foi possível excluir.');
    });
  });
}

/* Selo do recibo: enquanto os recebimentos do pagamento não mudarem, o PDF
   já gravado continua dizendo a verdade. Um recebimento novo (ou desfeito)
   muda o selo e o recibo precisa mesmo ser gerado de novo. */
function seloRecibo(p) {
  return recebimentosDe(p).length + ':' + totalRecebido(p).toFixed(2);
}

/* Recibo já gravado no aparelho e ainda válido para este pagamento. */
function reciboSalvoDe(p) {
  var selo = seloRecibo(p);
  for (var i = 0; i < arquivos.length; i++) {
    var a = arquivos[i];
    if (a.tipo === 'recibo' && a.refId === p.id && a.uri && a.selo === selo) return a;
  }
  return null;
}

/* Recibo em PDF do pagamento pago (F6.5).
   `forcarNovo` é para quem quer o arquivo refeito de propósito — hoje só a
   regeração a partir da aba PDFs, quando o arquivo sumiu do disco. Sem ele,
   VER RECIBO abre o PDF que já existe em vez de gerar outro a cada toque. */
function verRecibo(id, nomeForcado, forcarNovo) {
  var p = pagamentoById(id);
  if (!p || totalRecebido(p) <= 0.004) return;

  if (!forcarNovo && capNativo()) {
    var salvo = reciboSalvoDe(p);
    if (salvo) {
      diag('recibo: reabrindo ' + (salvo.path || salvo.nome) + ' (selo ' + salvo.selo + ')');
      abrirPdfNativo(salvo.uri, salvo.nome, 'o recibo');
      return;
    }
  }

  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Gerador de PDF não carregado. Recarregue o app.');
    return;
  }
  var c = clienteById(p.clienteId);
  var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  var W = 210, M = 14;
  var C = PDF_COR, larg = W - 2 * M;

  var recebido = totalRecebido(p);
  var saldo = saldoPagamento(p);
  var parcial = saldo > EPS;
  var recs = recebimentosDe(p);
  var ultimo = recs[recs.length - 1] || {};
  var dataPg = String(ultimo.data || p.dataPagamento || hojeLocal()).split('-').reverse().join('/');
  var forma = ultimo.forma || p.forma;

  cabecalhoPdf(doc, W, M, 'RECIBO', dataPg, null, C.verdeFilete);

  var y = 45;
  y += cartaoPdf(doc, W, M, y, 'RECEBIDO DE', c ? c.nome : 'Cliente',
    'Referente a "' + p.servico + '" · valor combinado ' + moedaPdf(p.valor)) + 5;

  /* valor recebido em destaque, com o check */
  var altVal = 30, cx = W / 2;
  doc.setFillColor.apply(doc, C.verdeBg);
  doc.roundedRect(M, y, larg, altVal, 2.5, 2.5, 'F');
  doc.setFillColor.apply(doc, C.verde);
  doc.circle(cx, y + 7, 3.6, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.7);
  doc.line(cx - 1.7, y + 7.1, cx - 0.5, y + 8.4);
  doc.line(cx - 0.5, y + 8.4, cx + 1.8, y + 5.8);
  doc.setLineWidth(0.2);
  doc.setTextColor.apply(doc, C.verde);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
  doc.text(moedaPdf(recebido), cx, y + 19.5, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  /* com mais de uma entrada o valor é a soma; a data é da última */
  doc.text((recs.length > 1 ? 'último recebimento em ' : 'recebido em ') + dataPg
    + (forma ? ' via ' + forma : ''), cx, y + 25.5, { align: 'center' });
  y += altVal + 5;

  if (parcial) {
    doc.setFillColor.apply(doc, C.vermelhoBg);
    doc.roundedRect(M, y, larg, 8, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.setTextColor.apply(doc, C.vermelho);
    doc.text('RECIBO PARCIAL · saldo em aberto ' + moedaPdf(saldo), cx, y + 5.4, { align: 'center' });
    y += 13;
  }

  /* frase de declaração — é ela que dá ao recibo valor de recibo */
  var texto = 'Recebi de ' + (c ? c.nome : 'Cliente') + ' a quantia de ' + moedaPdf(recebido)
    + ' referente a "' + p.servico + '", cujo valor total combinado é ' + moedaPdf(p.valor) + '.';
  if (parcial) {
    texto += ' Este recibo é PARCIAL: permanece em aberto o saldo de ' + moedaPdf(saldo) + '.';
  }
  texto += ' Último recebimento em ' + dataPg + (forma ? ' via ' + forma : '') + '.';
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.setTextColor.apply(doc, C.ink2);
  var linhas = doc.splitTextToSize(texto, larg);
  linhas.forEach(function(l, i) { doc.text(l, M, y + 3.5 + i * 4.5); });
  y += linhas.length * 4.5 + 3;

  /* histórico só quando houve mais de uma entrada — num recibo cheio de
     parcela única a tabela não acrescenta nada */
  if (recs.length > 1) {
    y = secaoPdf(doc, M, y + 4, 'RECEBIMENTOS');
    recs.forEach(function(r, i) {
      if (i % 2 === 1) {
        doc.setFillColor.apply(doc, C.zebra);
        doc.rect(M, y - 4.2, larg, 6, 'F');
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.setTextColor.apply(doc, C.ink);
      doc.text(String(r.data || '').split('-').reverse().join('/') + (r.forma ? ' · ' + r.forma : ''), M + 2, y);
      doc.setFont('helvetica', 'bold');
      doc.text(moedaPdf(r.valor), W - M - 2, y, { align: 'right' });
      y += 6;
    });
    y += 4;
  }

  /* teto de 265mm: sem ele um recibo com histórico longo empurrava a
     assinatura (e o documento embaixo dela) para fora da folha A4 */
  var yAssin = Math.min(Math.max(y + 14, 130), 265);
  doc.setDrawColor.apply(doc, C.ink2);
  doc.setLineWidth(0.3);
  doc.line(M + 30, yAssin, W - M - 30, yAssin);
  doc.setLineWidth(0.2);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.setTextColor.apply(doc, C.ink2);
  doc.text(doc.splitTextToSize(nomeEletricistaPdf(), larg - 60)[0], cx, yAssin + 5.5, { align: 'center' });
  if (perfilEletricista.documento) {
    doc.setFontSize(8);
    doc.text('CPF/CNPJ: ' + perfilEletricista.documento, cx, yAssin + 10.5, { align: 'center' });
  }

  rodapePdf(doc, W, M, '');

  var nomeArq = nomePdfPadrao(c ? c.nome : '', p.servico,
    ultimo.data || p.dataPagamento || hojeLocal())
    + (parcial ? '_Parcial' : '') + '.pdf';
  showToast(parcial ? 'Recibo parcial gerado!' : 'Recibo gerado!');
  entregarPdf(doc, nomeForcado || nomeArq, 'o recibo', {
    tipo: 'recibo',
    refId: p.id,
    selo: seloRecibo(p),
    titulo: (c ? c.nome : 'Cliente') + ' - ' + fmtBR(recebido) + (parcial ? ' (parcial)' : ''),
    semPerguntar: !!nomeForcado
  });
}

/* ================================================================
   NOTIFICAÇÕES (F6)
   Derivadas do estado — nada persistido, recalcula a cada render.
   ================================================================ */

/* Central: ATENÇÃO (pede ação sua), HOJE, PRÓXIMOS DIAS. Tudo derivado do
   estado — some sozinho quando resolvido, então não existe "lido". */
function listaNotificacoes(agoraMs) {
  agoraMs = agoraMs || Date.now();
  var hoje = hojeLocal();
  var itens = [];
  var q = function(id) { return '\'' + id + '\''; };

  /* compromissos que passaram sem resposta */
  agendamentosAConfirmar(agendamentos, agoraMs).forEach(function(a) {
    itens.push({
      dot: 'confirmar', grupo: 'ATENÇÃO',
      titulo: 'Como foi? – ' + nomeClienteAg(a),
      sub: a.data.split('-').reverse().join('/') + ' às ' + a.hora + ' · ' + a.desc,
      acao: 'abrirDetalheAgendamento(' + q(a.id) + ')',
      botoes: [
        { rotulo: 'CONCLUÍDO', cls: 'ok', acao: 'resolverAgendamento(' + q(a.id) + ', \'concluido\')' },
        { rotulo: 'NÃO ACONTECEU', cls: '', acao: 'naoAconteceuAg(' + q(a.id) + ')' }
      ]
    });
  });

  /* pagamentos atrasados */
  pagamentos.forEach(function(p) {
    if (statusPagamento(p) !== 'atrasado') return;
    var dias = Math.round((new Date(hoje) - new Date(p.dataVencimento)) / 86400000);
    itens.push({
      dot: 'late', grupo: 'ATENÇÃO',
      titulo: 'Pagamento atrasado – ' + clienteNome(p.clienteId),
      sub: fmtBR(saldoPagamento(p)) + ' em aberto · Venceu há ' + dias + (dias === 1 ? ' dia' : ' dias'),
      acao: "goTo('screen-pagamentos')",
      botoes: [
        { rotulo: 'COBRAR', cls: 'ok', acao: 'cobrarPagamento(' + q(p.id) + ')' },
        { rotulo: 'PRORROGAR', cls: '', acao: 'prorrogarPagamento(' + q(p.id) + ')' }
      ]
    });
  });

  /* compromissos de hoje ainda em aberto */
  agendamentos.forEach(function(a) {
    if (a.data !== hoje || statusAgendamento(a, agoraMs) !== 'hoje') return;
    itens.push({
      dot: 'agenda', grupo: 'HOJE',
      titulo: 'Compromisso hoje às ' + a.hora,
      sub: nomeClienteAg(a) + ' · ' + a.desc,
      acao: 'abrirDetalheAgendamento(' + q(a.id) + ')'
    });
  });

  /* pendentes vencendo em até 3 dias */
  pagamentos.forEach(function(p) {
    if (statusPagamento(p) !== 'pendente' || !p.dataVencimento) return;
    var dias = Math.round((new Date(p.dataVencimento) - new Date(hoje)) / 86400000);
    if (dias < 0 || dias > 3) return;
    itens.push({
      dot: 'pay', grupo: dias === 0 ? 'HOJE' : 'PRÓXIMOS DIAS',
      titulo: dias === 0 ? 'Pagamento vence hoje – ' + clienteNome(p.clienteId)
                         : 'Pagamento vence em ' + dias + (dias === 1 ? ' dia – ' : ' dias – ') + clienteNome(p.clienteId),
      sub: fmtBR(saldoPagamento(p)) + ' · ' + p.servico,
      acao: "goTo('screen-pagamentos')"
    });
  });

  /* orçamentos aguardando resposta */
  orcamentos.forEach(function(o) {
    if (o.status !== 'enviado') return;
    itens.push({
      dot: 'orc', grupo: 'PRÓXIMOS DIAS',
      titulo: 'Orçamento aguardando resposta – ' + clienteNome(o.clienteId),
      sub: fmtBR(o.total) + ' · enviado em ' + o.data.split('-').reverse().join('/'),
      acao: 'abrirOrcDetalhe(' + q(o.id) + ')'
    });
  });

  return itens;
}

/* Início: o que pede ação sua — ATENÇÃO da central + orçamentos enviados há
   3+ dias sem resposta (mais antigo primeiro). Sem limite; a UI corta. */
function listaPrecisaDeVoce(agoraMs) {
  var hoje = hojeLocal();
  var itens = listaNotificacoes(agoraMs).filter(function(n) { return n.grupo === 'ATENÇÃO'; });
  var parados = orcamentos.filter(function(o) {
    return o.status === 'enviado' && o.data &&
      Math.round((new Date(hoje) - new Date(o.data)) / 86400000) >= 3;
  }).sort(function(a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
  parados.forEach(function(o) {
    var dias = Math.round((new Date(hoje) - new Date(o.data)) / 86400000);
    itens.push({
      dot: 'orc', grupo: 'ATENÇÃO',
      titulo: 'Orçamento sem resposta – ' + clienteNome(o.clienteId),
      sub: fmtBR(o.total) + ' · enviado há ' + dias + ' dias',
      acao: 'abrirOrcDetalhe(\'' + o.id + '\')'
    });
  });
  return itens;
}

/* sino conta só o que é de hoje ou pede ação — orçamento esperando
   resposta não é motivo para badge */
function contarBadge(itens) {
  return itens.filter(function(n) { return n.grupo === 'ATENÇÃO' || n.grupo === 'HOJE'; }).length;
}

function renderNotificacoes() {
  var list = document.getElementById('notif-list');
  if (!list) return;
  var itens = listaNotificacoes();
  if (itens.length === 0) {
    list.innerHTML = '<div class="empty-state">Tudo em dia!<br/>Nenhuma notificação no momento.</div>';
    return;
  }
  var html = '';
  ['ATENÇÃO', 'HOJE', 'PRÓXIMOS DIAS'].forEach(function(grupo) {
    var doGrupo = itens.filter(function(n) { return n.grupo === grupo; });
    if (!doGrupo.length) return;
    html += '<div class="notif-group-label' + (grupo === 'ATENÇÃO' ? ' atencao' : '') + '">'
      + (grupo === 'ATENÇÃO' ? 'PRECISA DE ATENÇÃO' : grupo) + '</div>';
    doGrupo.forEach(function(n) {
      html += '<div class="notif-item" onclick="' + n.acao + '" role="button">'
        + '<div class="notif-dot ' + n.dot + '"></div>'
        + '<div class="notif-content">'
        + '<div class="notif-title">' + esc(n.titulo) + '</div>'
        + '<div class="notif-sub">' + esc(n.sub) + '</div>'
        + (n.botoes ? '<div class="ag-resolver" onclick="event.stopPropagation()">' + n.botoes.map(function(b) {
            return '<button class="ag-res-btn ' + b.cls + '" onclick="' + b.acao + '">' + b.rotulo + '</button>';
          }).join('') + '</div>' : '')
        + '</div></div>';
    });
  });
  list.innerHTML = html;
}

function atualizarBadgeSino() {
  var badge = document.getElementById('bell-count');
  if (!badge) return;
  var n = contarBadge(listaNotificacoes());
  badge.textContent = n > 9 ? '9+' : String(n);
  badge.classList.toggle('show', n > 0);
}

/* ── Notification API local (respeita toggles do perfil) ──
   Sem servidor de push: dispara com o app aberto. Push real na F7. */

function podeNotificar() {
  return 'Notification' in window && Notification.permission === 'granted';
}

function notificar(titulo, corpo, tag) {
  if (!podeNotificar()) return;
  try {
    new Notification(titulo, { body: corpo, icon: 'icons/icon-192.png', tag: tag });
  } catch (e) { console.error('notification', e); }
}

function lerToggle(chave) {
  if (!_dbOk) return Promise.resolve(null);
  return dbGet('preferencias', 'toggle-' + chave).then(function(p) {
    return p ? !!p.value : null; /* null = usa default visual do HTML */
  }).catch(function() { return null; });
}

function dispararNotificacoesLocais() {
  if (!('Notification' in window)) return;
  var hoje = hojeLocal();

  /* atrasados — 1 aviso por dia (toggle 'Avisos de pagamento atrasado') */
  lerToggle('notif-atraso').then(function(on) {
    if (on === false || !podeNotificar()) return; /* default do toggle passou a ser ON */
    var atrasados = pagamentos.filter(function(p) { return statusPagamento(p) === 'atrasado'; });
    if (atrasados.length === 0) return;
    dbGet('preferencias', 'notifAtrasoDia').then(function(pref) {
      if (pref && pref.value === hoje) return;
      var total = atrasados.reduce(function(s, p) { return s + saldoPagamento(p); }, 0);
      notificar('Pagamentos atrasados', atrasados.length + ' pagamento(s) somando ' + fmtBR(total), 'atraso');
      dbPut('preferencias', { key: 'notifAtrasoDia', value: hoje }).catch(function() {});
    }).catch(function() {});
  });

  /* vencendo hoje (toggle 'Notificações de pagamento', default ON) */
  lerToggle('notif-pagamento').then(function(on) {
    if (on === false || !podeNotificar()) return;
    var vencemHoje = pagamentos.filter(function(p) {
      return statusPagamento(p) === 'pendente' && p.dataVencimento === hoje;
    });
    if (vencemHoje.length === 0) return;
    dbGet('preferencias', 'notifVenceDia').then(function(pref) {
      if (pref && pref.value === hoje) return;
      notificar('Pagamento vence hoje', vencemHoje.map(function(p) { return clienteNome(p.clienteId); }).join(', '), 'vence');
      dbPut('preferencias', { key: 'notifVenceDia', value: hoje }).catch(function() {});
    }).catch(function() {});
  });

  /* lembretes de 1h e 30min antes dos compromissos de hoje (toggle default ON).
     É o fallback do PWA: aqui não há AlarmManager, então o aviso só sai
     enquanto a aba estiver viva. No APK quem manda é agendarNotificacoesAg. */
  lerToggle('notif-agenda').then(function(on) {
    if (on === false || !podeNotificar()) return;
    var agora = new Date();
    var avisos = [
      { min: 60, titulo: 'Compromisso em 1 hora',    tag: 'ag1h-' },
      { min: 30, titulo: '⏰ Compromisso em 30 min', tag: 'ag30-' }
    ];
    agendamentos.forEach(function(a) {
      if (a.data !== hoje || a.notifOn === false || a.concluido) return;
      var hm = a.hora.split(':');
      var quando = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(),
        parseInt(hm[0]), parseInt(hm[1]));
      avisos.forEach(function(av) {
        var msAte = quando.getTime() - av.min * 60000 - agora.getTime();
        if (msAte < 0 || msAte > 12 * 3600000) return;
        setTimeout(function() {
          notificar(av.titulo, nomeClienteAg(a) + ' · ' + a.desc + ' às ' + a.hora, av.tag + a.id);
        }, msAte);
      });
    });
  });
}

/* ================================================================
   NOTIFICAÇÕES NATIVAS AGENDADAS (F7 · §6)
   Plugin @capacitor/local-notifications — disparam com o app fechado.
   Antecedências escolhidas em Meu Perfil (prefsNotif).
   Toggle por compromisso (campo ag.notifOn, default true).
   No navegador (PWA) tudo isto é no-op; vale o fallback local acima.

   O alarme de 30 min saiu: quem lembra antes do compromisso é a
   agenda do celular (Samsung Calendar), onde o app grava cada evento —
   ver AGENDA DO CELULAR mais abaixo. Com prefsNotif.pularSinc ligado, o
   app não repete o aviso de quem já está lá.
   ================================================================ */

/* ── PREFERÊNCIAS DE AVISO ──
   offsets: antecedências escolhidas (min). Silêncio empurra lembretes do
   app para o fim da janela. agendaCelular: grava os compromissos na agenda
   do aparelho; pularSinc: o app não lembra quem já está lá (evita aviso
   duplicado com o Samsung Calendar). */
var OFFSETS_POSSIVEIS = [1440, 720, 360, 120, 60];
var prefsNotif = { offsets: [1440, 60], silencio: { ini: '22:00', fim: '07:00' }, resumoHora: '07:00',
  agendaCelular: true, pularSinc: true, agendaConta: '' };

function minutosHHMM(hhmm) {
  var p = String(hhmm || '').split(':');
  var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
  return ((h >= 0 && h < 24) ? h : 0) * 60 + ((m >= 0 && m < 60) ? m : 0);
}

function emSilencio(ms, sil) {
  if (!sil) return false;
  var ini = minutosHHMM(sil.ini), fim = minutosHHMM(sil.fim);
  if (ini === fim) return false;
  var d = new Date(ms), m = d.getHours() * 60 + d.getMinutes();
  return ini < fim ? (m >= ini && m < fim) : (m >= ini || m < fim);
}

/* dentro do silêncio → próximo fim da janela; fora → igual */
function ajustarSilencio(ms, sil) {
  if (!emSilencio(ms, sil)) return ms;
  var ini = minutosHHMM(sil.ini), fim = minutosHHMM(sil.fim);
  var d = new Date(ms), m = d.getHours() * 60 + d.getMinutes();
  var dia = (ini > fim && m >= ini) ? d.getDate() + 1 : d.getDate();
  return new Date(d.getFullYear(), d.getMonth(), dia, Math.floor(fim / 60), fim % 60).getTime();
}

function carregarPrefsNotif() {
  if (!_dbOk) { pintarPrefsNotif(); return Promise.resolve(); }
  return dbGet('preferencias', 'prefsNotif').then(function(p) {
    var v = p && p.value;
    if (v) {
      /* 30 min era o alarme, que saiu: some das escolhas antigas */
      var offs = Array.isArray(v.offsets) ? v.offsets.filter(function(m) { return OFFSETS_POSSIVEIS.indexOf(m) !== -1; }) : [];
      if (offs.length) prefsNotif.offsets = offs;
      else if (Array.isArray(v.offsets) && v.offsets.length) prefsNotif.offsets = [60];
      if (typeof v.agendaCelular === 'boolean') prefsNotif.agendaCelular = v.agendaCelular;
      if (typeof v.pularSinc === 'boolean') prefsNotif.pularSinc = v.pularSinc;
      if (v.agendaConta) prefsNotif.agendaConta = v.agendaConta;
      if (v.silencio && v.silencio.ini && v.silencio.fim) prefsNotif.silencio = { ini: v.silencio.ini, fim: v.silencio.fim };
      if (v.resumoHora) prefsNotif.resumoHora = v.resumoHora;
    }
  }).catch(function() {}).then(pintarPrefsNotif);
}

function salvarPrefsNotif() {
  var gravar = _dbOk ? dbPut('preferencias', { key: 'prefsNotif', value: prefsNotif }) : Promise.resolve();
  return gravar.then(function() {
    reagendarTodasNotificacoes();
  }).catch(function(e) { console.error('prefsNotif', e); showToast(ERRO_SALVAR); });
}

function rotuloOffset(min) {
  return min === 1440 ? '1 dia' : min >= 60 ? (min / 60) + ' h' : min + ' min';
}

function pintarPrefsNotif() {
  var row = document.getElementById('pref-offsets');
  if (row) {
    row.innerHTML = OFFSETS_POSSIVEIS.map(function(min) {
      var on = prefsNotif.offsets.indexOf(min) !== -1;
      return '<div class="filter-chip' + (on ? ' active' : '') + '" role="button" aria-pressed="' + on + '"'
        + ' onclick="alternarOffset(' + min + ')">' + rotuloOffset(min) + '</div>';
    }).join('');
  }
  var a = document.getElementById('pref-sil-ini'); if (a) a.value = prefsNotif.silencio.ini;
  var b = document.getElementById('pref-sil-fim'); if (b) b.value = prefsNotif.silencio.fim;
  var c = document.getElementById('pref-resumo-hora'); if (c) c.value = prefsNotif.resumoHora;
  var t1 = document.getElementById('pref-agenda-celular'); if (t1) t1.classList.toggle('on', prefsNotif.agendaCelular);
  var t2 = document.getElementById('pref-pular-sinc'); if (t2) t2.classList.toggle('on', prefsNotif.pularSinc);
  pintarContaAgenda();
}

function alternarPrefAgenda(campo) {
  prefsNotif[campo] = !prefsNotif[campo];
  pintarPrefsNotif();
  salvarPrefsNotif();
  if (campo === 'agendaCelular' && prefsNotif.agendaCelular) mostrarContaAgenda();
}

function alternarOffset(min) {
  var i = prefsNotif.offsets.indexOf(min);
  if (i !== -1) {
    if (prefsNotif.offsets.length === 1) { showToast('Escolha ao menos um lembrete.'); return; }
    prefsNotif.offsets.splice(i, 1);
  } else {
    prefsNotif.offsets.push(min);
    prefsNotif.offsets.sort(function(x, y) { return y - x; });
  }
  pintarPrefsNotif();
  salvarPrefsNotif();
}

function mudarHorarioPref(campo, valor) {
  if (!/^\d{2}:\d{2}$/.test(valor || '')) return;
  if (campo === 'resumo') prefsNotif.resumoHora = valor;
  else prefsNotif.silencio[campo] = valor;
  salvarPrefsNotif();
}

var CANAL_LEMBRETE = 'eb-lembrete';


/* Dentro do APK o app é a tela inteira — a moldura de celular só faz
   sentido na pré-visualização em desktop. A classe evita depender do
   `@media (max-width: 480px)`, que falha se o WebView reportar uma
   largura de layout maior (e aí a moldura volta no meio da tela). */
function marcarModoNativo() {
  if (capNativo()) document.body.classList.add('app-nativo');
}

function capNativo() {
  return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function'
    && window.Capacitor.isNativePlatform());
}
function pluginLN() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) || null;
}

/* id inteiro estável a partir do id-string do agendamento + índice do offset */
function _hashStr(s) {
  var h = 0; s = String(s);
  for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
  return Math.abs(h) % 1000000;
}

/* Faixas de id (todas < 2^31, sem sobreposição):
   1000001 update · 10M+hash*10+0..7 compromisso · 20M+hash*10+0..9 cobrança
   · 30M/30M+1 resumo. hash com 6 dígitos: com 5, uns 300 compromissos já
   davam ~35% de chance de dois dividirem ids e um apagar os avisos do outro. */
function baseNotifAg(id) {
  return 10000000 + _hashStr(id) * 10;
}

function _dataHoraAg(ag) {
  var d = ag.data.split('-'), h = (ag.hora || '00:00').split(':');
  return new Date(parseInt(d[0]), parseInt(d[1]) - 1, parseInt(d[2]),
    parseInt(h[0]) || 0, parseInt(h[1]) || 0, 0, 0);
}

/* Canais são imutáveis depois de criados: mudar importância exige id novo.
   Sem canal explícito o Android joga tudo no canal padrão do Capacitor, de
   importância média. O canal 'eb-alarme' (alarme de 30 min) saiu
   e é apagado de quem já tinha. */
function criarCanaisNotif() {
  var LN = pluginLN();
  if (!capNativo() || !LN || typeof LN.createChannel !== 'function') return Promise.resolve();
  if (typeof LN.deleteChannel === 'function') LN.deleteChannel({ id: 'eb-alarme' }).catch(function() {});
  return Promise.all([
    LN.createChannel({
      id: CANAL_LEMBRETE,
      name: 'Lembretes de agenda',
      description: 'Lembretes antes do compromisso, pergunta "como foi?", resumo da manhã e cobranças.',
      importance: 4,
      visibility: 1,
      vibration: true
    })
  ]).catch(function(e) { diag('notif: falha ao criar canais', e); });
}

function garantirPermissaoNotif() {
  var LN = pluginLN();
  if (!capNativo() || !LN) return Promise.resolve(false);
  return LN.requestPermissions().then(function(r) {
    return r && r.display === 'granted';
  }).catch(function() { return false; });
}

/* Plano puro das notificações de um compromisso.
   ids: baseNotifAg + i — i 0..4 = posição em [1440,720,360,120,60]
   (5 era o alarme de 30 min, que saiu), 6 = pergunta "como foi?",
   7 = "lembrar em 15 min".
   Lembretes respeitam o silêncio (e somem se o adiamento passar do
   horário). Com prefs.pularSinc, compromisso já gravado na agenda do
   celular (ag.agendaEventId) não ganha lembrete do app: quem avisa é a
   agenda. A pergunta de +2 h que cair no silêncio não sai — o
   compromisso vai para o resumo da manhã. */
function planoNotificacoesAg(ag, prefs, agoraMs) {
  if (ag.notifOn === false || ag.concluido || ag.naoAconteceu) return [];
  var todos = [1440, 720, 360, 120, 60];
  var txt = { 1440: 'amanhã', 720: 'em 12 horas', 360: 'em 6 horas', 120: 'em 2 horas', 60: 'em 1 hora' };
  var t = dataHoraMs(ag);
  var b = baseNotifAg(ag.id);
  var corpo = nomeClienteAg(ag) + ' · ' + (ag.desc || 'Não definido') + ' às ' + ag.hora;
  var plano = [];
  var naAgenda = !!(prefs.pularSinc && ag.agendaEventId);
  todos.forEach(function(min, i) {
    if (naAgenda || (prefs.offsets || []).indexOf(min) === -1) return;
    var at = ajustarSilencio(t - min * 60000, prefs.silencio);
    if (at <= agoraMs || at >= t) return;
    plano.push({
      id: b + i, at: at, tipo: 'lembrete',
      titulo: 'Compromisso ' + txt[min], corpo: corpo, canal: 'eb-lembrete'
    });
  });
  var acomp = t + 120 * 60000;
  if (acomp > agoraMs && !emSilencio(acomp, prefs.silencio)) {
    plano.push({
      id: b + 6, at: acomp, tipo: 'acomp',
      titulo: 'Como foi o serviço com ' + nomeClienteAg(ag) + '?',
      corpo: (ag.desc || 'Compromisso') + ' às ' + ag.hora + ' · responda aqui mesmo',
      canal: 'eb-lembrete'
    });
  }
  return plano;
}

/* (re)agenda as notificações de um compromisso — cancela antes p/ evitar duplicidade */
function agendarNotificacoesAg(ag) {
  sincAgendaCelular(ag); /* toda mudança de compromisso passa por aqui */
  var LN = pluginLN();
  if (!capNativo() || !LN) return Promise.resolve();

  return cancelarNotificacoesAg(ag).then(function() {
    var plano = planoNotificacoesAg(ag, prefsNotif, Date.now());
    if (plano.length === 0) return;
    return LN.schedule({ notifications: plano.map(function(n) {
      return {
        id: n.id, title: n.titulo, body: n.corpo, channelId: n.canal,
        actionTypeId: n.tipo === 'acomp' ? ACAO_ACOMP : ACAO_LEMBRETE,
        extra: { tipo: 'ag', id: ag.id },
        /* allowWhileIdle é o que faz o plugin usar setExactAndAllowWhileIdle;
           sem isso o Doze pode segurar o disparo até a próxima janela */
        schedule: { at: new Date(n.at), allowWhileIdle: true }
      };
    }) });
  }).catch(function(e) { console.error('agendarNotif', e); });
}

function cancelarNotificacoesAg(ag) {
  var LN = pluginLN();
  if (!capNativo() || !LN) return Promise.resolve();
  var b = baseNotifAg(ag.id);
  var ids = [0, 1, 2, 3, 4, 5, 6, 7].map(function(i) { return { id: b + i }; });
  return LN.cancel({ notifications: ids }).catch(function() {});
}

/* "Lembrar em 15 min" — uma cópia do aviso, nunca depois do horário */
function adiarLembreteAg(ag) {
  var LN = pluginLN();
  if (!LN) return;
  var at = Date.now() + 15 * 60000;
  if (at >= dataHoraMs(ag)) { showToast('O compromisso começa antes disso.'); return; }
  LN.schedule({ notifications: [{
    id: baseNotifAg(ag.id) + 7,
    title: 'Lembrete: ' + nomeClienteAg(ag) + ' às ' + ag.hora,
    body: (ag.desc || 'Não definido'),
    channelId: CANAL_LEMBRETE, actionTypeId: ACAO_LEMBRETE,
    extra: { tipo: 'ag', id: ag.id },
    schedule: { at: new Date(at), allowWhileIdle: true }
  }] }).then(function() { showToast('Lembro de novo em 15 minutos.'); })
    .catch(function(e) { diag('notif: adiar falhou', e); });
}

/* ── RESUMO DA MANHÃ ──
   Conteúdo calculado na hora de agendar e refeito a cada abertura/retorno
   do app e a cada gravação em agenda/pagamentos. Sem servidor, um app que
   ficou dias fechado entrega um resumo velho — aceito no design. */
var NOTIF_RESUMO_ID = 30000000;

function textoResumoDia(dataISO, ags, pags, agoraMs) {
  var d = dataISO.split('-');
  var inicioDia = new Date(parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10)).getTime();
  var ref = Math.max(agoraMs, inicioDia);
  var doDia = ags.filter(function(a) { return a.data === dataISO && !a.concluido && !a.naoAconteceu; }).length;
  var aConf = ags.filter(function(a) { return a.data !== dataISO && statusAgendamento(a, ref) === 'a_confirmar'; }).length;
  var receber = pags.reduce(function(t, p) {
    var saldo = saldoPagamento(p);
    return (saldo > 0.004 && p.dataVencimento && p.dataVencimento <= dataISO) ? t + saldo : t;
  }, 0);
  var partes = [];
  if (doDia) partes.push(doDia + (doDia === 1 ? ' compromisso' : ' compromissos'));
  if (aConf) partes.push(aConf + ' a confirmar');
  if (receber > 0.004) partes.push(fmtBR(receber) + ' a receber');
  if (!partes.length) return null;
  return { titulo: 'Seu dia: ' + d[2] + '/' + d[1], corpo: partes.join(' · ') };
}

function somaDiasISO(iso, n) {
  var d = iso.split('-');
  var x = new Date(parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10) + n);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}

function agendarResumos() {
  var LN = pluginLN();
  if (!capNativo() || !LN) return Promise.resolve();
  var ids = [{ id: NOTIF_RESUMO_ID }, { id: NOTIF_RESUMO_ID + 1 }];
  return LN.cancel({ notifications: ids }).catch(function() {}).then(function() {
    return lerToggle('notif-resumo');
  }).then(function(on) {
    if (on === false) return;
    var hoje = hojeLocal(), agora = Date.now(), hm = minutosHHMM(prefsNotif.resumoHora);
    var lista = [];
    [hoje, somaDiasISO(hoje, 1)].forEach(function(dia, i) {
      var d = dia.split('-');
      var at = new Date(parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10), Math.floor(hm / 60), hm % 60).getTime();
      if (at <= agora) return;
      var r = textoResumoDia(dia, agendamentos, pagamentos, agora);
      if (!r) return;
      lista.push({
        id: NOTIF_RESUMO_ID + i, title: r.titulo, body: r.corpo, channelId: CANAL_LEMBRETE,
        extra: { tipo: 'resumo' }, schedule: { at: new Date(at), allowWhileIdle: true }
      });
    });
    if (lista.length) return LN.schedule({ notifications: lista });
  }).catch(function(e) { diag('notif: resumo falhou', e); });
}

/* ── COBRANÇA ESCALONADA ──
   1º, 3º e 7º dia de atraso, depois semanal, às 09:00 (respeitando o
   silêncio). Repetir todo dia ensina a ignorar; espaçar mantém o peso. */
var NOTIF_COBRANCA_BASE = 20000000;

function diasCobranca(dataVencimento, hojeISO, horizonteDias) {
  var limite = somaDiasISO(hojeISO, horizonteDias);
  var passos = [1, 3, 7];
  for (var k = 14; k <= 7 * 60; k += 7) passos.push(k);
  var out = [];
  for (var i = 0; i < passos.length; i++) {
    var dia = somaDiasISO(dataVencimento, passos[i]);
    if (dia > limite) break;
    if (dia >= hojeISO) out.push(dia);
  }
  return out;
}

function _idsCobranca(id) {
  var b = NOTIF_COBRANCA_BASE + _hashStr(id) * 10;
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function(i) { return { id: b + i }; });
}

function cancelarCobrancas(id) {
  var LN = pluginLN();
  if (!capNativo() || !LN) return Promise.resolve();
  return LN.cancel({ notifications: _idsCobranca(id) }).catch(function() {});
}

function agendarCobrancas(p) {
  var LN = pluginLN();
  if (!capNativo() || !LN || !p) return Promise.resolve();
  return cancelarCobrancas(p.id).then(function() { return lerToggle('notif-atraso'); }).then(function(on) {
    if (on === false || !p.dataVencimento || saldoPagamento(p) <= EPS) return;
    var agora = Date.now(), ids = _idsCobranca(p.id), nome = clienteNome(p.clienteId);
    var lista = [];
    diasCobranca(p.dataVencimento, hojeLocal(), 60).forEach(function(dia) {
      var d = dia.split('-');
      var at = ajustarSilencio(new Date(parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10), 9, 0).getTime(), prefsNotif.silencio);
      if (at <= agora || lista.length >= ids.length) return;
      var dias = Math.round((new Date(dia) - new Date(p.dataVencimento)) / 86400000);
      lista.push({
        id: ids[lista.length].id,
        title: 'Pagamento atrasado há ' + dias + (dias === 1 ? ' dia' : ' dias') + ' – ' + nome,
        body: fmtBR(saldoPagamento(p)) + ' · ' + (p.servico || ''),
        channelId: CANAL_LEMBRETE, actionTypeId: ACAO_COBRAR,
        extra: { tipo: 'cobranca', id: p.id },
        schedule: { at: new Date(at), allowWhileIdle: true }
      });
    });
    if (lista.length) return LN.schedule({ notifications: lista });
  }).catch(function(e) { diag('notif: cobrança falhou', e); });
}

/* gravou agenda/pagamento → resumo (e cobrança daquele pagamento) refeitos.
   Debounce: salvar 10 itens seguidos não agenda 10 vezes. */
var _timerAvisos = null;
function avisosMudaram(store, obj, apagado) {
  try { _avisosMudaram(store, obj, apagado); }
  catch (e) { diag('notif: reagendar após gravação falhou', e); }
}
function _avisosMudaram(store, obj, apagado) {
  if (!capNativo() || !pluginLN()) return;
  if (store === 'pagamentos' && obj) {
    if (apagado) cancelarCobrancas(obj.id || obj); else agendarCobrancas(obj);
  }
  if (store !== 'pagamentos' && store !== 'agendamentos') return;
  clearTimeout(_timerAvisos);
  _timerAvisos = setTimeout(agendarResumos, 800);
}

/* "a confirmar" muda com o relógio: ao voltar pra frente, redesenha e
   refaz o resumo com os números de agora */
function aoVoltarAppAvisos() {
  var App = pluginApp();
  if (App && typeof App.addListener === 'function') {
    App.addListener('appStateChange', function(st) {
      if (!st || !st.isActive) return;
      refreshAgendaUI();
      agendarResumos();
    });
  } else {
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'visible') refreshAgendaUI();
    });
  }
}

/* ── AÇÕES DAS NOTIFICAÇÕES ──
   No Android `registerActionTypes` SUBSTITUI a lista inteira: todos os
   tipos vão numa chamada só. Tocar num botão abre o app por um instante
   (o plugin sempre traz a activity) e este listener faz o trabalho. */
var ACAO_LEMBRETE = 'EB_LEMBRETE';
var ACAO_ACOMP = 'EB_ACOMP';
var ACAO_COBRAR = 'EB_COBRAR';
var _acaoPendente = null;   /* ação que chegou antes do boot terminar */
var _bootPronto = false;

function prepararAcoesNotif() {
  var LN = pluginLN();
  if (!capNativo() || !LN) return;
  if (typeof LN.registerActionTypes === 'function') {
    LN.registerActionTypes({ types: [
      { id: ACAO_UPDATE, actions: [{ id: 'atualizar', title: 'ATUALIZAR' }] },
      { id: ACAO_LEMBRETE, actions: [{ id: 'adiar15', title: 'Lembrar em 15 min' }, { id: 'concluir', title: 'Concluído' }] },
      { id: ACAO_ACOMP, actions: [{ id: 'concluir', title: 'Concluído' }, { id: 'nao', title: 'Não aconteceu' }] },
      { id: ACAO_COBRAR, actions: [{ id: 'cobrar', title: 'Cobrar no WhatsApp' }] }
    ] }).catch(function(e) { diag('notif: não registrou as ações', e); });
  }
  if (typeof LN.addListener === 'function') {
    LN.addListener('localNotificationActionPerformed', function(ev) {
      if (!_bootPronto) { _acaoPendente = ev; return; }
      tratarAcaoNotif(ev);
    });
  }
}

function tratarAcaoNotif(ev) {
  var n = ev && ev.notification;
  var extra = (n && n.extra) || {};
  var acao = ev && ev.actionId;
  diag('notif: ação ' + acao + ' em ' + extra.tipo);
  if (extra.tipo === 'update') {
    /* tocar no corpo também atualiza — é o que se espera do aviso */
    if (_update) { mostrarUpdate(); baixarAtualizacao(); }
    else _updatePeloAviso = true;
    return;
  }
  if (extra.tipo === 'ag') {
    var ag = agendamentoById(extra.id);
    if (!ag) { showToast('Compromisso não encontrado.'); return; }
    if (acao === 'concluir') resolverAgendamento(ag.id, 'concluido');
    else if (acao === 'nao') resolverAgendamento(ag.id, 'nao_aconteceu');
    else if (acao === 'adiar15') adiarLembreteAg(ag);
    else abrirDetalheAgendamento(ag.id);
    return;
  }
  if (extra.tipo === 'cobranca') {
    if (acao === 'cobrar') cobrarPagamento(extra.id);
    else goTo('screen-pagamentos');
    return;
  }
  if (extra.tipo === 'resumo') goTo('screen-notificacoes');
}

/* Cancela todo aviso pendente menos o de atualização: leva junto os ids
   do esquema antigo e os de compromissos apagados. Tudo é reagendado logo
   depois a partir dos dados. */
function limparPendentesNotif() {
  var LN = pluginLN();
  if (!LN || typeof LN.getPending !== 'function') return Promise.resolve();
  return LN.getPending().then(function(r) {
    var ids = ((r && r.notifications) || [])
      .filter(function(n) { return n.id !== NOTIF_UPDATE_ID; })
      .map(function(n) { return { id: n.id }; });
    if (ids.length) return LN.cancel({ notifications: ids });
  }).catch(function(e) { diag('notif: limpar pendentes falhou', e); });
}

/* reagenda tudo no boot (datas mudam, app reinstalado, etc.) */
function reagendarTodasNotificacoes() {
  if (!capNativo() || !pluginLN()) return;
  criarCanaisNotif()
    .then(garantirPermissaoNotif)
    .then(function() {
      return limparPendentesNotif();
    })
    .then(function() {
      agendamentos.forEach(function(a) { agendarNotificacoesAg(a); });
      pagamentos.forEach(function(p) { agendarCobrancas(p); });
      agendarResumos();
    });
}

/* ================================================================
   AGENDAMENTOS
   ================================================================ */

/* ── AGENDA DO CELULAR (plugin nativo EbAgenda — scripts/patch-android.mjs) ──
   Cada compromisso vira um evento na agenda principal da conta Google do
   aparelho. Dali:
   · o Samsung Calendar mostra e lembra (os lembretes vão como Reminders
     do evento, com as antecedências escolhidas em Meu Perfil);
   · o próprio Android sincroniza com o Google Agenda, inclusive depois,
     se salvou sem internet;
   · o Secretário lê o Google Agenda e avisa no WhatsApp.
   Formato do evento combinado com o Secretário: título "Cliente - Serviço",
   1 h de duração (o app não tem hora de término), descrição com uma
   informação por linha. Nada é inventado: linha sem dado não entra.

   ag.agendaEventId guarda o id do evento (editar atualiza o mesmo, excluir
   apaga); ag.agendaSinc é o conteúdo da última gravação, para não regravar
   à toa a cada abertura do app. Gravações passam por uma fila: duas
   edições seguidas não criam dois eventos. */

function pluginAgenda() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.EbAgenda) || null;
}

function statusAgendaTexto(ag) {
  if (ag.concluido) return 'Concluído';
  if (ag.naoAconteceu) return 'Cancelado';
  return 'Agendado';
}

/* puro: o evento que vai para a agenda */
function eventoAgendaDoAg(ag, cli, orc, prefs) {
  var nome = nomeClienteAg(ag) || 'Cliente';
  var servico = ag.desc && ag.desc !== 'Não definido' ? ag.desc : '';
  var inicio = dataHoraMs(ag);
  var linhas = [];
  if (cli && cli.telefone) linhas.push('Telefone: ' + cli.telefone);
  if (orc) linhas.push('Valor do orçamento: ' + fmtBR(totalOrcamento(orc)));
  linhas.push('Status: ' + statusAgendaTexto(ag));
  if (ag.obs) linhas.push('Observações: ' + ag.obs);
  linhas.push('ID no app: ' + ag.id);
  var fechado = ag.notifOn === false || ag.concluido || ag.naoAconteceu;
  return {
    titulo: servico ? nome + ' - ' + servico : nome,
    inicio: inicio,
    fim: inicio + 3600000,
    local: cli ? [cli.endereco, cli.bairro, cli.cidade].filter(Boolean).join(', ') : '',
    descricao: linhas.join('\n'),
    lembretes: fechado ? [] : (prefs.offsets || []).slice()
  };
}

var _filaAgenda = Promise.resolve();
var _agendaNegada = false;
var _avisouErroAgenda = false;

function _avisarErroAgenda(msg) {
  if (_avisouErroAgenda) return;
  _avisouErroAgenda = true;
  showToast(msg);
}

function sincAgendaCelular(ag) {
  var P = pluginAgenda();
  if (!P || !prefsNotif.agendaCelular || _agendaNegada || !ag || !ag.data || !ag.hora) return;
  var ev = eventoAgendaDoAg(ag, clienteDoAg(ag), ag.orcamentoId ? orcamentoById(ag.orcamentoId) : null, prefsNotif);
  var chave = JSON.stringify(ev);
  if (ag.agendaEventId && ag.agendaSinc === chave) return;

  _filaAgenda = _filaAgenda.then(function() {
    if (_agendaNegada) return;
    /* o objeto pode ter sido trocado por uma edição enquanto esperava na fila */
    var atual = agendamentoById(ag.id);
    var eventId = (atual && atual.agendaEventId) || ag.agendaEventId || '';
    return P.salvar(Object.assign({ eventId: eventId }, ev)).then(function(r) {
      if (!atual || !agendamentoById(ag.id)) {   /* excluído no meio do caminho */
        return P.apagar({ eventId: r.eventId }).catch(function() {});
      }
      atual = agendamentoById(ag.id);
      var primeiro = !atual.agendaEventId;
      atual.agendaEventId = r.eventId;
      atual.agendaSinc = chave;
      atual.agendaErro = false;
      if (r.conta && prefsNotif.agendaConta !== r.conta) guardarContaAgenda(r.conta);
      var gravar = _dbOk ? dbPut('agendamentos', atual) : Promise.resolve();
      return gravar.then(function() {
        if (primeiro && prefsNotif.pularSinc) agendarNotificacoesAg(atual); /* tira o lembrete duplicado do app */
        if (_agendamentoId === atual.id) pintarStatusAgenda(atual);
      });
    }).catch(function(e) {
      diag('agenda do celular: falhou', e);
      if (e && e.code === 'SEM_PERMISSAO') {
        _agendaNegada = true;
        _avisarErroAgenda('Sem acesso à agenda do celular: os lembretes continuam pelo app.');
      } else {
        if (atual) atual.agendaErro = true;
        _avisarErroAgenda('Não deu para gravar na agenda do celular. Os lembretes continuam pelo app.');
      }
      if (atual && _agendamentoId === atual.id) pintarStatusAgenda(atual);
    });
  });
}

/* excluir no app apaga da agenda — o Secretário não lembra de cancelado */
function removerDaAgendaCelular(ag) {
  var P = pluginAgenda();
  if (!P || !ag || !ag.agendaEventId) return;
  var eventId = ag.agendaEventId;
  _filaAgenda = _filaAgenda.then(function() {
    return P.apagar({ eventId: eventId }).catch(function(e) { diag('agenda do celular: apagar falhou', e); });
  });
}

/* botão do detalhe: mostra se já está na agenda; tocar força a gravação */
function pintarStatusAgenda(a) {
  var btn = document.getElementById('det-agenda-btn');
  if (!btn) return;
  if (!pluginAgenda() || !a) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  var ok = !!(a.agendaEventId && !a.agendaErro);
  btn.style.opacity = ok ? '1' : '0.7';
  btn.innerHTML = !prefsNotif.agendaCelular
    ? icone('agenda', 'sem-fundo sm') + ' AGENDA DO CELULAR DESLIGADA'
    : ok
      ? icone('check', 'sem-fundo sm') + ' NA AGENDA DO CELULAR'
      : icone('agenda', 'sem-fundo sm') + ' AGENDA DO CELULAR: PENDENTE';
}

function gravarNaAgendaAgora() {
  var a = agendamentoById(_agendamentoId);
  if (!a) return;
  if (!prefsNotif.agendaCelular) { showToast('Ligue "Gravar na agenda do celular" em Meu Perfil.'); return; }
  if (a.agendaEventId && !a.agendaErro) { showToast('Já está na agenda do celular.'); return; }
  _agendaNegada = false;
  _avisouErroAgenda = false;
  a.agendaSinc = null;
  sincAgendaCelular(a);
}

function pintarContaAgenda() {
  var el = document.getElementById('pref-agenda-conta');
  if (!el) return;
  el.textContent = !pluginAgenda() ? 'Funciona no app instalado no celular.'
    : prefsNotif.agendaConta
    ? 'Conta: ' + prefsNotif.agendaConta + ' — conecte a MESMA ao Secretário.'
    : 'A conta aparece aqui depois do primeiro compromisso gravado. Conecte a mesma ao Secretário.';
}

/* só a conta mudou: grava sem reagendar tudo */
function guardarContaAgenda(conta) {
  prefsNotif.agendaConta = conta;
  if (_dbOk) dbPut('preferencias', { key: 'prefsNotif', value: prefsNotif }).catch(function() {});
  pintarContaAgenda();
}

/* ligou a opção: pede o acesso agora e grava o que já existe */
function mostrarContaAgenda() {
  var P = pluginAgenda();
  pintarContaAgenda();
  if (!P) return;
  _agendaNegada = false;
  P.conta().then(function(r) {
    if (r && r.conta) guardarContaAgenda(r.conta);
    agendamentos.forEach(function(a) { agendarNotificacoesAg(a); });
  }).catch(function(e) {
    diag('agenda do celular: conta', e);
    showToast('Sem acesso à agenda do celular.');
  });
}

function agendamentoById(id) {
  for (var i = 0; i < agendamentos.length; i++) if (agendamentos[i].id === id) return agendamentos[i];
  return null;
}

/* ── ESTADO DO COMPROMISSO (derivado, nunca salvo — como 'atrasado') ──
   Quem vai ao serviço e esquece de marcar não pode ver o compromisso
   "ok" para sempre: 2 h depois do horário ele vira A CONFIRMAR até ser
   resolvido (concluído, não aconteceu ou reagendado). */
function dataHoraMs(ag) {
  var d = String(ag.data || '').split('-');
  var h = String(ag.hora || '').split(':');
  var hh = parseInt(h[0], 10), mm = parseInt(h[1], 10);
  if (!(hh >= 0 && hh < 24)) hh = 0;
  if (!(mm >= 0 && mm < 60)) mm = 0;
  return new Date(parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10), hh, mm).getTime();
}

function statusAgendamento(ag, agoraMs) {
  if (ag.concluido) return 'concluido';
  if (ag.naoAconteceu) return 'nao_aconteceu';
  var t = dataHoraMs(ag);
  if (agoraMs > t + 2 * 3600000) return 'a_confirmar';
  var a = new Date(agoraMs);
  var fimHoje = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1).getTime();
  return t < fimHoje ? 'hoje' : 'futuro';
}

function agendamentosAConfirmar(lista, agoraMs) {
  return lista.filter(function(a) { return statusAgendamento(a, agoraMs) === 'a_confirmar'; })
    .sort(function(a, b) { return dataHoraMs(a) - dataHoraMs(b); });
}

function classeStatusAg(a) {
  var st = statusAgendamento(a, Date.now());
  return st === 'concluido' ? ' concluido'
    : st === 'nao_aconteceu' ? ' nao-aconteceu'
    : st === 'a_confirmar' ? ' a-confirmar' : '';
}

function badgeStatusAg(a) {
  var st = statusAgendamento(a, Date.now());
  if (st === 'a_confirmar') return '<span class="status-badge a-confirmar">A CONFIRMAR</span>';
  if (st === 'nao_aconteceu') return '<span class="status-badge nao-aconteceu">NÃO ACONTECEU</span>';
  return '';
}

function botoesResolverAg(id) {
  var q = '\'' + id + '\'';
  return '<div class="ag-resolver" onclick="event.stopPropagation()">'
    + '<button class="ag-res-btn ok" onclick="resolverAgendamento(' + q + ', \'concluido\')">CONCLUÍDO</button>'
    + '<button class="ag-res-btn" onclick="reagendarAg(' + q + ')">REAGENDAR</button>'
    + '<button class="ag-res-btn nao" onclick="naoAconteceuAg(' + q + ')">NÃO ACONTECEU</button>'
    + '</div>';
}

function refreshAgendaUI() {
  renderCalendar();
  renderAgenda();
  if (_perfilClienteAtivo()) renderPerfilCliente();
  renderHome();
  atualizarBadgeSino();
  var tela = document.getElementById('screen-notificacoes');
  if (tela && tela.classList.contains('active')) renderNotificacoes();
  if (_agendamentoId) {
    var det = document.getElementById('screen-detalhe-agendamento');
    var a = agendamentoById(_agendamentoId);
    if (a && det && det.classList.contains('active')) pintarStatusDetalheAg(a);
  }
}

/* resultado: 'concluido' | 'nao_aconteceu'. Um limpa o outro. */
function resolverAgendamento(id, resultado, motivo) {
  var a = agendamentoById(id);
  if (!a) return;
  if (resultado === 'concluido') { a.concluido = true; a.naoAconteceu = false; delete a.motivo; }
  else { a.naoAconteceu = true; a.concluido = false; if (motivo) a.motivo = motivo; else delete a.motivo; }
  persistPut('agendamentos', a, function() {
    showToast(resultado === 'concluido' ? 'Compromisso concluído!' : 'Marcado como não aconteceu.');
    if (resultado === 'concluido') mostrarCheck('Concluído!');
    agendarNotificacoesAg(a);
    refreshAgendaUI();
  });
}

function naoAconteceuAg(id) {
  showTextoModal('Motivo (opcional): ex. cliente desmarcou', '', function() { return null; }, function(v) {
    resolverAgendamento(id, 'nao_aconteceu', v);
  });
}

function reagendarAg(id) {
  _agendamentoId = id;
  editarAgendamento();
}

/* Primeira abertura com o estado novo: o histórico de quem nunca marcava
   inundaria a tela de A CONFIRMAR — pergunta uma vez se conclui tudo. */
function migrarAConfirmarUmaVez() {
  if (!_dbOk) return;
  dbGet('preferencias', 'migrouAConfirmar').then(function(p) {
    if (p) return;
    var marcar = function() { return dbPut('preferencias', { key: 'migrouAConfirmar', value: true }).catch(function() {}); };
    var pend = agendamentosAConfirmar(agendamentos, Date.now());
    if (!pend.length) { marcar(); return; }
    showConfirm('Você tem ' + pend.length + (pend.length === 1 ? ' compromisso passado' : ' compromissos passados')
      + ' sem marcação. Marcar todos como concluídos?',
      function() {
        Promise.all(pend.map(function(a) {
          a.concluido = true; a.naoAconteceu = false;
          return dbPut('agendamentos', a);
        })).then(function() {
          marcar();
          showToast(pend.length + ' compromisso(s) concluído(s).');
          refreshAgendaUI();
        }).catch(function(e) { console.error('migrarAConfirmar', e); showToast(ERRO_SALVAR); });
      },
      function() { marcar(); refreshAgendaUI(); },
      { ok: 'MARCAR TODOS', cancelar: 'RESOLVER DEPOIS', neutro: true });
  }).catch(function() {});
}

function _dataLabel(dataStr) {
  var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  var amanha = new Date(hoje); amanha.setDate(amanha.getDate() + 1);
  var parts = dataStr.split('-');
  var d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  var sufixo = d.getDate() + ' DE ' + _meses[d.getMonth()];
  if (d.getTime() === hoje.getTime())   return 'HOJE – ' + sufixo;
  if (d.getTime() === amanha.getTime()) return 'AMANHÃ – ' + sufixo;
  return _diasSemana[d.getDay()] + ' – ' + sufixo;
}

/* selo do compromisso na lista do dia: FEITO / HOJE / A CONFIRMAR / NÃO ACONTECEU */
function seloAgendaDia(a) {
  var st = statusAgendamento(a, Date.now());
  if (st === 'concluido') return '<span class="status-badge pago">FEITO</span>';
  if (st === 'hoje') return '<span class="status-badge hoje">HOJE</span>';
  return badgeStatusAg(a);
}

/* Lista do dia selecionado na faixa (ou no mês): horário à esquerda e
   cartão com borda de cor à direita. */
function renderAgenda() {
  var container = document.getElementById('agenda-events');
  if (!container) return;

  var doDia = agendamentos.filter(function(a) { return a.data === _agendaDia; })
    .sort(function(a, b) { return String(a.hora).localeCompare(String(b.hora)); });

  var html = '<div class="agenda-day-label">' + _dataLabel(_agendaDia) + '</div>';
  if (doDia.length === 0) {
    container.innerHTML = html + '<div class="empty-state">Nenhum compromisso neste dia.</div>';
    return;
  }

  doDia.forEach(function(a) {
    var aConf = statusAgendamento(a, Date.now()) === 'a_confirmar';
    html += '<div class="agenda-event-row' + classeStatusAg(a) + '">'
      + '<div class="agenda-event-hora">' + esc(a.hora) + '</div>'
      + '<div class="agenda-event-card" role="button" onclick="abrirDetalheAgendamento(\'' + a.id + '\')">'
      + '<div class="agenda-event-info">'
      + '<div class="ev-cli">' + esc(nomeClienteAg(a)) + '</div>'
      + '<div class="ev-desc">' + esc(a.desc) + '</div>'
      + (aConf ? botoesResolverAg(a.id) : '')
      + '</div>'
      + '<div class="agenda-event-side">' + seloAgendaDia(a)
      + '<button class="ag-del-btn" aria-label="Excluir compromisso" '
      + 'onclick="event.stopPropagation();excluirAgendamento(\'' + a.id + '\')">' + icone('fechar', 'sem-fundo sm') + '</button>'
      + '</div></div></div>';
  });
  container.innerHTML = html;
}

/* Excluir direto da lista da agenda (com confirmação) */
function excluirAgendamento(id) {
  var a = agendamentoById(id);
  if (!a) return;
  showConfirm('Excluir "' + a.desc + '" de ' + nomeClienteAg(a) + '? Esta ação não pode ser desfeita.', function() {
    cancelarNotificacoesAg(a);
    removerDaAgendaCelular(a);
    agendamentos = agendamentos.filter(function(x) { return x.id !== id; });
    if (_agendamentoId === id) _agendamentoId = null;
    persistDelete('agendamentos', id, function() {
      showToast('Compromisso excluído.');
      renderCalendar();
      renderAgenda();
    });
  });
}

/* Início: tudo que a tela mostra, na ordem do painel do dia */
function renderHome() {
  renderHomeDestaque();
  renderHomeAgenda();
  renderPrecisaDeVoce();
}

/* cartão "A RECEBER": total em aberto + atrasados / vencendo na semana */
function renderHomeDestaque() {
  var el = document.getElementById('home-destaque');
  if (!el) return;
  var r = resumoAReceber(pagamentos, hojeLocal());
  var partes = [];
  if (r.atrasados > 0) partes.push(r.atrasados + (r.atrasados === 1 ? ' atrasado' : ' atrasados'));
  if (r.venceSemana > 0) partes.push(r.venceSemana + (r.venceSemana === 1 ? ' vence esta semana' : ' vencem esta semana'));
  el.innerHTML = '<div class="home-hero-l">A RECEBER</div>'
    + '<div class="home-hero-v">' + fmtBR(r.total) + '</div>'
    + '<div class="home-hero-s">' + (partes.length ? partes.join(' · ') : 'Tudo em dia') + '</div>';
}

/* HOJE: só os compromissos de hoje, em ordem de hora */
function renderHomeAgenda() {
  var container = document.getElementById('home-agenda-list');
  if (!container) return;
  var hoje = hojeLocal();
  var deHoje = agendamentos.filter(function(a) { return a.data === hoje; })
    .sort(function(a, b) { return String(a.hora).localeCompare(String(b.hora)); });
  if (!deHoje.length) {
    container.innerHTML = '<div class="home-vazio">Nada marcado pra hoje.</div>';
    return;
  }
  container.innerHTML = deHoje.map(function(a) {
    var st = statusAgendamento(a, Date.now());
    var pill = a.concluido ? '<span class="home-pill pago">FEITO</span>'
      : st === 'a_confirmar' ? '<span class="home-pill pendente">A CONFIRMAR</span>'
      : '<span class="home-pill hoje">HOJE</span>';
    return '<div class="home-card' + (a.concluido ? ' concluido' : '') + '" onclick="abrirDetalheAgendamento(\'' + a.id + '\')" role="button">'
      + '<div class="home-card-txt"><div class="home-card-t">' + esc(a.hora) + ' · ' + esc(nomeClienteAg(a)) + '</div>'
      + '<div class="home-card-s">' + esc(a.desc) + '</div></div>' + pill + '</div>';
  }).join('');
}

/* PRECISA DE VOCÊ: até 5 itens; o resto fica na central de notificações */
function renderPrecisaDeVoce() {
  var container = document.getElementById('home-precisa-list');
  var mais = document.getElementById('home-precisa-mais');
  if (!container) return;
  var itens = listaPrecisaDeVoce(Date.now());
  if (mais) mais.style.display = itens.length > 5 ? '' : 'none';
  if (!itens.length) {
    container.innerHTML = '<div class="home-vazio">Nada pendente.</div>';
    return;
  }
  var rotulo = { late: ['atrasado', 'ATRASADO'], orc: ['pendente', 'AGUARDANDO'], confirmar: ['pendente', 'A CONFIRMAR'] };
  container.innerHTML = itens.slice(0, 5).map(function(n) {
    var r = rotulo[n.dot];
    return '<div class="home-card" onclick="' + n.acao + '" role="button">'
      + '<div class="home-card-txt"><div class="home-card-t">' + esc(n.titulo) + '</div>'
      + '<div class="home-card-s">' + esc(n.sub) + '</div></div>'
      + (r ? '<span class="home-pill ' + r[0] + '">' + r[1] + '</span>' : '') + '</div>';
  }).join('');
}

var _agendamentoId = null;
var _agEditId = null;

function abrirDetalheAgendamento(id) {
  var a = agendamentoById(id);
  if (!a) return;
  _agendamentoId = id;
  var parts = a.data.split('-');
  var d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  var dataFmt = d.getDate() + ' de ' + _meses[d.getMonth()].charAt(0) + _meses[d.getMonth()].slice(1).toLowerCase() + ' de ' + parts[0];

  /* cliente pelo id; compromisso antigo sem id cai no de mesmo nome */
  pintarAvatar(document.getElementById('det-avatar'), clienteDoAg(a) || { nome: nomeClienteAg(a) });
  document.getElementById('det-orc-btn').textContent =
    (a.orcamentoId && orcamentoById(a.orcamentoId)) ? 'VER ORÇAMENTO' : 'CRIAR ORÇAMENTO';
  document.getElementById('det-cliente').textContent = nomeClienteAg(a);
  document.getElementById('det-data-hora').textContent = dataFmt + ' · ' + a.hora;
  document.getElementById('det-desc').textContent = a.desc;
  var obsLabel = document.getElementById('det-obs-label');
  var obsEl = document.getElementById('det-obs');
  if (a.obs) {
    obsLabel.style.display = 'block';
    obsEl.textContent = a.obs;
    obsEl.style.display = 'block';
  } else {
    obsLabel.style.display = 'none';
    obsEl.style.display = 'none';
  }
  pintarStatusDetalheAg(a);
  atualizarBtnNotif(a);
  pintarStatusAgenda(a);
  goTo('screen-detalhe-agendamento');
}

function pintarStatusDetalheAg(a) {
  var box = document.getElementById('det-status-box');
  if (box) {
    var st = statusAgendamento(a, Date.now());
    if (st === 'a_confirmar') {
      box.innerHTML = '<div class="det-status-msg">Este compromisso já passou. Como foi?</div>' + botoesResolverAg(a.id);
      box.style.display = 'block';
    } else if (st === 'nao_aconteceu') {
      box.innerHTML = '<div class="det-status-msg">' + badgeStatusAg(a)
        + (a.motivo ? ' ' + esc(a.motivo) : '') + '</div>'
        + '<div class="ag-resolver"><button class="ag-res-btn" onclick="reagendarAg(\'' + a.id + '\')">REAGENDAR</button>'
        + '<button class="ag-res-btn" onclick="desfazerNaoAconteceu(\'' + a.id + '\')">DESFAZER</button></div>';
      box.style.display = 'block';
    } else {
      box.innerHTML = '';
      box.style.display = 'none';
    }
  }
  atualizarBtnConcluido(a);
}

function desfazerNaoAconteceu(id) {
  var a = agendamentoById(id);
  if (!a) return;
  a.naoAconteceu = false; delete a.motivo;
  persistPut('agendamentos', a, function() {
    showToast('Marcação desfeita.');
    agendarNotificacoesAg(a);
    refreshAgendaUI();
  });
}

function atualizarBtnConcluido(a) {
  var btn = document.getElementById('det-concluido-btn');
  if (!btn) return;
  /* feito: vira contorno (o amarelo é só para a ação que falta fazer) */
  if (a.concluido) {
    btn.className = 'btn-sec btn-larga feito';
    btn.innerHTML = icone('check', 'sem-fundo sm') + ' CONCLUÍDO — DESFAZER';
  } else {
    btn.className = 'btn-acao btn-larga';
    btn.innerHTML = icone('check', 'sem-fundo sm') + ' MARCAR COMO CONCLUÍDO';
  }
}

/* Criar orçamento a partir do compromisso (§5) — pré-preenche o cliente */
function criarOrcamentoDoCompromisso() {
  if (!_agendamentoId) return;
  var a = agendamentoById(_agendamentoId);
  if (!a) return;
  /* compromisso que já tem orçamento: abre ele em vez de criar outro */
  if (a.orcamentoId && orcamentoById(a.orcamentoId)) { abrirOrcDetalhe(a.orcamentoId); return; }
  novoOrcamento();
  _orcDoAgendamentoId = a.id;
  var cli = clienteDoAg(a);
  if (cli) setPickerCliente('orc', cli.id);
  else showToast('Cliente não cadastrado — selecione manualmente.');
}

function toggleConcluidoAgendamento() {
  if (!_agendamentoId) return;
  var a = agendamentoById(_agendamentoId);
  if (!a) return;
  a.concluido = !a.concluido;
  if (a.concluido) { a.naoAconteceu = false; delete a.motivo; }
  persistPut('agendamentos', a, function() {
    showToast(a.concluido ? 'Compromisso concluído!' : 'Marcação desfeita.');
    agendarNotificacoesAg(a); /* concluído cancela; desfazer reagenda */
    refreshAgendaUI();
    pintarStatusDetalheAg(a);
  });
}

/* liga/desliga os lembretes de um compromisso (§6) */
function toggleNotifAgendamento() {
  if (!_agendamentoId) return;
  var a = agendamentoById(_agendamentoId);
  if (!a) return;
  a.notifOn = (a.notifOn === false); /* undefined/true → false; false → true */
  persistPut('agendamentos', a, function() {
    showToast(a.notifOn ? 'Lembretes ativados.' : 'Lembretes desativados.');
    atualizarBtnNotif(a);
    agendarNotificacoesAg(a);
  });
}

function atualizarBtnNotif(a) {
  var btn = document.getElementById('det-notif-btn');
  if (!btn) return;
  /* só faz sentido no app nativo; no PWA some */
  if (!capNativo()) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  var on = a.notifOn !== false;
  btn.innerHTML = on ? icone('sino', 'sem-fundo sm') + ' LEMBRETES ATIVADOS' : icone('sino-off', 'sem-fundo sm') + ' LEMBRETES DESATIVADOS';
  btn.style.opacity = on ? '1' : '0.55';
}

function cancelarAgendamento() {
  if (!_agendamentoId) return;
  var id = _agendamentoId;
  var ag = agendamentoById(id);
  showConfirm('Excluir este agendamento? Esta ação não pode ser desfeita.', function() {
    if (ag) { cancelarNotificacoesAg(ag); removerDaAgendaCelular(ag); }
    agendamentos = agendamentos.filter(function(a) { return a.id !== id; });
    _agendamentoId = null;
    persistDelete('agendamentos', id, function() {
      showToast('Agendamento excluído.');
      goTo('screen-agenda');
    });
  });
}

function novoAgendamento() {
  _agEditId = null;
  _agOrcamentoId = null;
  document.getElementById('ag-form-title').textContent = 'Novo agendamento';
  setPickerCliente('ag', '');
  document.getElementById('ag-desc-input').value = '';
  document.getElementById('ag-data-input').value = '';
  document.getElementById('ag-hora-input').value = '';
  document.getElementById('ag-obs-input').value = '';
  document.getElementById('ag-erro').style.display = 'none';
  goTo('screen-novo-agendamento');
}

function editarAgendamento() {
  if (!_agendamentoId) return;
  var a = agendamentoById(_agendamentoId);
  if (!a) return;
  _agEditId = a.id;
  _agOrcamentoId = null; /* vínculo do compromisso editado é preservado no salvar */
  document.getElementById('ag-form-title').textContent = 'Editar agendamento';
  /* compromisso antigo pode apontar pra um contato que saiu da lista:
     o nome continua no botão mesmo sem id correspondente */
  var cliAg = clienteDoAg(a);
  setPickerCliente('ag', cliAg ? cliAg.id : '', nomeClienteAg(a));
  document.getElementById('ag-desc-input').value = a.desc;
  document.getElementById('ag-data-input').value = a.data;
  document.getElementById('ag-hora-input').value = a.hora;
  document.getElementById('ag-obs-input').value = a.obs || '';
  document.getElementById('ag-erro').style.display = 'none';
  goTo('screen-novo-agendamento');
}

function salvarAgendamento() {
  var cliente = pickerClienteNome('ag');
  var desc    = document.getElementById('ag-desc-input').value.trim();
  var data    = document.getElementById('ag-data-input').value;
  var hora    = document.getElementById('ag-hora-input').value;
  var obs     = document.getElementById('ag-obs-input').value.trim();
  var erro    = document.getElementById('ag-erro');

  if (!cliente) { erro.textContent = 'Selecione um cliente.'; erro.style.display = 'block'; return; }
  if (!data) { erro.textContent = 'Informe a data.'; erro.style.display = 'block'; return; }
  if (!hora) { erro.textContent = 'Informe o horário.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  /* descrição opcional (§8) — vazio vira 'Não definido' */
  if (!desc) desc = 'Não definido';

  var ag = { id: _agEditId || novoId(), data: data, hora: hora, desc: desc, cliente: cliente, clienteId: pickerClienteId('ag') || '', orcamentoId: _agOrcamentoId || null, obs: obs, concluido: false, notifOn: true };
  var idx = -1;
  for (var i = 0; i < agendamentos.length; i++) if (agendamentos[i].id === ag.id) idx = i;
  if (idx >= 0) { /* preserva estado ao editar */
    var antes = agendamentos[idx];
    if (antes.orcamentoId) ag.orcamentoId = antes.orcamentoId;
    ag.notifOn = antes.notifOn !== false;
    /* mesmo evento na agenda do celular: editar atualiza, não duplica */
    if (antes.agendaEventId) ag.agendaEventId = antes.agendaEventId;
    /* mudou data/hora = reagendou: volta a ser um compromisso em aberto */
    if (antes.data === data && antes.hora === hora) {
      ag.concluido = !!antes.concluido;
      if (antes.naoAconteceu) { ag.naoAconteceu = true; if (antes.motivo) ag.motivo = antes.motivo; }
    }
  }
  if (idx >= 0) agendamentos[idx] = ag; else agendamentos.push(ag);
  _agEditId = null;
  _agOrcamentoId = null;

  persistPut('agendamentos', ag, function() {
    showToast('Agendamento salvo!');
    agendarNotificacoesAg(ag); /* (re)agenda os lembretes e grava na agenda do celular */
    setPickerCliente('ag', '');
    document.getElementById('ag-desc-input').value = '';
    document.getElementById('ag-data-input').value = '';
    document.getElementById('ag-hora-input').value = '';
    document.getElementById('ag-obs-input').value = '';
    _agendaDia = data; _agendaModo = 'semana';
    /* zera a pilha como troca de aba: o formulário não fica pro voltar */
    _navStack = pilhaAoTrocarAba('screen-agenda');
    goTo('screen-agenda', true, 'aba');
    refreshAgendaUI();
  });
}

/* ── CALENDÁRIO ── */

/* Datas como texto AAAA-MM-DD, sempre em hora local (nunca toISOString). */
function somarDias(dataISO, n) {
  var p = String(dataISO).split('-');
  var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10) + n);
  var z = function(x) { return String(x).padStart(2, '0'); };
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
}

/* os 7 dias da semana (segunda a domingo) que contém a data */
function diasDaSemana(dataISO) {
  var p = String(dataISO).split('-');
  var dow = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)).getDay();
  var base = somarDias(dataISO, -((dow + 6) % 7));
  var dias = [];
  for (var i = 0; i < 7; i++) dias.push(somarDias(base, i));
  return dias;
}

var _calNow = new Date();
var _calYear = _calNow.getFullYear();
var _calMonth = _calNow.getMonth();
var _agendaModo = 'semana';          /* 'semana' | 'mes' */
var _agendaDia = hojeLocal();        /* dia mostrado na lista */

function calPrev() {
  _calMonth--;
  if (_calMonth < 0) { _calMonth = 11; _calYear--; }
  renderCalendar();
}
function calNext() {
  _calMonth++;
  if (_calMonth > 11) { _calMonth = 0; _calYear++; }
  renderCalendar();
}

function agendaSemanaPrev() { _agendaDia = somarDias(_agendaDia, -7); renderCalendar(); renderAgenda(); }
function agendaSemanaNext() { _agendaDia = somarDias(_agendaDia, 7); renderCalendar(); renderAgenda(); }

/* tocar num dia (faixa ou mês) seleciona o dia e volta ao modo semana */
function agendaSelecionarDia(dataISO) {
  _agendaDia = dataISO;
  _agendaModo = 'semana';
  renderCalendar();
  renderAgenda();
}

/* ícone de calendário no cabeçalho: alterna semana <-> mês inteiro */
function agendaAlternarModo() {
  _agendaModo = _agendaModo === 'semana' ? 'mes' : 'semana';
  var p = _agendaDia.split('-');
  _calYear = parseInt(p[0], 10);
  _calMonth = parseInt(p[1], 10) - 1;
  renderCalendar();
}

function agendaDatasComCompromisso() {
  var m = {};
  agendamentos.forEach(function(a) { m[a.data] = true; });
  return m;
}

/* arrastar a faixa de lado troca a semana (ligado uma vez só) */
var _faixaSwipeLigado = false;
function ligarSwipeFaixa(container) {
  if (_faixaSwipeLigado) return;
  _faixaSwipeLigado = true;
  var x0 = null, y0 = null;
  container.addEventListener('touchstart', function(e) {
    var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY;
  }, { passive: true });
  container.addEventListener('touchend', function(e) {
    if (x0 === null || _agendaModo !== 'semana') return;
    var t = e.changedTouches[0];
    var dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) agendaSemanaNext(); else agendaSemanaPrev();
    }
  }, { passive: true });
}

function renderFaixaDias() {
  var container = document.getElementById('agenda-cal');
  if (!container) return;
  ligarSwipeFaixa(container);
  var hoje = hojeLocal();
  var comEvento = agendaDatasComCompromisso();
  var nomes = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
  var p = _agendaDia.split('-');
  var html = '<div class="cal-nav-row">'
    + '<button class="cal-nav-btn" onclick="agendaSemanaPrev()" aria-label="Semana anterior">&#8249;</button>'
    + '<span class="cal-month-label">' + _meses[parseInt(p[1], 10) - 1] + ' ' + p[0] + '</span>'
    + '<button class="cal-nav-btn" onclick="agendaSemanaNext()" aria-label="Próxima semana">&#8250;</button>'
    + '</div><div class="ag-faixa">';
  diasDaSemana(_agendaDia).forEach(function(d, i) {
    var cls = 'ag-faixa-dia' + (d === _agendaDia ? ' on' : '') + (d === hoje ? ' hoje' : '') + (comEvento[d] ? ' has-event' : '');
    var num = parseInt(d.split('-')[2], 10);
    html += '<button class="' + cls + '" onclick="agendaSelecionarDia(\'' + d + '\')"'
      + ' aria-label="' + num + ' de ' + _meses[parseInt(d.split('-')[1], 10) - 1].toLowerCase() + (comEvento[d] ? ', com compromisso' : '') + '"'
      + (d === _agendaDia ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>'
      + '<span class="ag-faixa-nome">' + nomes[i] + '</span><b>' + num + '</b></button>';
  });
  container.innerHTML = html + '</div>';
}

function renderCalendar() {
  var btn = document.getElementById('agenda-modo-btn');
  if (btn) {
    btn.setAttribute('aria-pressed', _agendaModo === 'mes' ? 'true' : 'false');
    btn.setAttribute('aria-label', _agendaModo === 'mes' ? 'Voltar para a semana' : 'Ver o mês inteiro');
  }
  var container = document.getElementById('agenda-cal');
  if (!container) return;
  container.classList.toggle('mes', _agendaModo === 'mes');
  if (_agendaModo !== 'mes') { renderFaixaDias(); return; }

  var year = _calYear, month = _calMonth;
  var dayNames = ['S','T','Q','Q','S','S','D'];
  var hoje = hojeLocal();
  var comEvento = agendaDatasComCompromisso();
  var z = function(x) { return String(x).padStart(2, '0'); };

  var vazios = (new Date(year, month, 1).getDay() + 6) % 7;     /* semana começa na segunda */
  var daysInMonth = new Date(year, month + 1, 0).getDate();

  var html = '<div class="cal-nav-row">'
    + '<button class="cal-nav-btn" onclick="calPrev()" aria-label="Mês anterior">&#8249;</button>'
    + '<span class="cal-month-label">' + _meses[month] + ' ' + year + '</span>'
    + '<button class="cal-nav-btn" onclick="calNext()" aria-label="Próximo mês">&#8250;</button>'
    + '</div>';
  html += '<div class="cal-header-row">';
  dayNames.forEach(function(d) { html += '<div class="cal-day-header">' + d + '</div>'; });
  html += '</div><div class="cal-grid">';

  for (var i = 0; i < vazios; i++) html += '<div class="cal-day empty"></div>';
  for (var d = 1; d <= daysInMonth; d++) {
    var iso = year + '-' + z(month + 1) + '-' + z(d);
    var cls = 'cal-day';
    if (iso === hoje) cls += ' today';
    if (iso === _agendaDia) cls += ' sel';
    if (comEvento[iso]) cls += ' has-event';
    html += '<button class="' + cls + '" onclick="agendaSelecionarDia(\'' + iso + '\')" aria-label="' + d + ' de ' + _meses[month].toLowerCase()
      + (comEvento[iso] ? ', com compromisso' : '') + '">' + d + '</button>';
  }
  html += '</div>';
  container.innerHTML = html;
}

/* ================================================================
   MATERIAIS
   ================================================================ */

function materialById(id) {
  for (var i = 0; i < materiais.length; i++) if (materiais[i].id === id) return materiais[i];
  return null;
}

var _matEditId = null;

/* ── CATEGORIAS DE MATERIAL (filtros) ──
   Eram fixas no HTML. Agora vivem em `preferencias` e o usuário cria as
   suas. As antigas continuam valendo como padrão para quem já tem
   materiais gravados com elas. */

var CATEGORIAS_PADRAO = ['FIOS', 'DISJUNTORES', 'TOMADAS', 'ILUMINAÇÃO', 'OUTROS'];
var categorias = CATEGORIAS_PADRAO.slice();

/* palavras do nome que já dizem a categoria (comparadas sem acento,
   palavra inteira, aceitando plural) */
function palavrasCategoria() {
  return [
  ['FIOS', ['fio', 'cabo', 'eletroduto', 'conduite', 'cordao', 'flexivel', 'paralelo', 'pp']],
  ['DISJUNTORES', ['disjuntor', 'dr', 'idr', 'dps', 'quadro', 'barramento', 'contator']],
  ['TOMADAS', ['tomada', 'interruptor', 'plug', 'plugue', 'pino', 'espelho', 'modulo']],
  ['ILUMINAÇÃO', ['lampada', 'luminaria', 'refletor', 'led', 'spot', 'plafon', 'arandela', 'lustre', 'fita']]
  ];
}

function semAcentoMin(txt) {
  return String(txt || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* Sugere a categoria pelo nome. Só devolve categoria que existe na lista:
   1) nome da própria categoria no texto (inclui as criadas pelo usuário);
   2) palavras-chave das padrão; 3) OUTROS, ou a primeira se OUTROS sumiu. */
function sugerirCategoria(nome, categorias) {
  var palavras = semAcentoMin(nome).split(/[^a-z0-9]+/).filter(Boolean);
  var tem = function(kw) {
    return palavras.some(function(p) { return p === kw || p === kw + 's' || p === kw + 'es'; });
  };
  for (var i = 0; i < categorias.length; i++) {
    var cn = semAcentoMin(categorias[i]).replace(/[^a-z0-9]+/g, '');
    if (cn.length >= 3 && cn !== 'outros' && (tem(cn) || tem(cn.replace(/s$/, '')))) return categorias[i];
  }
  var mapa = palavrasCategoria();
  for (var j = 0; j < mapa.length; j++) {
    var cat = mapa[j][0];
    if (categorias.indexOf(cat) !== -1 && mapa[j][1].some(tem)) return cat;
  }
  return categorias.indexOf('OUTROS') !== -1 ? 'OUTROS' : categorias[0];
}

/* enquanto o usuário não tocar num chip, a categoria acompanha o nome */
var _catManual = false;
function autoCategoriaMaterial() {
  if (_catManual) return;
  var nome = document.getElementById('mat-nome-input').value;
  var cat = sugerirCategoria(nome, categorias);
  document.querySelectorAll('#mat-cat-row .filter-chip').forEach(function(c) {
    c.classList.toggle('active', c.getAttribute('data-cat') === cat);
  });
}

function carregarCategorias() {
  if (!_dbOk) return Promise.resolve();
  return dbGet('preferencias', 'categorias').then(function(p) {
    if (p && Array.isArray(p.value) && p.value.length) categorias = p.value.slice();
  }).catch(function() {}).then(function() {
    /* material salvo com categoria que sumiu da lista não pode ficar
       invisível no filtro — readiciona */
    materiais.forEach(function(m) {
      if (m.cat && categorias.indexOf(m.cat) === -1) categorias.push(m.cat);
    });
    renderChipsCategorias();
  });
}

function salvarCategorias() {
  renderChipsCategorias();
  if (!_dbOk) return Promise.resolve();
  return dbPut('preferencias', { key: 'categorias', value: categorias })
    .catch(function(e) { console.error('categorias', e); showToast(ERRO_SALVAR); });
}

/* Redesenha as duas linhas de chips preservando o que estava selecionado. */
function renderChipsCategorias() {
  var filtroRow = document.getElementById('mat-filter-row');
  if (filtroRow) {
    var chipAtivo = filtroRow.querySelector('.filter-chip.active');
    var ativo = (chipAtivo && chipAtivo.getAttribute('data-cat')) || 'TODOS';
    if (ativo !== 'TODOS' && categorias.indexOf(ativo) === -1) ativo = 'TODOS';
    filtroRow.innerHTML = ['TODOS'].concat(categorias).map(function(c) {
      return '<div class="filter-chip' + (c === ativo ? ' active' : '') + '"'
        + ' data-cat="' + esc(c) + '" onclick="filterMateriais(this)" role="button">'
        + esc(c) + '</div>';
    }).join('');
  }

  var catRow = document.getElementById('mat-cat-row');
  if (catRow) {
    var chipSel = catRow.querySelector('.filter-chip.active');
    var sel = chipSel && chipSel.getAttribute('data-cat');
    if (categorias.indexOf(sel) === -1) sel = categorias[0];
    catRow.innerHTML = categorias.map(function(c) {
      /* só as criadas pelo usuário podem ser removidas — as padrão são
         referenciadas pelos materiais semeados */
      var removivel = CATEGORIAS_PADRAO.indexOf(c) === -1;
      return '<div class="filter-chip' + (c === sel ? ' active' : '') + '"'
        + ' data-cat="' + esc(c) + '" onclick="selectCategoria(this)" role="button">'
        + '<span>' + esc(c) + '</span>'
        + (removivel
            ? '<span class="chip-x" role="button" aria-label="Excluir categoria ' + esc(c) + '"'
              + ' onclick="event.stopPropagation();excluirCategoria(this.parentNode.getAttribute(\'data-cat\'))">' + icone('fechar', 'sem-fundo sm') + '</span>'
            : '')
        + '</div>';
    }).join('')
      + '<div class="filter-chip nova" onclick="novaCategoria()" role="button"'
      + ' aria-label="Criar nova categoria">+ NOVA</div>';
  }
}

function novaCategoria() {
  showTextoModal('Nova categoria de material', '', function(v) {
    if (!v) return 'Informe o nome da categoria.';
    if (v.length < 2) return 'Nome muito curto.';
    var existe = categorias.some(function(c) { return c.toUpperCase() === v.toUpperCase(); });
    if (existe) return 'Essa categoria já existe.';
    return null;
  }, function(v) {
    var nome = v.toUpperCase();
    /* 'OUTROS' fica sempre por último — é o balde do que não se encaixa */
    var iOutros = categorias.indexOf('OUTROS');
    if (iOutros === -1) categorias.push(nome);
    else categorias.splice(iOutros, 0, nome);

    salvarCategorias().then(function() {
      /* já deixa a nova selecionada no formulário aberto */
      var catRow = document.getElementById('mat-cat-row');
      if (!catRow) return;
      catRow.querySelectorAll('.filter-chip').forEach(function(ch) {
        ch.classList.toggle('active', ch.getAttribute('data-cat') === nome);
      });
      showToast('Categoria "' + nome + '" criada.');
    });
  });
}

/* Remove uma categoria vazia. Categoria em uso não sai — os materiais
   dela ficariam sem filtro. */
function excluirCategoria(nome) {
  var emUso = materiais.filter(function(m) { return m.cat === nome; });
  if (emUso.length > 0) {
    showToast(emUso.length + ' material(is) usam "' + nome + '". Mude a categoria deles primeiro.');
    return;
  }
  showConfirm('Excluir a categoria "' + nome + '"?', function() {
    categorias = categorias.filter(function(c) { return c !== nome; });
    salvarCategorias().then(function() {
      renderMateriais();
      showToast('Categoria excluída.');
    });
  });
}

function renderMateriais() {
  var list = document.getElementById('mat-list');
  if (!list) return;
  var busca = (document.getElementById('mat-busca') || {}).value || '';
  var activeChip = document.querySelector('#mat-filter-row .filter-chip.active');
  var filtro = activeChip ? (activeChip.getAttribute('data-cat') || activeChip.textContent) : 'TODOS';

  /* ordem alfabética: a lista é consultada procurando um nome, não a
     ordem em que os materiais foram cadastrados */
  var items = materiais.filter(function(m) {
    var matchCat = filtro === 'TODOS' || m.cat === filtro;
    var matchBusca = !busca || m.nome.toLowerCase().indexOf(busca.toLowerCase()) !== -1;
    return matchCat && matchBusca;
  }).sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }); });

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum material encontrado.</div>';
    return;
  }

  var unitLabel = { metro: 'POR METRO', unidade: 'POR UNIDADE', pacote: 'POR PACOTE', kg: 'POR KG', rolo: 'POR ROLO' };
  list.innerHTML = items.map(function(m) {
    var preco = 'R$ ' + m.preco.toFixed(2).replace('.', ',');
    return '<div class="mat-row">'
      + '<div class="mat-txt"><div class="mat-nome">' + esc(m.nome) + '</div><div class="mat-unit">' + (unitLabel[m.unit] || 'POR ' + esc(m.unit).toUpperCase()) + '</div></div>'
      + '<div class="mat-add">'
      + '<div class="mat-price">' + preco + '</div>'
      + '<button class="mat-edit-btn" aria-label="Editar material" onclick="event.stopPropagation();editarMaterial(\'' + m.id + '\')">' + icone('editar', 'sem-fundo sm') + '</button>'
      + '</div></div>';
  }).join('');
}

/* Pra onde o formulário de material volta depois de salvar/excluir.
   Vindo do picker (dentro de um orçamento em edição) voltar pra tela de
   materiais tiraria o usuário do fluxo do orçamento. */
var _matReturn = 'screen-materiais';

function novoMaterial() {
  _matReturn = 'screen-materiais';
  _matEditId = null;
  var ex = document.getElementById('mat-excluir-btn');
  if (ex) ex.style.display = 'none';
  document.getElementById('mat-nome-input').value = '';
  document.getElementById('mat-preco-input').value = '';
  document.getElementById('mat-unid-input').value = 'unidade';
  document.querySelectorAll('#mat-cat-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  document.querySelector('#mat-cat-row .filter-chip').classList.add('active');
  document.getElementById('mat-erro').style.display = 'none';
  document.getElementById('mat-form-title').textContent = 'Novo material';
  _catManual = false;
  goTo('screen-novo-material');
}

function editarMaterial(id) {
  var m = materialById(id);
  if (!m) return;
  _matReturn = 'screen-materiais';
  _matEditId = id;
  var ex = document.getElementById('mat-excluir-btn');
  if (ex) ex.style.display = '';
  document.getElementById('mat-nome-input').value = m.nome;
  document.getElementById('mat-preco-input').value = numeroParaMoeda(m.preco);
  document.getElementById('mat-unid-input').value = m.unit;
  document.querySelectorAll('#mat-cat-row .filter-chip').forEach(function(c) {
    c.classList.toggle('active', c.getAttribute('data-cat') === m.cat);
  });
  document.getElementById('mat-erro').style.display = 'none';
  document.getElementById('mat-form-title').textContent = 'Editar material';
  _catManual = true;
  goTo('screen-novo-material');
}

/* Excluir material (F6.5) — orçamentos antigos não quebram:
   itens guardam cópia de nome/preço, não referência viva */
function excluirMaterial() {
  if (!_matEditId) return;
  var m = materialById(_matEditId);
  if (!m) return;
  showConfirm('Excluir "' + m.nome + '" do catálogo? Orçamentos já criados não são alterados.', function() {
    var id = _matEditId;
    materiais = materiais.filter(function(x) { return x.id !== id; });
    _matEditId = null;
    persistDelete('materiais', id, function() {
      showToast('Material excluído.');
      goTo(_matReturn);
    });
  });
}

function filterMateriais(el) {
  document.querySelectorAll('#mat-filter-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
  renderMateriais();
}

function selectCategoria(el) {
  _catManual = true;
  document.querySelectorAll('#mat-cat-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
}

function salvarMaterial() {
  var nome = document.getElementById('mat-nome-input').value.trim();
  var unid = document.getElementById('mat-unid-input').value;
  var precoRaw = document.getElementById('mat-preco-input').value;
  var preco = moedaParaNumero(precoRaw);
  var catEl = document.querySelector('#mat-cat-row .filter-chip.active');
  var cat = (catEl && catEl.getAttribute('data-cat')) || 'OUTROS';
  var erro = document.getElementById('mat-erro');

  if (!nome) { erro.textContent = 'Informe o nome do material.'; erro.style.display = 'block'; return; }
  if (!precoRaw || isNaN(preco) || preco <= 0) { erro.textContent = 'Informe um preço válido maior que zero.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  var atualizando = !!_matEditId;
  var mat = { id: _matEditId || novoId(), nome: nome, unit: unid, preco: preco, cat: cat };
  var idx = -1;
  for (var i = 0; i < materiais.length; i++) if (materiais[i].id === mat.id) idx = i;
  if (idx >= 0) materiais[idx] = mat; else materiais.push(mat);
  _matEditId = null;

  persistPut('materiais', mat, function() {
    showToast(atualizando ? 'Material atualizado!' : 'Material salvo com sucesso!');
    document.getElementById('mat-nome-input').value = '';
    document.getElementById('mat-preco-input').value = '';
    document.getElementById('mat-unid-input').value = 'unidade';
    document.querySelectorAll('#mat-cat-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
    document.querySelector('#mat-cat-row .filter-chip').classList.add('active');
    goTo(_matReturn);
  });
}

/* ================================================================
   CLIENTES
   ================================================================ */

var _cliEditId = null;
var _cliReturn = 'screen-clientes';
var _perfilClienteId = null;

function renderClientes() {
  var list = document.getElementById('clientes-list');
  if (!list) return;
  var busca = ((document.getElementById('cli-busca') || {}).value || '').toLowerCase();
  var items = clientes.slice().sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); })
    .filter(function(c) { return !busca || c.nome.toLowerCase().indexOf(busca) !== -1; });

  var count = document.getElementById('clientes-count');
  if (count) count.textContent = clientes.length + (clientes.length === 1 ? ' CLIENTE CADASTRADO' : ' CLIENTES CADASTRADOS');

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum cliente encontrado.</div>';
    return;
  }

  list.innerHTML = items.map(function(c) {
    var sub = c.contatoId
      ? '<div class="cliente-sync">' + icone('celular', 'sem-fundo sm') + ' da agenda do celular</div>'
      : '';
    return '<div class="cliente-row" onclick="abrirPerfilCliente(\'' + c.id + '\')" role="button" aria-label="Abrir ' + esc(c.nome) + '">'
      + avatarHtml(c)
      + '<div class="cliente-info">'
      + '<div class="cnome">' + esc(c.nome) + '</div>'
      + '<div class="ccel">' + esc(c.telefone || 'sem telefone') + '</div>'
      + sub
      + '</div>'
      + '<div class="cliente-chevron" aria-hidden="true">›</div>'
      + '</div>';
  }).join('');
}

var _orcStatusBadge = { rascunho: 'RASCUNHO', enviado: 'ENVIADO', aprovado: 'APROVADO', recusado: 'RECUSADO', pago: 'PAGO' };

/* Um orçamento aprovado gera um Pagamento (SPEC §8.1). Quando esse pagamento
   é quitado, o que interessa na lista não é mais "aprovado" e sim "pago" —
   então o badge passa a mostrar PAGO, no MESMO lugar onde APROVADO aparecia.
   É derivado, como statusPagamento(): o `status` gravado no orçamento não
   muda, e os filtros da lista continuam funcionando por ele. */
function orcamentoQuitado(o) {
  if (!o || o.status !== 'aprovado') return false;
  var p = pagamentoDoOrcamento(o.id);
  return !!p && statusPagamento(p) === 'pago';
}

/* chave usada no badge/classe CSS: o status gravado, ou 'pago' quando quitado */
function orcStatusVisual(o) {
  return orcamentoQuitado(o) ? 'pago' : o.status;
}

function abrirPerfilCliente(id) {
  if (!clienteById(id)) return;
  _perfilClienteId = id;
  renderPerfilCliente();
  goTo('screen-perfil-cliente');
}

/* separado de abrirPerfilCliente para que o goTo() possa redesenhar a
   tela quando ela é alcançada pelo botão de voltar */
function renderPerfilCliente() {
  var id = _perfilClienteId;
  var c = clienteById(id);
  if (!c) return;

  pintarAvatar(document.getElementById('pc-avatar'), c);
  document.getElementById('pc-nome').textContent = c.nome;
  document.getElementById('pc-cidade').textContent = c.cidade ? c.cidade + ' – RS' : '';
  document.getElementById('pc-tel').textContent = c.telefone || '—';
  var end = [c.endereco, c.bairro].filter(Boolean).join(' – ');
  document.getElementById('pc-end').textContent = end || '—';
  document.getElementById('pc-obs').textContent = c.obs || '—';

  var faturado = 0, aberto = 0;
  pagamentos.forEach(function(p) {
    if (p.clienteId !== id) return;
    faturado += totalRecebido(p);
    var saldo = saldoPagamento(p);
    if (saldo > EPS) aberto += saldo;
  });
  document.getElementById('pc-faturado').textContent = fmtBR(faturado);
  document.getElementById('pc-aberto').textContent = fmtBR(aberto);

  var orcList = document.getElementById('pc-orc-list');
  var doCliente = orcamentos.filter(function(o) { return o.clienteId === id; })
    .sort(function(a, b) { return b.data.localeCompare(a.data); });
  if (doCliente.length === 0) {
    orcList.innerHTML = '<div class="empty-state">Nenhum orçamento para este cliente ainda.</div>';
  } else {
    orcList.innerHTML = doCliente.map(function(o) {
      var parts = o.data.split('-');
      var dataFmt = parts[2] + '/' + parts[1] + '/' + parts[0];
      return '<div class="orc-hist-row" onclick="abrirOrcDetalhe(\'' + o.id + '\')">'
        + '<div class="orc-hist-left">'
        + '<div class="orc-hist-nome">' + esc(resumoOrcamento(o)) + '</div>'
        + '<div class="orc-hist-data">' + dataFmt + '</div>'
        + '</div>'
        + '<div class="orc-hist-right">'
        + '<span class="orc-hist-val">' + fmtBR(o.total) + '</span>'
        + '<span class="orc-hist-badge ' + orcStatusVisual(o) + '">' + (_orcStatusBadge[orcStatusVisual(o)] || o.status.toUpperCase()) + '</span>'
        + '</div></div>';
    }).join('');
  }

  document.getElementById('pc-contato-row').style.display = telefoneWhatsApp(c.telefone) ? '' : 'none';
  renderPerfilCobrancas(c);
  renderPerfilCompromissos(c);
}

function _dataBR(iso) {
  var p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
}

/* em aberto primeiro (vencimento mais próximo no topo), quitadas depois */
function renderPerfilCobrancas(c) {
  var el = document.getElementById('pc-pay-list');
  var lista = pagamentos.filter(function(p) { return p.clienteId === c.id; });
  if (!lista.length) { el.innerHTML = '<div class="empty-state">Nenhuma cobrança para este cliente.</div>'; return; }
  var abertas = lista.filter(function(p) { return saldoPagamento(p) > EPS; })
    .sort(function(a, b) { return String(a.dataVencimento || '').localeCompare(String(b.dataVencimento || '')); });
  var quitadas = lista.filter(function(p) { return saldoPagamento(p) <= EPS; })
    .sort(function(a, b) { return String(b.dataVencimento || '').localeCompare(String(a.dataVencimento || '')); });
  el.innerHTML = abertas.concat(quitadas).map(function(p) {
    var st = statusPagamento(p);
    var aberta = saldoPagamento(p) > EPS;
    var badge = (aberta && ehParcial(p)) ? 'parcial' : st;
    return '<div class="orc-hist-row cobranca">'
      + '<div class="orc-hist-left">'
      + '<div class="orc-hist-nome">' + esc(p.servico || 'Cobrança') + '</div>'
      + '<div class="orc-hist-data">' + (aberta ? 'vence ' : 'venceu ') + _dataBR(p.dataVencimento)
      + (aberta && ehParcial(p) ? ' · faltam ' + fmtBR(saldoPagamento(p)) : '') + '</div>'
      + '</div>'
      + '<div class="orc-hist-right">'
      + '<span class="orc-hist-val">' + fmtBR(p.valor) + '</span>'
      + '<span class="status-badge ' + badge + '">' + badge.toUpperCase() + '</span>'
      + '</div>'
      + (aberta ? '<div class="pc-pay-acoes">'
        + '<button class="btn-sec btn-sm" onclick="cobrarPagamento(\'' + p.id + '\')">COBRAR</button>'
        + '<button class="btn-sec btn-sm" onclick="abrirReceber(\'' + p.id + '\')">REGISTRAR RECEBIMENTO</button>'
        + '</div>' : '')
      + '</div>';
  }).join('');
}

var _rotuloStatusAg = { concluido: 'CONCLUÍDO', nao_aconteceu: 'NÃO ACONTECEU', a_confirmar: 'A CONFIRMAR', hoje: 'HOJE', futuro: 'AGENDADO' };
var _classeStatusAg = { concluido: 'pago', nao_aconteceu: 'nao-aconteceu', a_confirmar: 'a-confirmar', hoje: 'hoje', futuro: 'parcial' };

function renderPerfilCompromissos(c) {
  var el = document.getElementById('pc-ag-list');
  var agora = Date.now();
  var r = compromissosDoCliente(c, agendamentos, agora);
  if (!r.proximos.length && !r.passados.length) {
    el.innerHTML = '<div class="empty-state">Nenhum compromisso com este cliente.</div>';
    return;
  }
  var linha = function(a) {
    var st = statusAgendamento(a, agora);
    return '<div class="orc-hist-row" onclick="abrirDetalheAgendamento(\'' + a.id + '\')" role="button">'
      + '<div class="orc-hist-left">'
      + '<div class="orc-hist-nome">' + esc(a.desc) + '</div>'
      + '<div class="orc-hist-data">' + _dataBR(a.data) + ' · ' + esc(a.hora) + '</div>'
      + '</div>'
      + '<div class="orc-hist-right"><span class="status-badge ' + (_classeStatusAg[st] || '') + '">' + (_rotuloStatusAg[st] || '') + '</span></div>'
      + '</div>';
  };
  var html = '';
  if (r.proximos.length) html += '<div class="pc-sub">PRÓXIMOS</div>' + r.proximos.map(linha).join('');
  if (r.passados.length) html += '<div class="pc-sub">ANTERIORES</div>' + r.passados.slice(0, 10).map(linha).join('');
  el.innerHTML = html;
}

/* ── PERFIL: contato e atalhos com o cliente já escolhido ── */
function ligarCliente() {
  var c = clienteById(_perfilClienteId);
  var dig = c ? String(c.telefone || '').replace(/[^\d+]/g, '') : '';
  if (!dig) { showToast('Cliente sem telefone cadastrado.'); return; }
  window.open('tel:' + dig, '_system');
}

function whatsappCliente() {
  var c = clienteById(_perfilClienteId);
  var fone = c ? telefoneWhatsApp(c.telefone) : null;
  if (!fone) { showToast('Cliente sem telefone cadastrado.'); return; }
  window.open('https://wa.me/' + fone, '_blank');
}

function perfilNovoOrcamento() {
  var id = _perfilClienteId;
  novoOrcamento();
  setPickerCliente('orc', id);
}

function perfilAgendar() {
  var id = _perfilClienteId;
  novoAgendamento();
  setPickerCliente('ag', id);
}

function perfilNovaCobranca() {
  var id = _perfilClienteId;
  goTo('screen-novo-pagamento');
  setPickerCliente('pay', id);
}

function _perfilClienteAtivo() {
  var t = document.getElementById('screen-perfil-cliente');
  return !!(t && t.classList.contains('active') && _perfilClienteId);
}

function abrirPerfilPorNome(nome) {
  for (var i = 0; i < clientes.length; i++) {
    if (clientes[i].nome === nome) { abrirPerfilCliente(clientes[i].id); return; }
  }
}

/* Excluir cliente — cascata completa com aviso explícito.
   Leva junto orçamentos, pagamentos e agendamentos do cliente
   (nada fica órfão), tudo numa ÚNICA transação atômica. */
function excluirCliente() {
  var c = clienteById(_perfilClienteId);
  if (!c) return;

  var orcsDoCliente = orcamentos.filter(function(o) { return o.clienteId === c.id; });
  var pagsDoCliente = pagamentos.filter(function(p) { return p.clienteId === c.id; });
  var agsDoCliente = agendamentosDoCliente(c, agendamentos);
  var pendentes = pagsDoCliente.filter(function(p) { return statusPagamento(p) !== 'pago'; });

  var partes = [];
  if (orcsDoCliente.length) partes.push(orcsDoCliente.length + ' orçamento(s)');
  if (pagsDoCliente.length) partes.push(pagsDoCliente.length + ' pagamento(s)');
  if (agsDoCliente.length) partes.push(agsDoCliente.length + ' agendamento(s)');

  var msg = 'Excluir ' + c.nome + '?';
  if (partes.length > 0) {
    msg += ' Serão apagados junto: ' + partes.join(', ') + '.';
  }
  if (pendentes.length > 0) {
    var totalAberto = pendentes.reduce(function(s, p) { return s + saldoPagamento(p); }, 0);
    msg += ' ATENÇÃO: há ' + fmtBR(totalAberto) + ' em aberto que deixará de ser cobrado.';
  }
  msg += ' Esta ação não pode ser desfeita.';

  showConfirm(msg, function() {
    var aplicarMemoria = function() {
      clientes = clientes.filter(function(x) { return x.id !== c.id; });
      orcamentos = orcamentos.filter(function(o) { return o.clienteId !== c.id; });
      pagamentos = pagamentos.filter(function(p) { return p.clienteId !== c.id; });
      agendamentos = agendamentos.filter(function(a) { return agsDoCliente.indexOf(a) < 0; });
      _perfilClienteId = null;
      showToast('Cliente excluído.');
      refreshPickerBotoes();
      renderClientes();
      goTo('screen-clientes');
    };
    if (!_dbOk) {
      showToast('Armazenamento indisponível — alteração não será salva.');
      aplicarMemoria();
      return;
    }
    var itens = [{ store: 'clientes', key: c.id }];
    orcsDoCliente.forEach(function(o) { itens.push({ store: 'orcamentos', key: o.id }); });
    pagsDoCliente.forEach(function(p) { itens.push({ store: 'pagamentos', key: p.id }); });
    agsDoCliente.forEach(function(a) { itens.push({ store: 'agendamentos', key: a.id }); });
    dbDeleteMany(itens).then(aplicarMemoria).catch(function(e) {
      console.error('excluirCliente', e);
      showToast(ERRO_SALVAR);
    });
  });
}

/* ================================================================
   CONTATOS DO CELULAR — FONTE DE VERDADE DOS CLIENTES

   A agenda do aparelho manda. O store `clientes` é um espelho dela,
   não um cadastro paralelo: existe só porque orçamentos, pagamentos e
   agendamentos precisam de um `clienteId` estável, que o id do contato
   do Android não garante (muda em restore/troca de aparelho).

   Cada cliente espelhado guarda `contatoId`. O sync casa por ele; se o
   contato for renomeado no celular, o cliente é atualizado e o histórico
   segue ligado. Cliente sem `contatoId` é local (PWA ou legado) e nunca
   é tocado pelo sync.

   Criar cliente é sempre no app de Contatos do Android — o app só
   redireciona. No navegador (PWA), onde não há agenda, o formulário
   interno continua disponível como alternativa.
   ================================================================ */

function pluginContacts() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Contacts) || null;
}
function pluginAppLauncher() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppLauncher) || null;
}

/* rótulo/estado da barra de sync na tela de clientes */
function ajustarBotaoContatos() {
  var btn = document.getElementById('btn-contatos-tel');
  if (btn) btn.style.display = capNativo() ? '' : 'none';
  var fab = document.getElementById('cli-fab-label');
  if (fab) fab.textContent = capNativo() ? 'NOVO NO CELULAR' : 'NOVO CLIENTE';
}

/* Motivos pelos quais a leitura da agenda pode não acontecer. A leitura
   resolve com um array (sucesso) ou com { falha: <chave daqui> } — cada
   causa tem uma mensagem própria, porque "permissão negada" para tudo
   escondia falhas que não eram de permissão nenhuma. */
var MSG_FALHA_CONTATOS = {
  'nao-nativo':     'Sincronização disponível apenas no app Android.',
  'plugin-ausente': 'O plugin de contatos não carregou. Veja Meu Perfil › Diagnóstico.',
  'sem-permissao':  'Permissão de contatos negada. Autorize em Ajustes › Apps › Electric Budget › Permissões.',
  'erro-leitura':   'Não foi possível ler os contatos do celular. Veja Meu Perfil › Diagnóstico.'
};

/* Amostra estrutural de um contato cru, para o log. Só chaves, contagens
   e nome mascarado — o objetivo é flagrar projection/shape errados, não
   despejar a agenda do usuário dentro de um arquivo de texto. */
function diagAmostraContato(c) {
  if (!c) return '(vazio)';
  var nome = (c.name && (c.name.display || [c.name.given, c.name.family].filter(Boolean).join(' '))) || '';
  return {
    chaves: Object.keys(c),
    temContactId: !!c.contactId,
    chavesName: c.name ? Object.keys(c.name) : null,
    nomeResolvido: nome ? nome.slice(0, 2) + '***' : '(VAZIO)',
    qtdPhones: (c.phones || []).length,
    chavesPhone0: (c.phones && c.phones[0]) ? Object.keys(c.phones[0]) : null,
    phone0TemNumber: !!(c.phones && c.phones[0] && c.phones[0].number),
    qtdEnderecos: (c.postalAddresses || []).length
  };
}

/* Teto da foto guardada por cliente. A miniatura do Android costuma dar
   poucos KB; um blob muito maior é foto em tamanho cheio de algum app de
   contatos alternativo e não vale carregar em toda listagem — nesse caso
   o cliente fica com as iniciais, como antes. */
var _FOTO_MAX_BYTES = 512 * 1024;

function fotoDaAgenda(c) {
  var f = c && c.image && c.image.base64String;
  if (typeof f !== 'string' || !f) return '';
  if (f.length > _FOTO_MAX_BYTES) {
    diag('contatos: foto de "' + String(c.contactId) + '" ignorada (' + Math.round(f.length / 1024) + ' KB)');
    return '';
  }
  /* mesma validação de fotoCliente(): o que não casa com o formato não
     entra no banco, para nunca chegar montado num src lá na frente */
  return fotoCliente({ foto: f });
}

/* Lê a agenda e normaliza para o shape de cliente. */
function lerContatosDoAparelho(leve) {
  var C = pluginContacts();
  diag('contatos: leitura iniciada · nativo=' + capNativo()
     + ' · plugin Contacts=' + (C ? 'presente' : 'AUSENTE'));

  if (!capNativo()) {
    diag('contatos: abortado — não está rodando como app nativo');
    return Promise.resolve({ falha: 'nao-nativo' });
  }
  if (!C) {
    diag('contatos: abortado — Capacitor.Plugins.Contacts não existe. Registrados: ' + diagPlugins());
    return Promise.resolve({ falha: 'plugin-ausente' });
  }
  if (typeof C.getContacts !== 'function' || typeof C.checkPermissions !== 'function') {
    diag('contatos: abortado — plugin sem os métodos esperados. Métodos: ' + Object.keys(C).join(', '));
    return Promise.resolve({ falha: 'plugin-ausente' });
  }

  return C.checkPermissions()
    .then(function(p) {
      diag('contatos: checkPermissions →', p);
      if (p && p.contacts === 'granted') return p;
      /* leve nunca pede: o diálogo de permissão tira o app da frente, e a
         volta dispararia outro sync leve pedindo de novo, em loop */
      if (leve) return p;
      diag('contatos: solicitando permissão ao usuário…');
      return C.requestPermissions().then(function(r) {
        diag('contatos: requestPermissions →', r);
        return r;
      });
    })
    .then(function(p) {
      if (!p || p.contacts !== 'granted') {
        diag('contatos: permissão NÃO concedida (estado=' + (p ? p.contacts : 'sem resposta') + ')');
        return { falha: 'sem-permissao' };
      }

      diag('contatos: chamando getContacts…');
      /* `image` é o único campo caro desta projection — o plugin avisa que
         ele pode pesar na consulta, porque cada contato com foto vira uma
         leitura de blob a mais. Vale o custo: a consulta roda no boot, em
         segundo plano, e a foto é o que faz o cliente ser reconhecido de
         relance na lista. O que vem é a miniatura do contato, de alguns KB,
         não a foto em tamanho cheio. */
      /* leve (app voltando pra frente): sem foto, para não reler o blob de
         cada contato a cada retorno do WhatsApp ou de uma notificação */
      return C.getContacts({ projection: { name: true, phones: true, postalAddresses: true, image: !leve } })
        .then(function(res) {
          var brutos = (res && res.contacts) || [];
          diag('contatos: getContacts devolveu ' + brutos.length + ' registro(s) bruto(s)'
             + (res ? '' : ' — resposta vazia/undefined'));
          if (brutos.length) diag('contatos: shape do 1º registro →', diagAmostraContato(brutos[0]));

          var semNome = 0, semTelefone = 0;
          var lista = brutos.map(function(c) {
            var pa = (c.postalAddresses && c.postalAddresses[0]) || {};
            var nome = (c.name && (c.name.display || [c.name.given, c.name.family].filter(Boolean).join(' '))) || '';
            return {
              contatoId: String(c.contactId),
              nome: nome.trim(),
              telefone: (c.phones && c.phones[0] && c.phones[0].number) || '',
              endereco: pa.street || '',
              cidade: pa.city || '',
              foto: fotoDaAgenda(c)
            };
          }).filter(function(c) {
            if (!c.nome) { semNome++; return false; }
            if (!c.telefone) { semTelefone++; return false; }
            return true;
          });

          diag('contatos: ' + lista.length + ' utilizável(is) · descartados '
             + semNome + ' sem nome e ' + semTelefone + ' sem telefone');
          return {
            contatos: lista,
            idsBrutos: brutos.map(function(c) { return String(c.contactId); })
          };
        });
    });
}

/* Espelha a agenda no store `clientes`. Insere os novos, atualiza os que
   mudaram, e não mexe em nada que o usuário digitou só aqui (bairro/obs).
   Silencioso: roda no boot e não deve incomodar se a permissão for negada. */
var _syncEmAndamento = false;
/* atualizarContatoNoCelular troca o contactId (create + delete). Um sync
   que leia a agenda no meio disso veria o id antigo e/ou o novo e criaria
   duplicado ou desvincularia o cliente editado: ele não começa durante a
   edição, e descarta a leitura se a geração mudou enquanto lia. */
var _edicaoAgendaEmAndamento = false;
var _geracaoAgenda = 0;

/* Mescla a agenda lida (`contatos`, já filtrada) em `clientes`, mutando-o.
   `idsBrutos` são todos os contactId da agenda, antes do filtro de
   sem-nome/sem-telefone: só quem sumiu dali foi apagado do celular. O
   cliente apagado fica no app (tem orçamentos e pagamentos) e só perde o
   vínculo — senão editar ele recriaria o contato na agenda. Lista bruta
   vazia é tratada como leitura ruim: não desvincula ninguém.
   `leve`: leitura sem foto; foto de quem já está espelhado não é tocada. */
function aplicarAgenda(clientes, contatos, idsBrutos, leve, gerarId) {
  var r = { aGravar: [], novos: [], adotados: 0, atualizados: 0, desvinculados: 0 };

  /* desvincula ANTES de adotar: contato apagado e recriado com o mesmo nome
     (ou id trocado pelo agregador do Android) readota o cliente antigo, com
     os orçamentos dele, em vez de nascer um duplicado */
  if (idsBrutos && idsBrutos.length) {
    var naAgenda = {};
    idsBrutos.forEach(function(id) { naAgenda[String(id)] = true; });
    clientes.forEach(function(c) {
      if (!c.contatoId || naAgenda[String(c.contatoId)]) return;
      c.contatoId = null;
      r.aGravar.push(c);
      r.desvinculados++;
    });
  }

  var porContatoId = {};
  clientes.forEach(function(c) { if (c.contatoId) porContatoId[c.contatoId] = c; });
  contatos.forEach(function(ct) {
    var existente = porContatoId[ct.contatoId];

    if (!existente) {
      /* primeiro sync de um app que já tinha clientes digitados à mão:
         adota o cliente local de mesmo nome em vez de duplicá-lo */
      var orfao = null;
      clientes.forEach(function(c) {
        if (!c.contatoId && c.nome.toLowerCase() === ct.nome.toLowerCase()) orfao = c;
      });
      if (orfao) {
        orfao.contatoId = ct.contatoId;
        orfao.nome = ct.nome;
        orfao.telefone = ct.telefone;
        if (ct.endereco) orfao.endereco = ct.endereco;
        if (ct.cidade) orfao.cidade = ct.cidade;
        if (ct.foto) orfao.foto = ct.foto;
        porContatoId[ct.contatoId] = orfao;
        if (r.aGravar.indexOf(orfao) < 0) r.aGravar.push(orfao);
        r.adotados++;
      } else {
        var novo = {
          id: gerarId(), contatoId: ct.contatoId,
          nome: ct.nome, telefone: ct.telefone,
          endereco: ct.endereco, bairro: '', cidade: ct.cidade, obs: '',
          foto: ct.foto || ''
        };
        clientes.push(novo);
        porContatoId[ct.contatoId] = novo;
        r.aGravar.push(novo);
        r.novos.push(novo);
      }
      return;
    }

    /* já espelhado: só grava se o celular realmente mudou algo */
    var mudou = existente.nome !== ct.nome || existente.telefone !== ct.telefone;
    if (ct.endereco && existente.endereco !== ct.endereco) mudou = true;
    if (ct.cidade && existente.cidade !== ct.cidade) mudou = true;
    /* foto trocada no celular, ou foto que o app ainda não tinha. Comparar
       as duas strings inteiras é barato perto de regravar o cliente à toa
       em todo boot. */
    if (!leve && (ct.foto || '') !== (existente.foto || '')) mudou = true;
    if (!mudou) return;

    existente.nome = ct.nome;
    existente.telefone = ct.telefone;
    if (ct.endereco) existente.endereco = ct.endereco;
    if (ct.cidade) existente.cidade = ct.cidade;
    if (!leve) existente.foto = ct.foto || '';
    r.aGravar.push(existente);
    r.atualizados++;
  });

  return r;
}

function sincronizarContatos(interativo, leve) {
  if (_syncEmAndamento) {
    diag('sync: ignorado — outra sincronização ainda em andamento');
    return Promise.resolve();
  }
  if (_edicaoAgendaEmAndamento) {
    diag('sync: ignorado — o app está gravando um contato na agenda');
    return Promise.resolve();
  }
  _syncEmAndamento = true;
  var geracao = _geracaoAgenda;
  diag('── sync iniciado (' + (interativo ? 'manual' : (leve ? 'ao voltar' : 'boot')) + ') ──');

  /* Promise.resolve().then(...) e não a chamada direta: se a leitura
     estourar de forma síncrona (plugin meio carregado, método ausente),
     a exceção escapava daqui com _syncEmAndamento travado em true — e
     todo sync posterior virava no-op silencioso até reiniciar o app. */
  return Promise.resolve(leve).then(lerContatosDoAparelho).then(function(lido) {
    if (!lido || !Array.isArray(lido.contatos)) {
      var motivo = (lido && lido.falha) || 'erro-leitura';
      diag('sync: encerrado sem ler a agenda — motivo=' + motivo);
      if (interativo) showToast(MSG_FALHA_CONTATOS[motivo] || MSG_FALHA_CONTATOS['erro-leitura']);
      return;
    }

    if (_geracaoAgenda !== geracao) {
      diag('sync: leitura descartada — a agenda foi editada pelo app durante a leitura');
      return;
    }
    diag('sync: agenda=' + lido.contatos.length + ' · clientes no app=' + clientes.length);

    var res = aplicarAgenda(clientes, lido.contatos, lido.idsBrutos, !!leve, novoId);
    var aGravar = res.aGravar;

    diag('sync: ' + res.novos.length + ' novo(s) · ' + res.adotados + ' adotado(s) · '
       + res.atualizados + ' atualizado(s) · ' + res.desvinculados + ' desvinculado(s) → '
       + aGravar.length + ' a gravar');

    if (aGravar.length === 0) {
      diag('sync: nada mudou — concluído');
      if (interativo) showToast('Contatos já estavam em dia.');
      return;
    }

    /* a leitura leve veio sem foto: busca só a dos contatos novos */
    return (leve ? buscarFotosNovos(res.novos) : Promise.resolve()).then(function() {
      return gravarSync(aGravar, interativo);
    });
  }).catch(function(e) {
    tratarErroSync(e, interativo);
  }).then(function() {
    _syncEmAndamento = false;
  });
}

/* Toast do SINCRONIZAR: quem ficou sem contatoId foi desvinculado (contato
   apagado do celular), não sincronizado — conta separado. */
function mensagemSync(aGravar) {
  var sinc = 0, desv = 0;
  aGravar.forEach(function(c) { if (c.contatoId) sinc++; else desv++; });
  var partes = [];
  if (sinc) partes.push(sinc + ' contato(s) sincronizado(s)');
  if (desv) partes.push(desv + ' cliente(s) desvinculado(s): contato apagado do celular');
  return partes.join(' · ') + '.';
}

function buscarFotosNovos(novos) {
  var C = pluginContacts();
  if (!novos.length || !C || typeof C.getContact !== 'function') return Promise.resolve();
  return Promise.all(novos.map(function(cli) {
    return C.getContact({ contactId: cli.contatoId, projection: { image: true } })
      .then(function(r) { if (r && r.contact) cli.foto = fotoDaAgenda(r.contact) || ''; })
      .catch(function(e) { diag('sync: foto do contato ' + cli.contatoId + ' não veio', e); });
  }));
}

function gravarSync(aGravar, interativo) {
  var aplicar = function() {
    refreshPickerBotoes();
    sincronizarVinculoAgendamentos();
    if (activeScreenId() === 'screen-clientes') renderClientes();
    if (interativo) showToast(mensagemSync(aGravar));
  };

  if (!_dbOk) {
    diag('sync: IndexedDB indisponível — mudanças só em memória, perdidas ao fechar o app');
    aplicar();
    return Promise.resolve();
  }
  return dbPutMany(aGravar.map(function(c) { return { store: 'clientes', obj: c }; }))
    .then(function() {
      diag('sync: ' + aGravar.length + ' cliente(s) gravado(s) no IndexedDB — concluído');
      aplicar();
    })
    .catch(function(e) {
      diag('sync: FALHA ao gravar no IndexedDB →', e);
      console.error('sincronizarContatos', e);
      if (interativo) showToast(ERRO_SALVAR);
    });
}

function tratarErroSync(e, interativo) {
  diag('sync: EXCEÇÃO não tratada →', e);
  console.error('sincronizarContatos', e);
  /* Permissão faltando no AndroidManifest é erro de build, não de uso —
     nenhum ajuste no celular resolve. Vale dizer isso em vez de mandar
     o usuário procurar um botão que não existe. */
  var manifestIncompleto = e && /Missing the following permissions/i.test(String(e.message || e));
  if (interativo) {
    showToast(manifestIncompleto
      ? 'Esta versão do app foi publicada sem as permissões de contatos. Veja Meu Perfil › Diagnóstico.'
      : MSG_FALHA_CONTATOS['erro-leitura']);
  }
}

/* O Android não avisa app fechado sobre mudança na agenda: o gatilho
   confiável é o app voltar pra frente. Leitura leve (sem fotos); a trava
   _syncEmAndamento descarta o retorno que cai durante o sync do boot. */
function sincronizarContatosAoVoltar() {
  var App = pluginApp();
  if (!App || typeof App.addListener !== 'function') return;
  App.addListener('appStateChange', function(st) {
    if (!st || !st.isActive || !capNativo()) return;
    sincronizarContatos(false, true);
  });
}

/* botão da tela de clientes */
function abrirContatosTelefone() {
  if (!capNativo()) { showToast('Disponível apenas no app Android.'); return; }
  showToast('Sincronizando…');
  sincronizarContatos(true);
}

/* FAB da tela de clientes: cria o contato no celular, nunca no app.
   O sync leve ao voltar pro app traz ele pra cá. */
function novoContatoNoCelular() {
  if (!capNativo()) { novoCliente(); return; }
  var AL = pluginAppLauncher();
  var fallback = function() {
    showToast('Abra o app de Contatos do celular para adicionar, depois toque em SINCRONIZAR.');
  };
  if (!AL) {
    diag('novo contato: AppLauncher ausente. Plugins: ' + diagPlugins());
    fallback();
    return;
  }
  /* INSERT abre direto o formulário de novo contato; se o aparelho não
     tratar essa intent, cai na lista de contatos. */
  diag('novo contato: abrindo app de Contatos via AppLauncher…');
  AL.openUrl({ url: 'content://contacts/people/' })
    .then(function(r) { diag('novo contato: AppLauncher openUrl →', r); })
    .catch(function(e) { diag('novo contato: AppLauncher FALHOU →', e); fallback(); });
}

/* ── EDIÇÃO QUE VOLTA PARA A AGENDA DO CELULAR ──
   O @capacitor-community/contacts não tem updateContact: só create e delete.
   Então "editar" é gravar o contato corrigido e só depois apagar o antigo —
   nessa ordem, porque se a gravação falhar nada foi perdido. O contactId
   muda no processo, e é por isso que `cli.contatoId` é reapontado aqui: o
   sync casa cliente e contato por esse id, e sem a troca o próximo sync
   traria o contato novo como se fosse outro cliente.

   Campos que o app não edita (foto, e-mail, organização, aniversário, nota,
   URLs, telefones extras) são lidos do contato original e regravados junto,
   senão a edição de um telefone apagaria o resto da ficha. A conta de origem
   (Google/local) o plugin não devolve — um contato reescrito por aqui pode
   nascer como contato local do aparelho. */
function _entradaContato(cli, atual) {
  var partes = String(cli.nome || '').trim().split(/\s+/);
  var entrada = {
    name: {
      given: partes[0] || cli.nome,
      family: partes.length > 1 ? partes.slice(1).join(' ') : null
    },
    phones: [{ type: 'mobile', isPrimary: true, number: cli.telefone }]
  };

  /* telefones que o app não gerencia continuam na ficha */
  (atual.phones || []).forEach(function(f) {
    if (f && f.number && f.number !== cli.telefone) {
      entrada.phones.push({ type: f.type || 'other', label: f.label || null, number: f.number });
    }
  });

  var end = {
    type: 'home', isPrimary: true,
    street: cli.endereco || null,
    neighborhood: cli.bairro || null,
    city: cli.cidade || null
  };
  if (end.street || end.neighborhood || end.city) entrada.postalAddresses = [end];

  var emails = (atual.emails || []).filter(function(e) { return e && e.address; });
  if (emails.length) {
    entrada.emails = emails.map(function(e) {
      return { type: e.type || 'other', label: e.label || null, address: e.address };
    });
  }

  if (atual.organization && (atual.organization.company || atual.organization.jobTitle)) {
    entrada.organization = {
      company: atual.organization.company || null,
      jobTitle: atual.organization.jobTitle || null,
      department: atual.organization.department || null
    };
  }
  /* BirthdayInput exige dia E mês — meio aniversário rejeita a gravação inteira */
  var b = atual.birthday;
  if (b && b.day && b.month) {
    entrada.birthday = { day: b.day, month: b.month, year: b.year || undefined };
  }
  if (atual.note) entrada.note = atual.note;
  if (atual.urls && atual.urls.length) entrada.urls = atual.urls.slice();

  /* A foto vem da agenda como data URI, mas a gravação faz Base64.decode
     direto na string — com o prefixo "data:image/…;base64," junto, o decode
     estoura e leva a criação do contato inteiro com ele. Manda só o payload.
     Preferência para a que o app já tem (é a mesma, e sobrevive ao contato
     ter sumido do celular no meio do caminho). */
  var foto = fotoCliente(cli) || fotoCliente({ foto: (atual.image && atual.image.base64String) || '' });
  if (foto) entrada.image = { base64String: foto.slice(foto.indexOf(',') + 1) };

  return entrada;
}

function atualizarContatoNoCelular(cli) {
  var C = pluginContacts();
  if (!capNativo() || !C || !cli.contatoId) return Promise.resolve(false);
  if (typeof C.createContact !== 'function' || typeof C.deleteContact !== 'function') {
    diag('contato: plugin sem createContact/deleteContact — edição fica só no app');
    return Promise.resolve(false);
  }
  var antigo = String(cli.contatoId);
  _edicaoAgendaEmAndamento = true;
  _geracaoAgenda++;
  var liberar = function(v) { _edicaoAgendaEmAndamento = false; _geracaoAgenda++; return v; };

  return C.checkPermissions().then(function(p) {
    if (p && p.contacts === 'granted') return p;
    diag('contato: pedindo permissão de contatos para gravar a edição…');
    return C.requestPermissions();
  }).then(function(p) {
    if (!p || p.contacts !== 'granted') {
      diag('contato: permissão negada — edição não foi para o celular');
      showToast('Sem permissão de contatos: a alteração ficou só no app.');
      return false;
    }
    return C.getContact({
      contactId: antigo,
      projection: { name: true, phones: true, emails: true, postalAddresses: true,
                    organization: true, birthday: true, note: true, urls: true, image: true }
    }).catch(function(e) {
      /* contato apagado do celular por fora: grava o que o app conhece */
      diag('contato: getContact falhou, regravando só o que o app tem', e);
      return null;
    }).then(function(res) {
      var atual = (res && res.contact) || {};
      return C.createContact({ contact: _entradaContato(cli, atual) });
    }).then(function(r) {
      var novoContatoId = r && r.contactId;
      if (!novoContatoId) throw new Error('createContact não devolveu contactId');
      return C.deleteContact({ contactId: antigo })
        .catch(function(e) {
          /* o novo já está gravado; um antigo teimoso vira duplicata, não perda */
          diag('contato: contato novo gravado, mas o antigo não saiu da agenda', e);
        })
        .then(function() {
          cli.contatoId = String(novoContatoId);
          diag('contato: agenda atualizada · ' + antigo + ' → ' + cli.contatoId);
          if (!_dbOk) return true;
          return dbPut('clientes', cli).then(function() { return true; });
        });
    });
  }).catch(function(e) {
    diag('contato: falha ao gravar a edição no celular', e);
    showToast('Não foi possível atualizar o contato no celular.');
    return false;
  }).then(liberar);
}

function novoCliente() {
  _cliEditId = null;
  _cliReturn = activeScreenId();
  document.getElementById('cli-form-title').textContent = 'Novo cliente';
  document.getElementById('cli-nome-input').value = '';
  document.getElementById('cli-tel-input').value = '';
  document.getElementById('cli-rua-input').value = '';
  document.getElementById('cli-bairro-input').value = '';
  document.getElementById('cli-cidade-input').value = '';
  document.getElementById('cli-obs-input').value = '';
  document.getElementById('cli-erro').style.display = 'none';
  goTo('screen-novo-cliente');
}

function editarCliente() {
  var c = clienteById(_perfilClienteId);
  if (!c) return;
  _cliEditId = c.id;
  _cliReturn = 'screen-perfil-cliente';
  document.getElementById('cli-form-title').textContent = 'Editar cliente';
  document.getElementById('cli-nome-input').value = c.nome;
  document.getElementById('cli-tel-input').value = c.telefone || '';
  document.getElementById('cli-rua-input').value = c.endereco || '';
  document.getElementById('cli-bairro-input').value = c.bairro || '';
  document.getElementById('cli-cidade-input').value = c.cidade || '';
  document.getElementById('cli-obs-input').value = c.obs || '';
  document.getElementById('cli-erro').style.display = 'none';
  goTo('screen-novo-cliente');
}

function salvarCliente() {
  var nome = document.getElementById('cli-nome-input').value.trim();
  var tel = document.getElementById('cli-tel-input').value.trim();
  var erro = document.getElementById('cli-erro');

  if (!nome) { erro.textContent = 'Informe o nome do cliente.'; erro.style.display = 'block'; return; }
  if (!tel) { erro.textContent = 'Informe o telefone.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  var editando = !!_cliEditId;
  var anterior = editando ? clienteById(_cliEditId) : null;
  var cli = {
    id: _cliEditId || novoId(),
    /* `contatoId` é o que amarra este cliente ao contato do celular. O
       formulário não o edita, então ele precisa ser copiado do registro
       anterior — sem isso, salvar uma edição desligava o cliente da agenda
       e o sync seguinte o tratava como contato novo. */
    contatoId: (anterior && anterior.contatoId) || null,
    /* a foto também não passa pelo formulário: vem da agenda do celular e
       precisa sobreviver a uma edição de nome ou telefone */
    foto: (anterior && anterior.foto) || '',
    nome: nome,
    telefone: tel,
    endereco: document.getElementById('cli-rua-input').value.trim(),
    bairro: document.getElementById('cli-bairro-input').value.trim(),
    cidade: document.getElementById('cli-cidade-input').value.trim(),
    obs: document.getElementById('cli-obs-input').value.trim()
  };
  var idx = -1;
  for (var i = 0; i < clientes.length; i++) if (clientes[i].id === cli.id) idx = i;
  if (idx >= 0) clientes[idx] = cli; else clientes.push(cli);
  _cliEditId = null;

  persistPut('clientes', cli, function() {
    showToast(editando ? 'Cliente atualizado!' : 'Cliente salvo com sucesso!');
    sincronizarVinculoAgendamentos();
    /* cliente espelhado da agenda: a edição feita aqui vai para o celular
       também, senão o próximo sync desfazia o que o usuário acabou de
       digitar (o celular sempre vence no sync) */
    if (editando && cli.contatoId) {
      atualizarContatoNoCelular(cli).then(function(ok) {
        if (ok) { showToast('Contato do celular atualizado.'); renderClientes(); }
      });
    }
    refreshPickerBotoes();
    renderClientes();
    if (editando) {
      abrirPerfilCliente(cli.id);
    } else if (_cliReturn === 'screen-picker-cliente') {
      /* cadastro aberto de dentro do picker: volta pra tela de origem dele
         já com o cliente novo escolhido */
      setPickerCliente(_pickerAlvo, cli.id);
      goTo(_pickerAlvos[_pickerAlvo].volta);
    } else if (_cliReturn === 'screen-orcamento') {
      setPickerCliente('orc', cli.id);
      goTo('screen-orcamento');
    } else {
      goTo('screen-clientes');
    }
  });
}

/* ================================================================
   ORÇAMENTOS
   ================================================================ */

var orcamentoAtual = { materiais: [], maoDeObra: [], fotos: [], desconto: null };
var _orcEditId = null;
/* status do orçamento que está sendo editado (null = orçamento novo).
   Editar um já ENVIADO não pode rebaixá-lo pra rascunho nem apagar o
   histórico: o cliente já recebeu uma versão, então a alteração vira
   revisão numerada e carimbada no PDF. */
var _orcEditStatus = null;

function orcamentoById(id) {
  for (var i = 0; i < orcamentos.length; i++) if (orcamentos[i].id === id) return orcamentos[i];
  return null;
}

/* Subtotal SEMPRE revalidado dos itens (SPEC §4/§8), em centavos exatos */
function subtotalOrcamento(o) {
  return totaisOrcamento(o).subtotal;
}

/* Todos os números do orçamento num lugar só: PDF, editor e detalhe leem
   daqui, senão uma cópia da conta muda e o PDF diverge da tela. Cada linha
   e cada soma passam por round2 (centavos exatos). */
function totaisOrcamento(o) {
  o = o || {};
  var mat = round2((o.materiais || []).reduce(function(s, m) { return s + totalItemMat(m); }, 0));
  var mob = totalMaoDeObra(o.maoDeObra);
  var sub = round2(mat + mob);
  var desc = abatimentoDesconto(o.desconto, sub);
  return { materiais: mat, maoDeObra: mob, subtotal: sub, desconto: desc, total: round2(sub - desc) };
}

/* Total da linha de material: o mesmo valor na lista do editor, no
   detalhe, na linha do PDF e na soma de totaisOrcamento. */
function totalItemMat(m) {
  return round2(m.preco * m.qty);
}

/* Item de mão de obra pode ter quantidade: serviço avulso com material
   que não vale cadastrar (3 sacos de cimento, 40 tijolos). `valor` é o
   unitário; itens antigos não têm `qty` e valem 1. */
function qtyMob(m) {
  var q = Number(m && m.qty);
  return q > 0 ? q : 1;
}
/* `adicional` é um acréscimo em R$ na linha inteira, por cima do preço de
   tabela — tomada atrás de armário, forro baixo, acesso difícil. */
function adicionalMob(m) {
  var a = Number(m && m.adicional);
  return a > 0 ? round2(a) : 0;
}
function totalItemMob(m) {
  return round2(Number(m.valor) * qtyMob(m) + adicionalMob(m));
}
function totalMaoDeObra(lista) {
  return round2((lista || []).reduce(function(s, m) { return s + totalItemMob(m); }, 0));
}

/* ── DESCONTO / ARREDONDAMENTO ──
   Três modos pro mesmo fim, porque na hora de fechar o preço o raciocínio
   muda: "tira 50 reais" (valor), "dá 10%" (percent) ou "deixa em 2.500"
   (final). O modo 'final' guarda o valor CHEIO que se quer cobrar — o
   abatimento é derivado dele, senão mexer num item depois deixaria o
   arredondamento desatualizado.
   Nunca vira acréscimo: o abatimento é travado entre 0 e o subtotal. */
function descontoOrcamento(o) {
  /* sem desconto não há o que somar: não percorre os itens */
  if (!descontoAtivo(o && o.desconto)) return 0;
  return totaisOrcamento(o).desconto;
}

function descontoAtivo(d) {
  return !!(d && d.tipo && d.tipo !== 'nenhum' && Number(d.valor) > 0);
}

/* Recebe o subtotal pronto para não recalcular (e não entrar em ciclo
   com totaisOrcamento). */
function abatimentoDesconto(d, sub) {
  if (!descontoAtivo(d)) return 0;
  var v = Number(d.valor);
  var abate = d.tipo === 'percent' ? sub * v / 100
            : d.tipo === 'final'   ? sub - v
            : v;
  abate = round2(abate);
  if (abate < 0) return 0;
  return abate > sub ? sub : abate;
}

/* rótulo da linha de desconto — sempre diz quanto foi em %.
   `tot` (opcional) são os totais que quem chama já calculou. */
function descontoLabel(o, tot) {
  var d = (o && o.desconto) || {};
  if (!descontoAtivo(d)) return '';
  tot = tot || totaisOrcamento(o);
  var ab = tot.desconto;
  if (ab <= 0) return '';
  var sub = tot.subtotal;
  var pct = sub > 0 ? (ab / sub * 100) : 0;
  var pctTxt = '(' + pct.toFixed(1).replace('.', ',') + '%)';
  if (d.tipo === 'percent') return 'DESCONTO ' + fmtQty(d.valor) + '%';
  if (d.tipo === 'final') return 'ARREDONDAMENTO ' + pctTxt;
  return 'DESCONTO ' + pctTxt;
}

/* Total = subtotal − desconto. É o valor que vai pro PDF e pro Pagamento. */
function totalOrcamento(o) {
  return totaisOrcamento(o).total;
}

/* "Revisão 2 · 19/08/2026" — vazio enquanto o orçamento nunca foi
   editado depois de enviado. */
function revisaoOrcamento(o) {
  if (!o || !o.rev) return '';
  var txt = 'Revisão ' + o.rev;
  if (o.editadoEm) txt += ' · ' + o.editadoEm.split('-').reverse().join('/');
  return txt;
}

function resumoOrcamento(o) {
  if (o.maoDeObra.length > 0) return o.maoDeObra[0].nome;
  var n = o.materiais.length;
  return 'Materiais elétricos (' + n + (n === 1 ? ' item)' : ' itens)');
}

function novoOrcamento() {
  orcamentoAtual = { materiais: [], maoDeObra: [], fotos: [], desconto: null };
  _orcEditId = null;
  _orcDoAgendamentoId = null;
  _orcEditStatus = null;
  fecharFormMob();
  document.getElementById('orc-form-title').textContent = 'Novo orçamento';
  setPickerCliente('orc', '');
  aplicarDescontoUI();
  document.getElementById('orc-erro').style.display = 'none';
  goTo('screen-orcamento');
}

/* Preço do material só neste orçamento: o item guarda cópia do preço,
   então o catálogo só muda se o usuário pedir. */
function aplicarPrecoItem(item, preco) {
  var n = Object.assign({}, item);
  if (typeof preco === 'number' && preco > 0) n.preco = round2(preco);
  return n;
}

function editarPrecoMatOrc(i) {
  var item = orcamentoAtual.materiais[i];
  if (!item) return;
  showTextoModal('Preço de "' + item.nome + '" (R$ por ' + (item.unit === 'metro' ? 'metro' : 'unidade') + '):',
    numeroParaMoeda(item.preco),
    function(v) {
      var n = moedaParaNumero(v);
      return (!v || isNaN(n) || n <= 0) ? 'Informe um preço maior que zero.' : null;
    },
    function(v) {
      var preco = round2(moedaParaNumero(v));
      orcamentoAtual.materiais[i] = aplicarPrecoItem(item, preco);
      renderOrcamento();
      var cat = item.materialId ? materialById(item.materialId) : null;
      if (!cat || Math.abs(cat.preco - preco) < EPS) return;
      showConfirm('Atualizar também o catálogo? Hoje está ' + fmtBR(cat.preco) + '; os próximos orçamentos usariam ' + fmtBR(preco) + '.',
        function() {
          var novo = Object.assign({}, cat, { preco: preco });
          persistPut('materiais', novo, function() {
            for (var k = 0; k < materiais.length; k++) if (materiais[k].id === novo.id) materiais[k] = novo;
            renderMateriais();
            showToast('Catálogo atualizado: ' + novo.nome + ' ' + fmtBR(preco) + '.');
          });
        },
        function() { showToast('Preço alterado só neste orçamento.'); },
        { ok: 'ATUALIZAR CATÁLOGO', cancelar: 'SÓ NESTE ORÇAMENTO', neutro: true });
    });
  document.getElementById('texto-input').inputMode = 'decimal';
}

function renderOrcamento() {
  var matList = document.getElementById('orc-mat-list');
  if (matList) {
    if (orcamentoAtual.materiais.length === 0) {
      matList.innerHTML = '<div class="orc-vazio">Nenhum material adicionado.</div>';
    } else {
      matList.innerHTML = orcamentoAtual.materiais.map(function(m, i) {
        var total = totalItemMat(m).toFixed(2).replace('.', ',');
        var preco = m.preco.toFixed(2).replace('.', ',');
        var unit = m.unit === 'metro' ? 'metro' : 'un.';
        return '<div class="orc-item-row">'
          + '<div class="orc-item-top"><span class="orc-item-nome">' + esc(m.nome) + '</span>'
          + '<span class="orc-item-total">R$ ' + total + '</span></div>'
          + '<div class="orc-item-ctl">'
          + '<span class="orc-item-preco editavel" role="button" tabindex="0" onclick="editarPrecoMatOrc(' + i + ')"'
          + ' aria-label="Editar preço de ' + esc(m.nome) + '">R$ ' + preco + ' / ' + unit + ' ' + icone('editar', 'sem-fundo sm') + '</span>'
          + '<input class="orc-qty-input" type="number" inputmode="decimal" step="0.25" min="0.01" max="99999"'
          + ' value="' + m.qty + '" aria-label="Quantidade de ' + esc(m.nome) + '"'
          + ' onchange="alterarQtdMatOrc(' + i + ', this.value)">'
          + '<button type="button" class="orc-item-x" onclick="removerMatOrc(' + i + ')" aria-label="Remover ' + esc(m.nome) + '">' + icone('apagar', 'sem-fundo sm') + '</button>'
          + '</div></div>';
      }).join('');
    }
  }

  var mobList = document.getElementById('orc-mob-list');
  if (mobList) {
    if (orcamentoAtual.maoDeObra.length === 0) {
      mobList.innerHTML = '<div class="orc-vazio">Nenhum item adicionado.</div>';
    } else {
      mobList.innerHTML = orcamentoAtual.maoDeObra.map(function(m, i) {
        var adic = adicionalMob(m) > 0 ? ' + ' + fmtBR(adicionalMob(m)) + ' adicional' : '';
        return '<div class="orc-item-row">'
          + '<div class="orc-item-top"><span class="orc-item-nome">' + esc(m.nome) + '</span>'
          + '<span class="orc-item-total">R$ ' + totalItemMob(m).toFixed(2).replace('.', ',') + '</span></div>'
          + '<div class="orc-item-ctl">'
          + '<span class="orc-item-preco">R$ ' + m.valor.toFixed(2).replace('.', ',') + ' / un.' + adic + '</span>'
          + '<input class="orc-qty-input" type="number" inputmode="decimal" step="0.25" min="0.01" max="99999"'
          + ' value="' + qtyMob(m) + '" aria-label="Quantidade de ' + esc(m.nome) + '"'
          + ' onchange="alterarQtdMobOrc(' + i + ', this.value)">'
          + '<button type="button" class="orc-item-edit" onclick="editarMobOrc(' + i + ')" aria-label="Editar ' + esc(m.nome) + '">' + icone('editar', 'sem-fundo sm') + '</button>'
          + '<button type="button" class="orc-item-x" onclick="removerMobOrc(' + i + ')" aria-label="Remover ' + esc(m.nome) + '">' + icone('apagar', 'sem-fundo sm') + '</button>'
          + '</div></div>';
      }).join('');
    }
  }

  renderFotosOrc();

  /* Revisando um enviado: "RASCUNHO" não faz sentido (salvar não rebaixa
     o status) e só confundiria — some, e o botão principal diz o que faz. */
  var revisando = _orcEditStatus && _orcEditStatus !== 'rascunho';
  var btnRasc = document.getElementById('orc-btn-rascunho');
  if (btnRasc) btnRasc.style.display = revisando ? 'none' : '';
  var btnPdf = document.getElementById('orc-btn-pdf');
  if (btnPdf) btnPdf.textContent = revisando ? 'SALVAR REVISÃO' : 'SALVAR PDF';

  var tot = totaisOrcamento(orcamentoAtual);
  var el = document.getElementById('orc-total-mat'); if (el) el.textContent = fmtBR(tot.materiais);
  var el2 = document.getElementById('orc-total-mob'); if (el2) el2.textContent = fmtBR(tot.maoDeObra);

  renderDescontoOrc();
}

/* Edição da qtd direto na linha. Aceita fração (0,25 / 0,5); zero ou vazio
   não remove silenciosamente — volta pro mínimo, porque remover é ação
   destrutiva e tem confirmação própria. */
function alterarQtdMatOrc(i, valor) {
  var item = orcamentoAtual.materiais[i];
  if (!item) return;
  item.qty = normQty(valor);
  renderOrcamento();
}

function alterarQtdMobOrc(i, valor) {
  var item = orcamentoAtual.maoDeObra[i];
  if (!item) return;
  item.qty = normQty(valor);
  renderOrcamento();
}

function removerMatOrc(i) {
  showConfirm('Remover este material do orçamento?', function() {
    orcamentoAtual.materiais.splice(i, 1); renderOrcamento();
  });
}
function removerMobOrc(i) {
  showConfirm('Remover este item de mão de obra?', function() {
    orcamentoAtual.maoDeObra.splice(i, 1);
    if (_mobEditIdx === i) fecharFormMob();
    renderOrcamento();
  });
}

/* ── MÃO DE OBRA: incluir e EDITAR ──
   O mesmo formulário serve pros dois casos; `_mobEditIdx` diz se o OK
   grava em cima de um item existente ou empilha um novo. Errar o valor de
   um serviço já lançado deixa de exigir remover-e-redigitar. */

var _mobEditIdx = null;

function fecharFormMob() {
  _mobEditIdx = null;
  var f = document.getElementById('orc-mob-form');
  if (f) f.style.display = 'none';
  var t = document.getElementById('orc-mob-form-title');
  if (t) t.style.display = 'none';
  var b = document.getElementById('mob-ok-btn');
  if (b) b.textContent = 'OK';
  var n = document.getElementById('mob-nome-input'); if (n) n.value = '';
  var v = document.getElementById('mob-valor-input'); if (v) v.value = '';
  var q = document.getElementById('mob-qty-input'); if (q) q.value = '1';
  var a = document.getElementById('mob-adic-input'); if (a) a.value = '';
}

function toggleFormMob() {
  var f = document.getElementById('orc-mob-form');
  if (!f) return;
  /* form aberto para inclusão: o botão fecha. Aberto em edição: troca
     pro modo de inclusão em vez de sumir sem explicação. */
  if (f.style.display !== 'none' && _mobEditIdx === null) { fecharFormMob(); return; }
  fecharFormMob();
  f.style.display = 'block';
  renderServicosTabela();
  var n = document.getElementById('mob-nome-input');
  if (n) n.focus();
}

function editarMobOrc(i) {
  var m = orcamentoAtual.maoDeObra[i];
  if (!m) return;
  fecharFormMob();
  _mobEditIdx = i;
  document.getElementById('mob-nome-input').value = m.nome;
  document.getElementById('mob-valor-input').value = numeroParaMoeda(m.valor);
  document.getElementById('mob-qty-input').value = qtyMob(m);
  document.getElementById('mob-adic-input').value = adicionalMob(m) > 0 ? numeroParaMoeda(adicionalMob(m)) : '';
  var f = document.getElementById('orc-mob-form');
  if (f) f.style.display = 'block';
  renderServicosTabela();
  var t = document.getElementById('orc-mob-form-title');
  if (t) { t.style.display = 'block'; t.textContent = 'EDITANDO: ' + m.nome; }
  var b = document.getElementById('mob-ok-btn');
  if (b) b.textContent = 'SALVAR';
  document.getElementById('mob-nome-input').focus();
}

function adicionarMobOrc() {
  var nome = document.getElementById('mob-nome-input').value.trim();
  var valor = moedaParaNumero(document.getElementById('mob-valor-input').value);
  var qty = normQty(document.getElementById('mob-qty-input').value);
  var adic = moedaParaNumero(document.getElementById('mob-adic-input').value);
  if (!nome || isNaN(valor) || valor <= 0) return;
  var item = { nome: nome, valor: round2(valor), qty: qty };
  if (adic > 0) item.adicional = round2(adic);
  if (_mobEditIdx !== null && orcamentoAtual.maoDeObra[_mobEditIdx]) {
    orcamentoAtual.maoDeObra[_mobEditIdx] = item;
  } else {
    orcamentoAtual.maoDeObra.push(item);
  }
  fecharFormMob();
  renderOrcamento();
}

/* ── SERVIÇOS TABELADOS ──
   Tabela de preço fixo do eletricista ("Troca de tomada · R$ 30"). Fica em
   `preferencias` como as categorias: lista curta, sem índice, e o backup
   já carrega preferências. Tocar no serviço só PREENCHE o formulário — o
   item do orçamento guarda nome e preço copiados, então mudar a tabela
   depois não altera orçamento já feito. */

var servicosTabela = [];

function carregarServicosTabela() {
  if (!_dbOk) return Promise.resolve();
  return dbGet('preferencias', 'servicos').then(function(p) {
    servicosTabela = (p && Array.isArray(p.value)) ? p.value.slice() : [];
  }).catch(function() {});
}

function salvarServicosTabela() {
  renderServicosTabela();
  if (!_dbOk) return Promise.resolve();
  return dbPut('preferencias', { key: 'servicos', value: servicosTabela })
    .catch(function(e) { console.error('servicos', e); showToast(ERRO_SALVAR); });
}

function renderServicosTabela() {
  var box = document.getElementById('mob-tabela');
  if (!box) return;
  if (servicosTabela.length === 0) {
    box.innerHTML = '<div class="serv-vazio">Nenhum serviço tabelado. Preencha descrição e valor e toque em "SALVAR NA TABELA".</div>';
    return;
  }
  box.innerHTML = servicosTabela.map(function(s, i) {
    return '<span class="serv-chip">'
      + '<span class="serv-chip-txt" onclick="usarServicoTabela(' + i + ')" role="button">'
      +   esc(s.nome) + ' · ' + fmtBR(s.valor) + '</span>'
      + '<span class="serv-chip-x" onclick="removerServicoTabela(' + i + ')" role="button" aria-label="Tirar ' + esc(s.nome) + ' da tabela">' + icone('fechar', 'sem-fundo sm') + '</span>'
      + '</span>';
  }).join('');
}

function usarServicoTabela(i) {
  var s = servicosTabela[i];
  if (!s) return;
  document.getElementById('mob-nome-input').value = s.nome;
  document.getElementById('mob-valor-input').value = numeroParaMoeda(s.valor);
  var q = document.getElementById('mob-qty-input');
  q.focus(); q.select();
}

/* mesmo nome (sem diferenciar maiúsculas) atualiza o preço em vez de
   duplicar — é assim que se reajusta a tabela */
function salvarServicoNaTabela() {
  var nome = document.getElementById('mob-nome-input').value.trim();
  var valor = moedaParaNumero(document.getElementById('mob-valor-input').value);
  if (!nome || isNaN(valor) || valor <= 0) { showToast('Preencha descrição e valor do serviço.'); return; }
  var chave = nome.toUpperCase();
  var existente = servicosTabela.filter(function(s) { return s.nome.toUpperCase() === chave; })[0];
  if (existente) existente.valor = round2(valor);
  else servicosTabela.push({ nome: nome, valor: round2(valor) });
  servicosTabela.sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
  salvarServicosTabela();
  showToast(existente ? 'Preço da tabela atualizado.' : 'Serviço salvo na tabela.');
}

function removerServicoTabela(i) {
  var s = servicosTabela[i];
  if (!s) return;
  showConfirm('Tirar "' + s.nome + '" da tabela? Orçamentos já feitos não mudam.', function() {
    servicosTabela.splice(i, 1);
    salvarServicosTabela();
  });
}

/* ── FOTOS ANEXAS AO ORÇAMENTO ──
   Notas de compra de material pego fora do estoque entram como anexo do
   PDF. Ficam DENTRO do orçamento (`o.fotos`), não num store à parte: a
   geração do PDF é síncrona, e backup/exclusão do orçamento já levam as
   fotos junto sem código extra. Em troca, cada foto é reduzida a
   FOTO_LADO px e recomprimida em JPEG (~100 KB), com teto de MAX_FOTOS. */

var MAX_FOTOS = 8;
var FOTO_LADO = 1000;

function fotosOrc() {
  if (!Array.isArray(orcamentoAtual.fotos)) orcamentoAtual.fotos = [];
  return orcamentoAtual.fotos;
}

function comprimirFoto(file, cb) {
  var reader = new FileReader();
  reader.onerror = function() { cb(null); };
  reader.onload = function() {
    var img = new Image();
    img.onerror = function() { cb(null); };
    img.onload = function() {
      var escala = Math.min(1, FOTO_LADO / Math.max(img.width, img.height));
      var w = Math.max(1, Math.round(img.width * escala));
      var h = Math.max(1, Math.round(img.height * escala));
      try {
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var ctx = cv.getContext('2d');
        /* fundo branco: JPEG não tem alfa e um PNG transparente sairia preto */
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        cb({ id: novoId(), nome: file.name || 'foto.jpg', w: w, h: h,
             dataUrl: cv.toDataURL('image/jpeg', 0.62) });
      } catch (e) { console.error('comprimirFoto', e); cb(null); }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function adicionarFotosOrc(input) {
  var arquivos = Array.prototype.slice.call(input.files || []);
  input.value = '';                       /* permite reanexar o mesmo arquivo */
  if (!arquivos.length) return;
  var livres = MAX_FOTOS - fotosOrc().length;
  if (livres <= 0) { showToast('Limite de ' + MAX_FOTOS + ' fotos por orçamento.'); return; }
  var cortou = arquivos.length > livres;
  arquivos = arquivos.slice(0, livres);

  var n = arquivos.length, pendentes = n, falhas = 0;
  arquivos.forEach(function(f) {
    comprimirFoto(f, function(foto) {
      if (foto) fotosOrc().push(foto); else falhas++;
      if (--pendentes > 0) return;
      renderFotosOrc();
      if (falhas) showToast(falhas + ' arquivo(s) não puderam ser lidos.');
      else if (cortou) showToast('Só cabem ' + MAX_FOTOS + ' fotos — as demais foram ignoradas.');
      else showToast(n + (n === 1 ? ' foto anexada.' : ' fotos anexadas.'));
    });
  });
}

function removerFotoOrc(i) {
  showConfirm('Remover esta foto do orçamento?', function() {
    fotosOrc().splice(i, 1);
    renderFotosOrc();
  });
}

function renderFotosOrc() {
  var box = document.getElementById('orc-fotos-list');
  if (!box) return;
  var fs = fotosOrc();
  var cont = document.getElementById('orc-fotos-count');
  if (cont) cont.textContent = fs.length ? '(' + fs.length + '/' + MAX_FOTOS + ')' : '';
  box.innerHTML = fs.length === 0
    ? '<div class="orc-vazio" style="grid-column:1/-1">Nenhuma foto anexada.</div>'
    : fs.map(function(f, i) {
        return '<div class="foto-thumb">'
          + '<img src="' + f.dataUrl + '" alt="' + esc(f.nome) + '"/>'
          + '<button type="button" class="foto-del" onclick="removerFotoOrc(' + i + ')" aria-label="Remover foto">' + icone('fechar', 'sem-fundo sm') + '</button>'
          + '</div>';
      }).join('');
}

/* ── UI DO DESCONTO ── */

function descontoTipoUI() {
  var el = document.querySelector('#orc-desc-row .filter-chip.active');
  return (el && el.getAttribute('data-tipo')) || 'nenhum';
}

/* lê os controles e devolve o objeto que vai pro orçamento (ou null) */
function lerDescontoUI() {
  var tipo = descontoTipoUI();
  var campo = document.getElementById('orc-desc-input');
  if (tipo === 'nenhum' || !campo) return null;
  var v = tipo === 'percent'
    ? parseFloat(String(campo.value).replace(',', '.'))
    : moedaParaNumero(campo.value);
  if (isNaN(v) || v <= 0) return null;
  if (tipo === 'percent' && v > 100) v = 100;
  return { tipo: tipo, valor: round2(v) };
}

/* caminho inverso: joga o desconto salvo de volta nos controles */
function aplicarDescontoUI() {
  var d = orcamentoAtual.desconto;
  var tipo = (d && d.tipo) || 'nenhum';
  document.querySelectorAll('#orc-desc-row .filter-chip').forEach(function(c) {
    c.classList.toggle('active', c.getAttribute('data-tipo') === tipo);
  });
  var campo = document.getElementById('orc-desc-input');
  if (campo) campo.value = !d ? '' : (d.tipo === 'percent' ? fmtQty(d.valor) : numeroParaMoeda(d.valor));
}

function setDescontoTipo(el) {
  document.querySelectorAll('#orc-desc-row .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
  /* trocar de modo carregando o número digitado herdaria o valor errado
     (10% viraria R$ 10,00) — zera o campo e recomeça */
  var campo = document.getElementById('orc-desc-input');
  if (campo) campo.value = '';
  orcamentoAtual.desconto = null;
  renderDescontoOrc();
  if (campo && descontoTipoUI() !== 'nenhum') campo.focus();
}

function onDescontoInput(input) {
  if (descontoTipoUI() === 'percent') {
    input.value = input.value.replace(/[^0-9.,]/g, '').slice(0, 5);
  } else {
    mascaraMoeda(input);
  }
  orcamentoAtual.desconto = lerDescontoUI();
  renderDescontoOrc();
}

function renderDescontoOrc() {
  var tipo = descontoTipoUI();
  var wrap = document.getElementById('orc-desc-campo');
  if (wrap) wrap.style.display = tipo === 'nenhum' ? 'none' : 'block';
  var campo = document.getElementById('orc-desc-input');
  if (campo) {
    campo.placeholder = tipo === 'percent' ? '% de desconto'
      : tipo === 'final' ? 'Valor final a cobrar (R$)' : 'Desconto em R$';
    campo.setAttribute('inputmode', tipo === 'percent' ? 'decimal' : 'numeric');
  }

  var tot = totaisOrcamento(orcamentoAtual);
  var ab = tot.desconto;
  var elSub = document.getElementById('orc-subtotal'); if (elSub) elSub.textContent = fmtBR(tot.subtotal);
  var linha = document.getElementById('orc-desc-linha');
  if (linha) {
    linha.style.display = ab > 0 ? 'flex' : 'none';
    var lbl = document.getElementById('orc-desc-label');
    var val = document.getElementById('orc-desc-valor');
    if (lbl) lbl.textContent = descontoLabel(orcamentoAtual, tot);
    if (val) val.textContent = '- ' + fmtBR(ab);
  }
  var el3 = document.getElementById('orc-total-geral'); if (el3) el3.textContent = fmtBR(tot.total);
}

/* ── PICKER DE CLIENTE ──
   substitui os <select> nativos de orçamento, pagamento e agenda: mesma
   linguagem visual do app (.cliente-row, cores da marca) e busca digitada,
   pra não precisar rolar até o contato.

   Cada alvo guarda a escolha. O `nome` vive separado do `id` porque o
   agendamento grava o cliente só pelo nome (SPEC §5): um compromisso antigo
   cujo contato saiu da lista ainda mostra o nome no botão. */

var _pickerAlvos = {
  orc: { volta: 'screen-orcamento',        id: '', nome: '' },
  pay: { volta: 'screen-novo-pagamento',   id: '', nome: '' },
  ag:  { volta: 'screen-novo-agendamento', id: '', nome: '' }
};
var _pickerAlvo = 'orc';

/* busca sem acento e sem caixa */
function _semAcento(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/* fonte única da verdade de cada alvo: guarda a escolha e redesenha o botão.
   setPickerCliente(alvo, '') limpa. `nomeSolto` preenche o rótulo quando o
   nome salvo não corresponde a nenhum cliente cadastrado. */
function setPickerCliente(alvo, id, nomeSolto) {
  var t = _pickerAlvos[alvo];
  if (!t) return;
  var c = id ? clienteById(id) : null;
  t.id = c ? c.id : '';
  t.nome = c ? c.nome : (nomeSolto || '');
  var btn = document.getElementById(alvo + '-cliente-btn');
  if (!btn) return;
  btn.classList.toggle('empty', !t.nome);
  /* cliente digitado à mão (nomeSolto) não tem registro: cai nas iniciais
     do nome que está no botão */
  pintarAvatar(document.getElementById(alvo + '-cliente-avatar'),
    c || (t.nome ? { nome: t.nome } : null), t.nome ? undefined : icone('busca', 'sem-fundo sm'));
  document.getElementById(alvo + '-cliente-text').textContent = t.nome || 'Selecionar cliente...';
}

function pickerClienteId(alvo) { return _pickerAlvos[alvo] ? _pickerAlvos[alvo].id : ''; }
function pickerClienteNome(alvo) { return _pickerAlvos[alvo] ? _pickerAlvos[alvo].nome : ''; }

/* revalida os botões depois de qualquer mexida na lista de clientes */
function refreshPickerBotoes() {
  for (var alvo in _pickerAlvos) {
    var t = _pickerAlvos[alvo];
    /* contato apagado no meio do preenchimento: limpa, senão o botão fica
       exibindo um nome que já não seleciona ninguém */
    if (t.id && !clienteById(t.id)) { setPickerCliente(alvo, ''); continue; }
    setPickerCliente(alvo, t.id, t.nome);
  }
}

function abrirPickerCliente(alvo) {
  _pickerAlvo = _pickerAlvos[alvo] ? alvo : 'orc';
  var busca = document.getElementById('picker-cli-busca');
  if (busca) busca.value = '';
  goTo('screen-picker-cliente');
}

function renderPickerCliente() {
  var list = document.getElementById('picker-cli-list');
  if (!list) return;
  var escolhido = pickerClienteId(_pickerAlvo);
  var busca = _semAcento((document.getElementById('picker-cli-busca') || {}).value);
  var items = clientes.slice().sort(function(a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); })
    .filter(function(c) {
      return !busca || _semAcento(c.nome + ' ' + (c.telefone || '')).indexOf(busca) !== -1;
    });

  var count = document.getElementById('picker-cli-count');
  if (count) {
    count.textContent = clientes.length === 0
      ? 'NENHUM CLIENTE CADASTRADO'
      : items.length + (items.length === 1 ? ' CLIENTE' : ' CLIENTES');
  }

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">'
      + (clientes.length === 0 ? 'Nenhum cliente cadastrado.' : 'Nenhum cliente encontrado.')
      + '</div>';
    return;
  }

  list.innerHTML = items.map(function(c) {
    var sel = c.id === escolhido;
    return '<div class="cliente-row' + (sel ? ' selected' : '') + '" onclick="escolherClientePicker(\'' + c.id + '\')" role="button" aria-label="Selecionar ' + esc(c.nome) + '">'
      + avatarHtml(c)
      + '<div class="cliente-info">'
      + '<div class="cnome">' + esc(c.nome) + '</div>'
      + '<div class="ccel">' + esc(c.telefone || 'sem telefone') + '</div>'
      + '</div>'
      + '<div class="cliente-chevron" aria-hidden="true">' + (sel ? icone('check', 'sem-fundo sm') : '›') + '</div>'
      + '</div>';
  }).join('');
}

function escolherClientePicker(id) {
  setPickerCliente(_pickerAlvo, id);
  goTo(_pickerAlvos[_pickerAlvo].volta);
}

/* ── PICKER DE MATERIAL ──
   Mesma busca sem acento do picker de cliente: o catálogo cresce e rolar
   até "Disjuntor 25A" no meio de dezenas de itens não escala. */

function abrirPickerMaterial() {
  var busca = document.getElementById('picker-mat-busca');
  if (busca) busca.value = '';
  goTo('screen-picker-material');
}

/* Cadastrar material sem perder o orçamento em edição: o formulário volta
   pro picker, e não pra tela de materiais, porque foi de lá que veio. */
function novoMaterialDoPicker() {
  novoMaterial();
  _matReturn = 'screen-picker-material';
}

function renderPickerMaterial() {
  var list = document.getElementById('picker-mat-list');
  if (!list) return;

  var busca = _semAcento((document.getElementById('picker-mat-busca') || {}).value);

  /* A busca também pega a categoria ("tomadas" acha o interruptor), mas
     quem bate pelo NOME vem primeiro: digitar "fio" tem que mostrar os
     fios antes do eletroduto, que só entrou por ser da categoria FIOS. */
  var items = materiais.filter(function(m) {
    return !busca || _semAcento(m.nome + ' ' + (m.cat || '')).indexOf(busca) !== -1;
  }).sort(function(a, b) {
    if (busca) {
      var pa = _semAcento(a.nome).indexOf(busca) !== -1 ? 0 : 1;
      var pb = _semAcento(b.nome).indexOf(busca) !== -1 ? 0 : 1;
      if (pa !== pb) return pa - pb;
    }
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  var count = document.getElementById('picker-mat-count');
  if (count) {
    count.textContent = materiais.length === 0
      ? 'NENHUM MATERIAL CADASTRADO'
      : items.length + (items.length === 1 ? ' MATERIAL' : ' MATERIAIS');
  }

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">'
      + (materiais.length === 0 ? 'Nenhum material cadastrado.' : 'Nenhum material encontrado.')
      + '</div>';
    return;
  }

  /* já no orçamento? mostra a qtd atual — evita adicionar duplicado sem perceber */
  var jaNoOrc = {};
  orcamentoAtual.materiais.forEach(function(x) { jaNoOrc[x.materialId] = x.qty; });

  list.innerHTML = items.map(function(m) {
    var unit = m.unit === 'metro' ? 'metro' : 'un.';
    var preco = 'R$ ' + m.preco.toFixed(2).replace('.', ',');
    var noOrc = jaNoOrc[m.id];
    return '<div class="mat-row picker">'
      + '<div class="mat-txt"><div class="mat-nome">' + esc(m.nome) + '</div><div class="mat-unit">' + preco + ' / ' + unit
      + (m.cat ? ' · ' + esc(m.cat) : '')
      + (noOrc ? ' · <span class="mat-no-orc">' + fmtQty(noOrc) + (m.unit === 'metro' ? ' m' : '') + ' no orçamento</span>' : '')
      + '</div></div>'
      + '<div class="mat-add">'
      + '<input id="pqty-' + m.id + '" class="orc-qty-input" type="number" inputmode="decimal" step="0.25" min="0.01" max="99999" value="1" aria-label="Quantidade de ' + esc(m.nome) + '">'
      + '<button class="btn-sec btn-sm cheio" onclick="adicionarMatOrc(\'' + m.id + '\')" aria-label="Adicionar ' + esc(m.nome) + ' ao orçamento">' + icone('mais', 'sem-fundo sm') + '</button>'
      + '</div></div>';
  }).join('');
}

/* dedupe por materialId — nunca por nome (SPEC §7.6) */
function adicionarMatOrc(id) {
  var m = materialById(id);
  if (!m) return;
  var qtyEl = document.getElementById('pqty-' + id);
  var qty = normQty(qtyEl ? qtyEl.value : 1);
  var existing = null;
  orcamentoAtual.materiais.forEach(function(x) { if (x.materialId === id) existing = x; });
  if (existing) { existing.qty = round2(existing.qty + qty); }
  else { orcamentoAtual.materiais.push({ materialId: m.id, nome: m.nome, unit: m.unit, preco: m.preco, qty: qty }); }
  if (qtyEl) qtyEl.value = 1;
  goTo('screen-orcamento');
}

/* ================================================================
   ATUALIZAÇÃO DO APP (F8)

   O app é distribuído por APK direto, fora da Play Store — não existe
   ninguém avisando que saiu versão nova. Então ele mesmo pergunta, a cada
   boot, para um manifesto publicado no GitHub Pages (o mesmo workflow que
   já publica a pasta app/):

     { "ultima": "1.8.0",        versão mais recente publicada
       "minima": "1.7.0",        abaixo disto o app trava até atualizar
       "notas":  "…",            o que mudou, em uma linha
       "apk":    "https://…" }   o APK daquela release

   `minima` é editada à mão no release que exige a troca — migração de
   dados, correção de segurança, mudança de formato de backup. Nos outros
   casos ela fica onde estava e o aviso é dispensável.

   Falhar aqui nunca pode atrapalhar: sem rede, manifesto fora do ar ou
   JSON quebrado, a checagem some em silêncio e o app abre normal.
   ================================================================ */

var MANIFESTO_VERSAO = 'https://erik-gastao.github.io/ElectricBudgetApp/versao.json';

/* O `apk` do manifesto vai direto para um download e daí para o
   instalador do Android. O manifesto vem da rede, então o endereço é
   conferido contra o repositório de origem antes de qualquer coisa: um
   manifesto adulterado não vai conseguir apontar o instalador para um
   arquivo qualquer da internet. (A defesa final continua sendo o Android,
   que recusa instalar por cima um APK assinado com outra chave.) */
var _RE_APK_OFICIAL = /^https:\/\/github\.com\/erik-gastao\/ElectricBudgetApp\/releases\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.apk$/;

var PAGINA_RELEASES = 'https://github.com/erik-gastao/ElectricBudgetApp/releases/latest';

/* "1.10.0" > "1.9.0": comparar número a número, nunca como texto. */
function cmpVersao(a, b) {
  var pa = String(a || '0').split('.');
  var pb = String(b || '0').split('.');
  for (var i = 0; i < 3; i++) {
    var na = parseInt(pa[i], 10) || 0;
    var nb = parseInt(pb[i], 10) || 0;
    if (na !== nb) return na < nb ? -1 : 1;
  }
  return 0;
}

function pluginApp() {
  return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) || null;
}

/* A versão instalada vem do próprio APK (versionName, que o CI deriva da
   tag), não de uma constante no JS: uma constante desatualizaria sozinha
   e passaria a mentir. No navegador não existe versão de APK — lá quem
   atualiza é o service worker. */
function versaoInstalada() {
  var A = pluginApp();
  if (!capNativo() || !A || typeof A.getInfo !== 'function') return Promise.resolve('');
  return A.getInfo()
    .then(function(i) { return (i && i.version) || ''; })
    .catch(function(e) { diag('update: getInfo falhou', e); return ''; });
}

function buscarManifesto() {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
  var timer = setTimeout(function() { if (ctrl) ctrl.abort(); }, 8000);
  var opts = { cache: 'no-store' };
  if (ctrl) opts.signal = ctrl.signal;
  /* ?t= além do no-store: proxy de operadora ignora cabeçalho de cache,
     e um manifesto velho aqui significa update que nunca aparece */
  return fetch(MANIFESTO_VERSAO + '?t=' + Date.now(), opts)
    .then(function(r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function(j) { clearTimeout(timer); return j; })
    .catch(function(e) {
      clearTimeout(timer);
      diag('update: manifesto indisponível', e);
      return null;
    });
}

/* versão que o usuário mandou esperar — não insiste a cada boot */
function versaoAdiada() {
  if (!_dbOk) return Promise.resolve('');
  return dbGet('preferencias', 'updateAdiado')
    .then(function(p) { return (p && p.value) || ''; })
    .catch(function() { return ''; });
}

var _update = null;

/* `manual` = veio do botão em Meu Perfil: aí responde sempre, inclusive
   "já está atualizado", e ignora o adiamento anterior. */
function checarAtualizacao(manual) {
  if (!capNativo()) {
    if (manual) showToast('Atualização automática só no app Android.');
    return Promise.resolve();
  }
  return versaoInstalada().then(function(atual) {
    if (!atual) {
      if (manual) showToast('Não foi possível ler a versão instalada.');
      return;
    }
    return buscarManifesto().then(function(m) {
      if (!m || !m.ultima) {
        if (manual) showToast('Não foi possível consultar atualizações agora.');
        return;
      }
      var obrigatoria = cmpVersao(atual, m.minima || '0.0.0') < 0;
      var temNova = cmpVersao(atual, m.ultima) < 0;
      diag('update: instalada=' + atual + ' · última=' + m.ultima
         + ' · mínima=' + (m.minima || '—') + (obrigatoria ? ' · OBRIGATÓRIA' : ''));

      if (!temNova) {
        /* acabou de instalar: o aviso da versão antiga não vale mais */
        cancelarNotifUpdate();
        _updatePeloAviso = false;
        if (manual) showToast('Você já está na versão mais recente (' + atual + ').');
        return;
      }

      _update = {
        atual: atual,
        ultima: String(m.ultima),
        notas: String(m.notas || ''),
        apk: _RE_APK_OFICIAL.test(String(m.apk || '')) ? String(m.apk) : '',
        obrigatoria: obrigatoria
      };
      if (!_update.apk && m.apk) diag('update: endereço de APK recusado → ' + m.apk);

      /* a notificação sai mesmo com o modal: ele some no DEPOIS, ela fica
         na barra e atualiza em um toque quando for conveniente */
      notificarUpdate(_update);

      /* obrigatória ignora o adiamento: não há como dispensar */
      if (obrigatoria || manual) { mostrarUpdate(); return; }
      return versaoAdiada().then(function(v) {
        if (v === _update.ultima) { diag('update: ' + v + ' adiada pelo usuário'); return; }
        mostrarUpdate();
      });
    });
  }).catch(function(e) {
    diag('update: checagem falhou', e);
    if (manual) showToast('Não foi possível consultar atualizações agora.');
  });
}

/* ── AVISO NA BARRA DE NOTIFICAÇÕES ──
   Notificação com botão ATUALIZAR: o toque traz o app pra frente, baixa o
   APK e abre o instalador — o mesmo caminho do modal. A confirmação final
   ("Atualizar este app?") é do Android e não tem como pular: fora da Play
   Store, nenhum app instala outro APK sem o usuário aprovar.

   Sai uma vez por versão (`updateNotificado`), senão cada abertura do app
   empilharia o mesmo aviso. */

var CANAL_UPDATE = 'eb-update';
var NOTIF_UPDATE_ID = 1000001;          /* faixa própria — ver baseNotifAg */
var ACAO_UPDATE = 'EB_UPDATE';
var _updatePeloAviso = false;           /* tocou no aviso antes da checagem terminar */

/* registro da ação ATUALIZAR e o listener ficam em prepararAcoesNotif
   (registerActionTypes substitui a lista inteira no Android) */
function prepararNotifUpdate() {
  prepararAcoesNotif();
}

function notificarUpdate(u) {
  var LN = pluginLN();
  if (!capNativo() || !LN || !u || !_dbOk) return;
  dbGet('preferencias', 'updateNotificado').then(function(p) {
    if (_updatePeloAviso) { _updatePeloAviso = false; mostrarUpdate(); baixarAtualizacao(); return; }
    if (p && p.value === u.ultima) return;
    var canal = typeof LN.createChannel === 'function'
      ? LN.createChannel({ id: CANAL_UPDATE, name: 'Atualizações do app',
          description: 'Avisa quando sai versão nova do Electric Budget.', importance: 4, visibility: 1 })
      : Promise.resolve();
    return canal.then(function() {
      return LN.schedule({ notifications: [{
        id: NOTIF_UPDATE_ID,
        title: u.obrigatoria ? 'Atualização necessária' : 'Nova versão ' + u.ultima + ' disponível',
        body: u.notas || 'Toque em ATUALIZAR para instalar.',
        channelId: CANAL_UPDATE,
        actionTypeId: ACAO_UPDATE,
        extra: { tipo: 'update', versao: u.ultima }
      }] });
    }).then(function() {
      return dbPut('preferencias', { key: 'updateNotificado', value: u.ultima });
    });
  }).catch(function(e) { diag('update: notificação falhou', e); });
}

function cancelarNotifUpdate() {
  var LN = pluginLN();
  if (!capNativo() || !LN) return;
  LN.cancel({ notifications: [{ id: NOTIF_UPDATE_ID }] }).catch(function() {});
}

/* App que fica dias aberto em segundo plano nunca passaria pelo boot de
   novo: ao voltar pra frente, checa outra vez — no máximo a cada 6 h. */
var _ultimaChecagemUpdate = 0;
function checarAtualizacaoAoVoltar() {
  var App = pluginApp();
  if (!App || typeof App.addListener !== 'function') return;
  App.addListener('appStateChange', function(st) {
    if (!st || !st.isActive) return;
    if (Date.now() - _ultimaChecagemUpdate < 6 * 3600 * 1000) return;
    _ultimaChecagemUpdate = Date.now();
    checarAtualizacao();
  });
}

function mostrarUpdate() {
  var u = _update;
  if (!u) return;
  var modal = document.getElementById('update-modal');
  if (!modal) return;

  document.getElementById('update-titulo').textContent = u.obrigatoria
    ? 'Atualização necessária'
    : 'Nova versão disponível';
  document.getElementById('update-msg').textContent = u.obrigatoria
    ? 'A versão ' + u.ultima + ' precisa ser instalada para continuar usando o app. A sua é a ' + u.atual + '.'
    : 'A versão ' + u.ultima + ' está disponível. A sua é a ' + u.atual + '.';

  var notas = document.getElementById('update-notas');
  notas.textContent = u.notas;
  notas.style.display = u.notas ? 'block' : 'none';

  /* obrigatória não tem saída: sem DEPOIS, e o voltar do Android também
     não fecha (ver fecharModalAberto) */
  document.getElementById('update-depois').style.display = u.obrigatoria ? 'none' : '';
  document.getElementById('update-progresso').style.display = 'none';
  document.getElementById('update-agora').disabled = false;
  modal.classList.add('show');
}

function updateDepois() {
  var u = _update;
  document.getElementById('update-modal').classList.remove('show');
  if (!u || u.obrigatoria || !_dbOk) return;
  dbPut('preferencias', { key: 'updateAdiado', value: u.ultima })
    .catch(function(e) { diag('update: não guardou o adiamento', e); });
}

/* Plano B quando o download embutido não rola: a página da release no
   navegador. O usuário baixa e toca no arquivo — mais passos, mas sempre
   funciona. */
function abrirReleasesNoNavegador() {
  var AL = pluginAppLauncher();
  if (AL && typeof AL.openUrl === 'function') {
    AL.openUrl({ url: PAGINA_RELEASES })
      .catch(function(e) { diag('update: AppLauncher falhou', e); showToast('Abra ' + PAGINA_RELEASES); });
    return;
  }
  showToast('Baixe a nova versão em ' + PAGINA_RELEASES);
}

function _progressoUpdate(txt) {
  var el = document.getElementById('update-progresso');
  if (!el) return;
  el.textContent = txt;
  el.style.display = 'block';
}

function baixarAtualizacao() {
  var u = _update;
  if (!u) return;
  if (!u.apk) { abrirReleasesNoNavegador(); return; }

  var FS = pluginFilesystem();
  if (!FS || typeof FS.downloadFile !== 'function') {
    diag('update: Filesystem sem downloadFile — caindo no navegador');
    abrirReleasesNoNavegador();
    return;
  }

  document.getElementById('update-agora').disabled = true;
  _progressoUpdate('Baixando…');

  var nome = 'electric-budget-' + u.ultima + '.apk';
  var ouvinte = null;
  if (typeof FS.addListener === 'function') {
    try {
      ouvinte = FS.addListener('progress', function(p) {
        if (!p || !p.contentLength) return;
        _progressoUpdate('Baixando… ' + Math.round(p.bytes / p.contentLength * 100) + '%');
      });
    } catch (e) { diag('update: sem progresso de download', e); }
  }
  var soltarOuvinte = function() {
    if (!ouvinte) return;
    Promise.resolve(ouvinte)
      .then(function(h) { if (h && typeof h.remove === 'function') return h.remove(); })
      .catch(function() {});
    ouvinte = null;
  };

  /* CACHE: o APK não é documento do usuário e o sistema pode limpar
     sozinho depois da instalação. Já está coberto pelo file_paths.xml,
     então o FileProvider consegue entregar o content:// ao instalador. */
  FS.downloadFile({ url: u.apk, path: nome, directory: 'CACHE', progress: true, recursive: true })
    .then(function() { return FS.getUri({ path: nome, directory: 'CACHE' }); })
    .then(function(r) {
      soltarOuvinte();
      var uri = r && r.uri;
      if (!uri) throw new Error('sem uri do arquivo baixado');
      _progressoUpdate('Abrindo o instalador…');
      return abrirInstalador(uri, nome);
    })
    .catch(function(e) {
      soltarOuvinte();
      diag('update: download falhou', e);
      _progressoUpdate('');
      document.getElementById('update-progresso').style.display = 'none';
      document.getElementById('update-agora').disabled = false;
      showConfirm('Não foi possível baixar a atualização aqui. Abrir a página de download no navegador?',
        abrirReleasesNoNavegador);
    });
}

function abrirInstalador(uri, nome) {
  var FO = pluginFileOpener();
  if (!FO || typeof FO.open !== 'function') {
    diag('update: FileOpener ausente — caindo no navegador');
    abrirReleasesNoNavegador();
    return Promise.resolve();
  }
  return FO.open({ filePath: uri, contentType: 'application/vnd.android.package-archive' })
    .then(function() {
      diag('update: instalador aberto para ' + nome);
      /* o modal continua de pé: se o usuário cancelar a instalação, a
         obrigatória segue bloqueando, como deve */
      _progressoUpdate('Confirme a instalação na tela do Android.');
      document.getElementById('update-agora').disabled = false;
    })
    .catch(function(e) {
      diag('update: instalador recusou', e);
      _progressoUpdate('');
      document.getElementById('update-progresso').style.display = 'none';
      document.getElementById('update-agora').disabled = false;
      showConfirm('O Android não abriu o instalador. Isso costuma ser a permissão de "instalar apps desconhecidos". Abrir a página de download no navegador?',
        abrirReleasesNoNavegador);
    });
}

/* Meu Perfil: mostra a versão instalada e o botão de procurar */
function renderVersaoApp() {
  var el = document.getElementById('pe-versao');
  var sobre = document.getElementById('about-versao');
  if (!el && !sobre) return;
  versaoInstalada().then(function(v) {
    if (el) el.textContent = v ? ('versão ' + v) : 'navegador (PWA)';
    if (sobre) sobre.textContent = v || 'navegador (PWA)';
  });
}

/* ================================================================
   PERFIL DO ELETRICISTA (F6.5)
   Persistido em preferencias; entra no cabeçalho dos PDFs.
   ================================================================ */

var PERFIL_PADRAO = {
  nome: 'Erik Gastão',
  sub: 'Eletricista Autônomo · Ijuí – RS',
  telefone: '(55) 9 9999-0000',
  email: 'erik@eletricista.com',
  documento: '000.000.000-00'
};
var perfilEletricista = Object.assign({}, PERFIL_PADRAO);

function carregarPerfilEletricista() {
  if (!_dbOk) return Promise.resolve();
  return dbGet('preferencias', 'perfil').then(function(p) {
    if (p && p.value) perfilEletricista = Object.assign({}, PERFIL_PADRAO, p.value);
  }).catch(function() {});
}

function renderPerfilEletricista() {
  var pe = perfilEletricista;
  var setar = function(id, v) { var el = document.getElementById(id); if (el) el.textContent = v || '—'; };
  setar('pe-nome', pe.nome);
  setar('pe-sub', pe.sub);
  setar('pe-tel', pe.telefone);
  setar('pe-email', pe.email);
  setar('pe-doc', pe.documento);
  var av = document.getElementById('pe-avatar');
  if (av) av.textContent = iniciais(pe.nome);
  renderVersaoApp();
}

function abrirEditarPerfil() {
  var pe = perfilEletricista;
  document.getElementById('pe-nome-input').value = pe.nome;
  document.getElementById('pe-sub-input').value = pe.sub;
  document.getElementById('pe-tel-input').value = pe.telefone;
  document.getElementById('pe-email-input').value = pe.email;
  document.getElementById('pe-doc-input').value = pe.documento;
  document.getElementById('pe-erro').style.display = 'none';
  goTo('screen-editar-perfil');
}

function salvarPerfilEletricista() {
  var nome = document.getElementById('pe-nome-input').value.trim();
  var erro = document.getElementById('pe-erro');
  if (!nome) { erro.textContent = 'Informe o nome.'; erro.style.display = 'block'; return; }
  erro.style.display = 'none';

  perfilEletricista = {
    nome: nome,
    sub: document.getElementById('pe-sub-input').value.trim(),
    telefone: document.getElementById('pe-tel-input').value.trim(),
    email: document.getElementById('pe-email-input').value.trim(),
    documento: document.getElementById('pe-doc-input').value.trim()
  };
  var fim = function() {
    showToast('Perfil salvo!');
    renderPerfilEletricista();
    goTo('screen-perfil-eletricista');
  };
  if (_dbOk) {
    dbPut('preferencias', { key: 'perfil', value: perfilEletricista })
      .then(fim)
      .catch(function(e) { console.error('perfil', e); showToast(ERRO_SALVAR); });
  } else {
    showToast('Armazenamento indisponível — alteração não será salva.');
    fim();
  }
}

/* ================================================================
   PDF DO ORÇAMENTO (F3 — SPEC §7.2)
   jsPDF local em vendor/ (cacheado pelo SW — funciona offline).
   Layout: cabeçalho eletricista, cliente, tabela materiais,
   mão de obra, total, data.
   ================================================================ */

function moedaPdf(v) {
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* Paleta do PDF (RGB) — as mesmas cores do app (spec do redesign §6). */
/* tests/orcamento.test.js lê esta linha com uma regex de linha única: mantenha numa linha só. */
var PDF_COR = { brand: [29, 78, 216], brandBg: [244, 247, 255], line: [220, 229, 251], zebra: [247, 249, 255], ink: [11, 21, 48], ink2: [83, 96, 138], action: [250, 204, 21], onAction: [29, 19, 0], verde: [22, 101, 52], verdeBg: [220, 252, 231], verdeFilete: [34, 197, 94], vermelho: [153, 27, 27], vermelhoBg: [254, 226, 226], onBrand2: [199, 215, 254], stHoje: [254, 249, 195], stHojeFg: [113, 63, 18] };

/* Linhas de contato do eletricista embaixo do nome, sem buraco quando
   algum campo do perfil está vazio. */
function linhasCabecalhoPdf(pe) {
  pe = pe || {};
  var limpo = function(v) { return String(v || '').trim(); };
  return [
    limpo(pe.sub),
    [limpo(pe.telefone), limpo(pe.email)].filter(Boolean).join(' · '),
    limpo(pe.documento) ? 'CPF/CNPJ: ' + limpo(pe.documento) : ''
  ].filter(Boolean);
}

function nomeEletricistaPdf() {
  return String((perfilEletricista && perfilEletricista.nome) || '').trim() || 'Eletricista';
}

/* Cabeçalho comum aos PDFs (orçamento e recibo): faixa azul com o nome do
   eletricista em destaque e o contato embaixo; tipo, data e status à
   direita; filete colorido (amarelo no orçamento, verde no recibo).
   O CPF/CNPJ fica aqui, e não só embaixo da assinatura, porque é dado de
   identificação fiscal que precisa estar em todo PDF que o app emite. */
function cabecalhoPdf(doc, W, M, tipo, dataFmt, statusTxt, filete) {
  var C = PDF_COR;
  doc.setFillColor.apply(doc, C.brand);
  doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor.apply(doc, filete);
  doc.rect(0, 34, W, 1.5, 'F');

  /* nome longo quebra em até 2 linhas de 120mm, numa letra um pouco menor,
     para não invadir a coluna da direita nem o filete */
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
  var nome = doc.splitTextToSize(nomeEletricistaPdf(), 120);
  var passo = 6;
  if (nome.length > 1) {
    doc.setFontSize(14);
    nome = doc.splitTextToSize(nomeEletricistaPdf(), 120).slice(0, 2);
    passo = 5.6;
  }
  var y = 12;
  nome.forEach(function(l, i) { y = 12 + i * passo; doc.text(l, M, y); });

  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.setTextColor.apply(doc, C.onBrand2);
  y += 6;
  linhasCabecalhoPdf(perfilEletricista).forEach(function(l) {
    doc.text(doc.splitTextToSize(l, 120)[0], M, y);
    y += 4;
  });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text(tipo, W - M, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.setTextColor.apply(doc, C.onBrand2);
  doc.text(dataFmt, W - M, 17.5, { align: 'right' });
  if (statusTxt) doc.text(statusTxt, W - M, 21.5, { align: 'right' });
}

/* Rodapé em todas as páginas — chamar depois da última página existir. */
function rodapePdf(doc, W, M, extra) {
  var n = doc.getNumberOfPages();
  var txt = 'Gerado pelo Electric Budget em ' + hojeLocal().split('-').reverse().join('/') + (extra || '');
  for (var i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor.apply(doc, PDF_COR.line);
    doc.setLineWidth(0.3);
    doc.line(M, 284.5, W - M, 284.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.setTextColor.apply(doc, PDF_COR.ink2);
    doc.text(txt, M, 289);
    doc.text(i + '/' + n, W - M, 289, { align: 'right' });
  }
}

/* Título de seção: quadradinho claro + texto azul. Devolve o y seguinte. */
function secaoPdf(doc, M, y, titulo) {
  doc.setFillColor.apply(doc, PDF_COR.line);
  doc.roundedRect(M, y - 3.6, 4.6, 4.6, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  doc.setTextColor.apply(doc, PDF_COR.brand);
  doc.text(titulo, M + 6.5, y);
  return y + 6;
}

/* Cartão azul-claro com rótulo (CLIENTE / RECEBIDO DE), nome e linhas de
   apoio. Devolve a altura usada. */
function cartaoPdf(doc, W, M, y, rotulo, nome, apoio) {
  var C = PDF_COR, larg = W - 2 * M;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  var linhas = apoio ? doc.splitTextToSize(apoio, larg - 8) : [];
  var alt = 13 + linhas.length * 4;
  doc.setFillColor.apply(doc, C.brandBg);
  doc.roundedRect(M, y, larg, alt, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
  doc.setTextColor.apply(doc, C.brand);
  doc.text(rotulo, M + 4, y + 5);
  doc.setFontSize(10.5);
  doc.setTextColor.apply(doc, C.ink);
  doc.text(doc.splitTextToSize(nome, larg - 8)[0], M + 4, y + 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.setTextColor.apply(doc, C.ink2);
  linhas.forEach(function(l, i) { doc.text(l, M + 4, y + 14.5 + i * 4); });
  return alt;
}

function gerarPdfOrcamento(o, nomeForcado) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Gerador de PDF não carregado. Recarregue o app.');
    return false;
  }
  var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  var W = 210, M = 14, y;
  var C = PDF_COR, larg = W - 2 * M;

  var parts = o.data.split('-');
  var dataFmt = parts[2] + '/' + parts[1] + '/' + parts[0];
  cabecalhoPdf(doc, W, M, 'ORÇAMENTO', dataFmt,
    _orcStatusBadge[orcStatusVisual(o)] || o.status.toUpperCase(), C.action);
  y = 45;

  /* Etiqueta de revisão: o cliente já recebeu uma versão anterior deste
     orçamento, então o PDF precisa dizer que os números mudaram — senão
     duas folhas com a mesma data e totais diferentes viram discussão.
     O número da revisão vai no rodapé. */
  if (revisaoOrcamento(o)) {
    var etiqueta = (o.editadoEm ? 'REVISADO EM ' + o.editadoEm.split('-').reverse().join('/') : 'REVISADO')
      + ' · SUBSTITUI AS VERSÕES ANTERIORES';
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5);
    doc.setFillColor.apply(doc, C.stHoje);
    doc.roundedRect(M, y - 4.2, doc.getTextWidth(etiqueta) + 7, 6, 3, 3, 'F');
    doc.setTextColor.apply(doc, C.stHojeFg);
    doc.text(etiqueta, M + 3.5, y);
    y += 6;
  }

  /* cliente */
  var c = clienteById(o.clienteId);
  var end = c ? [c.endereco, c.bairro, c.cidade].filter(Boolean).join(' – ') : '';
  y += cartaoPdf(doc, W, M, y, 'CLIENTE', c ? c.nome : 'Cliente',
    [c && c.telefone, end].filter(Boolean).join(' · ')) + 9;

  function quebraPagina(alt) {
    if (y + alt > 278) { doc.addPage(); y = 20; }
  }

  /* linha zebrada: fundo nas linhas ímpares, atrás do texto */
  function fundoLinha(i, alt) {
    if (i % 2 === 0) return;
    doc.setFillColor.apply(doc, C.zebra);
    doc.rect(M, y - 4.2, larg, alt, 'F');
  }

  function textoLinha() {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.setTextColor.apply(doc, C.ink);
  }

  /* materiais */
  if (o.materiais.length > 0) {
    quebraPagina(18);
    y = secaoPdf(doc, M, y, 'MATERIAIS');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5);
    doc.setTextColor.apply(doc, C.ink2);
    doc.text('ITEM', M + 2, y);
    doc.text('QTD', 130, y, { align: 'right' });
    doc.text('UNITÁRIO', 160, y, { align: 'right' });
    doc.text('TOTAL', W - M - 2, y, { align: 'right' });
    y += 5.5;
    o.materiais.forEach(function(m, i) {
      quebraPagina(6);
      fundoLinha(i, 6);
      textoLinha();
      doc.text(String(m.nome).slice(0, 55), M + 2, y);
      doc.text(fmtQty(m.qty) + (m.unit === 'metro' ? ' m' : ''), 130, y, { align: 'right' });
      doc.text(moedaPdf(m.preco), 160, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(moedaPdf(totalItemMat(m)), W - M - 2, y, { align: 'right' });
      y += 6;
    });
    y += 5;
  }

  /* mão de obra */
  if (o.maoDeObra.length > 0) {
    quebraPagina(14);
    y = secaoPdf(doc, M, y, 'MÃO DE OBRA');
    o.maoDeObra.forEach(function(m, i) {
      var temAdic = adicionalMob(m) > 0;
      var alt = temAdic ? 10 : 6;
      quebraPagina(alt);
      fundoLinha(i, alt);
      textoLinha();
      /* só item com quantidade mostra QTD/unitário; serviço comum (qtd 1)
         continua numa linha só, como sempre foi */
      var temQtd = qtyMob(m) !== 1;
      doc.text(String(m.nome).slice(0, temQtd ? 55 : 70), M + 2, y);
      if (temQtd) {
        doc.text(fmtQty(qtyMob(m)), 130, y, { align: 'right' });
        doc.text(moedaPdf(m.valor), 160, y, { align: 'right' });
      }
      doc.setFont('helvetica', 'bold');
      doc.text(moedaPdf(totalItemMob(m)), W - M - 2, y, { align: 'right' });
      /* o cliente vê que o total da linha passa do preço de tabela e por quê */
      if (temAdic) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
        doc.setTextColor.apply(doc, C.ink2);
        doc.text('inclui adicional de ' + moedaPdf(adicionalMob(m)) + ' (complexidade do serviço)', M + 5, y + 4);
      }
      y += alt;
    });
    y += 5;
  }

  /* totais — sempre revalidados dos itens (§8) */
  var t = totaisOrcamento(o);
  var abatimento = t.desconto;
  /* o desconto ocupa duas linhas a mais na caixa (a dele e a do subtotal) */
  var nLinhas = abatimento > 0 ? 4 : 2;
  var altTotal = 13;
  var altura = 4 + nLinhas * 6 + 2 + altTotal;
  quebraPagina(altura + 2);
  var yt = y + 7.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.setTextColor.apply(doc, C.ink2);
  doc.text('MATERIAIS', M + 5, yt);
  doc.text(moedaPdf(t.materiais), W - M - 5, yt, { align: 'right' });
  yt += 6;
  doc.text('MÃO DE OBRA', M + 5, yt);
  doc.text(moedaPdf(t.maoDeObra), W - M - 5, yt, { align: 'right' });
  if (abatimento > 0) {
    yt += 6;
    doc.text('SUBTOTAL', M + 5, yt);
    doc.text(moedaPdf(t.subtotal), W - M - 5, yt, { align: 'right' });
    yt += 6;
    /* o abatimento aparece explícito: o cliente precisa ver o quanto
       ganhou, senão o total menor vira dúvida sobre a conta */
    doc.setFont('helvetica', 'bold');
    doc.setTextColor.apply(doc, C.verde);
    doc.text(descontoLabel(o, t), M + 5, yt);
    doc.text('- ' + moedaPdf(abatimento), W - M - 5, yt, { align: 'right' });
  }
  /* TOTAL num bloco azul cheio no pé da caixa (cantos de baixo redondos) */
  var yBloco = y + altura - altTotal;
  doc.setFillColor.apply(doc, C.brand);
  doc.roundedRect(M, yBloco, larg, altTotal, 2.5, 2.5, 'F');
  doc.rect(M, yBloco, larg, 3, 'F');
  doc.setDrawColor.apply(doc, C.line);
  doc.setLineWidth(0.5);
  doc.roundedRect(M, y, larg, altura, 2.5, 2.5, 'S');
  doc.setLineWidth(0.2);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text('TOTAL', M + 5, yBloco + 8.3);
  doc.setFontSize(17);
  doc.text(moedaPdf(t.total), W - M - 5, yBloco + 9, { align: 'right' });

  /* ── ANEXOS ──
     Uma foto por página, no maior tamanho que couber na área útil: são
     notas fiscais, e miniatura ilegível não comprova compra nenhuma. Por
     isso o cabeçalho aqui é só uma faixa fina. */
  var fotos = Array.isArray(o.fotos) ? o.fotos : [];
  fotos.forEach(function(f, i) {
    doc.addPage();
    doc.setFillColor.apply(doc, C.brand);
    doc.rect(0, 0, W, 12, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text(doc.splitTextToSize(nomeEletricistaPdf(), 120)[0], M, 7.8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.setTextColor.apply(doc, C.onBrand2);
    doc.text('Anexo ' + (i + 1) + ' de ' + fotos.length, W - M, 7.8, { align: 'right' });
    var maxW = larg, maxH = 258;
    var fator = Math.min(maxW / (f.w || 1), maxH / (f.h || 1));
    var iw = (f.w || 1) * fator, ih = (f.h || 1) * fator;
    try {
      doc.addImage(f.dataUrl, 'JPEG', M + (maxW - iw) / 2, 18, iw, ih);
    } catch (e) {
      console.error('anexo pdf', e);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.setTextColor.apply(doc, C.ink2);
      doc.text('(imagem não pôde ser incorporada)', M, 28);
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
    doc.setTextColor.apply(doc, C.ink2);
    doc.text(String(f.nome || '').slice(0, 80), M, 280.5);
  });

  rodapePdf(doc, W, M, o.rev ? ' · Revisão ' + o.rev : '');

  var servicoArq = (o.maoDeObra && o.maoDeObra.length) ? o.maoDeObra[0].nome : 'Materiais';
  var nomeArq = nomePdfPadrao(c ? c.nome : '', servicoArq, o.data)
    + (o.rev ? '_Rev' + o.rev : '') + '.pdf';
  entregarPdf(doc, nomeForcado || nomeArq, 'o orçamento', {
    tipo: 'orcamento',
    refId: o.id,
    titulo: (c ? c.nome : 'Cliente') + ' - ' + fmtBR(t.total),
    semPerguntar: !!nomeForcado
  });
  return true;
}

function salvarRascunho() { saveOrcamento('rascunho', false); }
function salvarOrcamentoPDF() { saveOrcamento('enviado', true); }

/* `status` é só a INTENÇÃO do botão. Um orçamento que já saiu de rascunho
   mantém o status que tem — salvar de novo é revisar, não reenviar nem
   rebaixar (o cliente já viu a versão anterior). */
function saveOrcamento(status, gerarPdf) {
  var erro = document.getElementById('orc-erro');
  var clienteId = pickerClienteId('orc');
  if (orcamentoAtual.materiais.length === 0 && orcamentoAtual.maoDeObra.length === 0) {
    erro.textContent = 'Adicione itens ao orçamento primeiro.';
    erro.style.display = 'block';
    return;
  }
  if (!clienteId) {
    erro.textContent = 'Selecione um cliente.';
    erro.style.display = 'block';
    return;
  }
  erro.style.display = 'none';

  /* o desconto vive nos controles até aqui: relê antes de gravar pra não
     perder o que foi digitado e não confirmado com um blur */
  orcamentoAtual.desconto = lerDescontoUI();

  var existente = _orcEditId ? orcamentoById(_orcEditId) : null;
  var jaSaiuDeRascunho = !!(existente && existente.status !== 'rascunho');

  var orc = {
    id: _orcEditId || novoId(),
    clienteId: clienteId,
    /* data de emissão nunca muda: é a referência que o cliente tem */
    data: existente ? existente.data : hojeLocal(),
    status: jaSaiuDeRascunho ? existente.status : status,
    materiais: orcamentoAtual.materiais,
    maoDeObra: orcamentoAtual.maoDeObra,
    fotos: fotosOrc(),
    desconto: orcamentoAtual.desconto || null,
    rev: (existente && existente.rev) || 0,
    editadoEm: (existente && existente.editadoEm) || null,
    total: 0
  };
  /* revisão só conta depois de enviado — mexer num rascunho é rascunhar */
  if (jaSaiuDeRascunho) {
    orc.rev = orc.rev + 1;
    orc.editadoEm = hojeLocal();
  }
  orc.total = totalOrcamento(orc);

  /* Aprovado editado: a cobrança vinculada acompanha o novo total, mas os
     recebimentos já lançados são intocáveis. Se o total novo fica abaixo do
     que já entrou, o saldo viraria negativo — barra e manda desfazer a baixa
     primeiro, que é a operação que existe pra isso. */
  var pagVinc = orc.status === 'aprovado' ? pagamentoDoOrcamento(orc.id) : null;
  var pagNovo = null;
  if (pagVinc) {
    var recebido = totalRecebido(pagVinc);
    if (orc.total < recebido - EPS) {
      erro.textContent = 'Total (' + fmtBR(orc.total) + ') menor que o já recebido ('
        + fmtBR(recebido) + '). Desfaça um recebimento antes de reduzir o orçamento.';
      erro.style.display = 'block';
      return;
    }
    pagNovo = Object.assign({}, pagVinc, {
      valor: orc.total,
      servico: resumoOrcamento(orc),
      /* lista preservada por referência de conteúdo: nada é removido */
      recebimentos: recebimentosDe(pagVinc).map(function(r) { return Object.assign({}, r); })
    });
    sincronizarStatusPagamento(pagNovo);
  }

  /* memória e estado de edição só mudam depois que o disco confirmou: se a
     gravação falhar, o formulário segue aberto sobre o MESMO orçamento e um
     novo toque em salvar não duplica nem pula a revisão */
  var concluir = function() {
    var idx = -1;
    for (var i = 0; i < orcamentos.length; i++) if (orcamentos[i].id === orc.id) idx = i;
    if (idx >= 0) orcamentos[idx] = orc; else orcamentos.push(orc);
    _orcEditId = null;
    _orcEditStatus = null;
    /* orçamento nascido de um compromisso: liga os dois */
    var agOrig = (idx < 0 && _orcDoAgendamentoId) ? agendamentoById(_orcDoAgendamentoId) : null;
    _orcDoAgendamentoId = null;
    if (agOrig && !agOrig.orcamentoId) { agOrig.orcamentoId = orc.id; persistPut('agendamentos', agOrig); }
    var pdfOk = false;
    if (gerarPdf) {
      try { pdfOk = gerarPdfOrcamento(orc); }
      catch (e) { console.error('pdf', e); showToast('Erro ao gerar o PDF.'); }
    }
    showToast(orc.rev > 0
      ? (pdfOk ? 'Revisão ' + orc.rev + ' salva — PDF gerado!' : 'Revisão ' + orc.rev + ' salva!')
      : (orc.status === 'rascunho' ? 'Rascunho salvo!'
        : (pdfOk ? 'Orçamento salvo — PDF gerado!' : 'Orçamento salvo!')));
    orcamentoAtual = { materiais: [], maoDeObra: [], fotos: [], desconto: null };
    fecharFormMob();
    setPickerCliente('orc', '');
    aplicarDescontoUI();
    goTo('screen-home');
  };

  /* aplica no pagamento em memória só depois que o disco confirmou */
  var aplicarPag = function() {
    if (!pagNovo) return;
    for (var j = 0; j < pagamentos.length; j++) {
      if (pagamentos[j].id === pagNovo.id) { pagamentos[j] = pagNovo; break; }
    }
  };

  if (!pagNovo) {
    persistPut('orcamentos', orc, concluir);
    return;
  }
  if (!_dbOk) {
    aplicarPag();
    showToast('Armazenamento indisponível — alteração não será salva.');
    concluir();
    return;
  }
  /* orçamento e cobrança numa ÚNICA transação: nunca sobra total novo com
     cobrança velha (ou vice-versa) */
  dbPutMany([
    { store: 'orcamentos', obj: orc },
    { store: 'pagamentos', obj: pagNovo }
  ]).then(function() {
    aplicarPag();
    concluir();
  }).catch(function(e) {
    console.error('salvar orcamento aprovado', e);
    showToast(ERRO_SALVAR);
  });
}

/* ── LISTA GERAL DE ORÇAMENTOS (F6.5) ── */

function abrirListaOrcamentos(filtro) {
  document.querySelectorAll('#orc-list-filter .filter-chip').forEach(function(ch) {
    ch.classList.toggle('active', ch.textContent === (filtro || 'TODOS'));
  });
  goTo('screen-lista-orcamentos');
}

function filterListaOrc(el) {
  document.querySelectorAll('#orc-list-filter .filter-chip').forEach(function(c) { c.classList.remove('active'); });
  el.classList.add('active');
  renderListaOrcamentos();
}

function renderListaOrcamentos() {
  var list = document.getElementById('lista-orc');
  if (!list) return;
  var activeChip = document.querySelector('#orc-list-filter .filter-chip.active');
  var filtro = activeChip ? activeChip.textContent : 'TODOS';

  var items = orcamentos.filter(function(o) {
    return filtro === 'TODOS' || o.status === filtro.toLowerCase();
  }).sort(function(a, b) { return b.data.localeCompare(a.data); });

  if (items.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum orçamento'
      + (filtro !== 'TODOS' ? ' com status ' + filtro.toLowerCase() : '')
      + '.<br/>Crie um pelo botão abaixo.</div>';
    return;
  }

  list.innerHTML = items.map(function(o) {
    var dataFmt = o.data.split('-').reverse().join('/');
    /* aprovado já tem cobrança (§8.1): a lista mostra o quanto falta e
       abre a baixa direto, sem obrigar a passar pela tela de Pagamentos */
    var pg = o.status === 'aprovado' ? pagamentoDoOrcamento(o.id) : null;
    var emAberto = pg ? saldoPagamento(pg) : 0;
    /* Só o que falta receber entra aqui. "PAGO" saiu desta linha: quitado
       já é o que o badge da direita diz, e repetir a informação embaixo da
       descrição era ruído em cima de ruído. */
    var pagTxt = (pg && emAberto > EPS)
      ? ' · <span style="color:var(--st-pendente-fg);font-weight:700;">FALTA ' + fmtBR(emAberto) + '</span>'
      : '';
    return '<div class="orc-hist-row" onclick="abrirOrcDetalhe(\'' + o.id + '\')">'
      + '<div class="orc-hist-left">'
      + '<div class="orc-hist-nome">' + esc(clienteNome(o.clienteId)) + '</div>'
      + '<div class="orc-hist-data">' + esc(resumoOrcamento(o)) + ' · ' + dataFmt
      + (o.rev ? ' · rev ' + o.rev : '') + pagTxt + '</div>'
      + '</div>'
      + '<div class="orc-hist-right">'
      + '<div class="orc-hist-col">'
      + '<span class="orc-hist-val">' + fmtBR(o.total) + '</span>'
      + '<span class="orc-hist-badge ' + orcStatusVisual(o) + '">' + (_orcStatusBadge[orcStatusVisual(o)] || o.status.toUpperCase()) + '</span>'
      + '</div>'
      + (pg && emAberto > EPS
          ? '<button class="orc-pay-btn" aria-label="Registrar pagamento" '
            + 'onclick="event.stopPropagation();abrirReceber(\'' + pg.id + '\')">R$</button>'
          : '')
      + '<button class="ag-del-btn" aria-label="Excluir orçamento" '
      + 'onclick="event.stopPropagation();excluirOrcamentoDaLista(\'' + o.id + '\')">' + icone('fechar', 'sem-fundo sm') + '</button>'
      + '</div></div>';
  }).join('');
}

/* atalho de exclusão direto na lista — reusa a confirmação do detalhe.
   Como o detalhe não chegou a abrir, o navBack() do fluxo mantém a lista. */
function excluirOrcamentoDaLista(id) {
  _orcDetalheId = id;
  excluirOrcamento();
}

/* ── DETALHE DO ORÇAMENTO ── */

var _orcDetalheId = null;
var _odReturn = 'screen-home';

function abrirOrcDetalhe(id) {
  var o = orcamentoById(id);
  if (!o) return;
  _orcDetalheId = id;
  _odReturn = activeScreenId();
  renderOrcDetalhe();
  goTo('screen-orcamento-detalhe');
}


function renderOrcDetalhe() {
  var o = orcamentoById(_orcDetalheId);
  if (!o) return;
  var parts = o.data.split('-');

  document.getElementById('od-cliente').textContent = clienteNome(o.clienteId);
  document.getElementById('od-data').textContent = parts[2] + '/' + parts[1] + '/' + parts[0];

  var rev = document.getElementById('od-rev');
  if (rev) {
    var txt = revisaoOrcamento(o);
    rev.textContent = txt;
    rev.style.display = txt ? 'block' : 'none';
  }
  var badge = document.getElementById('od-badge');
  var stVis = orcStatusVisual(o);
  badge.className = 'status-badge ' + stVis;
  badge.textContent = _orcStatusBadge[stVis] || o.status.toUpperCase();

  var matList = document.getElementById('od-mat-list');
  matList.innerHTML = o.materiais.length === 0
    ? '<div class="orc-vazio">Sem materiais.</div>'
    : o.materiais.map(function(m) {
        var unit = m.unit === 'metro' ? 'm' : 'un.';
        return '<div class="orc-linha">'
          + '<div class="orc-linha-txt"><div class="orc-item-nome">' + esc(m.nome) + '</div>'
          + '<div class="orc-item-preco">' + fmtQty(m.qty) + ' ' + unit + ' × R$ ' + m.preco.toFixed(2).replace('.', ',') + '</div></div>'
          + '<div class="orc-item-total">R$ ' + totalItemMat(m).toFixed(2).replace('.', ',') + '</div>'
          + '</div>';
      }).join('');

  var mobList = document.getElementById('od-mob-list');
  mobList.innerHTML = o.maoDeObra.length === 0
    ? '<div class="orc-vazio">Sem mão de obra.</div>'
    : o.maoDeObra.map(function(m) {
        var partes = [];
        if (qtyMob(m) !== 1) partes.push(fmtQty(qtyMob(m)) + ' × R$ ' + m.valor.toFixed(2).replace('.', ','));
        if (adicionalMob(m) > 0) partes.push('+ ' + fmtBR(adicionalMob(m)) + ' adicional');
        var detalhe = partes.length ? '<div class="orc-item-preco">' + partes.join(' ') + '</div>' : '';
        return '<div class="orc-linha">'
          + '<div class="orc-linha-txt"><div class="orc-item-nome">' + esc(m.nome) + '</div>' + detalhe + '</div>'
          + '<div class="orc-item-total">R$ ' + totalItemMob(m).toFixed(2).replace('.', ',') + '</div>'
          + '</div>';
      }).join('');

  var tot = totaisOrcamento(o);
  var abat = tot.desconto;
  document.getElementById('od-total-mat').textContent = fmtBR(tot.materiais);
  document.getElementById('od-total-mob').textContent = fmtBR(tot.maoDeObra);
  var odSub = document.getElementById('od-subtotal');
  if (odSub) odSub.textContent = fmtBR(tot.subtotal);
  var odDesc = document.getElementById('od-desc-linha');
  if (odDesc) {
    odDesc.style.display = abat > 0 ? 'flex' : 'none';
    document.getElementById('od-desc-label').textContent = descontoLabel(o, tot);
    document.getElementById('od-desc-valor').textContent = '- ' + fmtBR(abat);
  }
  document.getElementById('od-total-geral').textContent = fmtBR(tot.total);

  renderFotosDetalhe(o);
  renderPagamentoDetalhe(o);

  renderAgendaDoOrcamento(o);

  /* Ação primária governada pelo status (SPEC §8/§8.1): um botão amarelo
     só, as outras ações em contorno embaixo dele */
  var btns = document.getElementById('od-btns');
  var editar = '<button class="btn-sec" onclick="editarOrcamento()">' + icone('editar', 'sem-fundo sm') + ' EDITAR</button>';
  if (o.status === 'rascunho') {
    btns.innerHTML = '<button class="btn-acao btn-larga" onclick="enviarOrcamento()">ENVIAR</button>'
      + '<div class="det-acoes-sec">' + editar + '</div>';
  } else if (o.status === 'enviado') {
    btns.innerHTML = '<button class="btn-acao btn-larga" onclick="aprovarOrcamento()">APROVAR</button>'
      + '<div class="det-acoes-sec">' + editar
      + '<button class="btn-perigo" onclick="recusarOrcamento()">RECUSAR</button></div>';
  } else if (o.status === 'aprovado') {
    var pg = pagamentoDoOrcamento(o.id);
    btns.innerHTML = (!pg ? ''
         : (saldoPagamento(pg) > EPS
             ? '<button class="btn-acao btn-larga" onclick="receberDoOrcamento()">RECEBER</button>'
             : '<button class="btn-acao btn-larga" onclick="verRecibo(\'' + pg.id + '\')">VER RECIBO</button>'))
      + '<div class="det-acoes-sec">' + editar
      + '<button class="btn-sec" onclick="pdfDoDetalhe()">' + icone('pdf', 'sem-fundo sm') + ' GERAR PDF</button></div>';
  } else {
    btns.innerHTML = '<div class="empty-state">Orçamento recusado — somente leitura.</div>';
  }
}

/* orçamento aprovado: agendar o serviço, ou mostrar o compromisso ligado */
function renderAgendaDoOrcamento(o) {
  var box = document.getElementById('od-agenda');
  if (!box) return;
  if (o.status !== 'aprovado') { box.innerHTML = ''; return; }
  var a = agendamentoDoOrcamento(o.id, agendamentos);
  if (!a) {
    box.innerHTML = '<div class="od-agenda-box"><span>Serviço ainda não agendado</span>'
      + '<button class="btn-sec btn-sm" onclick="agendarDoOrcamento()">' + icone('agendar', 'sem-fundo sm') + ' AGENDAR</button></div>';
    return;
  }
  var p = String(a.data).split('-');
  var quando = p[2] + '/' + p[1] + ' às ' + a.hora;
  var rot = a.concluido ? 'Serviço feito em ' : (a.naoAconteceu ? 'Não aconteceu em ' : 'Agendado: ');
  box.innerHTML = '<div class="od-agenda-box"><span>' + icone('agenda', 'sem-fundo sm') + ' ' + rot + quando + '</span>'
    + '<button class="btn-sec btn-sm" onclick="abrirDetalheAgendamento(\'' + a.id + '\')">VER</button></div>';
}

var _agOrcamentoId = null;   /* orçamento de origem do compromisso em criação */
var _orcDoAgendamentoId = null; /* compromisso de origem do orçamento em criação */

function agendarDoOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o) return;
  novoAgendamento();
  _agOrcamentoId = o.id;
  setPickerCliente('ag', o.clienteId);
  document.getElementById('ag-desc-input').value = resumoOrcamento(o);
}

/* ── FOTOS E PAGAMENTO NO DETALHE ── */

/* Cobrança nascida deste orçamento. Um orçamento gera no máximo um
   pagamento (§8.1), então o primeiro encontrado é o certo. */
function pagamentoDoOrcamento(orcId) {
  for (var i = 0; i < pagamentos.length; i++) {
    if (pagamentos[i].orcamentoId === orcId) return pagamentos[i];
  }
  return null;
}

function renderFotosDetalhe(o) {
  var sec = document.getElementById('od-fotos-sec');
  var box = document.getElementById('od-fotos-list');
  if (!sec || !box) return;
  var fs = Array.isArray(o.fotos) ? o.fotos : [];
  sec.style.display = fs.length ? 'block' : 'none';
  box.innerHTML = fs.map(function(f) {
    return '<div class="foto-thumb"><img src="' + f.dataUrl + '" alt="' + esc(f.nome) + '"/></div>';
  }).join('');
}

/* Situação da cobrança dentro do próprio orçamento: quem aprovou acabou
   de combinar o valor, e ter que procurar o mesmo registro na tela de
   Pagamentos pra dar baixa era o passo perdido. */
function renderPagamentoDetalhe(o) {
  var box = document.getElementById('od-pagamento');
  if (!box) return;
  var p = o.status === 'aprovado' ? pagamentoDoOrcamento(o.id) : null;
  if (!p) { box.style.display = 'none'; box.innerHTML = ''; return; }

  var st = statusPagamento(p);
  var saldo = saldoPagamento(p);
  var rotulo = st === 'pago' ? 'QUITADO'
    : (ehParcial(p) ? 'PARCIAL' : (st === 'atrasado' ? 'ATRASADO' : 'PENDENTE'));
  var classe = st === 'pago' ? 'pago' : (ehParcial(p) ? 'parcial' : st);
  var recs = recebimentosDe(p);

  box.style.display = 'block';
  box.innerHTML = '<div class="form-section-head"><span class="form-section-label">PAGAMENTO</span></div>'
    + '<div class="orc-totals-box">'
    + '<div class="orc-total-row"><span>SITUAÇÃO</span>'
    + '<span class="status-badge ' + classe + '">' + rotulo + '</span></div>'
    + '<div class="orc-total-row"><span>COMBINADO</span><span>' + fmtBR(p.valor) + '</span></div>'
    + '<div class="orc-total-row"><span>RECEBIDO</span><span>' + fmtBR(totalRecebido(p)) + '</span></div>'
    + (p.dataVencimento
        ? '<div class="orc-total-row"><span>VENCIMENTO</span><span>'
          + p.dataVencimento.split('-').reverse().join('/')
          + (p.vencimentoOriginal && p.vencimentoOriginal !== p.dataVencimento
              ? ' <small>(prorrogado de ' + p.vencimentoOriginal.split('-').reverse().join('/') + ')</small>' : '')
          + '</span></div>'
        : '')
    + '<div class="orc-total-row total-main"><span>' + (saldo > EPS ? 'FALTA' : 'QUITADO')
    + '</span><span>' + fmtBR(saldo) + '</span></div>'
    + '</div>'
    + (recs.length
        ? '<div class="od-rec-list">' + recs.map(function(r) {
            return '<div class="orc-total-row"><span>'
              + String(r.data || '').split('-').reverse().join('/')
              + (r.forma ? ' · ' + esc(r.forma) : '') + '</span><span>'
              + fmtBR(r.valor) + '</span></div>';
          }).join('')
          + (saldo <= EPS ? ''
             : '<div class="orc-total-row" style="justify-content:flex-end;">'
               + '<span class="od-desfazer" onclick="desfazerRecebimento(\'' + p.id + '\')" role="button">desfazer último</span></div>')
          + '</div>'
        : '');
}

/* Abre a mesma baixa da tela de Pagamentos (parcial ou total) */
function receberDoOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o) return;
  var p = pagamentoDoOrcamento(o.id);
  if (!p) { showToast('Este orçamento não tem cobrança vinculada.'); return; }
  if (saldoPagamento(p) <= EPS) { showToast('Pagamento já quitado.'); return; }
  abrirReceber(p.id);
}

/* Excluir orçamento — permitido em qualquer status.
   Um orçamento aprovado já gerou Pagamento (SPEC §8.1): apagar só o
   orçamento deixaria a cobrança órfã, então o pagamento vinculado vai
   junto, na MESMA transação, e o aviso diz quanto deixa de ser cobrado. */
function excluirOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o) return;

  var pagsVinculados = pagamentos.filter(function(p) { return p.orcamentoId === o.id; });
  var emAberto = pagsVinculados.filter(function(p) { return statusPagamento(p) !== 'pago'; });

  var msg = 'Excluir o orçamento de ' + clienteNome(o.clienteId)
    + ' (' + fmtBR(o.total) + ')?';
  if (pagsVinculados.length > 0) {
    msg += ' O pagamento gerado por ele também será apagado.';
    if (emAberto.length > 0) {
      var total = emAberto.reduce(function(s, p) { return s + saldoPagamento(p); }, 0);
      msg += ' ATENÇÃO: há ' + fmtBR(total) + ' em aberto que deixará de ser cobrado.';
    }
  }
  msg += ' Esta ação não pode ser desfeita.';

  showConfirm(msg, function() {
    var aplicarMemoria = function() {
      orcamentos = orcamentos.filter(function(x) { return x.id !== o.id; });
      pagamentos = pagamentos.filter(function(p) { return p.orcamentoId !== o.id; });
      var noDetalhe = activeScreenId() === 'screen-orcamento-detalhe';
      _orcDetalheId = null;
      showToast('Orçamento excluído.');

      if (noDetalhe) {
        /* a tela aberta mostra um orçamento que não existe mais — sai dela */
        if (!navBack()) goTo('screen-home');
        /* goTo re-renderiza home e lista; perfil do cliente não tem hook */
        if (activeScreenId() === 'screen-perfil-cliente' && _perfilClienteId) {
          abrirPerfilCliente(_perfilClienteId);
        }
      } else {
        /* excluído pela lista: fica onde está, só atualiza */
        renderListaOrcamentos();
        renderPrecisaDeVoce();
      }
    };
    if (!_dbOk) {
      showToast('Armazenamento indisponível — alteração não será salva.');
      aplicarMemoria();
      return;
    }
    var itens = [{ store: 'orcamentos', key: o.id }];
    pagsVinculados.forEach(function(p) { itens.push({ store: 'pagamentos', key: p.id }); });
    dbDeleteMany(itens).then(aplicarMemoria).catch(function(e) {
      console.error('excluirOrcamento', e);
      showToast(ERRO_SALVAR);
    });
  });
}

function pdfDoDetalhe() {
  var o = orcamentoById(_orcDetalheId);
  if (!o) return;
  try {
    if (gerarPdfOrcamento(o)) showToast('PDF gerado!');
  } catch (e) {
    console.error('pdf', e);
    showToast('Erro ao gerar o PDF.');
  }
}

/* Rascunho, ENVIADO e APROVADO são editáveis; recusado é somente leitura.
   No aprovado a obra já começou e reajuste de mão de obra/material é
   rotina: a cobrança vinculada (SPEC §8.1) é reajustada junto, na mesma
   transação, e os recebimentos já lançados ficam intactos — só o saldo
   muda. Reduzir o total abaixo do que já foi recebido é barrado no
   salvamento (viraria saldo negativo). */
function editarOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o || (o.status !== 'rascunho' && o.status !== 'enviado' && o.status !== 'aprovado')) return;
  var abrir = function() {
    _orcEditId = o.id;
    _orcEditStatus = o.status;
    orcamentoAtual = {
      materiais: o.materiais.map(function(m) { return Object.assign({}, m); }),
      maoDeObra: o.maoDeObra.map(function(m) { return Object.assign({}, m); }),
      fotos: (o.fotos || []).map(function(f) { return Object.assign({}, f); }),
      desconto: o.desconto ? Object.assign({}, o.desconto) : null
    };
    fecharFormMob();
    document.getElementById('orc-form-title').textContent =
      o.status === 'rascunho' ? 'Editar orçamento' : 'Revisar orçamento';
    document.getElementById('orc-erro').style.display = 'none';
    setPickerCliente('orc', o.clienteId);
    aplicarDescontoUI();
    goTo('screen-orcamento');
  };
  if (o.status === 'aprovado') {
    var pgEd = pagamentoDoOrcamento(o.id);
    var msg = 'Este orçamento já foi aprovado. Editar cria a revisão '
      + ((o.rev || 0) + 1) + ', que ficará marcada no PDF.';
    if (pgEd) {
      msg += ' A cobrança vinculada passa a valer o novo total; os '
        + fmtBR(totalRecebido(pgEd)) + ' já recebidos continuam lançados.';
    }
    showConfirm(msg + ' Continuar?', abrir);
    return;
  }
  if (o.status === 'enviado') {
    showConfirm('Este orçamento já foi enviado ao cliente. Editar cria a revisão '
      + ((o.rev || 0) + 1) + ', que ficará marcada no PDF. Continuar?', abrir);
    return;
  }
  abrir();
}

function enviarOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o || o.status !== 'rascunho') return;
  o.status = 'enviado';
  persistPut('orcamentos', o, function() {
    showToast('Orçamento marcado como enviado!');
    renderOrcDetalhe();
  });
}

function recusarOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o || o.status !== 'enviado') return;
  showConfirm('Marcar orçamento como recusado? Nenhum pagamento será gerado.', function() {
    o.status = 'recusado';
    persistPut('orcamentos', o, function() {
      showToast('Orçamento recusado.');
      renderOrcDetalhe();
    });
  });
}

/* APROVAR: pede vencimento e gera Pagamento pendente (SPEC §8.1).
   Orçamento (aprovado) e Pagamento gravam numa ÚNICA transação —
   nunca sobra orçamento aprovado sem cobrança (ou vice-versa).
   Memória só muda depois do commit; se falhar, nada é alterado. */
function aprovarOrcamento() {
  var o = orcamentoById(_orcDetalheId);
  if (!o || o.status !== 'enviado') return;
  showVencModal(function(dataVencimento) {
    var oAprovado = Object.assign({}, o, { status: 'aprovado', total: totalOrcamento(o) });
    var pag = {
      id: novoId(),
      clienteId: o.clienteId,
      orcamentoId: o.id,
      servico: resumoOrcamento(o),
      valor: oAprovado.total,
      status: 'pendente',
      forma: null,
      dataVencimento: dataVencimento,
      dataPagamento: null,
      recebimentos: []
    };
    if (!_dbOk) {
      /* sem persistência: aplica em memória e avisa (SPEC §7.1) */
      o.status = 'aprovado'; o.total = oAprovado.total;
      pagamentos.unshift(pag);
      showToast('Armazenamento indisponível — alteração não será salva.');
      renderOrcDetalhe();
      return;
    }
    dbPutMany([
      { store: 'orcamentos', obj: oAprovado },
      { store: 'pagamentos', obj: pag }
    ]).then(function() {
      o.status = 'aprovado';
      o.total = oAprovado.total;
      pagamentos.unshift(pag);
      showToast('Orçamento aprovado — pagamento pendente criado!');
      mostrarCheck('Aprovado!');
      renderOrcDetalhe();
    }).catch(function(e) {
      console.error('aprovar', e);
      showToast(ERRO_SALVAR);
    });
  });
}

/* ================================================================
   HOME / RELATÓRIO / BUSCA
   ================================================================ */

/* ── RELATÓRIO: contas (projeto 3) ──
   Lucro = mão de obra recebida; material é repasse. O mês de um valor é a
   data do recebimento. Cada recebimento é dividido entre mão de obra e
   material: com orçamento, na proporção dele (o desconto sai da mão de
   obra); avulso, pelo campo opcional materialValor (vazio = tudo mão de obra). */
function divisaoRecebimento(p, valor, orcs) {
  valor = round2(Number(valor) || 0);
  var mat = 0;
  if (p && p.orcamentoId) {
    var o = null;
    for (var i = 0; i < (orcs || []).length; i++) if (orcs[i].id === p.orcamentoId) o = orcs[i];
    if (o) {
      var t = totaisOrcamento(o);
      if (t.total > EPS) mat = valor * t.materiais / t.total;
    }
  } else if (p && Number(p.valor) > EPS) {
    mat = valor * (Number(p.materialValor) || 0) / Number(p.valor);
  }
  /* desconto maior que a mão de obra: o material não passa do recebido */
  mat = round2(Math.min(Math.max(mat, 0), valor));
  return { mob: round2(valor - mat), mat: mat };
}

/* soma os recebimentos cuja data passa em dentro(dataISO) */
function somaRecebimentos(dados, dentro) {
  var r = { lucro: 0, material: 0, recebido: 0, porCliente: {}, nCobrancas: 0, quitados: 0 };
  (dados.pagamentos || []).forEach(function(p) {
    var conta = false;
    recebimentosDe(p).forEach(function(rec) {
      if (!rec.data || !dentro(rec.data)) return;
      var d = divisaoRecebimento(p, rec.valor, dados.orcamentos);
      r.lucro += d.mob; r.material += d.mat; r.recebido += Number(rec.valor) || 0;
      if (p.clienteId) r.porCliente[p.clienteId] = (r.porCliente[p.clienteId] || 0) + d.mob;
      conta = true;
    });
    if (conta) {
      r.nCobrancas++;
      if (saldoPagamento(p) <= EPS) r.quitados++;
    }
  });
  r.lucro = round2(r.lucro); r.material = round2(r.material); r.recebido = round2(r.recebido);
  return r;
}

/* top n clientes por mão de obra (quem só pagou material fica de fora) */
function rankingClientes(porCliente, n) {
  return Object.keys(porCliente).map(function(cid) {
    return { clienteId: cid, mob: round2(porCliente[cid]) };
  }).filter(function(x) { return x.mob > EPS; })
    .sort(function(a, b) { return b.mob - a.mob; }).slice(0, n);
}

function resumoMes(prefixo, dados) {
  var noMes = function(iso) { return String(iso || '').indexOf(prefixo) === 0; };
  var s = somaRecebimentos(dados, noMes);
  var orcs = (dados.orcamentos || []).filter(function(o) {
    return noMes(o.data) && (o.status === 'enviado' || o.status === 'aprovado' || o.status === 'recusado');
  });
  var aprovados = orcs.filter(function(o) { return o.status === 'aprovado'; }).length;
  var ags = (dados.agendamentos || []).filter(function(a) { return noMes(a.data); });
  return {
    lucro: s.lucro,
    material: s.material,
    recebido: s.recebido,
    aReceber: totalEmAberto(dados.pagamentos),
    ticketMedio: s.nCobrancas ? round2(s.lucro / s.nCobrancas) : 0,
    taxaAprovacao: orcs.length ? aprovados / orcs.length : null,
    topClientes: rankingClientes(s.porCliente, 3),
    concluidos: ags.filter(function(a) { return a.concluido; }).length,
    naoAconteceram: ags.filter(function(a) { return !a.concluido && a.naoAconteceu; }).length,
    nCobrancas: s.nCobrancas,
    quitados: s.quitados,
    nOrcamentos: orcs.length,
    nAprovados: aprovados
  };
}

/* variação % inteira; null quando não há base (mês anterior zerado) */
function variacaoPct(atual, anterior) {
  if (!(anterior > EPS)) return null;
  return Math.round((atual - anterior) / anterior * 100);
}

/* 'AAAA-MM' + n meses (n pode ser negativo) */
function somaMeses(prefixo, n) {
  var a = parseInt(prefixo.slice(0, 4), 10), m = parseInt(prefixo.slice(5, 7), 10) - 1 + n;
  a += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  return a + '-' + String(m + 1).padStart(2, '0');
}

/* n meses terminando em ultimoPrefixo, do mais antigo pro mais novo */
function lucroPorMes(dados, ultimoPrefixo, n) {
  var porMes = {};
  (dados.pagamentos || []).forEach(function(p) {
    recebimentosDe(p).forEach(function(rec) {
      if (!rec.data) return;
      var k = rec.data.slice(0, 7);
      porMes[k] = (porMes[k] || 0) + divisaoRecebimento(p, rec.valor, dados.orcamentos).mob;
    });
  });
  var out = [];
  for (var i = n - 1; i >= 0; i--) {
    var pre = somaMeses(ultimoPrefixo, -i);
    out.push({ prefixo: pre, lucro: round2(porMes[pre] || 0) });
  }
  return out;
}

/* cobranças com saldo: atrasadas primeiro (mais dias de atraso antes),
   depois por vencimento; sem vencimento no fim. Atrasado = mesma regra de
   statusPagamento (vencimento antes de hoje). */
function quemDeve(pagamentos, hojeISO) {
  var venc = function(p) { return p.dataVencimento || '9999-99-99'; };
  return (pagamentos || []).filter(function(p) { return saldoPagamento(p) > EPS; })
    .sort(function(a, b) {
      var aa = !!a.dataVencimento && a.dataVencimento < hojeISO;
      var ba = !!b.dataVencimento && b.dataVencimento < hojeISO;
      if (aa !== ba) return aa ? -1 : 1;
      return venc(a) < venc(b) ? -1 : venc(a) > venc(b) ? 1 : 0;
    });
}

/* limite do ‹ do seletor de mês: o mês mais antigo com qualquer registro */
function primeiroMesComDado(dados) {
  var min = null;
  var ver = function(iso) {
    if (!iso || !/^\d{4}-\d{2}/.test(iso)) return;
    var k = iso.slice(0, 7);
    if (!min || k < min) min = k;
  };
  (dados.pagamentos || []).forEach(function(p) { recebimentosDe(p).forEach(function(r) { ver(r.data); }); });
  (dados.orcamentos || []).forEach(function(o) { ver(o.data); });
  (dados.agendamentos || []).forEach(function(a) { ver(a.data); });
  return min;
}

/* ── RELATÓRIO: tela (três abas Mês · Quem deve · Ano) ── */
var _relAba = 'mes';
var _relMes = null;    /* 'AAAA-MM' mostrado na aba Mês (null = mês atual) */

/* entrar pela frente começa do mês atual; voltar de Pagamentos mantém onde estava */
function relResetar() { _relAba = 'mes'; _relMes = null; }

function relDados() { return { pagamentos: pagamentos, orcamentos: orcamentos, agendamentos: agendamentos }; }

/* fmtBR sem "R$ -0,00" nem NaN (relatório e resumos de Pagamentos) */
function relBR(v) { return fmtBR(round2(Number(v) || 0) + 0); }

/* valor curto em cima da barra: 850 · 4,2k · 1,3M */
function relCurto(v) {
  if (!(v > EPS)) return '';
  if (v < 1000) return String(Math.round(v));
  var k = v < 1e6 ? v / 1000 : v / 1e6;
  return k.toFixed(k < 10 ? 1 : 0).replace('.', ',').replace(/,0$/, '') + (v < 1e6 ? 'k' : 'M');
}

function relNomeMes(prefixo) { return _meses[parseInt(prefixo.slice(5, 7), 10) - 1]; }

function relTrocarAba(aba) {
  _relAba = aba;
  renderRelatorio();
}

function relMudarMes(n) {
  var atual = mesAtualPrefixo();
  var primeiro = primeiroMesComDado(relDados()) || atual;
  var alvo = somaMeses(_relMes || atual, n);
  if (alvo < primeiro || alvo > atual) return;
  _relMes = alvo;
  renderRelMes();
}

/* barra do Ano → abre o mês na aba Mês */
function relAbrirMes(prefixo) {
  _relMes = prefixo;
  relTrocarAba('mes');
}

/* Quem deve → abre o cartão da cobrança em Pagamentos (o voltar traz de volta) */
function relAbrirPagamento(id) {
  _payExpandido = id;
  document.querySelectorAll('#screen-pagamentos .filter-chip').forEach(function(c, i) { c.classList.toggle('active', i === 0); });
  /* Pagamentos já na pilha (aba Pagamentos → relatório): tira a entrada
     antiga e empilha de novo, senão o goTo cortaria a pilha até ela e o
     voltar pularia o relatório */
  _navStack = pilhaParaAbrir(_navStack, 'screen-pagamentos');
  goTo('screen-pagamentos', true, 'avanca');
  var card = document.querySelector('#pay-list [data-id="' + id + '"]');
  if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
}

function renderRelatorio() {
  ['mes', 'deve', 'ano'].forEach(function(a) {
    var tab = document.getElementById('rel-aba-' + a);
    var painel = document.getElementById('rel-painel-' + a);
    if (!tab || !painel) return;
    var on = a === _relAba;
    tab.classList.toggle('on', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
    painel.hidden = !on;
  });
  if (_relAba === 'mes') renderRelMes();
  else if (_relAba === 'deve') renderRelDeve();
  else renderRelAno();
}

function relTopClientesHTML(lista, vazio) {
  if (!lista.length) return '<div class="rel-vazio">' + vazio + '</div>';
  return lista.map(function(r, i) {
    return '<div class="rel-top-row" role="button" tabindex="0" onclick="abrirPerfilCliente(\'' + r.clienteId + '\')"'
      + ' aria-label="' + esc(clienteNome(r.clienteId)) + ': ' + relBR(r.mob) + ' de mão de obra">'
      + '<span class="rel-top-rank" aria-hidden="true">' + (i + 1) + '</span>'
      + '<span class="rel-top-nome">' + esc(clienteNome(r.clienteId)) + '</span>'
      + '<span class="rel-top-val">' + relBR(r.mob) + '</span></div>';
  }).join('');
}

function renderRelMes() {
  var box = document.getElementById('rel-painel-mes');
  if (!box) return;
  var dados = relDados();
  var atual = mesAtualPrefixo();
  var primeiro = primeiroMesComDado(dados) || atual;
  if (primeiro > atual) primeiro = atual;
  var mes = _relMes || atual;
  if (mes < primeiro) mes = primeiro;
  if (mes > atual) mes = atual;
  var r = resumoMes(mes, dados);
  var anterior = somaMeses(mes, -1);
  var lucroAnt = resumoMes(anterior, dados).lucro;
  var vp = variacaoPct(r.lucro, lucroAnt);

  var ano = mes.slice(0, 4);
  var nomeMes = relNomeMes(mes);
  var nomeAnt = relNomeMes(anterior).toLowerCase();

  var pill = '';
  if (vp !== null) {
    var cls = vp > 0 ? 'sobe' : vp < 0 ? 'cai' : 'igual';
    var seta = vp > 0 ? '▲ ' : vp < 0 ? '▼ ' : '';
    pill = '<span class="rel-var ' + cls + '" aria-label="' + (vp > 0 ? 'subiu ' : vp < 0 ? 'caiu ' : 'igual, ')
      + Math.abs(vp) + '% em relação a ' + nomeAnt + '">' + seta + Math.abs(vp) + '%</span>';
  }
  var totalBarra = r.lucro + r.material;
  var pctMob = totalBarra > EPS ? Math.round(r.lucro / totalBarra * 100) : 0;
  var pctMat = totalBarra > EPS ? 100 - pctMob : 0;

  var taxa = r.taxaAprovacao === null ? '—' : Math.round(r.taxaAprovacao * 100) + '%';
  var subTaxa = r.taxaAprovacao === null ? 'nenhum orçamento enviado'
    : r.nAprovados + ' de ' + r.nOrcamentos + (r.nOrcamentos === 1 ? ' orçamento' : ' orçamentos');
  var plural = function(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };

  box.innerHTML =
    '<div class="rel-mes-nav">'
    + '<button type="button" class="rel-mes-btn" onclick="relMudarMes(-1)" aria-label="Mês anterior"' + (mes <= primeiro ? ' disabled' : '') + '>‹</button>'
    + '<span class="rel-mes-nome" aria-live="polite">' + nomeMes + ' ' + ano + '</span>'
    + '<button type="button" class="rel-mes-btn" onclick="relMudarMes(1)" aria-label="Próximo mês"' + (mes >= atual ? ' disabled' : '') + '>›</button>'
    + '</div>'
    + '<div class="rel-hero">'
    +   '<div class="rel-hero-l">LUCRO DO MÊS</div>'
    +   '<div class="rel-hero-linha"><span class="rel-hero-v">' + relBR(r.lucro) + '</span>' + pill + '</div>'
    +   (vp !== null ? '<div class="rel-hero-s">' + nomeAnt + ': ' + relBR(lucroAnt) + '</div>' : '')
    +   '<div class="rel-hero-barra" aria-hidden="true"><span class="mob" style="width:' + pctMob + '%"></span><span class="mat" style="width:' + pctMat + '%"></span></div>'
    +   '<div class="rel-hero-leg"><span><i class="mob" aria-hidden="true"></i>mão de obra ' + relBR(r.lucro) + '</span>'
    +   '<span><i class="mat" aria-hidden="true"></i>material ' + relBR(r.material) + '</span></div>'
    + '</div>'
    + '<div class="rel-grid">'
    +   '<div class="card rel-num"><div class="rel-num-l">RECEBIDO</div><div class="rel-num-v">' + relBR(r.recebido) + '</div>'
    +     '<div class="rel-num-s">' + plural(r.nCobrancas, 'cobrança', 'cobranças') + ' · ' + plural(r.quitados, 'quitado', 'quitados') + '</div></div>'
    +   '<div class="card rel-num aberto"><div class="rel-num-l">A RECEBER</div><div class="rel-num-v">' + relBR(r.aReceber) + '</div>'
    +     '<div class="rel-num-s">em aberto hoje</div></div>'
    +   '<div class="card rel-num"><div class="rel-num-l">TICKET MÉDIO</div><div class="rel-num-v">' + relBR(r.ticketMedio) + '</div>'
    +     '<div class="rel-num-s">mão de obra por serviço</div></div>'
    +   '<div class="card rel-num"><div class="rel-num-l">APROVAÇÃO</div><div class="rel-num-v">' + taxa + '</div>'
    +     '<div class="rel-num-s">' + subTaxa + '</div></div>'
    + '</div>'
    + '<div class="card"><div class="rel-sec">TOP CLIENTES DO MÊS</div>'
    +   relTopClientesHTML(r.topClientes, 'Nenhum recebimento neste mês.') + '</div>'
    + '<div class="card"><div class="rel-sec">AGENDA</div><div class="rel-agenda">'
    +   '<span class="status-badge pago">' + plural(r.concluidos, 'concluído', 'concluídos') + '</span>'
    +   '<span class="status-badge nao-aconteceu">' + r.naoAconteceram + ' não ' + (r.naoAconteceram === 1 ? 'aconteceu' : 'aconteceram') + '</span>'
    + '</div></div>';
}

function renderRelDeve() {
  var box = document.getElementById('rel-painel-deve');
  if (!box) return;
  var hoje = hojeLocal();
  var lista = quemDeve(pagamentos, hoje);
  if (!lista.length) {
    box.innerHTML = '<div class="empty-state">Ninguém está devendo. Tudo em dia.</div>';
    return;
  }
  var dm = function(iso) { return String(iso || '').split('-').reverse().slice(0, 2).join('/'); };
  var total = totalEmAberto(pagamentos);
  box.innerHTML = '<div class="rel-deve-total"><span>' + lista.length + (lista.length === 1 ? ' cobrança' : ' cobranças')
    + ' em aberto</span><b>' + relBR(total) + '</b></div>'
    + lista.map(function(p) {
      var atrasado = !!p.dataVencimento && p.dataVencimento < hoje;
      var situacao, selo;
      if (atrasado) {
        var dias = Math.round((new Date(hoje) - new Date(p.dataVencimento)) / 86400000);
        situacao = dias + (dias === 1 ? ' dia' : ' dias') + ' de atraso';
        selo = '<span class="status-badge atrasado">ATRASADO</span>';
      } else {
        situacao = p.dataVencimento ? (p.dataVencimento === hoje ? 'vence hoje' : 'vence ' + dm(p.dataVencimento)) : 'sem vencimento';
        selo = ehParcial(p) ? '<span class="status-badge parcial">PARCIAL</span>' : '<span class="status-badge pendente">PENDENTE</span>';
      }
      var nome = clienteNome(p.clienteId);
      return '<div class="card rel-deve-row' + (atrasado ? ' atrasado' : '') + '" role="button" tabindex="0"'
        + ' onclick="relAbrirPagamento(\'' + p.id + '\')" aria-label="' + esc(nome) + ', ' + relBR(saldoPagamento(p)) + ', ' + esc(situacao) + '. Abrir cobrança">'
        + '<div class="rel-deve-esq"><div class="rel-deve-nome">' + esc(nome) + '</div>'
        + '<div class="rel-deve-sub">' + esc(p.servico) + ' · ' + esc(situacao) + '</div></div>'
        + '<div class="rel-deve-dir"><div class="rel-deve-val">' + relBR(saldoPagamento(p)) + '</div>' + selo + '</div>'
        + '</div>';
    }).join('');
}

/* quantas barras no Ano: 12 no mínimo; com histórico maior, rola pra trás
   até o 1º mês com dado, no máximo 60 (data absurda não gera mil barras) */
var REL_MAX_MESES = 60;
function relQtdMeses(atual, primeiro) {
  var n = 12;
  while (n < REL_MAX_MESES && somaMeses(atual, -(n - 1)) > primeiro) n++;
  return n;
}

function renderRelAno() {
  var box = document.getElementById('rel-painel-ano');
  if (!box) return;
  var dados = relDados();
  var atual = mesAtualPrefixo();
  var primeiro = primeiroMesComDado(dados) || atual;
  if (primeiro > atual) primeiro = atual;
  var meses = lucroPorMes(dados, atual, relQtdMeses(atual, primeiro));
  var max = Math.max.apply(null, meses.map(function(m) { return m.lucro; }));
  var selecionado = _relMes || atual;

  var grafico;
  if (!(max > EPS)) {
    grafico = '<div class="rel-vazio">Sem recebimentos ainda.</div>';
  } else {
    grafico = '<div class="rel-chart" id="rel-chart">' + meses.map(function(m, i) {
      var mm = parseInt(m.prefixo.slice(5, 7), 10);
      var nome = _meses[mm - 1];
      var h = m.lucro > EPS ? Math.max(4, Math.round(m.lucro / max * 100)) : 0;
      var ano = (mm === 1 || i === 0) ? '<small>' + m.prefixo.slice(2, 4) + '</small>' : '';
      /* antes do 1º mês com dado a aba Mês não abre: barra fica inerte */
      var antes = m.prefixo < primeiro;
      return '<button type="button" class="rel-barra' + (m.prefixo === selecionado ? ' on' : '') + '"'
        + (antes ? ' disabled aria-disabled="true"' : ' onclick="relAbrirMes(\'' + m.prefixo + '\')"')
        + ' aria-label="' + nome.charAt(0) + nome.slice(1).toLowerCase() + ' ' + m.prefixo.slice(0, 4) + ': ' + relBR(m.lucro)
        + (antes ? '. Sem registros' : '. Abrir o mês') + '">'
        + '<span class="rel-barra-v">' + relCurto(m.lucro) + '</span>'
        + '<span class="rel-barra-col"><span class="rel-barra-fill" style="height:' + h + '%"></span></span>'
        + '<span class="rel-barra-m">' + nome.slice(0, 3) + ano + '</span>'
        + '</button>';
    }).join('') + '</div>';
  }

  var de = somaMeses(atual, -11);
  var top = rankingClientes(somaRecebimentos(dados, function(iso) {
    var k = iso.slice(0, 7);
    return k >= de && k <= atual;
  }).porCliente, 3);
  var lucroAno = meses.slice(-12).reduce(function(s, m) { return s + m.lucro; }, 0);

  box.innerHTML = '<div class="card"><div class="rel-sec">LUCRO · ÚLTIMOS 12 MESES <span class="rel-sec-v">' + relBR(lucroAno) + '</span></div>'
    + grafico
    + (max > EPS ? '<div class="rel-nota">Toque numa barra para abrir o mês.</div>' : '')
    + '</div>'
    + '<div class="card"><div class="rel-sec">TOP CLIENTES DO ANO</div>'
    + relTopClientesHTML(top, 'Nenhum recebimento nos últimos 12 meses.') + '</div>';

  var chart = document.getElementById('rel-chart');
  if (chart) chart.scrollLeft = chart.scrollWidth;   /* começa no mês atual */
}

function buscaGlobal() {
  var q = (document.getElementById('home-search-input') || {}).value || '';
  var results = document.getElementById('home-search-results');
  var main = document.getElementById('home-main-content');
  if (!q.trim()) {
    results.classList.remove('show'); results.innerHTML = '';
    if (main) main.style.display = '';
    return;
  }
  if (main) main.style.display = 'none';
  results.classList.add('show');
  var ql = q.toLowerCase();

  var cliRes = clientes.filter(function(c) { return c.nome.toLowerCase().indexOf(ql) !== -1; });
  var matRes = materiais.filter(function(m) { return m.nome.toLowerCase().indexOf(ql) !== -1; });
  var agRes = agendamentos.filter(function(a) { return a.desc.toLowerCase().indexOf(ql) !== -1 || nomeClienteAg(a).toLowerCase().indexOf(ql) !== -1; });
  var payRes = pagamentos.filter(function(p) {
    return clienteNome(p.clienteId).toLowerCase().indexOf(ql) !== -1 || p.servico.toLowerCase().indexOf(ql) !== -1;
  });

  var html = '';
  if (cliRes.length) {
    html += '<div class="search-group"><div class="search-group-title">Clientes</div>';
    cliRes.forEach(function(c) {
      html += '<div class="search-item" onclick="abrirPerfilCliente(\'' + c.id + '\')" role="button"><div class="search-item-nome">' + esc(c.nome) + '</div><div class="search-item-sub">' + esc(c.telefone) + '</div></div>';
    });
    html += '</div>';
  }
  if (matRes.length) {
    html += '<div class="search-group"><div class="search-group-title">Materiais</div>';
    matRes.forEach(function(m) {
      html += '<div class="search-item" onclick="goTo(\'screen-materiais\')" role="button"><div class="search-item-nome">' + esc(m.nome) + '</div><div class="search-item-sub">R$ ' + m.preco.toFixed(2).replace('.', ',') + '/ ' + esc(m.unit) + '</div></div>';
    });
    html += '</div>';
  }
  if (agRes.length) {
    html += '<div class="search-group"><div class="search-group-title">Agendamentos</div>';
    agRes.forEach(function(a) {
      html += '<div class="search-item" onclick="abrirDetalheAgendamento(\'' + a.id + '\')" role="button"><div class="search-item-nome">' + esc(a.desc) + '</div><div class="search-item-sub">' + esc(nomeClienteAg(a)) + ' · ' + esc(a.hora) + '</div></div>';
    });
    html += '</div>';
  }
  if (payRes.length) {
    html += '<div class="search-group"><div class="search-group-title">Pagamentos</div>';
    payRes.forEach(function(p) {
      html += '<div class="search-item" onclick="goTo(\'screen-pagamentos\')" role="button"><div class="search-item-nome">' + esc(clienteNome(p.clienteId)) + '</div><div class="search-item-sub">' + esc(p.servico) + '</div></div>';
    });
    html += '</div>';
  }
  if (!html) html = '<div class="search-empty">Nenhum resultado para "' + esc(q) + '".</div>';
  results.innerHTML = html;
}

/* ================================================================
   NAVEGAÇÃO / CONFIG
   ================================================================ */

/* Pilha de navegação. O botão físico de voltar do Android desempilha um
   nível por vez; só sai do app quando já está na home (e ainda assim
   pedindo confirmação com duplo toque). */
var _navStack = ['screen-home'];

/* ── BARRA DE ABAS ──
   Cada aba é uma tela que já existia. Tocar numa aba zera a pilha para
   [Início, aba]; o voltar do Android continua desempilhando um nível. */
var TELAS_ABA = {
  'screen-home': 'inicio',
  'screen-agenda': 'agenda',
  'screen-lista-orcamentos': 'orcamentos',
  'screen-pagamentos': 'pagamentos'
};
/* telas de preencher: escondem a barra e mostram os botões de salvar fixos */
var TELAS_SEM_ABAS = ['screen-orcamento', 'screen-novo-pagamento', 'screen-novo-cliente',
  'screen-novo-material', 'screen-novo-agendamento', 'screen-editar-perfil',
  'screen-picker-material', 'screen-picker-cliente'];

function mostraAbas(screenId) {
  return TELAS_SEM_ABAS.indexOf(screenId) === -1;
}

/* Direção da transição de tela: aba = só fade; pilha cresceu = avança; senão volta */
function direcaoTransicao(pilhaAntes, pilhaDepois, trocaDeAba) {
  if (trocaDeAba) return 'aba';
  return pilhaDepois.length > pilhaAntes.length ? 'avanca' : 'volta';
}

var _transTimer = null, _listaTimer = null, _telasVistas = {};
function _semMovimento() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* Desfaz qualquer transição em curso: nunca sobra tela "saindo" nem tela inerte */
function limparTransicoes() {
  if (_transTimer) { clearTimeout(_transTimer); _transTimer = null; }
  document.querySelectorAll('.screen').forEach(function(s) {
    s.classList.remove('saindo', 'tela-sai-avanca', 'tela-sai-volta', 'tela-sai-aba',
      'tela-entra-avanca', 'tela-entra-volta', 'tela-entra-aba');
    s.removeAttribute('inert');
  });
}

function animarTroca(prev, el, dir) {
  prev.classList.add('saindo', 'tela-sai-' + dir);
  prev.setAttribute('inert', '');
  el.classList.add('tela-entra-' + dir);
  _transTimer = setTimeout(limparTransicoes, 350);
}

/* Cascata de itens só na primeira vez que a tela aparece (filtros não repetem) */
function animarListaSeNova(id, el) {
  if (_telasVistas[id]) return;
  _telasVistas[id] = true;
  var sb = el.querySelector('.scroll-body');
  if (!sb) return;
  if (_listaTimer) clearTimeout(_listaTimer);
  document.querySelectorAll('.entra-lista').forEach(function(x) { x.classList.remove('entra-lista'); });
  sb.classList.add('entra-lista');
  _listaTimer = setTimeout(function() { sb.classList.remove('entra-lista'); }, 700);
}

/* abrir "por cima" uma tela que já está mais embaixo na pilha (link de
   outra tela): tira a entrada antiga e empilha no topo */
function pilhaParaAbrir(pilha, id) {
  return pilha.filter(function(t) { return t !== id; }).concat([id]);
}

function pilhaAoTrocarAba(screenId) {
  return screenId === 'screen-home' ? ['screen-home'] : ['screen-home', screenId];
}

/* Aba acesa: a da própria tela, se ela for uma aba; senão a que está na
   base da pilha (o detalhe aberto a partir da Agenda acende a Agenda);
   senão Início (atalhos da home: clientes, materiais, PDFs...). */
function abaAtiva(screenId, pilha) {
  return TELAS_ABA[screenId] || TELAS_ABA[pilha[1]] || 'inicio';
}

function irParaAba(screenId) {
  fecharMenuMais();
  _navStack = pilhaAoTrocarAba(screenId);
  if (screenId === 'screen-agenda') { _agendaDia = hojeLocal(); _agendaModo = 'semana'; }
  goTo(screenId, true, 'aba');
}

function atualizarBarraAbas(screenId) {
  var phone = document.querySelector('.phone');
  if (phone) phone.classList.toggle('sem-abas', !mostraAbas(screenId));
  var aba = abaAtiva(screenId, _navStack);
  document.querySelectorAll('.tab-item').forEach(function(t) {
    var on = t.getAttribute('data-aba') === aba;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
}

function abrirMenuMais() {
  var s = document.getElementById('sheet-mais');
  if (!s) return;
  s.classList.add('show');
  var plus = document.querySelector('.tab-plus');
  if (plus) plus.setAttribute('aria-expanded', 'true');
  var primeiro = s.querySelector('.sheet-item');
  if (primeiro) primeiro.focus();
}

function fecharMenuMais() {
  var s = document.getElementById('sheet-mais');
  if (!s || !s.classList.contains('show')) return false;
  s.classList.remove('show');
  var plus = document.querySelector('.tab-plus');
  if (plus) plus.setAttribute('aria-expanded', 'false');
  return true;
}

/* itens do menu do +: fecha o menu e segue o mesmo caminho dos antigos FABs */
function menuMaisAgendar() { fecharMenuMais(); novoAgendamento(); }
function menuMaisOrcamento() { fecharMenuMais(); novoOrcamento(); }
function menuMaisPagamento() { fecharMenuMais(); goTo('screen-novo-pagamento'); }

function goTo(id, semEmpilhar, dirForcada) {
  var prev = document.querySelector('.screen.active');
  var pilhaAntes = _navStack.slice();
  if (prev) _prevScreen = prev.id;

  if (!semEmpilhar && prev && prev.id !== id) {
    if (id === 'screen-home') {
      _navStack = ['screen-home'];        /* home é a raiz — zera a pilha */
    } else {
      var jaNaPilha = _navStack.indexOf(id);
      /* voltou a uma tela que já estava na pilha (ex.: picker → orçamento):
         trunca em vez de empilhar de novo, senão o voltar fica em loop */
      if (jaNaPilha !== -1) _navStack.length = jaNaPilha + 1;
      else _navStack.push(id);
    }
  }

  limparTransicoes();
  document.querySelectorAll('.screen').forEach(function(s) { s.classList.remove('active'); });
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.add('active');
  if (prev && prev !== el && !_semMovimento()) {
    animarTroca(prev, el, dirForcada || direcaoTransicao(pilhaAntes, _navStack, false));
  }
  if (!_semMovimento()) animarListaSeNova(id, el);
  atualizarBarraAbas(id);
  var sb = el.querySelector('.scroll-body');
  if (sb) sb.scrollTop = 0;
  if (id === 'screen-home') { renderHome(); atualizarBadgeSino(); }
  if (id === 'screen-notificacoes') renderNotificacoes();
  if (id === 'screen-lista-orcamentos') renderListaOrcamentos();
  if (id === 'screen-perfil-eletricista') renderPerfilEletricista();
  if (id === 'screen-diagnostico') renderDiagnostico();
  if (id === 'screen-relatorio') { if (!semEmpilhar) relResetar(); renderRelatorio(); }
  if (id === 'screen-arquivos') renderArquivos();
  if (id === 'screen-orcamento') renderOrcamento();
  if (id === 'screen-picker-material') renderPickerMaterial();
  if (id === 'screen-picker-cliente') renderPickerCliente();
  if (id === 'screen-agenda') { renderCalendar(); renderAgenda(); }
  if (id === 'screen-materiais') renderMateriais();
  if (id === 'screen-clientes') { renderClientes(); ajustarBotaoContatos(); }
  if (id === 'screen-pagamentos') { renderPagamentos(); renderPaySummary(); }
  /* telas de detalhe: também são alcançadas pelo botão de voltar, e aí
     ninguém chamou o abrir*() que as preenche */
  if (id === 'screen-perfil-cliente' && _perfilClienteId) renderPerfilCliente();
  if (id === 'screen-orcamento-detalhe' && _orcDetalheId) renderOrcDetalhe();
}

/* Volta um nível da pilha. Retorna false quando já está na raiz (home) —
   quem chama decide o que fazer (o botão físico usa isso pra sair). */
function navBack() {
  /* modal aberto? o voltar fecha o modal, não navega */
  if (fecharModalAberto()) return true;
  if (_navStack.length <= 1) return false;
  _navStack.pop();
  goTo(_navStack[_navStack.length - 1], true, 'volta');
  return true;
}

/* mantido: telas antigas chamam history_back() no onclick */
function history_back() {
  if (!navBack()) goTo('screen-home');
}

/* Fecha o modal visível, se houver. true = fechou algo.
   Passa pelos cancel() para que os callbacks pendentes sejam limpos. */
function fecharModalAberto() {
  /* menu do + primeiro: ele abre por cima da tela, nunca por cima de outro modal */
  if (fecharMenuMais()) return true;
  var receber = document.getElementById('receber-modal');
  if (receber && receber.classList.contains('show')) { receberCancel(); return true; }
  var arqNome = document.getElementById('arq-nome-modal');
  if (arqNome && arqNome.classList.contains('show')) { arqNomeCancel(); return true; }
  var texto = document.getElementById('texto-modal');
  if (texto && texto.classList.contains('show')) { textoCancel(); return true; }
  var venc = document.getElementById('venc-modal');
  if (venc && venc.classList.contains('show')) { vencCancel(); return true; }
  var conf = document.getElementById('confirm-modal');
  if (conf && conf.classList.contains('show')) { confirmCancel(); return true; }
  /* Por último de propósito: o aviso de atualização pode ter um confirm
     por cima (o "abrir no navegador?" de quando o download falha), e o
     voltar tem que fechar o de cima primeiro.
     A atualização obrigatória é a única tela do app sem saída — devolve
     true sem fechar nada, para o voltar não navegar nem sair do app. */
  var upd = document.getElementById('update-modal');
  if (upd && upd.classList.contains('show')) {
    if (_update && _update.obrigatoria) return true;
    updateDepois();
    return true;
  }
  return false;
}

/* ── BOTÃO FÍSICO DE VOLTAR (Android) ──
   Sem isso o WebView trata o voltar como "sair do app" e mata a
   activity na primeira tela secundária. */
var _saidaArmada = false;

function registrarBotaoVoltar() {
  var App = pluginApp();
  if (App && App.addListener) {
    App.addListener('backButton', function() {
      if (navBack()) { _saidaArmada = false; return; }
      /* já na home: exige dois toques em 2s pra sair */
      if (_saidaArmada) { App.exitApp(); return; }
      _saidaArmada = true;
      showToast('Toque em voltar de novo para sair.');
      setTimeout(function() { _saidaArmada = false; }, 2000);
    });
  }

  /* PWA no navegador: o gesto/botão de voltar dispara popstate.
     Mantemos sempre uma entrada extra no histórico pra consumir. */
  try {
    history.pushState({ eb: true }, '');
    window.addEventListener('popstate', function() {
      var tratou = navBack();
      if (tratou || _navStack.length > 1) history.pushState({ eb: true }, '');
    });
  } catch (e) { /* history indisponível */ }
}

function toggleSwitch(el) {
  el.classList.toggle('on');
  var key = el.getAttribute('data-key');
  var ligado = el.classList.contains('on');
  if (key && _dbOk) {
    dbPut('preferencias', { key: 'toggle-' + key, value: ligado })
      .catch(function(e) { console.error('toggle', e); });
  }
  if (key === 'notif-resumo' || key === 'notif-atraso') setTimeout(reagendarTodasNotificacoes, 300);
  /* ligou toggle de notificação → pede permissão do navegador (F6) */
  if (ligado && key && key.indexOf('notif-') === 0
      && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(function(perm) {
      if (perm === 'granted') showToast('Notificações ativadas!');
    }).catch(function() {});
  }
}

function aplicarToggles() {
  if (!_dbOk) return;
  document.querySelectorAll('.toggle[data-key]').forEach(function(el) {
    dbGet('preferencias', 'toggle-' + el.getAttribute('data-key')).then(function(pref) {
      if (pref) el.classList.toggle('on', !!pref.value);
    }).catch(function() {});
  });
}

/* ================================================================
   RELÓGIO DO APARELHO (SPEC §8.2 regra 2)
   ================================================================ */

function mostrarAvisoRelogio() {
  var b = document.getElementById('clock-banner');
  if (b) b.classList.add('show');
}
function fecharAvisoRelogio() {
  var b = document.getElementById('clock-banner');
  if (b) b.classList.remove('show');
}

function verificarRelogio() {
  var agora = Date.now();

  /* offline: relógio andou pra trás? */
  if (_dbOk) {
    dbGet('preferencias', 'ultimoTimestampVisto').then(function(pref) {
      var maior = pref ? pref.value : 0;
      if (maior && agora < maior - 60000) mostrarAvisoRelogio();
      return dbPut('preferencias', { key: 'ultimoTimestampVisto', value: Math.max(agora, maior) });
    }).catch(function(e) { console.error('relogio', e); });
  }

  /* online: compara com header Date do servidor */
  try {
    fetch(window.location.href, { method: 'HEAD', cache: 'no-store' }).then(function(r) {
      var hdr = r.headers.get('Date');
      if (!hdr) return;
      var server = new Date(hdr).getTime();
      if (!isNaN(server) && Math.abs(server - Date.now()) > 5 * 60000) mostrarAvisoRelogio();
    }).catch(function() { /* offline — sem fonte confiável */ });
  } catch (e) { /* fetch indisponível */ }
}

/* ================================================================
   BACKUP / RESTAURAÇÃO

   Rede de segurança para troca de aparelho e para o caso de o Android
   exigir desinstalar o app (o que apaga o IndexedDB junto). Um único
   arquivo .json com todos os stores.
   ================================================================ */

var BACKUP_STORES = ['clientes', 'materiais', 'orcamentos', 'agendamentos', 'pagamentos'];
var BACKUP_VERSAO = 1;

function exportarBackup() {
  var dados = {
    app: 'electricbudget',
    versao: BACKUP_VERSAO,
    exportadoEm: new Date().toISOString(),
    clientes: clientes,
    materiais: materiais,
    orcamentos: orcamentos,
    agendamentos: agendamentos,
    pagamentos: pagamentos,
    preferencias: { perfil: perfilEletricista, categorias: categorias, servicos: servicosTabela }
  };

  var total = BACKUP_STORES.reduce(function(s, k) { return s + (dados[k] || []).length; }, 0);
  if (total === 0) { showToast('Nada para exportar ainda.'); return; }

  try {
    var blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'electric-budget-backup-' + hojeLocal() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
    showToast(total + ' registros exportados.');
  } catch (e) {
    console.error('exportarBackup', e);
    showToast('Não foi possível gerar o arquivo de backup.');
  }
}

function importarBackup(input) {
  var arq = input.files && input.files[0];
  input.value = '';                       /* permite reimportar o mesmo arquivo */
  if (!arq) return;

  var reader = new FileReader();
  reader.onerror = function() { showToast('Não foi possível ler o arquivo.'); };
  reader.onload = function() {
    var dados;
    try { dados = JSON.parse(reader.result); }
    catch (e) { showToast('Arquivo inválido — não é um backup do Electric Budget.'); return; }

    if (!dados || dados.app !== 'electricbudget') {
      showToast('Arquivo inválido — não é um backup do Electric Budget.');
      return;
    }

    var total = BACKUP_STORES.reduce(function(s, k) {
      return s + (Array.isArray(dados[k]) ? dados[k].length : 0);
    }, 0);
    if (total === 0) { showToast('O backup está vazio.'); return; }

    var quando = dados.exportadoEm ? dados.exportadoEm.slice(0, 10).split('-').reverse().join('/') : 'data desconhecida';
    showConfirm(
      'Restaurar ' + total + ' registros do backup de ' + quando + '? '
      + 'Registros com o mesmo id serão sobrescritos. Esta ação não pode ser desfeita.',
      function() { aplicarBackup(dados); }
    );
  };
  reader.readAsText(arq);
}

/* Merge por id (put), não wipe: um backup antigo não apaga o que foi
   criado depois dele. Tudo numa transação só — ou entra inteiro, ou nada. */
function aplicarBackup(dados) {
  if (!_dbOk) { showToast('Armazenamento indisponível — não é possível restaurar.'); return; }

  var itens = [];
  BACKUP_STORES.forEach(function(store) {
    (Array.isArray(dados[store]) ? dados[store] : []).forEach(function(obj) {
      if (obj && obj.id) itens.push({ store: store, obj: obj });
    });
  });
  var prefs = dados.preferencias || {};
  if (prefs.perfil) itens.push({ store: 'preferencias', obj: { key: 'perfil', value: prefs.perfil } });
  if (Array.isArray(prefs.categorias) && prefs.categorias.length) {
    itens.push({ store: 'preferencias', obj: { key: 'categorias', value: prefs.categorias } });
  }
  if (Array.isArray(prefs.servicos) && prefs.servicos.length) {
    itens.push({ store: 'preferencias', obj: { key: 'servicos', value: prefs.servicos } });
  }

  dbPutMany(itens).then(function() {
    /* re-hidrata da fonte de verdade em vez de remendar a memória */
    return loadAll().then(sincronizarVinculoAgendamentos).then(carregarPerfilEletricista).then(carregarCategorias).then(carregarServicosTabela)
    .then(carregarPrefsNotif);
  }).then(function() {
    refreshPickerBotoes();
    renderHome();
    renderPerfilEletricista();
    showToast('Backup restaurado!');
  }).catch(function(e) {
    console.error('aplicarBackup', e);
    showToast('Falha ao restaurar o backup. Nada foi alterado.');
  });
}

/* ================================================================
   INICIALIZAÇÃO
   Re-hidrata todos os stores antes do primeiro render (SPEC §4.2)
   ================================================================ */

openDB().then(function() {
  _dbOk = true;
  return seedIfEmpty().then(limparDadosExemploUmaVez).then(loadAll)
    .then(carregarPerfilEletricista).then(carregarCategorias).then(carregarServicosTabela)
    .then(carregarPrefsNotif);
}).catch(function(e) {
  console.error('IndexedDB indisponível:', e);
  _dbOk = false;
  seedMemory();
  renderChipsCategorias();
  pintarPrefsNotif();
  setTimeout(function() {
    showToast('Armazenamento indisponível — os dados não serão salvos neste navegador.');
  }, 500);
}).then(function() {
  marcarModoNativo();
  refreshPickerBotoes();
  renderHome();
  atualizarBadgeSino();
  reagendarTodasNotificacoes();
  sincronizarVinculoAgendamentos();
  migrarAConfirmarUmaVez();
  aplicarToggles();
  verificarRelogio();
  dispararNotificacoesLocais();
  registrarBotaoVoltar();
  organizarPdfsEmPastas();
  /* listener antes da checagem: o toque no aviso pode ter sido o que abriu o app */
  prepararNotifUpdate();
  _ultimaChecagemUpdate = Date.now();
  checarAtualizacao();
  checarAtualizacaoAoVoltar();
  _bootPronto = true;
  aoVoltarAppAvisos();
  if (_acaoPendente) { var ev0 = _acaoPendente; _acaoPendente = null; tratarAcaoNotif(ev0); }
  diag('boot: app pronto · nativo=' + capNativo() + ' · IndexedDB=' + (_dbOk ? 'ok' : 'INDISPONÍVEL')
     + ' · plugins=[' + diagPlugins() + ']');
  sincronizarContatos();
  sincronizarContatosAoVoltar();
  prepararCamposVisiveis();
});

/* ── TELAS DE PREENCHER: campo e erro sempre à vista ──
   Os botões fixos (.acoes-fixas) ficam no fluxo, embaixo do .scroll-body;
   quando o teclado abre a tela encolhe e o campo focado pode ficar atrás
   deles. Depois que o teclado termina de abrir, rola o campo pra dentro
   da área visível. A mensagem de erro (.erro-msg), que fica no fim do
   formulário, também rola pra vista quando aparece. */
function prepararCamposVisiveis() {
  var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var rolar = function(el) { el.scrollIntoView({ block: 'nearest', behavior: (mq && mq.matches) ? 'auto' : 'smooth' }); };
  document.addEventListener('focusin', function(e) {
    var t = e.target;
    if (!t || !t.matches || !t.matches('input, textarea, select')) return;
    if (!t.closest('.scroll-body, .confirm-box')) return;
    setTimeout(function() {
      if (document.activeElement === t) rolar(t);
    }, 320);
  });
  if (!('MutationObserver' in window)) return;
  var obs = new MutationObserver(function(muts) {
    muts.forEach(function(m) {
      var el = m.target;
      if (el.style.display !== 'none' && el.textContent) rolar(el);
    });
  });
  document.querySelectorAll('.erro-msg').forEach(function(el) {
    obs.observe(el, { attributes: true, attributeFilter: ['style'] });
  });
}

/* ── SERVICE WORKER (F4 — offline/instalável) ── */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js')
    .catch(function(e) { console.error('service worker:', e); });
}

/* ================================================================
   SELETORES DE DATA E HORA
   Os campos type="date"/"time" continuam no HTML (o resto do app lê e
   grava .value neles, no formato de sempre: AAAA-MM-DD e HH:MM), mas
   ficam escondidos atrás de um botão com a cara do app. Tocar abre o
   calendário (mesmo desenho do mês da agenda) ou o relógio de ponteiro.
   Escolher grava no campo e dispara change/input, então os onchange que
   já existiam seguem funcionando.
   ================================================================ */

var _selCampo = null;      /* input original sendo editado */
var _selMes = null;        /* { ano, mes } exibido no calendário */
var _selRel = null;        /* { h, m, modo: 'h'|'m' } do relógio */

function rotuloSeletor(inp) {
  var v = inp.value;
  if (inp.type === 'time') return /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : '--:--';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Escolher data';
  var p = v.split('-');
  var dia = new Date(+p[0], +p[1] - 1, +p[2]);
  var sem = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dia.getDay()];
  return sem + ', ' + p[2] + '/' + p[1] + '/' + p[0];
}

function pintarSeletor(inp) {
  var b = inp._selBtn;
  if (!b) return;
  b.textContent = rotuloSeletor(inp);
  b.classList.toggle('vazio', !inp.value);
}

/* .value continua sendo o do input; o setter só repinta o botão */
function instalarSeletores(raiz) {
  var desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  (raiz || document).querySelectorAll('input[type="date"], input[type="time"]').forEach(function(inp) {
    if (inp._selBtn) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = inp.className + ' sel-campo' + (inp.type === 'time' ? ' sel-hora' : ' sel-data');
    b.setAttribute('aria-label', inp.getAttribute('aria-label') || (inp.type === 'time' ? 'Escolher horário' : 'Escolher data'));
    b.onclick = function() { abrirSeletor(inp); };
    inp._selBtn = b;
    inp.style.display = 'none';
    inp.parentNode.insertBefore(b, inp.nextSibling);
    Object.defineProperty(inp, 'value', {
      configurable: true,
      get: function() { return desc.get.call(inp); },
      set: function(v) { desc.set.call(inp, v); pintarSeletor(inp); }
    });
    pintarSeletor(inp);
  });
}

function overlaySeletor() {
  var ov = document.getElementById('sel-overlay');
  if (ov) return ov;
  ov = document.createElement('div');
  ov.id = 'sel-overlay';
  ov.className = 'sheet-overlay';
  ov.onclick = function(e) { if (e.target === ov) fecharSeletor(); };
  ov.innerHTML = '<div class="sheet-box sel-box" role="dialog" aria-modal="true"></div>';
  var ancora = document.getElementById('sheet-mais');
  (ancora ? ancora.parentNode : document.body).appendChild(ov);
  return ov;
}

function abrirSeletor(inp) {
  _selCampo = inp;
  var ov = overlaySeletor();
  if (inp.type === 'time') {
    var t = /^\d{2}:\d{2}/.test(inp.value) ? inp.value.split(':') : ['08', '00'];
    _selRel = { h: +t[0], m: +t[1], modo: 'h' };
    renderRelogio();
  } else {
    var base = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : hojeLocal();
    var p = base.split('-');
    _selMes = { ano: +p[0], mes: +p[1] - 1 };
    renderSelCalendario();
  }
  ov.classList.add('show');
}

function fecharSeletor() {
  var ov = document.getElementById('sel-overlay');
  if (ov) ov.classList.remove('show');
  _selCampo = null;
}

function aplicarSeletor(valor) {
  var inp = _selCampo;
  fecharSeletor();
  if (!inp) return;
  inp.value = valor;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}

/* ── calendário ── */
function renderSelCalendario() {
  var box = document.querySelector('#sel-overlay .sel-box');
  var ano = _selMes.ano, mes = _selMes.mes;
  var z = function(x) { return String(x).padStart(2, '0'); };
  var hoje = hojeLocal(), sel = _selCampo ? _selCampo.value : '', min = _selCampo ? _selCampo.min : '';
  var vazios = (new Date(ano, mes, 1).getDay() + 6) % 7;
  var dias = new Date(ano, mes + 1, 0).getDate();
  var html = '<div class="sel-topo"><span class="sel-titulo">' + (sel ? esc(rotuloSeletor(_selCampo)) : 'Escolha o dia') + '</span></div>'
    + '<div class="cal-nav-row">'
    + '<button type="button" class="cal-nav-btn" onclick="selMesPasso(-1)" aria-label="Mês anterior">&#8249;</button>'
    + '<span class="cal-month-label">' + _meses[mes] + ' ' + ano + '</span>'
    + '<button type="button" class="cal-nav-btn" onclick="selMesPasso(1)" aria-label="Próximo mês">&#8250;</button>'
    + '</div><div class="cal-header-row">';
  ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].forEach(function(d) { html += '<div class="cal-day-header">' + d + '</div>'; });
  html += '</div><div class="cal-grid sel-grid">';
  for (var i = 0; i < vazios; i++) html += '<div class="cal-day empty"></div>';
  for (var d = 1; d <= dias; d++) {
    var iso = ano + '-' + z(mes + 1) + '-' + z(d);
    if (min && iso < min) { html += '<div class="cal-day empty sel-fora" aria-hidden="true">' + d + '</div>'; continue; }
    html += '<button type="button" class="cal-day' + (iso === hoje ? ' today' : '') + (iso === sel ? ' sel' : '') + '"'
      + ' onclick="aplicarSeletor(\'' + iso + '\')" aria-label="' + d + ' de ' + _meses[mes].toLowerCase() + '">' + d + '</button>';
  }
  html += '</div><div class="sel-acoes">'
    + '<button type="button" class="btn-sec" onclick="fecharSeletor()">CANCELAR</button>'
    + '<button type="button" class="btn-sec" onclick="aplicarSeletor(\'' + hoje + '\')">HOJE</button>'
    + '</div>';
  box.innerHTML = html;
  ligarSwipeSelCal(box);
}

function selMesPasso(n) {
  var d = new Date(_selMes.ano, _selMes.mes + n, 1);
  _selMes = { ano: d.getFullYear(), mes: d.getMonth() };
  renderSelCalendario();
}

function ligarSwipeSelCal(box) {
  if (box._swipe) return;
  box._swipe = true;
  var x0 = null, y0 = null;
  box.addEventListener('touchstart', function(e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  box.addEventListener('touchend', function(e) {
    if (x0 === null || !_selMes || (_selCampo && _selCampo.type === 'time')) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) selMesPasso(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ── relógio de ponteiro ──
   Horas: 1–12 no anel de fora, 13–24 (00) no de dentro. Minutos: marcas de
   5 em 5, mas arrastar para em qualquer minuto. Tocar na hora/minuto do
   topo troca o mostrador. */
var REL_R = 120, REL_FORA = 96, REL_DENTRO = 64;

function _relPos(ang, raio) {
  var a = (ang - 90) * Math.PI / 180;
  return { x: REL_R + raio * Math.cos(a), y: REL_R + raio * Math.sin(a) };
}

function renderRelogio() {
  var box = document.querySelector('#sel-overlay .sel-box');
  var r = _selRel, z = function(x) { return String(x).padStart(2, '0'); };
  var nums = '', ang, raio;
  if (r.modo === 'h') {
    for (var h = 1; h <= 24; h++) {
      var dentro = h > 12, val = h === 24 ? 0 : h;
      var p = _relPos((h % 12) * 30, dentro ? REL_DENTRO : REL_FORA);
      nums += '<span class="rel-num' + (dentro ? ' dentro' : '') + (val === r.h ? ' on' : '') + '" style="left:' + p.x + 'px;top:' + p.y + 'px">' + (h === 24 ? '00' : h) + '</span>';
    }
    ang = (r.h % 12) * 30;
    raio = (r.h === 0 || r.h > 12) ? REL_DENTRO : REL_FORA;
  } else {
    for (var m = 0; m < 60; m += 5) {
      var q = _relPos(m * 6, REL_FORA);
      nums += '<span class="rel-num' + (m === r.m ? ' on' : '') + '" style="left:' + q.x + 'px;top:' + q.y + 'px">' + z(m) + '</span>';
    }
    ang = r.m * 6;
    raio = REL_FORA;
  }
  var ponta = _relPos(ang, raio);
  box.innerHTML = '<div class="sel-topo rel-topo">'
    + '<button type="button" class="rel-dig' + (r.modo === 'h' ? ' on' : '') + '" onclick="relModo(\'h\')" aria-label="Escolher a hora">' + z(r.h) + '</button>'
    + '<span class="rel-sep">:</span>'
    + '<button type="button" class="rel-dig' + (r.modo === 'm' ? ' on' : '') + '" onclick="relModo(\'m\')" aria-label="Escolher os minutos">' + z(r.m) + '</button>'
    + '</div>'
    + '<div class="rel-face" id="rel-face" style="width:' + (REL_R * 2) + 'px;height:' + (REL_R * 2) + 'px">'
    + '<svg class="rel-ponteiro" viewBox="0 0 ' + (REL_R * 2) + ' ' + (REL_R * 2) + '" aria-hidden="true">'
    + '<line x1="' + REL_R + '" y1="' + REL_R + '" x2="' + ponta.x + '" y2="' + ponta.y + '"/>'
    + '<circle cx="' + REL_R + '" cy="' + REL_R + '" r="4"/><circle class="rel-ponta" cx="' + ponta.x + '" cy="' + ponta.y + '" r="18"/></svg>'
    + nums + '</div>'
    + '<div class="sel-acoes">'
    + '<button type="button" class="btn-sec" onclick="fecharSeletor()">CANCELAR</button>'
    + '<button type="button" class="btn-acao" onclick="aplicarRelogio()">OK</button>'
    + '</div>';
  ligarArrasteRelogio(document.getElementById('rel-face'));
}

function relModo(m) { _selRel.modo = m; renderRelogio(); }

function aplicarRelogio() {
  var z = function(x) { return String(x).padStart(2, '0'); };
  aplicarSeletor(z(_selRel.h) + ':' + z(_selRel.m));
}

/* ponto tocado → hora/minuto. Puro (testável): dx, dy a partir do centro. */
function valorRelogio(dx, dy, modo, passoLivre) {
  var ang = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
  if (modo === 'm') {
    var m = Math.round(ang / 6) % 60;
    return passoLivre ? m : (Math.round(m / 5) * 5) % 60;
  }
  var h = Math.round(ang / 30) % 12;
  var dentro = Math.sqrt(dx * dx + dy * dy) < (REL_FORA + REL_DENTRO) / 2;
  if (dentro) return h === 0 ? 0 : h + 12;
  return h === 0 ? 12 : h;
}

function ligarArrasteRelogio(face) {
  if (!face) return;
  var arrastando = false, moveu = false;
  function ler(e) {
    var rc = face.getBoundingClientRect();
    var escala = rc.width / (REL_R * 2);
    var dx = (e.clientX - rc.left) / escala - REL_R, dy = (e.clientY - rc.top) / escala - REL_R;
    var v = valorRelogio(dx, dy, _selRel.modo, moveu);
    if (_selRel.modo === 'h') { if (v !== _selRel.h) { _selRel.h = v; renderRelogioSoPonteiro(); } }
    else if (v !== _selRel.m) { _selRel.m = v; renderRelogioSoPonteiro(); }
  }
  face.addEventListener('pointerdown', function(e) {
    arrastando = true; moveu = false;
    face.setPointerCapture && face.setPointerCapture(e.pointerId);
    ler(e);
  });
  face.addEventListener('pointermove', function(e) { if (arrastando) { moveu = true; ler(e); } });
  face.addEventListener('pointerup', function() {
    if (!arrastando) return;
    arrastando = false;
    /* escolheu a hora → vai sozinho para os minutos */
    if (_selRel.modo === 'h') relModo('m'); else renderRelogio();
  });
  face.addEventListener('pointercancel', function() { arrastando = false; });
}

/* durante o arrasto só o ponteiro e o topo mudam: refazer o mostrador
   inteiro perderia o pointer capture */
function renderRelogioSoPonteiro() {
  var r = _selRel, z = function(x) { return String(x).padStart(2, '0'); };
  var face = document.getElementById('rel-face');
  if (!face) return;
  var ang = r.modo === 'h' ? (r.h % 12) * 30 : r.m * 6;
  var raio = r.modo === 'h' && (r.h === 0 || r.h > 12) ? REL_DENTRO : REL_FORA;
  var p = _relPos(ang, raio);
  var ln = face.querySelector('line'), pt = face.querySelector('.rel-ponta');
  ln.setAttribute('x2', p.x); ln.setAttribute('y2', p.y);
  pt.setAttribute('cx', p.x); pt.setAttribute('cy', p.y);
  var digs = document.querySelectorAll('#sel-overlay .rel-dig');
  digs[0].textContent = z(r.h); digs[1].textContent = z(r.m);
  var alvo = r.modo === 'h' ? r.h : r.m;
  face.querySelectorAll('.rel-num').forEach(function(n) {
    var t = parseInt(n.textContent, 10);
    n.classList.toggle('on', t === alvo);
  });
}

instalarSeletores();
