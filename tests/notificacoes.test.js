const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

const ms = (iso, hm) => {
  const [y, m, d] = iso.split('-').map(Number);
  const [h, mi] = (hm || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};
const AGORA = ms('2026-11-27', '12:00');
/* arrays criados dentro do vm têm outro protótipo: compara só os valores */
const j = (x) => JSON.parse(JSON.stringify(x));

test('statusAgendamento: a confirmar após 2h, hoje, futuro, resolvidos', () => {
  const ctx = carregar(['dataHoraMs', 'statusAgendamento']);
  const st = (ag) => ctx.statusAgendamento(ag, AGORA);
  assert.strictEqual(st({ data: '2026-11-27', hora: '09:00' }), 'a_confirmar');
  assert.strictEqual(st({ data: '2026-11-27', hora: '11:00' }), 'hoje');
  assert.strictEqual(st({ data: '2026-11-27', hora: '15:00' }), 'hoje');
  assert.strictEqual(st({ data: '2026-11-28', hora: '08:00' }), 'futuro');
  assert.strictEqual(st({ data: '2026-11-20', hora: '08:00', concluido: true }), 'concluido');
  assert.strictEqual(st({ data: '2026-11-20', hora: '08:00', naoAconteceu: true }), 'nao_aconteceu');
  assert.strictEqual(st({ data: '2026-11-26', hora: '' }), 'a_confirmar');
  assert.strictEqual(st({ data: '2026-11-26', hora: 'xx' }), 'a_confirmar');
});

test('agendamentosAConfirmar: só os pendentes de resposta, mais antigo primeiro', () => {
  const ctx = carregar(['dataHoraMs', 'statusAgendamento', 'agendamentosAConfirmar']);
  const lista = [
    { id: 'b', data: '2026-11-25', hora: '10:00' },
    { id: 'c', data: '2026-11-26', hora: '10:00', concluido: true },
    { id: 'a', data: '2026-11-20', hora: '10:00' },
    { id: 'd', data: '2026-11-30', hora: '10:00' }
  ];
  assert.deepStrictEqual(ctx.agendamentosAConfirmar(lista, AGORA).map((a) => a.id), ['a', 'b']);
});

test('central: a confirmar e atrasado vão para ATENÇÃO; resolvidos somem; badge conta ATENÇÃO+HOJE', () => {
  const globais = {
    agendamentos: [
      { id: 'a1', data: '2026-11-26', hora: '10:00', cliente: 'Ana', desc: 'Tomada' },
      { id: 'a2', data: '2026-11-27', hora: '08:00', cliente: 'Bia', desc: 'Quadro', concluido: true },
      { id: 'a3', data: '2026-11-27', hora: '16:00', cliente: 'Caio', desc: 'Chuveiro' }
    ],
    pagamentos: [{ id: 'p1', clienteId: 'c', valor: 100, dataVencimento: '2026-11-20', servico: 'X' }],
    orcamentos: [],
    hojeLocal: () => '2026-11-27',
    clienteNome: () => 'Cli',
    fmtBR: (v) => 'R$ ' + v,
    statusPagamento: (p) => (p.dataVencimento < '2026-11-27' ? 'atrasado' : 'pendente'),
    saldoPagamento: (p) => p.valor
  };
  const ctx = carregar(['dataHoraMs', 'statusAgendamento', 'agendamentosAConfirmar', 'listaNotificacoes', 'contarBadge', 'nomeClienteAg'], globais);
  const itens = ctx.listaNotificacoes(AGORA);
  const atencao = itens.filter((n) => n.grupo === 'ATENÇÃO');
  assert.strictEqual(atencao.length, 2);
  assert.ok(atencao.every((n) => n.botoes && n.botoes.length === 2));
  const hoje = itens.filter((n) => n.grupo === 'HOJE');
  assert.strictEqual(hoje.length, 1, 'só o compromisso das 16h; concluído não aparece');
  assert.strictEqual(ctx.contarBadge(itens), 3);
});

test('horário de silêncio: atravessa meia-noite, janela no dia e desligado', () => {
  const ctx = carregar(['minutosHHMM', 'emSilencio', 'ajustarSilencio']);
  const S = { ini: '22:00', fim: '07:00' };
  assert.strictEqual(ctx.emSilencio(ms('2026-11-27', '23:30'), S), true);
  assert.strictEqual(ctx.ajustarSilencio(ms('2026-11-27', '23:30'), S), ms('2026-11-28', '07:00'));
  assert.strictEqual(ctx.emSilencio(ms('2026-11-27', '06:59'), S), true);
  assert.strictEqual(ctx.ajustarSilencio(ms('2026-11-27', '06:59'), S), ms('2026-11-27', '07:00'));
  assert.strictEqual(ctx.emSilencio(ms('2026-11-27', '07:00'), S), false);
  assert.strictEqual(ctx.emSilencio(ms('2026-11-27', '21:59'), S), false);
  assert.strictEqual(ctx.ajustarSilencio(ms('2026-11-27', '21:59'), S), ms('2026-11-27', '21:59'));
  const D = { ini: '13:00', fim: '14:00' };
  assert.strictEqual(ctx.ajustarSilencio(ms('2026-11-27', '13:30'), D), ms('2026-11-27', '14:00'));
  const OFF = { ini: '22:00', fim: '22:00' };
  assert.strictEqual(ctx.emSilencio(ms('2026-11-27', '22:30'), OFF), false);
});

test('planoNotificacoesAg: offsets escolhidos, silêncio, alarme e acompanhamento', () => {
  const ctx = carregar(['dataHoraMs', 'minutosHHMM', 'emSilencio', 'ajustarSilencio', '_hashStr', 'baseNotifAg', 'planoNotificacoesAg', 'nomeClienteAg']);
  const prefs = { offsets: [1440, 60, 30], silencio: { ini: '22:00', fim: '07:00' } };
  const ag = { id: 'ag-1', data: '2026-11-28', hora: '10:00', cliente: 'Ana', desc: 'Quadro' };
  const b = ctx.baseNotifAg('ag-1');
  const plano = j(ctx.planoNotificacoesAg(ag, prefs, ms('2026-11-27', '09:00')));
  assert.deepStrictEqual(plano.map((n) => n.id), [b + 0, b + 4, b + 5, b + 6]);
  assert.deepStrictEqual(plano.map((n) => n.at),
    [ms('2026-11-27', '10:00'), ms('2026-11-28', '09:00'), ms('2026-11-28', '09:30'), ms('2026-11-28', '12:00')]);
  assert.deepStrictEqual(plano.map((n) => n.tipo), ['lembrete', 'lembrete', 'alarme', 'acomp']);

  /* 07:30: lembrete de 1h (06:30) cai no silêncio → 07:00; alarme 07:00 mantém */
  const cedo = j(ctx.planoNotificacoesAg(Object.assign({}, ag, { hora: '07:30' }),
    { offsets: [60, 30], silencio: prefs.silencio }, ms('2026-11-27', '09:00')));
  assert.deepStrictEqual(cedo.filter((n) => n.tipo !== 'acomp').map((n) => [n.tipo, n.at]),
    [['lembrete', ms('2026-11-28', '07:00')], ['alarme', ms('2026-11-28', '07:00')]]);

  /* 21:00 → pergunta às 23:00 cai no silêncio: não agenda */
  const noite = j(ctx.planoNotificacoesAg(Object.assign({}, ag, { hora: '21:00' }), prefs, ms('2026-11-27', '09:00')));
  assert.ok(!noite.some((n) => n.tipo === 'acomp'));

  /* 02:00 com lembrete 1h: 01:00 → empurrado p/ 07:00, depois do compromisso → descartado; alarme 01:30 fica */
  const madrugada = j(ctx.planoNotificacoesAg(Object.assign({}, ag, { hora: '02:00' }),
    { offsets: [60, 30], silencio: prefs.silencio }, ms('2026-11-27', '09:00')));
  assert.deepStrictEqual(madrugada.filter((n) => n.tipo !== 'acomp').map((n) => n.tipo), ['alarme']);

  assert.deepStrictEqual(j(ctx.planoNotificacoesAg(Object.assign({}, ag, { concluido: true }), prefs, ms('2026-11-27', '09:00'))), []);
  assert.deepStrictEqual(j(ctx.planoNotificacoesAg(Object.assign({}, ag, { notifOn: false }), prefs, ms('2026-11-27', '09:00'))), []);
});

test('textoResumoDia: compromissos do dia, a confirmar e a receber', () => {
  const globais = {
    fmtBR: (v) => 'R$ ' + v.toFixed(2).replace('.', ','),
    saldoPagamento: (p) => p.valor,
    statusPagamento: (p) => (p.dataVencimento < '2026-11-28' ? 'atrasado' : 'pendente')
  };
  const ctx = carregar(['dataHoraMs', 'statusAgendamento', 'textoResumoDia'], globais);
  const ags = [
    { data: '2026-11-28', hora: '09:00' }, { data: '2026-11-28', hora: '14:00' },
    { data: '2026-11-28', hora: '16:00', concluido: true },
    { data: '2026-11-26', hora: '10:00' }
  ];
  const pags = [
    { valor: 200, dataVencimento: '2026-11-28' }, { valor: 150, dataVencimento: '2026-11-20' },
    { valor: 999, dataVencimento: '2026-12-10' }
  ];
  const agora = ms('2026-11-27', '20:00');
  const r = j(ctx.textoResumoDia('2026-11-28', ags, pags, agora));
  assert.strictEqual(r.titulo, 'Seu dia: 28/11');
  assert.strictEqual(r.corpo, '2 compromissos · 1 a confirmar · R$ 350,00 a receber');
  assert.strictEqual(ctx.textoResumoDia('2026-11-29', [], [], agora), null);
  assert.strictEqual(j(ctx.textoResumoDia('2026-11-28', [ags[0]], [], agora)).corpo, '1 compromisso');
});

test('diasCobranca: 1º, 3º, 7º dia e depois semanal dentro do horizonte', () => {
  const ctx = carregar(['somaDiasISO', 'diasCobranca']);
  assert.deepStrictEqual(j(ctx.diasCobranca('2026-11-20', '2026-11-27', 30)),
    ['2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
  const d = j(ctx.diasCobranca('2026-11-26', '2026-11-27', 30));
  assert.deepStrictEqual(d.slice(0, 3), ['2026-11-27', '2026-11-29', '2026-12-03']);
  assert.deepStrictEqual(j(ctx.diasCobranca('2026-12-31', '2026-11-27', 3)), []);
});
