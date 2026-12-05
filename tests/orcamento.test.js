const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { carregar } = require('./helpers');

/* PDF_COR é uma var (não função): copia a linha dela do app.js */
const LINHA_PDF_COR = fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'app.js'), 'utf8')
  .match(/^var PDF_COR = {.*};$/m)[0];

const BASE = ['round2', 'fmtQty', 'subtotalOrcamento', 'descontoOrcamento', 'descontoLabel', 'totalOrcamento',
  'qtyMob', 'adicionalMob', 'totalItemMob', 'totalMaoDeObra', 'totaisOrcamento', 'abatimentoDesconto', 'totalItemMat', 'descontoAtivo'];

/* 3 itens de R$ 0,15 x 0,25 = 0,0375 cada -> 0,04 por item -> subtotal 0,12 */
const orcCentavos = {
  materiais: [1, 2, 3].map((i) => ({ materialId: 'm' + i, nome: 'Item ' + i, unit: 'un', preco: 0.15, qty: 0.25 })),
  maoDeObra: [], desconto: null
};

/* 3 m de cabo a R$ 12,50 = 37,50; 3 tomadas a R$ 30 + R$ 15 de adicional = 105,00 */
const orcMisto = {
  materiais: [{ materialId: 'cabo', nome: 'Cabo', unit: 'metro', preco: 12.5, qty: 3 }],
  maoDeObra: [{ nome: 'Tomada', valor: 30, qty: 3, adicional: 15 }],
  desconto: null
};

/* objetos do contexto vm têm outro Object.prototype; copia antes do deepStrictEqual */
const simples = (obj) => Object.assign({}, obj);

test('totaisOrcamento: linhas, subtotal e cada modo de desconto', () => {
  const ctx = carregar(BASE);
  const com = (desconto) => simples(ctx.totaisOrcamento(Object.assign({}, orcMisto, { desconto })));
  assert.deepStrictEqual(com(null), { materiais: 37.5, maoDeObra: 105, subtotal: 142.5, desconto: 0, total: 142.5 });
  assert.strictEqual(com({ tipo: 'valor', valor: 50 }).total, 92.5);
  assert.strictEqual(com({ tipo: 'percent', valor: 10 }).desconto, 14.25);
  assert.strictEqual(com({ tipo: 'percent', valor: 10 }).total, 128.25);
  assert.strictEqual(com({ tipo: 'final', valor: 100 }).desconto, 42.5);
  assert.strictEqual(com({ tipo: 'final', valor: 200 }).desconto, 0);      // nunca acréscimo
  assert.strictEqual(com({ tipo: 'valor', valor: 1000 }).desconto, 142.5); // travado no subtotal
  assert.strictEqual(com({ tipo: 'valor', valor: 1000 }).total, 0);
});

test('totaisOrcamento: centavos exatos e orçamento sem itens', () => {
  const ctx = carregar(BASE);
  assert.strictEqual(ctx.totaisOrcamento(orcCentavos).materiais, 0.12);
  assert.deepStrictEqual(simples(ctx.totaisOrcamento({})), { materiais: 0, maoDeObra: 0, subtotal: 0, desconto: 0, total: 0 });
});

test('totalItemMat: linha de material em centavos e totaisOrcamento soma por ela', () => {
  const ctx = carregar(BASE);
  assert.strictEqual(ctx.totalItemMat({ preco: 0.15, qty: 0.25 }), 0.04);
  assert.strictEqual(ctx.totalItemMat({ preco: 12.5, qty: 3 }), 37.5);
  ctx.totalItemMat = () => 1;
  assert.strictEqual(ctx.totaisOrcamento(orcMisto).materiais, 1);
});

test('descontoOrcamento sem desconto não percorre os itens', () => {
  const ctx = carregar(BASE);
  assert.strictEqual(ctx.descontoOrcamento({ materiais: [null], maoDeObra: [], desconto: null }), 0);
  assert.strictEqual(ctx.descontoOrcamento({ materiais: [null], desconto: { tipo: 'nenhum', valor: 0 } }), 0);
});

test('descontoLabel calcula os totais uma vez só e aceita os totais prontos', () => {
  const ctx = carregar(BASE);
  const o = Object.assign({}, orcMisto, { desconto: { tipo: 'valor', valor: 50 } });
  const esperado = ctx.descontoLabel(o);
  const real = ctx.totaisOrcamento;
  let chamadas = 0;
  ctx.totaisOrcamento = (x) => { chamadas++; return real(x); };
  assert.strictEqual(ctx.descontoLabel(o), esperado);
  assert.strictEqual(chamadas, 1);
  chamadas = 0;
  assert.strictEqual(ctx.descontoLabel(o, real(o)), esperado);
  assert.strictEqual(chamadas, 0);
  assert.strictEqual(esperado, 'DESCONTO (35,1%)');
});

test('funções antigas devolvem o mesmo que totaisOrcamento', () => {
  const ctx = carregar(BASE);
  const o = Object.assign({}, orcMisto, { desconto: { tipo: 'percent', valor: 10 } });
  const t = ctx.totaisOrcamento(o);
  assert.strictEqual(ctx.subtotalOrcamento(o), t.subtotal);
  assert.strictEqual(ctx.descontoOrcamento(o), t.desconto);
  assert.strictEqual(ctx.totalOrcamento(o), t.total);
});

function ctxPdf(entregas, textos) {
  const doc = new Proxy({}, {
    get: (_, k) => k === 'splitTextToSize' ? (t) => [t]
      : k === 'text' ? (t) => { textos.push(Array.isArray(t) ? t.join(' ') : String(t)); }
      : () => {}
  });
  const ctx = carregar(BASE.concat(['gerarPdfOrcamento', 'moedaPdf', 'revisaoOrcamento', 'cabecalhoPdf', 'linhasCabecalhoPdf', 'nomeEletricistaPdf', 'rodapePdf', 'secaoPdf', 'cartaoPdf', 'fmtBR', 'nomePdfPadrao', 'camelArquivo']), {
    window: { jspdf: { jsPDF: function() { return doc; } } },
    clienteById: () => ({ nome: 'Joao', telefone: '' }),
    perfilEletricista: { nome: 'Eletricista' },
    _orcStatusBadge: {}, orcStatusVisual: () => 'x',
    hojeLocal: () => '2026-10-22',
    showToast: () => {},
    entregarPdf: (d, nome, rotulo, meta) => entregas.push(meta)
  });
  vm.runInContext(LINHA_PDF_COR, ctx);
  return ctx;
}

test('mão de obra com quantidade: valor é unitário; item antigo sem qty vale 1', () => {
  const ctx = carregar(BASE);
  const o = { materiais: [], desconto: null, maoDeObra: [
    { nome: 'Tijolos (muro)', valor: 1.35, qty: 40 },
    { nome: 'Instalação de quadro', valor: 250 }
  ] };
  assert.strictEqual(ctx.totalMaoDeObra(o.maoDeObra), 304);
  assert.strictEqual(ctx.totalOrcamento(o), 304);
});

test('serviço tabelado com adicional: 3 × R$ 30 + R$ 15 de complexidade = R$ 105', () => {
  const ctx = carregar(BASE);
  const o = { materiais: [], desconto: null,
    maoDeObra: [{ nome: 'Troca de tomada', valor: 30, qty: 3, adicional: 15 }] };
  assert.strictEqual(ctx.totalOrcamento(o), 105);
});

test('PDF: adicional aparece explicado abaixo da linha', () => {
  const textos = [];
  const ctx = ctxPdf([], textos);
  ctx.gerarPdfOrcamento({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [], materiais: [],
    desconto: null, maoDeObra: [{ nome: 'Troca de tomada', valor: 30, qty: 3, adicional: 15 }] });
  const i = textos.indexOf('Troca de tomada');
  assert.strictEqual(textos[i + 3], 'R$ 105,00');
  assert.match(textos[i + 4], /adicional de R\$ 15,00/);
});

test('PDF: mão de obra com quantidade mostra QTD, unitário e total da linha', () => {
  const textos = [];
  const ctx = ctxPdf([], textos);
  ctx.gerarPdfOrcamento({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [], materiais: [],
    desconto: null, maoDeObra: [{ nome: 'Saco de cimento', valor: 38.9, qty: 3 }] });
  const i = textos.indexOf('Saco de cimento');
  assert.deepStrictEqual(textos.slice(i, i + 4), ['Saco de cimento', '3', 'R$ 38,90', 'R$ 116,70']);
});

test('PDF: TOTAL bate com totalOrcamento (arredonda por item)', () => {
  const textos = [];
  const ctx = ctxPdf([], textos);
  const o = Object.assign({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [] }, orcCentavos);
  ctx.gerarPdfOrcamento(o);
  assert.strictEqual(ctx.totalOrcamento(o), 0.12);
  const i = textos.lastIndexOf('TOTAL');
  assert.strictEqual(textos[i + 1], 'R$ 0,12');
});

test('PDF: cada linha da caixa de totais é igual a totaisOrcamento', () => {
  [null, { tipo: 'valor', valor: 50 }, { tipo: 'percent', valor: 10 }, { tipo: 'final', valor: 100 }].forEach((desconto) => {
    const textos = [];
    const ctx = ctxPdf([], textos);
    const o = Object.assign({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [] }, orcMisto, { desconto });
    ctx.gerarPdfOrcamento(o);
    const t = ctx.totaisOrcamento(o);
    const depois = (rotulo) => textos[textos.lastIndexOf(rotulo) + 1];
    assert.strictEqual(depois('MATERIAIS'), ctx.moedaPdf(t.materiais));
    assert.strictEqual(depois('MÃO DE OBRA'), ctx.moedaPdf(t.maoDeObra));
    assert.strictEqual(depois('TOTAL'), ctx.moedaPdf(t.total));
    if (t.desconto > 0) {
      assert.strictEqual(depois('SUBTOTAL'), ctx.moedaPdf(t.subtotal));
      assert.ok(textos.includes('- ' + ctx.moedaPdf(t.desconto)));
    }
  });
});

test('PDF não recalcula: usa totaisOrcamento', () => {
  const textos = [];
  const entregas = [];
  const ctx = ctxPdf(entregas, textos);
  ctx.totaisOrcamento = () => ({ materiais: 1, maoDeObra: 2, subtotal: 3, desconto: 0, total: 7 });
  ctx.gerarPdfOrcamento(Object.assign({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [] }, orcMisto));
  assert.strictEqual(textos[textos.lastIndexOf('TOTAL') + 1], 'R$ 7,00');
  assert.match(entregas[0].titulo, /7,00/);
});

test('PDF: titulo do arquivo usa o total COM desconto', () => {
  const entregas = [];
  const ctx = ctxPdf(entregas, []);
  const o = {
    data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [],
    materiais: [], maoDeObra: [{ nome: 'Servico', valor: 1000 }],
    desconto: { tipo: 'valor', valor: 100 }
  };
  ctx.gerarPdfOrcamento(o);
  assert.match(entregas[0].titulo, /900,00/);
  assert.doesNotMatch(entregas[0].titulo, /1\.000,00/);
});

/* ── saveOrcamento: falha de gravação não pode deixar estado pela metade ── */
function ctxSalvar(dbFalha) {
  const el = { style: {}, textContent: '', value: '' };
  const ctx = carregar(BASE.concat(['saveOrcamento', 'resumoOrcamento', 'revisaoOrcamento', 'orcamentoById',
    'pagamentoDoOrcamento', 'recebimentosDe', 'totalRecebido', 'saldoPagamento', 'sincronizarStatusPagamento']), {
    document: { getElementById: () => el },
    pickerClienteId: () => 'c1',
    lerDescontoUI: () => null,
    fotosOrc: () => [],
    novoId: () => 'novo-id',
    hojeLocal: () => '2026-10-22',
    fmtBR: String,
    ERRO_SALVAR: 'erro',
    showToast: () => {},
    persistPut: () => {},
    fecharFormMob: () => {}, setPickerCliente: () => {}, aplicarDescontoUI: () => {}, goTo: () => {},
    gerarPdfOrcamento: () => true,
    _dbOk: true,
    dbPutMany: () => dbFalha ? Promise.reject(new Error('quota')) : Promise.resolve(),
    console: { error: () => {} }
  });
  return ctx;
}

test('salvar orçamento aprovado com falha no banco: memória e edição intactas', async () => {
  const ctx = ctxSalvar(true);
  const orig = { id: 'o1', clienteId: 'c1', data: '2026-10-01', status: 'aprovado', rev: 0, total: 100,
    materiais: [], maoDeObra: [{ nome: 'S', valor: 100 }], desconto: null, fotos: [] };
  const pag = { id: 'p1', orcamentoId: 'o1', valor: 100, status: 'pendente', recebimentos: [] };
  ctx.orcamentos = [orig]; ctx.pagamentos = [pag];
  ctx._orcEditId = 'o1';
  ctx.orcamentoAtual = { materiais: [], maoDeObra: [{ nome: 'S', valor: 150 }], fotos: [], desconto: null };
  ctx.saveOrcamento('enviado', false);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(ctx.orcamentos[0].total, 100, 'orçamento em memória não pode mudar sem commit');
  assert.strictEqual(ctx.orcamentos.length, 1);
  assert.strictEqual(ctx._orcEditId, 'o1', 'edição continua ligada ao mesmo orçamento (retry não duplica)');
});

/* ── cabeçalho do PDF: linhas de contato do eletricista ── */
test('linhasCabecalhoPdf: só as linhas preenchidas, na ordem, sem buraco', () => {
  const ctx = carregar(['linhasCabecalhoPdf']);
  const linhas = (pe) => Array.from(ctx.linhasCabecalhoPdf(pe));
  assert.deepStrictEqual(linhas({ nome: 'Erik', sub: 'Eletricista', telefone: '(11) 98888-7777',
    email: 'a@b.com', documento: '00.000.000/0001-00' }),
    ['Eletricista', '(11) 98888-7777 · a@b.com', 'CPF/CNPJ: 00.000.000/0001-00']);
  assert.deepStrictEqual(linhas({ nome: 'Erik', telefone: '(11) 98888-7777' }), ['(11) 98888-7777']);
  assert.deepStrictEqual(linhas({ nome: 'Erik', email: 'a@b.com', documento: '' }), ['a@b.com']);
  assert.deepStrictEqual(linhas({}), []);
  assert.deepStrictEqual(linhas(null), []);
});
