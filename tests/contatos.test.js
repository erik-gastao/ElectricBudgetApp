const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

function setup() {
  const ctx = carregar(['aplicarAgenda']);
  let n = 0;
  const gerarId = () => 'id' + (++n);
  const ct = (o) => Object.assign({ contatoId: '1', nome: 'Ana', telefone: '11', endereco: '', cidade: '', foto: '' }, o);
  return { ap: ctx.aplicarAgenda, gerarId, ct };
}

test('contato novo vira cliente vinculado', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [];
  const r = ap(clientes, [ct({ foto: 'data:f' })], ['1'], false, gerarId);
  assert.strictEqual(r.novos.length, 1);
  assert.strictEqual(clientes.length, 1);
  assert.strictEqual(clientes[0].contatoId, '1');
  assert.strictEqual(clientes[0].foto, 'data:f');
  assert.strictEqual(r.aGravar.length, 1);
});

test('órfão de mesmo nome é adotado, sem duplicar', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c1', nome: 'ANA', telefone: '' }];
  const r = ap(clientes, [ct()], ['1'], false, gerarId);
  assert.strictEqual(r.adotados, 1);
  assert.strictEqual(r.novos.length, 0);
  assert.strictEqual(clientes.length, 1);
  assert.strictEqual(clientes[0].contatoId, '1');
});

test('espelhado com telefone novo é atualizado; igual não grava', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c1', contatoId: '1', nome: 'Ana', telefone: '11', foto: '' }];
  assert.strictEqual(ap(clientes, [ct()], ['1'], false, gerarId).aGravar.length, 0);
  const r = ap(clientes, [ct({ telefone: '22' })], ['1'], false, gerarId);
  assert.strictEqual(r.atualizados, 1);
  assert.strictEqual(clientes[0].telefone, '22');
});

test('sync leve preserva a foto; completo atualiza', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c1', contatoId: '1', nome: 'Ana', telefone: '11', foto: 'data:x' }];
  const leve = ap(clientes, [ct({ foto: undefined })], ['1'], true, gerarId);
  assert.strictEqual(leve.aGravar.length, 0);
  assert.strictEqual(clientes[0].foto, 'data:x');
  const completo = ap(clientes, [ct({ foto: 'data:y' })], ['1'], false, gerarId);
  assert.strictEqual(completo.atualizados, 1);
  assert.strictEqual(clientes[0].foto, 'data:y');
});

test('contato apagado desvincula o cliente sem apagá-lo', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c9', contatoId: '9', nome: 'Zé', telefone: '99' }];
  const r = ap(clientes, [ct()], ['1'], false, gerarId);
  assert.strictEqual(r.desvinculados, 1);
  assert.strictEqual(clientes[0].contatoId, null);
  assert.ok(r.aGravar.indexOf(clientes[0]) >= 0);
  assert.ok(clientes.some((c) => c.id === 'c9'));
});

test('contato na agenda mas descartado (sem telefone) continua vinculado', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c9', contatoId: '9', nome: 'Zé', telefone: '99' }];
  const r = ap(clientes, [ct()], ['1', '9'], false, gerarId);
  assert.strictEqual(r.desvinculados, 0);
  assert.strictEqual(clientes[0].contatoId, '9');
});

test('agenda vazia não desvincula ninguém', () => {
  const { ap, gerarId } = setup();
  const clientes = [{ id: 'c9', contatoId: '9', nome: 'Zé', telefone: '99' }];
  const r = ap(clientes, [], [], false, gerarId);
  assert.strictEqual(r.desvinculados, 0);
  assert.strictEqual(clientes[0].contatoId, '9');
});

test('contato apagado e recriado com o mesmo nome é readotado, sem duplicar', () => {
  const { ap, gerarId, ct } = setup();
  const clientes = [{ id: 'c1', contatoId: '1', nome: 'João', telefone: '11' }];
  const r = ap(clientes, [ct({ contatoId: '2', nome: 'João' })], ['2'], false, gerarId);
  assert.strictEqual(clientes.length, 1);
  assert.strictEqual(clientes[0].contatoId, '2');
  assert.strictEqual(r.novos.length, 0);
  assert.strictEqual(r.adotados, 1);
});

test('sync descarta a leitura se a agenda foi editada pelo app no meio', async () => {
  const clientes = [{ id: 'c1', contatoId: '1', nome: 'Ana', telefone: '11' }];
  const globais = {
    clientes, _syncEmAndamento: false, _edicaoAgendaEmAndamento: false, _geracaoAgenda: 0, _dbOk: false,
    diag() {}, showToast() {}, novoId: () => 'n1', console,
    refreshPickerBotoes() {}, activeScreenId: () => '', renderClientes() {},
    buscarFotosNovos: () => Promise.resolve(), tratarErroSync(e) { throw e; },
    MSG_FALHA_CONTATOS: {},
  };
  const ctx = carregar(['sincronizarContatos', 'aplicarAgenda', 'gravarSync'], globais);
  ctx.lerContatosDoAparelho = function() {
    ctx._geracaoAgenda++; // atualizarContatoNoCelular trocou o id durante a leitura
    return Promise.resolve({ contatos: [{ contatoId: '2', nome: 'Ana', telefone: '11' }], idsBrutos: ['1', '2'] });
  };
  await ctx.sincronizarContatos(false, true);
  assert.strictEqual(clientes.length, 1, 'não cria duplicado');
  assert.strictEqual(clientes[0].contatoId, '1');
  assert.strictEqual(ctx._syncEmAndamento, false);
});

test('sync não começa enquanto o app edita um contato na agenda', async () => {
  let leu = false;
  const ctx = carregar(['sincronizarContatos'], {
    _syncEmAndamento: false, _geracaoAgenda: 0, _edicaoAgendaEmAndamento: true,
    diag() {}, lerContatosDoAparelho() { leu = true; return Promise.resolve({ falha: 'x' }); },
  });
  await ctx.sincronizarContatos(false, true);
  assert.strictEqual(leu, false);
});

test('mensagemSync: desvinculado não conta como sincronizado', () => {
  const ctx = carregar(['mensagemSync']);
  assert.strictEqual(ctx.mensagemSync([{ contatoId: '1' }, { contatoId: '2' }]), '2 contato(s) sincronizado(s).');
  assert.strictEqual(ctx.mensagemSync([{ contatoId: null }]),
    '1 cliente(s) desvinculado(s): contato apagado do celular.');
  assert.strictEqual(ctx.mensagemSync([{ contatoId: '1' }, { contatoId: null }]),
    '1 contato(s) sincronizado(s) · 1 cliente(s) desvinculado(s): contato apagado do celular.');
});
