const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

const HOJE = '2026-12-03';
/* arrays criados dentro do vm têm outro protótipo: compara só os valores */
const j = (x) => JSON.parse(JSON.stringify(x));

const FUNCS = [
  'round2', 'recebimentosDe', 'totalRecebido', 'saldoPagamento', 'totalEmAberto',
  'totalItemMat', 'qtyMob', 'adicionalMob', 'totalItemMob', 'totalMaoDeObra',
  'descontoAtivo', 'abatimentoDesconto', 'totaisOrcamento',
  'divisaoRecebimento', 'somaRecebimentos', 'rankingClientes', 'resumoMes',
  'variacaoPct', 'somaMeses', 'lucroPorMes', 'quemDeve', 'primeiroMesComDado'
];
const ctxRel = () => carregar(FUNCS, { hojeLocal: () => HOJE });

/* material 500 + mão de obra 570 − desconto 53,50 = 1016,50 */
const ORC = {
  id: 'o1', clienteId: 'c1', status: 'aprovado', data: '2026-11-02',
  materiais: [{ preco: 250, qty: 2 }],
  maoDeObra: [{ nome: 'Quadro', valor: 570 }],
  desconto: { tipo: 'valor', valor: 53.5 }
};

test('divisaoRecebimento com orçamento: desconto sai da mão de obra', () => {
  const ctx = ctxRel();
  const p = { id: 'p1', orcamentoId: 'o1', valor: 1016.5 };
  assert.deepStrictEqual(j(ctx.divisaoRecebimento(p, 1016.5, [ORC])), { mob: 516.5, mat: 500 });
  /* parcial: na mesma proporção */
  const d = ctx.divisaoRecebimento(p, 508.25, [ORC]);
  assert.strictEqual(d.mat, 250);
  assert.strictEqual(d.mob, 258.25);
});

test('divisaoRecebimento com orçamento apagado ou zerado: tudo mão de obra', () => {
  const ctx = ctxRel();
  assert.deepStrictEqual(j(ctx.divisaoRecebimento({ orcamentoId: 'sumiu', valor: 100 }, 100, [ORC])), { mob: 100, mat: 0 });
  const zerado = { id: 'oz', materiais: [], maoDeObra: [] };
  assert.deepStrictEqual(j(ctx.divisaoRecebimento({ orcamentoId: 'oz', valor: 100 }, 100, [zerado])), { mob: 100, mat: 0 });
});

test('divisaoRecebimento avulso', () => {
  const ctx = ctxRel();
  assert.deepStrictEqual(j(ctx.divisaoRecebimento({ valor: 600, materialValor: 150 }, 300, [])), { mob: 225, mat: 75 });
  assert.deepStrictEqual(j(ctx.divisaoRecebimento({ valor: 600 }, 300, [])), { mob: 300, mat: 0 });
  assert.deepStrictEqual(j(ctx.divisaoRecebimento({ valor: 600, materialValor: null }, 300, [])), { mob: 300, mat: 0 });
});

test('resumoMes conta pela data do recebimento', () => {
  const ctx = ctxRel();
  const dados = {
    pagamentos: [{
      id: 'p1', clienteId: 'c1', valor: 600, materialValor: 150, dataVencimento: '2026-10-20',
      recebimentos: [{ id: 'r1', valor: 600, data: '2026-11-30' }]
    }],
    orcamentos: [],
    agendamentos: []
  };
  const nov = ctx.resumoMes('2026-11', dados);
  assert.strictEqual(nov.lucro, 450);
  assert.strictEqual(nov.material, 150);
  assert.strictEqual(nov.recebido, 600);
  assert.strictEqual(nov.ticketMedio, 450);
  assert.deepStrictEqual(j(nov.topClientes), [{ clienteId: 'c1', mob: 450 }]);
  const out = ctx.resumoMes('2026-10', dados);
  assert.strictEqual(out.lucro, 0);
  assert.strictEqual(out.recebido, 0);
  assert.deepStrictEqual(j(out.topClientes), []);
});

test('resumoMes: aprovação, top 3, agenda e a receber', () => {
  const ctx = ctxRel();
  const rec = (v, d) => [{ id: 'r' + v, valor: v, data: d }];
  const dados = {
    pagamentos: [
      { id: 'a', clienteId: 'c1', valor: 100, recebimentos: rec(100, '2026-11-05') },
      { id: 'b', clienteId: 'c2', valor: 400, recebimentos: rec(400, '2026-11-06') },
      { id: 'c', clienteId: 'c3', valor: 300, recebimentos: rec(300, '2026-11-07') },
      { id: 'd', clienteId: 'c4', valor: 200, recebimentos: rec(50, '2026-11-08') },
      { id: 'e', clienteId: 'c1', valor: 250, recebimentos: rec(250, '2026-11-09') },
      { id: 'f', clienteId: 'c5', valor: 900, dataVencimento: '2026-12-20', recebimentos: [] }
    ],
    orcamentos: [
      { status: 'aprovado', data: '2026-11-01' },
      { status: 'enviado', data: '2026-11-02' },
      { status: 'recusado', data: '2026-11-03' },
      { status: 'aprovado', data: '2026-11-04' },
      { status: 'rascunho', data: '2026-11-05' },
      { status: 'aprovado', data: '2026-10-30' }
    ],
    agendamentos: [
      { data: '2026-11-10', concluido: true },
      { data: '2026-11-11', concluido: true },
      { data: '2026-11-12', naoAconteceu: true },
      { data: '2026-11-13' },
      { data: '2026-10-13', concluido: true }
    ]
  };
  const r = ctx.resumoMes('2026-11', dados);
  assert.strictEqual(r.lucro, 1100);
  assert.strictEqual(r.ticketMedio, 220);   /* 1100 / 5 cobranças com recebimento */
  assert.strictEqual(r.taxaAprovacao, 0.5); /* 2 aprovados de 4 enviados/aprovados/recusados */
  assert.deepStrictEqual(j(r.topClientes), [
    { clienteId: 'c2', mob: 400 }, { clienteId: 'c1', mob: 350 }, { clienteId: 'c3', mob: 300 }
  ]);
  assert.strictEqual(r.concluidos, 2);
  assert.strictEqual(r.naoAconteceram, 1);
  /* a receber = o mesmo total em aberto do Início, de todos os meses */
  assert.strictEqual(r.aReceber, ctx.totalEmAberto(dados.pagamentos));
  assert.strictEqual(r.aReceber, 1050);
});

test('resumoMes sem dados', () => {
  const ctx = ctxRel();
  const r = ctx.resumoMes('2026-11', { pagamentos: [], orcamentos: [], agendamentos: [] });
  ['lucro', 'material', 'recebido', 'aReceber', 'ticketMedio', 'concluidos', 'naoAconteceram'].forEach((k) => {
    assert.strictEqual(r[k], 0, k);
  });
  assert.strictEqual(r.taxaAprovacao, null);
  assert.deepStrictEqual(j(r.topClientes), []);
});

test('variacaoPct', () => {
  const ctx = ctxRel();
  assert.strictEqual(ctx.variacaoPct(120, 100), 20);
  assert.strictEqual(ctx.variacaoPct(80, 100), -20);
  assert.strictEqual(ctx.variacaoPct(50, 0), null);
});

test('lucroPorMes: n meses terminando no último, do mais antigo pro mais novo', () => {
  const ctx = ctxRel();
  const dados = {
    pagamentos: [
      { id: 'a', valor: 100, recebimentos: [{ valor: 100, data: '2026-11-05' }] },
      { id: 'b', valor: 300, recebimentos: [{ valor: 200, data: '2026-01-05' }, { valor: 100, data: '2025-12-31' }] }
    ],
    orcamentos: [], agendamentos: []
  };
  const l = j(ctx.lucroPorMes(dados, '2026-11', 12));
  assert.strictEqual(l.length, 12);
  assert.deepStrictEqual(l[0], { prefixo: '2025-12', lucro: 100 });
  assert.deepStrictEqual(l[1], { prefixo: '2026-01', lucro: 200 });
  assert.deepStrictEqual(l[11], { prefixo: '2026-11', lucro: 100 });
  assert.strictEqual(l[5].lucro, 0);
});

test('quemDeve ordena atrasados primeiro', () => {
  const ctx = ctxRel();
  const lista = [
    { id: 'pago', valor: 100, recebimentos: [{ valor: 100, data: '2026-11-01' }], dataVencimento: '2026-11-01' },
    { id: 'semVenc', valor: 50 },
    { id: 'venceDepois', valor: 200, dataVencimento: '2026-12-20' },
    { id: 'atrasado2d', valor: 300, dataVencimento: '2026-12-01' },
    { id: 'venceHoje', valor: 400, dataVencimento: HOJE },
    { id: 'atrasado30d', valor: 500, recebimentos: [{ valor: 100, data: '2026-11-10' }], dataVencimento: '2026-11-03' }
  ];
  assert.deepStrictEqual(ctx.quemDeve(lista, HOJE).map((p) => p.id),
    ['atrasado30d', 'atrasado2d', 'venceHoje', 'venceDepois', 'semVenc']);
  assert.strictEqual(ctx.quemDeve([], HOJE).length, 0);
});

test('primeiroMesComDado: menor mês entre recebimentos, orçamentos e agenda', () => {
  const ctx = ctxRel();
  assert.strictEqual(ctx.primeiroMesComDado({ pagamentos: [], orcamentos: [], agendamentos: [] }), null);
  assert.strictEqual(ctx.primeiroMesComDado({
    pagamentos: [{ valor: 10, recebimentos: [{ valor: 10, data: '2026-05-02' }] }],
    orcamentos: [{ data: '2026-03-09' }],
    agendamentos: [{ data: '2026-04-01' }]
  }), '2026-03');
  assert.strictEqual(ctx.somaMeses('2026-01', -1), '2025-12');
  assert.strictEqual(ctx.somaMeses('2026-11', 2), '2027-01');
});

test('relQtdMeses: 12 no mínimo, rola até o 1º mês, nunca mais que 60', () => {
  const ctx = carregar(['relQtdMeses', 'somaMeses'], { REL_MAX_MESES: 60 });
  assert.strictEqual(ctx.relQtdMeses('2026-12', '2026-12'), 12);
  assert.strictEqual(ctx.relQtdMeses('2026-12', '2025-01'), 24);
  assert.strictEqual(ctx.relQtdMeses('2026-12', '0226-03'), 60);
});
