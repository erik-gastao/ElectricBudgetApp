const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

const CATS = ['FIOS', 'DISJUNTORES', 'TOMADAS', 'OUTROS'];

test('nome do PDF: Cliente_Servico_DDMMAAAA em CamelCase sem acento', () => {
  const ctx = carregar(['nomePdfPadrao', 'camelArquivo']);
  assert.strictEqual(ctx.nomePdfPadrao('João da Silva', 'Troca de quadro', '2026-11-27'),
    'JoaoDaSilva_TrocaDeQuadro_27112026');
  assert.strictEqual(ctx.nomePdfPadrao('', '', '2026-01-05'), 'Cliente_Servico_05012026');
  assert.match(ctx.nomePdfPadrao('Ana/Bé 😀', 'Instalação ç', '2026-03-09'), /^[A-Za-z0-9_]+$/);
  assert.strictEqual(ctx.nomePdfPadrao('MARIA souza', 'DR 40A', '2026-03-09'), 'MariaSouza_Dr40a_09032026');
});

test('categoria sugerida pelo nome do material', () => {
  const ctx = carregar(['sugerirCategoria', 'semAcentoMin', 'palavrasCategoria']);
  const s = (n, c) => ctx.sugerirCategoria(n, c || CATS);
  assert.strictEqual(s('Cabo PP 3x2,5'), 'FIOS');
  assert.strictEqual(s('Fio 2,5mm² Flexível'), 'FIOS');
  assert.strictEqual(s('Eletroduto corrugado'), 'FIOS');
  assert.strictEqual(s('Disjuntor 32A'), 'DISJUNTORES');
  assert.strictEqual(s('DR 40A'), 'DISJUNTORES');
  assert.strictEqual(s('Tomada 20A'), 'TOMADAS');
  assert.strictEqual(s('Interruptor duplo'), 'TOMADAS');
  assert.strictEqual(s('Lâmpada LED'), 'OUTROS', 'sem ILUMINAÇÃO na lista');
  assert.strictEqual(s('Lâmpada LED', CATS.concat(['ILUMINAÇÃO'])), 'ILUMINAÇÃO');
  assert.strictEqual(s('Caixa de passagem 4x4'), 'OUTROS');
  assert.strictEqual(s('Drywall'), 'OUTROS', 'DR só casa como palavra inteira');
  assert.strictEqual(s('Luminária iluminação', CATS.concat(['ILUMINAÇÃO'])), 'ILUMINAÇÃO');
  assert.strictEqual(s('Fio 2,5', ['DISJUNTORES', 'OUTROS']), 'OUTROS');
  assert.strictEqual(s('Fio 2,5', ['DISJUNTORES']), 'DISJUNTORES');
});

test('prorrogar vencimento guarda a primeira data e não muta o original', () => {
  const ctx = carregar(['prorrogarVencimento']);
  const p = { id: 'p1', dataVencimento: '2026-11-10' };
  const p1 = ctx.prorrogarVencimento(p, '2026-12-10');
  assert.strictEqual(p1.dataVencimento, '2026-12-10');
  assert.strictEqual(p1.vencimentoOriginal, '2026-11-10');
  assert.strictEqual(p.dataVencimento, '2026-11-10');
  assert.strictEqual(p.vencimentoOriginal, undefined);
  const p2 = ctx.prorrogarVencimento(p1, '2026-12-20');
  assert.strictEqual(p2.vencimentoOriginal, '2026-11-10');
  assert.strictEqual(p2.dataVencimento, '2026-12-20');
});

test('preço editado no item do orçamento: arredonda e rejeita inválido', () => {
  const ctx = carregar(['aplicarPrecoItem', 'round2']);
  const item = { preco: 4.9, qty: 10 };
  assert.strictEqual(ctx.aplicarPrecoItem(item, 5.456).preco, 5.46);
  assert.strictEqual(item.preco, 4.9);
  assert.strictEqual(ctx.aplicarPrecoItem(item, 0).preco, 4.9);
  assert.strictEqual(ctx.aplicarPrecoItem(item, NaN).preco, 4.9);
  assert.strictEqual(ctx.aplicarPrecoItem(item, -2).preco, 4.9);
});

test('icone: referencia o símbolo do sprite e some pro leitor de tela', () => {
  const ctx = carregar(['icone']);
  const a = ctx.icone('agenda');
  assert.ok(a.includes('href="#i-agenda"'));
  assert.ok(a.includes('aria-hidden="true"'));
  assert.ok(ctx.icone('pdf', 'sem-fundo').includes('class="ico sem-fundo"'));
});
