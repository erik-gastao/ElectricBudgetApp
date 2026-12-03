const test = require('node:test');
const assert = require('node:assert');
const { carregar } = require('./helpers');

const j = (x) => JSON.parse(JSON.stringify(x));

test('diasDaSemana: 7 dias, segunda a domingo, a partir de uma quarta', () => {
  const ctx = carregar(['somarDias', 'diasDaSemana']);
  assert.deepStrictEqual(j(ctx.diasDaSemana('2026-12-03')), [
    '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'
  ]);
});

test('diasDaSemana: segunda abre a semana e domingo fecha a mesma semana', () => {
  const ctx = carregar(['somarDias', 'diasDaSemana']);
  const seg = j(ctx.diasDaSemana('2026-11-30'));
  assert.strictEqual(seg[0], '2026-11-30');
  assert.deepStrictEqual(j(ctx.diasDaSemana('2026-12-06')), seg);
});

test('diasDaSemana: atravessa virada de ano', () => {
  const ctx = carregar(['somarDias', 'diasDaSemana']);
  const sem = j(ctx.diasDaSemana('2027-01-01'));
  assert.strictEqual(sem[0], '2026-12-28');
  assert.strictEqual(sem[6], '2027-01-03');
});

test('somarDias: soma e subtrai sem sair do formato local', () => {
  const ctx = carregar(['somarDias']);
  assert.strictEqual(ctx.somarDias('2026-12-03', 7), '2026-12-10');
  assert.strictEqual(ctx.somarDias('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(ctx.somarDias('2026-12-31', 1), '2027-01-01');
});

test('fmtBRResumo: reais inteiros, zero sem NaN nem -0, centavos só abaixo de R$ 1', () => {
  const fmtBR = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ctx = carregar(['fmtBRResumo'], { fmtBR });
  assert.strictEqual(ctx.fmtBRResumo(0), 'R$ 0');
  assert.strictEqual(ctx.fmtBRResumo(undefined), 'R$ 0');
  assert.strictEqual(ctx.fmtBRResumo(-0.2), 'R$ 0');
  assert.strictEqual(ctx.fmtBRResumo(12345.67), 'R$ 12.346');
  assert.strictEqual(ctx.fmtBRResumo(0.4), 'R$ 0,40');
});
