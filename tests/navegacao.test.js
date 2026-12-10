const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

/* arrays criados dentro do vm têm outro protótipo: compara só os valores */
const j = (x) => JSON.parse(JSON.stringify(x));

const TELAS_SEM_ABAS = ['screen-orcamento', 'screen-novo-pagamento', 'screen-novo-cliente',
  'screen-novo-material', 'screen-novo-agendamento', 'screen-editar-perfil',
  'screen-picker-material', 'screen-picker-cliente'];

test('pilhaAoTrocarAba: Início zera a pilha só com ele', () => {
  const ctx = carregar(['pilhaAoTrocarAba']);
  assert.deepStrictEqual(j(ctx.pilhaAoTrocarAba('screen-home')), ['screen-home']);
});

test('pilhaAoTrocarAba: outra aba fica em cima do Início', () => {
  const ctx = carregar(['pilhaAoTrocarAba']);
  assert.deepStrictEqual(j(ctx.pilhaAoTrocarAba('screen-pagamentos')), ['screen-home', 'screen-pagamentos']);
  assert.deepStrictEqual(j(ctx.pilhaAoTrocarAba('screen-agenda')), ['screen-home', 'screen-agenda']);
});

test('mostraAbas: telas de preencher escondem a barra', () => {
  const ctx = carregar(['mostraAbas'], { TELAS_SEM_ABAS });
  assert.strictEqual(ctx.mostraAbas('screen-orcamento'), false);
  TELAS_SEM_ABAS.forEach((id) => assert.strictEqual(ctx.mostraAbas(id), false, id));
});

test('mostraAbas: abas, detalhes e atalhos mantêm a barra', () => {
  const ctx = carregar(['mostraAbas'], { TELAS_SEM_ABAS });
  assert.strictEqual(ctx.mostraAbas('screen-perfil-cliente'), true);
  assert.strictEqual(ctx.mostraAbas('screen-agenda'), true);
  assert.strictEqual(ctx.mostraAbas('screen-home'), true);
  assert.strictEqual(ctx.mostraAbas('screen-relatorio'), true);
});

test('abaAtiva: a própria aba, senão a base da pilha, senão Início', () => {
  const TELAS_ABA = { 'screen-home': 'inicio', 'screen-agenda': 'agenda',
    'screen-lista-orcamentos': 'orcamentos', 'screen-pagamentos': 'pagamentos' };
  const ctx = carregar(['abaAtiva'], { TELAS_ABA });
  assert.strictEqual(ctx.abaAtiva('screen-pagamentos', ['screen-home', 'screen-pagamentos']), 'pagamentos');
  assert.strictEqual(ctx.abaAtiva('screen-detalhe-agendamento',
    ['screen-home', 'screen-agenda', 'screen-detalhe-agendamento']), 'agenda');
  assert.strictEqual(ctx.abaAtiva('screen-clientes', ['screen-home', 'screen-clientes']), 'inicio');
  assert.strictEqual(ctx.abaAtiva('screen-home', ['screen-home']), 'inicio');
  /* aba alcançada por link de dentro de outra aba: acende a tela mostrada */
  assert.strictEqual(ctx.abaAtiva('screen-agenda',
    ['screen-home', 'screen-pagamentos', 'screen-relatorio', 'screen-agenda']), 'agenda');
});

test('direcaoTransicao: pilha cresce avança, encolhe volta, troca de aba é aba', () => {
  const ctx = carregar(['direcaoTransicao']);
  assert.strictEqual(ctx.direcaoTransicao(['h'], ['h', 'a'], false), 'avanca');
  assert.strictEqual(ctx.direcaoTransicao(['h', 'a', 'b'], ['h', 'a'], false), 'volta');
  assert.strictEqual(ctx.direcaoTransicao(['h', 'a'], ['h', 'p'], true), 'aba');
});

test('pilhaAoTrocarAba: salvar pelo + não deixa o formulário na pilha', () => {
  const ctx = carregar(['pilhaAoTrocarAba']);
  /* + no Início → Pagamento → salvar: era [home, novo-pagamento, pagamentos] */
  const p = j(ctx.pilhaAoTrocarAba('screen-pagamentos'));
  assert.deepStrictEqual(p, ['screen-home', 'screen-pagamentos']);
  assert.ok(p.indexOf('screen-novo-pagamento') === -1);
  assert.deepStrictEqual(j(ctx.pilhaAoTrocarAba('screen-agenda')), ['screen-home', 'screen-agenda']);
});

test('pilhaParaAbrir: tela já na pilha sai de baixo e vai pro topo (avança)', () => {
  const ctx = carregar(['pilhaParaAbrir', 'direcaoTransicao']);
  const antes = ['screen-home', 'screen-pagamentos', 'screen-relatorio'];
  const depois = j(ctx.pilhaParaAbrir(antes, 'screen-pagamentos'));
  assert.deepStrictEqual(depois, ['screen-home', 'screen-relatorio', 'screen-pagamentos']);
  /* voltar desempilha e cai no relatório */
  assert.strictEqual(depois[depois.length - 2], 'screen-relatorio');
  assert.deepStrictEqual(j(ctx.pilhaParaAbrir(['screen-home', 'screen-relatorio'], 'screen-pagamentos')),
    ['screen-home', 'screen-relatorio', 'screen-pagamentos']);
});

test('voltaAoPerfilAposSalvar: cobrança criada pelo perfil volta pro perfil', () => {
  const ctx = carregar(['voltaAoPerfilAposSalvar']);
  assert.strictEqual(ctx.voltaAoPerfilAposSalvar(
    ['screen-home', 'screen-clientes', 'screen-perfil-cliente', 'screen-novo-pagamento']), true);
  /* pelo + ou pela aba Pagamentos: segue indo pra lista */
  assert.strictEqual(ctx.voltaAoPerfilAposSalvar(['screen-home', 'screen-novo-pagamento']), false);
  assert.strictEqual(ctx.voltaAoPerfilAposSalvar(
    ['screen-home', 'screen-pagamentos', 'screen-novo-pagamento']), false);
});
