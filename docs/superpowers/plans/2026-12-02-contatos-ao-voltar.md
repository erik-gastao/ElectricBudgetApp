# Contatos ao voltar pro app — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Contato criado/alterado fora do app aparece assim que o app volta pra frente; contato apagado desvincula o cliente.

**Architecture:** A lógica de mesclar a agenda nos clientes sai de `sincronizarContatos` para a função pura `aplicarAgenda` (testável no vm de `tests/helpers.js`). `lerContatosDoAparelho(leve)` passa a devolver `{ contatos, idsBrutos }`; no modo leve não pede `image`. Um listener `appStateChange` dispara `sincronizarContatos(false, true)`.

**Tech Stack:** JS clássico (ES5) em `app/js/app.js`, Capacitor 6, `@capacitor-community/contacts` 6, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-02-contatos-ao-voltar-design.md`

## Global Constraints
- ES5 como o resto de `app.js` (`var`, `function`, sem arrow) — o helper de teste extrai `^function nome(`.
- Cliente nunca é apagado pelo sync; só `contatoId` é limpo (`null`).
- Sync leve não altera `foto` de cliente já espelhado.
- Não desvincular quando a leitura falhou ou `idsBrutos` vazio.
- Logs via `diag(...)` no mesmo estilo dos existentes.

## Review Focus
- Contato sem telefone (descartado da lista) mas ainda na agenda → cliente continua vinculado (teste em Task 1).
- Agenda voltou vazia com clientes vinculados → ninguém desvinculado (teste em Task 1).
- Sync leve com cliente que tem foto → foto preservada (teste em Task 1).
- Voltar pro app enquanto o sync do boot roda → segundo sync ignorado pela trava `_syncEmAndamento` (já existe; checar no código).
- Cliente desvinculado e depois editado no app → `atualizarContatoNoCelular` retorna cedo (já checa `!cli.contatoId`; sem teste novo).

---

### Task 1: `aplicarAgenda` pura + testes

**Files:**
- Modify: `app/js/app.js` (bloco de mescla dentro de `sincronizarContatos`, ~linhas 3617-3675)
- Test: `tests/contatos.test.js` (novo)

**Interfaces:**
- Produces: `function aplicarAgenda(clientes, contatos, idsBrutos, leve, gerarId)` → `{ aGravar: Cliente[], novos: Cliente[], adotados: number, atualizados: number, desvinculados: number }`. Muta `clientes` (push dos novos, edição in-place). `contatos` = itens `{contatoId, nome, telefone, endereco, cidade, foto}`; `idsBrutos` = `string[]` de todos os `contactId` da agenda, antes do filtro. `gerarId()` → id novo.

- [ ] **Step 1: Escrever `tests/contatos.test.js`** com `carregar(['aplicarAgenda'])` e `gerarId` contador. Casos:
  - novo contato → `novos.length === 1`, cliente com `contatoId`, `foto` do contato (ou `''`).
  - órfão de mesmo nome (case-insensitive) sem `contatoId` → adotado, `adotados === 1`, nenhum push.
  - espelhado com telefone diferente → `atualizados === 1`, telefone novo.
  - espelhado igual → `aGravar.length === 0`.
  - `leve=true`, contato sem `foto`, cliente com `foto:'data:x'` → foto preservada, `aGravar.length === 0`.
  - `leve=false`, foto diferente → atualizado.
  - cliente vinculado `contatoId:'9'` fora de `idsBrutos=['1']` → `contatoId === null`, `desvinculados === 1`, está em `aGravar`, continua em `clientes`.
  - `contatoId:'9'` presente em `idsBrutos` mas ausente de `contatos` (sem telefone) → continua `'9'`.
  - `idsBrutos=[]` → `desvinculados === 0`.
- [ ] **Step 2:** `npm test` → FAIL "função não encontrada: aplicarAgenda".
- [ ] **Step 3:** Implementar `aplicarAgenda` movendo a lógica atual (adotar/novo/atualizar) e acrescentando: com `leve`, ignora comparação/escrita de `foto` nos espelhados; desvincular por `idsBrutos` só se `idsBrutos.length > 0`. `sincronizarContatos` passa a chamá-la com `novoId`.
- [ ] **Step 4:** `npm test` → todos PASS.

### Task 2: leitura leve, foto dos novos, listener ao voltar

**Files:**
- Modify: `app/js/app.js` — `lerContatosDoAparelho`, `sincronizarContatos`, novo `sincronizarContatosAoVoltar`, boot (~linha 6422)
- Modify: `README.md` via agente `readme-updater`

**Interfaces:**
- Consumes: `aplicarAgenda` (Task 1).
- Produces: `lerContatosDoAparelho(leve)` → `Promise<{contatos, idsBrutos} | {falha}>`; `sincronizarContatos(interativo, leve)`; `sincronizarContatosAoVoltar()` (registra listener).

- [ ] **Step 1:** `lerContatosDoAparelho(leve)`: projection sem `image` quando `leve`; devolver `{ contatos: lista, idsBrutos: brutos.map(c => String(c.contactId)) }`. Ajustar a checagem `Array.isArray` em `sincronizarContatos` para `doAparelho && doAparelho.contatos`.
- [ ] **Step 2:** Em `sincronizarContatos`, quando `leve` e houver `novos`: para cada um, `C.getContact({ contactId, projection: { image: true } })` → `foto = fotoDaAgenda(res.contact)`; falha só gera `diag`, não aborta. Depois grava como hoje. Mensagem `diag` inclui modo (`boot`/`manual`/`ao voltar`) e `desvinculados`.
- [ ] **Step 3:** `sincronizarContatosAoVoltar()`: via `pluginApp()`, `appStateChange` com `isActive` → `if (capNativo()) sincronizarContatos(false, true)`. Chamar no boot logo após `sincronizarContatos()`.
- [ ] **Step 4:** `npm test` → PASS; `node --check app/js/app.js` sem erro.
- [ ] **Step 5:** Rodar agente `readme-updater`; commit:

```bash
git add app/js/app.js tests/contatos.test.js README.md .gitignore docs/superpowers
git commit -m "feat: contatos sincronizam ao voltar pro app e desvinculam apagados"
```
