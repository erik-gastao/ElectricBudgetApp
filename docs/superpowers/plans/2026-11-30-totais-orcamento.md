# Totais do orçamento numa função só — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma função pura `totaisOrcamento(o)` calcula todos os totais do orçamento; PDF, editor e detalhe só exibem o que ela devolve.

**Architecture:** Tudo em `app/js/app.js` (script clássico, funções globais, sem build). A função nova fica junto das funções de total existentes (~linha 3983). `subtotalOrcamento`/`descontoOrcamento`/`totalOrcamento` passam a delegar a ela, mantendo assinatura. Testes extraem funções por nome via `tests/helpers.js` (`carregar([...nomes])`) e rodam em `vm`, sem DOM.

**Tech Stack:** JavaScript ES5 (var/function), `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-30-totais-orcamento-design.md`

## Global Constraints

- Nenhum centavo diferente do que o app mostra hoje; textos e layout do PDF inalterados.
- Estilo ES5 do arquivo: `var`, `function`, sem arrow/const em `app.js`.
- Toda função usada por teste precisa ser declaração `function nome(` no início da linha (o extrator de `tests/helpers.js` depende disso).
- Sem release, sem mudar `app/versao.json`.

## Review Focus

- Desconto maior que o subtotal (modo `valor` 1000 sobre 142,50) → abatimento travado no subtotal, total 0. Teste na Task 1.
- Modo `final` acima do subtotal (cobrar 200 de 142,50) → abatimento 0, nunca acréscimo. Teste na Task 1.
- Soma de centavos com float (3 × 0,15 × 0,25) → 0,12 exato, não 0,12000000000000001. Teste na Task 1.
- Orçamento sem `materiais`/`maoDeObra` (campos ausentes, dados antigos) → zeros, sem exceção. Teste na Task 1.
- Item de mão de obra antigo sem `qty` → vale 1 (já coberto por teste existente; manter passando).

---

### Task 1: `totaisOrcamento` e delegação das funções existentes

**Files:**
- Modify: `app/js/app.js:3982-4045` (bloco subtotal/desconto/total)
- Test: `tests/orcamento.test.js`

**Interfaces:**
- Produces:
  - `totaisOrcamento(o) -> { materiais: number, maoDeObra: number, subtotal: number, desconto: number, total: number }` — todos com `round2`.
  - `abatimentoDesconto(desconto, subtotal) -> number` — regra atual de `descontoOrcamento` (modos `valor`/`percent`/`final`, travado entre 0 e subtotal), recebendo o subtotal pronto. Evita recursão.
  - `subtotalOrcamento(o)`, `descontoOrcamento(o)`, `totalOrcamento(o)` mantidas, agora devolvendo os campos correspondentes de `totaisOrcamento(o)`.
  - Adicionar `'totaisOrcamento', 'abatimentoDesconto'` à lista `BASE` em `tests/orcamento.test.js`.

- [ ] **Step 1: Write the failing tests**

Fixture `orcMisto`: `materiais: [{ nome: 'Cabo', unit: 'metro', preco: 12.5, qty: 3 }]` (37,50), `maoDeObra: [{ nome: 'Tomada', valor: 30, qty: 3, adicional: 15 }]` (105,00).

```js
test('totaisOrcamento: linhas, subtotal e cada modo de desconto', () => {
  const ctx = carregar(BASE);
  const com = (desconto) => ctx.totaisOrcamento(Object.assign({}, orcMisto, { desconto }));
  assert.deepStrictEqual(com(null), { materiais: 37.5, maoDeObra: 105, subtotal: 142.5, desconto: 0, total: 142.5 });
  assert.strictEqual(com({ tipo: 'valor', valor: 50 }).total, 92.5);
  assert.strictEqual(com({ tipo: 'percent', valor: 10 }).desconto, 14.25);
  assert.strictEqual(com({ tipo: 'percent', valor: 10 }).total, 128.25);
  assert.strictEqual(com({ tipo: 'final', valor: 100 }).desconto, 42.5);
  assert.strictEqual(com({ tipo: 'final', valor: 200 }).desconto, 0);      // nunca acréscimo
  assert.strictEqual(com({ tipo: 'valor', valor: 1000 }).desconto, 142.5); // travado no subtotal
  assert.strictEqual(com({ tipo: 'valor', valor: 1000 }).total, 0);
});

test('totaisOrcamento: centavos exatos e orçamento sem itens', () => {
  const ctx = carregar(BASE);
  assert.strictEqual(ctx.totaisOrcamento(orcCentavos).materiais, 0.12);
  assert.deepStrictEqual(ctx.totaisOrcamento({}), { materiais: 0, maoDeObra: 0, subtotal: 0, desconto: 0, total: 0 });
});

test('funções antigas devolvem o mesmo que totaisOrcamento', () => {
  const ctx = carregar(BASE);
  const o = Object.assign({}, orcMisto, { desconto: { tipo: 'percent', valor: 10 } });
  const t = ctx.totaisOrcamento(o);
  assert.strictEqual(ctx.subtotalOrcamento(o), t.subtotal);
  assert.strictEqual(ctx.descontoOrcamento(o), t.desconto);
  assert.strictEqual(ctx.totalOrcamento(o), t.total);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test`
Expected: FAIL com "função não encontrada: totaisOrcamento".

- [ ] **Step 3: Implement** `abatimentoDesconto(desconto, subtotal)` (corpo movido de `descontoOrcamento`), `totaisOrcamento(o)` (materiais = `round2` da soma de `round2(preco*qty)`; mão de obra = `totalMaoDeObra`; subtotal = `round2(mat+mob)`; desconto = `abatimentoDesconto(o && o.desconto, subtotal)`; total = `round2(subtotal - desconto)`), e reescrever `subtotalOrcamento`/`descontoOrcamento`/`totalOrcamento` como uma linha cada. `descontoLabel` segue usando `descontoOrcamento`/`subtotalOrcamento`. Aceitar `o` sem `materiais`/`maoDeObra` (`|| []`).

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: todos passam (os 18 antigos + 3 novos).

- [ ] **Step 5: Commit**

```bash
git add app/js/app.js tests/orcamento.test.js
git commit -m "refactor: totaisOrcamento centraliza os totais do orçamento"
```

---

### Task 2: PDF, editor e detalhe usam `totaisOrcamento`

**Files:**
- Modify: `app/js/app.js` — `gerarPdfOrcamento` (~5287-5323 e título em ~5364), `renderOrcamento` (~4166-4169), atualização do resumo de desconto do editor (~4496-4507), `renderOrcDetalhe` (~5631-5646)
- Test: `tests/orcamento.test.js`

**Interfaces:**
- Consumes: `totaisOrcamento(o)` da Task 1.
- Adicionar `'totaisOrcamento', 'abatimentoDesconto'` à lista de funções carregadas em `ctxPdf` (já herda de `BASE` se adicionado lá).

- [ ] **Step 1: Write the failing test**

```js
test('PDF: cada linha da caixa de totais é igual a totaisOrcamento', () => {
  [null, { tipo: 'valor', valor: 50 }, { tipo: 'percent', valor: 10 }, { tipo: 'final', valor: 100 }].forEach((desconto) => {
    const textos = [];
    const ctx = ctxPdf([], textos);
    const o = Object.assign({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [] }, orcMisto, { desconto });
    ctx.gerarPdfOrcamento(o);
    const t = ctx.totaisOrcamento(o);
    const depois = (rotulo) => textos[textos.lastIndexOf(rotulo) + 1];
    assert.strictEqual(depois('MATERIAIS'), ctx.moedaPdf(t.materiais));
    assert.strictEqual(depois('MÃO DE OBRA'), ctx.moedaPdf(t.maoDeObra));
    assert.strictEqual(depois('TOTAL'), ctx.moedaPdf(t.total));
    if (t.desconto > 0) {
      assert.strictEqual(depois('SUBTOTAL'), ctx.moedaPdf(t.subtotal));
      assert.ok(textos.includes('- ' + ctx.moedaPdf(t.desconto)));
    }
  });
});

test('PDF não recalcula: usa totaisOrcamento', () => {
  const textos = [];
  const ctx = ctxPdf([], textos);
  ctx.totaisOrcamento = () => ({ materiais: 1, maoDeObra: 2, subtotal: 3, desconto: 0, total: 7 });
  ctx.gerarPdfOrcamento(Object.assign({ data: '2026-10-22', status: 'enviado', clienteId: 'c', fotos: [] }, orcMisto));
  assert.strictEqual(textos[textos.lastIndexOf('TOTAL') + 1], 'R$ 7,00');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test`
Expected: o primeiro pode já passar (comportamento igual); o segundo FALHA mostrando `R$ 142,50` — prova que o PDF ainda calcula por conta própria.

- [ ] **Step 3: Implement** — em `gerarPdfOrcamento`, trocar `totalMat`/`totalMob`/`subtotal`/`abatimento` por `var t = totaisOrcamento(o);` e usar `t.materiais`, `t.maoDeObra`, `t.subtotal`, `t.desconto`, `t.total` (inclusive no `titulo` do `entregarPdf`). Fazer o mesmo em `renderOrcamento`, no bloco do editor (~4496) e em `renderOrcDetalhe`, removendo os `reduce` inline. Nenhum texto ou id de elemento muda.

- [ ] **Step 4: Run tests and confirm no inline sums remain**

Run: `npm test` → todos passam.
Run: `grep -an "round2(m.preco \* m.qty)" app/js/app.js` → aparece só dentro de `totaisOrcamento` e na linha do item do PDF (total da linha, `~5248`).

- [ ] **Step 5: Commit**

```bash
git add app/js/app.js tests/orcamento.test.js
git commit -m "refactor: PDF e telas do orçamento leem totaisOrcamento"
```
