const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

const ms = (iso, hm) => {
  const [y, m, d] = iso.split('-').map(Number);
  const [h, mi] = (hm || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};
const HOJE = '2026-12-03';
const AGORA = ms(HOJE, '12:00');
/* arrays criados dentro do vm têm outro protótipo: compara só os valores */
const j = (x) => JSON.parse(JSON.stringify(x));

/* saldo = valor - recebido; atrasado = saldo aberto e vencido antes de hoje */
const pagGlobais = {
  saldoPagamento: (p) => p.valor - (p.recebido || 0),
  statusPagamento: (p) => {
    if (p.valor - (p.recebido || 0) <= 0.004) return 'pago';
    return p.dataVencimento && p.dataVencimento < HOJE ? 'atrasado' : 'pendente';
  }
};

test('totalEmAberto soma só saldo positivo', () => {
  const ctx = carregar(['round2', 'totalEmAberto'], pagGlobais);
  const lista = [
    { valor: 300 },
    { valor: 150, recebido: 150 },
    { valor: 600, recebido: 400 }
  ];
  assert.strictEqual(ctx.totalEmAberto(lista), 500);
  assert.strictEqual(ctx.totalEmAberto([]), 0);
});

test('resumoAReceber conta atrasados e vencendo em 7 dias', () => {
  const ctx = carregar(['round2', 'somaDiasISO', 'totalEmAberto', 'resumoAReceber'], pagGlobais);
  const lista = [
    { valor: 100, dataVencimento: '2026-11-28' },
    { valor: 200, dataVencimento: '2026-12-10' },
    { valor: 300, dataVencimento: '2026-12-11' },
    { valor: 400, recebido: 400, dataVencimento: '2026-12-05' }
  ];
  assert.deepStrictEqual(j(ctx.resumoAReceber(lista, HOJE)), { total: 600, atrasados: 1, venceSemana: 1 });
});

test('listaPrecisaDeVoce: ATENÇÃO + orçamento enviado há 3+ dias, sem compromisso de hoje', () => {
  const globais = Object.assign({
    agendamentos: [
      { id: 'a1', data: HOJE, hora: '15:00', cliente: 'Hoje', desc: 'Quadro' },
      { id: 'a2', data: '2026-12-02', hora: '10:00', cliente: 'Ontem', desc: 'Tomada' }
    ],
    pagamentos: [{ id: 'p1', clienteId: 'c', valor: 100, dataVencimento: '2026-11-20', servico: 'X' }],
    orcamentos: [
      { id: 'o2', status: 'enviado', data: '2026-12-01', total: 50, clienteId: 'c' },
      { id: 'o1', status: 'enviado', data: '2026-11-30', total: 80, clienteId: 'c' },
      { id: 'o0', status: 'enviado', data: '2026-11-25', total: 90, clienteId: 'c' },
      { id: 'o3', status: 'aprovado', data: '2026-11-01', total: 70, clienteId: 'c' }
    ],
    hojeLocal: () => HOJE,
    clienteNome: () => 'Cli',
    fmtBR: (v) => 'R$ ' + v
  }, pagGlobais);
  const ctx = carregar(['dataHoraMs', 'statusAgendamento', 'agendamentosAConfirmar', 'listaNotificacoes', 'nomeClienteAg', 'listaPrecisaDeVoce'], globais);
  const itens = j(ctx.listaPrecisaDeVoce(AGORA));
  assert.deepStrictEqual(itens.map((n) => n.dot), ['confirmar', 'late', 'orc', 'orc']);
  assert.ok(!itens.some((n) => /15:00|hoje/i.test(n.titulo)), 'compromisso de hoje não entra');
  assert.ok(itens[2].acao.includes('o0') && itens[3].acao.includes('o1'), 'mais antigo primeiro');
  assert.ok(!itens.some((n) => n.acao.includes('o2')), 'enviado há 2 dias não entra');
  assert.ok(itens.every((n) => n.titulo && n.sub && n.acao));
});

test('listaPrecisaDeVoce vazio sem dados', () => {
  const globais = Object.assign({
    agendamentos: [], pagamentos: [], orcamentos: [],
    hojeLocal: () => HOJE, clienteNome: () => 'Cli', fmtBR: (v) => 'R$ ' + v
  }, pagGlobais);
  const ctx = carregar(['dataHoraMs', 'statusAgendamento', 'agendamentosAConfirmar', 'listaNotificacoes', 'nomeClienteAg', 'listaPrecisaDeVoce'], globais);
  assert.deepStrictEqual(j(ctx.listaPrecisaDeVoce(AGORA)), []);
});
