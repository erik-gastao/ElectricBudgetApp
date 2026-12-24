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

test('relBR (resumos de Pagamentos): centavos como no Início, zero sem NaN nem -0', () => {
  const ctx = carregar(['relBR', 'fmtBR', 'round2']);
  assert.strictEqual(ctx.relBR(0), 'R$ 0,00');
  assert.strictEqual(ctx.relBR(undefined), 'R$ 0,00');
  assert.strictEqual(ctx.relBR(-0.001), 'R$ 0,00');
  assert.strictEqual(ctx.relBR(12995.67), 'R$ 12.995,67');
  assert.strictEqual(ctx.relBR(0.4), 'R$ 0,40');
});

test('sanitizarNomeArq: caracteres de controle viram espaço', () => {
  const ctx = carregar(['sanitizarNomeArq']);
  assert.strictEqual(ctx.sanitizarNomeArq('Orc\u0000a\u001fb\u007fc.pdf'), 'Orc a b c');
  assert.strictEqual(ctx.sanitizarNomeArq('Ana/Silva: obra'), 'Ana Silva obra');
});

test('valorRelogio: anel de fora 1–12, de dentro 13–00, minutos de 5 em 5 ou livres', () => {
  const ctx = carregar(['valorRelogio'], { REL_FORA: 96, REL_DENTRO: 64 });
  assert.strictEqual(ctx.valorRelogio(0, -96, 'h'), 12);      /* topo, fora */
  assert.strictEqual(ctx.valorRelogio(0, -64, 'h'), 0);       /* topo, dentro = 00 */
  assert.strictEqual(ctx.valorRelogio(96, 0, 'h'), 3);
  assert.strictEqual(ctx.valorRelogio(64, 0, 'h'), 15);
  assert.strictEqual(ctx.valorRelogio(0, 96, 'm'), 30);
  const a = 37 * 6 * Math.PI / 180;                           /* 37 min */
  const dx = 96 * Math.sin(a), dy = -96 * Math.cos(a);
  assert.strictEqual(ctx.valorRelogio(dx, dy, 'm', false), 35);
  assert.strictEqual(ctx.valorRelogio(dx, dy, 'm', true), 37);
});
