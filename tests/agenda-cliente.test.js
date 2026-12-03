const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

function ctx(clientes) {
  const c = carregar(['clienteById', 'normNome', 'vincularAgendamentos', 'nomeClienteAg', 'clienteDoAg',
    'agendamentosDoCliente'], { clientes: clientes || [] });
  return c;
}

test('vincula compromisso antigo ao único cliente de mesmo nome', () => {
  const clientes = [{ id: 'c1', nome: 'João Silva' }];
  const c = ctx(clientes);
  const ags = [{ id: 'a1', cliente: ' joão silva ' }];
  const mud = c.vincularAgendamentos(ags, clientes);
  assert.strictEqual(ags[0].clienteId, 'c1');
  assert.strictEqual(ags[0].cliente, 'João Silva');
  assert.strictEqual(mud.length, 1);
});

test('homônimos não vinculam; digitado à mão sem cadastro segue sem id', () => {
  const clientes = [{ id: 'c1', nome: 'Ana' }, { id: 'c2', nome: 'ana' }];
  const c = ctx(clientes);
  const ags = [{ id: 'a1', cliente: 'Ana' }, { id: 'a2', cliente: 'Zé da Obra' }];
  const mud = c.vincularAgendamentos(ags, clientes);
  assert.strictEqual(ags[0].clienteId, undefined);
  assert.strictEqual(ags[1].clienteId, undefined);
  assert.strictEqual(mud.length, 0);
});

test('compromisso vinculado acompanha o cliente renomeado', () => {
  const clientes = [{ id: 'c1', nome: 'João S. Pereira' }];
  const c = ctx(clientes);
  const ags = [{ id: 'a1', clienteId: 'c1', cliente: 'João' }];
  assert.strictEqual(c.nomeClienteAg(ags[0]), 'João S. Pereira');
  assert.strictEqual(c.clienteDoAg(ags[0]).id, 'c1');
  const mud = c.vincularAgendamentos(ags, clientes);
  assert.strictEqual(ags[0].cliente, 'João S. Pereira');
  assert.strictEqual(mud.length, 1);
  assert.strictEqual(c.vincularAgendamentos(ags, clientes).length, 0, 'idempotente');
});

test('nome guardado é a reserva quando não há cadastro', () => {
  const c = ctx([{ id: 'c1', nome: 'Ana' }]);
  assert.strictEqual(c.nomeClienteAg({ cliente: 'Zé' }), 'Zé');
  assert.strictEqual(c.nomeClienteAg({ clienteId: 'sumiu', cliente: 'Zé' }), 'Zé');
  assert.strictEqual(c.clienteDoAg({ cliente: 'Ana' }).id, 'c1');
  assert.strictEqual(c.clienteDoAg({ cliente: 'Zé' }), null);
});

test('cascata pega por id e por nome sem id, nunca outro cliente', () => {
  const c = ctx([]);
  const cli = { id: 'c1', nome: 'Ana' };
  const ags = [
    { id: 'a1', clienteId: 'c1', cliente: 'Ana Antiga' },
    { id: 'a2', cliente: 'Ana' },
    { id: 'a3', clienteId: 'c2', cliente: 'Ana' },
    { id: 'a4', cliente: 'Bia' }
  ];
  assert.deepStrictEqual(c.agendamentosDoCliente(cli, ags).map((a) => a.id), ['a1', 'a2']);
});
