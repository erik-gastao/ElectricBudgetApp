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
