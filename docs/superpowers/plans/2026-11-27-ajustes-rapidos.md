# Ajustes rápidos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preço editável no orçamento, nome de PDF padronizado, prorrogar pagamento atrasado e categoria sugerida pelo nome do material.

**Architecture:** Vanilla JS em `app/js/app.js` (sem build). Lógica nova em funções puras de topo (`function nome(...)`) testáveis via `tests/helpers.js` (`carregar([...])` extrai por regex `^function nome(`). UI reaproveita modais existentes (`showVencModal`, `showConfirm`, `showTextoModal`).

**Tech Stack:** JS ES5-style, IndexedDB, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-27-ajustes-rapidos-design.md`

## Global Constraints

- Nome do PDF: `NomeCliente_NomeServico_DDMMAAAA`, sem acento, sem espaço, palavras em CamelCase.
- `atrasado` nunca é persistido — continua derivado de `dataVencimento`.
- Editar preço no orçamento não muda o catálogo sem escolha explícita ("Atualizar catálogo").
- Orçamentos já salvos guardam o preço próprio (`item.preco`); nunca são reescritos por mudança de catálogo.
- Toda gravação via `persistPut` (falha → toast, dado fica na tela).

## Review Focus

- Cliente/serviço com acento, `ç`, `/`, emoji → nome de arquivo só `[A-Za-z0-9_]`.
- Orçamento sem mão de obra → serviço vira "Materiais" (não "Materiais elétricos (3 itens)" com parênteses).
- Prorrogar duas vezes → `vencimentoOriginal` mantém a PRIMEIRA data.
- Preço digitado "0", vazio ou texto → rejeita, mantém preço anterior.
- Nome "Cabo PP 3x2,5" com categoria FIOS removida/renomeada → cai em OUTROS, nunca categoria inexistente.

---

### Task 1: Nome do PDF padronizado

**Files:** Modify `app/js/app.js` (gerador do recibo ~1511, do orçamento ~4654); Test `tests/ajustes.test.js`

**Interfaces:** Produces `nomePdfPadrao(cliente: string, servico: string, dataISO: 'YYYY-MM-DD') -> string` (sem `.pdf`).

- [ ] Teste: `nomePdfPadrao('João da Silva', 'Troca de quadro', '2026-11-27') === 'JoaoDaSilva_TrocaDeQuadro_27112026'`; `nomePdfPadrao('', '', '2026-01-05') === 'Cliente_Servico_05012026'`; `nomePdfPadrao('Ana/Bé 😀', 'Instalação ç', '2026-03-09')` casa `/^[A-Za-z0-9_]+$/`.
- [ ] Rodar `npm test` → FAIL (função não encontrada).
- [ ] Implementar; orçamento usa `resumoOrcamento(o)` (sem mão de obra → `'Materiais'`) e `o.data`, sufixo `_rev N` vira `_Rev2`; recibo usa `p.servico` + data do recebimento, sufixo `_Parcial`. Ambos + `'.pdf'`.
- [ ] `npm test` → PASS. Commit `feat: nome de PDF Cliente_Servico_DDMMAAAA`.

### Task 2: Categoria sugerida pelo nome

**Files:** Modify `app/js/app.js` (novoMaterial/editarMaterial/selectCategoria ~2500-2560), `app/index.html:251` (`oninput`); Test `tests/ajustes.test.js`

**Interfaces:** Produces `sugerirCategoria(nome: string, categorias: string[]) -> string`.

- [ ] Teste: `'Cabo PP 3x2,5'`→`FIOS`; `'Disjuntor 32A'`→`DISJUNTORES`; `'DR 40A'`→`DISJUNTORES`; `'Tomada 20A'`→`TOMADAS`; `'Lâmpada LED'`→`OUTROS`; categoria do usuário `'ILUMINAÇÃO'` + nome `'Luminária iluminação'`→`ILUMINAÇÃO`; se `FIOS` não está em `categorias`, `'Fio 2,5'`→`OUTROS` (ou primeira categoria se OUTROS ausente).
- [ ] Rodar → FAIL. Implementar: normalizar sem acento/minúsculo; palavras inteiras; categorias do usuário primeiro (nome contido), depois mapa padrão.
- [ ] UI: flag `_catManual` (false em novoMaterial, true em editarMaterial e selectCategoria); `oninput` do nome chama `autoCategoriaMaterial()` que marca o chip quando `!_catManual`.
- [ ] `npm test` → PASS. Commit `feat: categoria do material sugerida pelo nome`.

### Task 3: Prorrogar pagamento atrasado

**Files:** Modify `app/js/app.js` (renderPagamentos ~680, showVencModal ~346, detalhe ~5014); `app/index.html:942-952` (título/botão do venc-modal parametrizáveis); Test `tests/ajustes.test.js`

**Interfaces:** Produces `prorrogarVencimento(p: Pagamento, novaData: string) -> Pagamento` (cópia; `vencimentoOriginal = p.vencimentoOriginal || p.dataVencimento`; `dataVencimento = novaData`).

- [ ] Teste: prorrogar `{dataVencimento:'2026-11-10'}` para `'2026-12-10'` → `vencimentoOriginal:'2026-11-10'`; prorrogar de novo para `'2026-12-20'` → `vencimentoOriginal` continua `'2026-11-10'`; original não é mutado.
- [ ] Rodar → FAIL. Implementar.
- [ ] UI: `showVencModal(cb, opts)` com `opts.titulo`/`opts.botao`/`opts.min` (padrão = comportamento atual). Card atrasado ganha botão `PRORROGAR` → modal "Nova data de vencimento" (min = amanhã) → `persistPut('pagamentos', …)` → toast "Vencimento prorrogado para dd/mm" → re-render (pagamentos, home, notificações). Card e detalhe mostram "prorrogado de dd/mm" quando `vencimentoOriginal`.
- [ ] `npm test` → PASS. Commit `feat: prorrogar pagamento atrasado`.

### Task 4: Preço editável no orçamento

**Files:** Modify `app/js/app.js` (renderOrcamento ~3405; nova função junto de alterarQtdMatOrc); Test `tests/ajustes.test.js`

**Interfaces:** Produces `editarPrecoMatOrc(i: number)` (UI) e `aplicarPrecoItem(item, preco: number) -> item` (puro; `round2`; rejeita `!(preco > 0)` devolvendo item intacto).

- [ ] Teste: `aplicarPrecoItem({preco:4.9,qty:10}, 5.456).preco === 5.46`; preço `0`/`NaN` → retorna item com `preco 4.9`.
- [ ] Rodar → FAIL. Implementar.
- [ ] UI: `.orc-item-preco` do material vira tocável (`onclick="editarPrecoMatOrc(i)"`, sublinhado tracejado, aria-label "Editar preço de …"). Abre `showTextoModal` com valor em moeda, valida `moedaParaNumero > 0`. Se o item tem `materialId` existente e preço ≠ catálogo: `showConfirm`-like com "SÓ NESTE ORÇAMENTO" / "ATUALIZAR CATÁLOGO"; o segundo faz `persistPut('materiais', …)`. Re-render totais.
- [ ] `npm test` → PASS. Testar manual no navegador (`python -m http.server 8080 --directory app`). Commit `feat: preço do material editável no orçamento`.

### Task 5: README

- [ ] Chamar agente `readme-updater`; incluir alteração do README no último commit de feature (regra do CLAUDE.md).
