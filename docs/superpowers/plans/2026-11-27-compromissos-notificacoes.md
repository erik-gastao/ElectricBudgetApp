# Compromissos perdidos + notificações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compromisso passado sem resolução vira "A CONFIRMAR" com resolução em 1 toque (app e notificação), mais lembretes enxutos/configuráveis, resumo da manhã, cobrança escalonada e horário de silêncio.

**Architecture:** Tudo em `app/js/app.js` (padrão do projeto: arquivo único, funções de topo). Regras em funções puras testáveis via `tests/helpers.js`; camada nativa (`@capacitor/local-notifications`) só consome os planos que elas devolvem. Estado "a confirmar" derivado, nunca salvo.

**Tech Stack:** JS ES5-style, IndexedDB, Capacitor 6 LocalNotifications, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-27-compromissos-notificacoes-design.md`

## Global Constraints

- Tolerância "a confirmar": **2 h** após data+hora.
- Lembretes padrão: **[1440, 60, 30]** min; opções: 1440, 720, 360, 120, 60, 30 (30 = alarme, canal `eb-alarme`).
- Acompanhamento: data+hora+**120 min**. Snooze: **+15 min**, nunca depois do horário do compromisso.
- Resumo: padrão **ligado, 07:00**. Silêncio padrão **22:00–07:00**. Alarme de 30 min ignora silêncio.
- Cobrança: dias de atraso **1, 3, 7, 14, 21, …** às **09:00**; toggle `notif-atraso` passa a vir ligado.
- Cores: A CONFIRMAR âmbar (`#FFF1D6`/`#92400e`, mesmo do pendente); vermelho só para dinheiro atrasado.
- IDs de notificação: agendamento `hash*10 + i` (i 0–5 offsets, 6 acompanhamento, 7 snooze); cobrança `2000000 + hash*10 + passo(0–9)`; resumo `3000000 + 0|1` (hoje/amanhã); update `1000001` (existente).
- `registerActionTypes` chamado UMA vez com todos os tipos: `EB_UPDATE`, `EB_LEMBRETE`, `EB_ACOMP`, `EB_COBRAR`; um listener despacha por `extra.tipo`.
- Toda gravação via `persistPut`.

## Review Focus

- Compromisso sem hora / hora inválida → `statusAgendamento` trata como 00:00, não quebra.
- Concluir → desfazer → volta a "a confirmar" se já passou (não "futuro").
- Editar data de um "não aconteceu" para o futuro → limpa `naoAconteceu`, reagenda lembretes.
- Silêncio que atravessa meia-noite (22→07) e silêncio desligado (ini == fim) → `ajustarSilencio` correto nos dois.
- Pagamento quitado/prorrogado → avisos de cobrança agendados cancelados (sem cobrar quem pagou).

---

### Task 1: Estado do compromisso + resolução no app + migração

**Files:** Modify `app/js/app.js` (renderAgenda ~2051, renderHomeAgenda ~2105, abrirDetalheAgendamento ~2187, toggleConcluidoAgendamento ~2244, salvarAgendamento ~2327, boot ~5850); `app/index.html` (detalhe do agendamento: botões NÃO ACONTECEU / REAGENDAR; home: container `home-atencao`); `app/style.css`. Test `tests/notificacoes.test.js`.

**Interfaces — Produces:**
- `dataHoraMs(ag) -> number` (local; hora inválida = 00:00)
- `statusAgendamento(ag, agoraMs) -> 'concluido'|'nao_aconteceu'|'a_confirmar'|'hoje'|'futuro'` ('hoje' = mesmo dia ainda dentro da tolerância ou futuro no dia)
- `agendamentosAConfirmar(lista, agoraMs) -> ag[]` ordenado do mais antigo
- `resolverAgendamento(id, resultado: 'concluido'|'nao_aconteceu', motivo?)` (UI+persist; limpa o campo oposto; chama `agendarNotificacoesAg`, re-render agenda/home/sino)

- [ ] Teste: agora = 2026-11-27 12:00. `{data:'2026-11-27',hora:'09:00'}`→`a_confirmar` (passou 3h); `hora:'11:00'`→`hoje`; `hora:'15:00'`→`hoje`; `data:'2026-11-28'`→`futuro`; `concluido:true` passado→`concluido`; `naoAconteceu:true`→`nao_aconteceu`; `hora:''` em 2026-11-26→`a_confirmar`. `agendamentosAConfirmar` devolve só os `a_confirmar`, mais antigo primeiro.
- [ ] `npm test` → FAIL. Implementar funções puras.
- [ ] UI: badge `A CONFIRMAR` + linha de botões **CONCLUÍDO · REAGENDAR · NÃO ACONTECEU** (stopPropagation) nos cards da agenda e no detalhe; `nao_aconteceu` com classe `.nao-aconteceu` (riscado, opacidade 0.55) e motivo no detalhe. NÃO ACONTECEU abre `showTextoModal('Motivo (opcional)', '', ()=>null, cb)`. REAGENDAR = `abrirDetalheAgendamento` + `editarAgendamento()`.
- [ ] Home: bloco `PRECISA DE ATENÇÃO` no topo de `home-agenda-list` listando até 3 `a_confirmar` (+ "ver todos" → agenda).
- [ ] `salvarAgendamento`: preserva `naoAconteceu`/`motivo`, mas se data ou hora mudou, zera `naoAconteceu`, `motivo` e `concluido`.
- [ ] Migração no boot (após loadAll): se `preferencias.migrouAConfirmar` ausente e há `a_confirmar`, `showConfirm('Você tem N compromissos passados sem marcação. Marcar todos como concluídos?', concluirTodos, nada, {ok:'MARCAR TODOS', cancelar:'RESOLVER DEPOIS', neutro:true})`; grava flag nos dois caminhos; sem pendentes grava flag direto.
- [ ] `npm test` → PASS; verificação no navegador. Commit `feat: compromisso passado vira A CONFIRMAR com resolução em 1 toque`.

### Task 2: Central "Precisa de atenção" + badge

**Files:** Modify `app/js/app.js` (listaNotificacoes ~1606, renderNotificacoes ~1661, atualizarBadgeSino ~1687). Test `tests/notificacoes.test.js`.

**Interfaces:** Consumes `agendamentosAConfirmar`. `listaNotificacoes()` itens ganham `grupo: 'ATENÇÃO'` e opcional `botoes: [{rotulo, acao}]`.

- [ ] Teste (ctx com `agendamentos`, `pagamentos`, `orcamentos`, stubs `hojeLocal`, `Date.now`, `clienteNome`, `fmtBR`, `statusPagamento`, `saldoPagamento`): um `a_confirmar` e um atrasado → ambos `grupo 'ATENÇÃO'`; compromisso concluído de hoje não aparece; badge conta ATENÇÃO + HOJE (função pura `contarBadge(itens) -> number`).
- [ ] Rodar → FAIL. Implementar; ordem de grupos `ATENÇÃO`, `HOJE`, `PRÓXIMOS DIAS`; compromisso de hoje só se não resolvido; botões inline CONCLUÍDO / NÃO ACONTECEU (a confirmar) e COBRAR / PRORROGAR (atrasado).
- [ ] `npm test` → PASS. Commit `feat: central de notificações com Precisa de atenção`.

### Task 3: Preferências (lembretes, silêncio, resumo)

**Files:** Modify `app/index.html` (perfil, seção CONFIGURAÇÕES ~729: rótulo do toggle agenda vira "Lembretes de agenda"; chips de antecedência; inputs `type=time` para resumo e silêncio; toggle `notif-resumo` ligado; `notif-atraso` com classe `on`); `app/js/app.js`. Test `tests/notificacoes.test.js`.

**Interfaces — Produces:**
- `prefsNotif` global `{ offsets:number[], silencio:{ini:'HH:MM',fim:'HH:MM'}, resumoHora:'HH:MM' }` + `carregarPrefsNotif() -> Promise`, `salvarPrefsNotif()` (key `prefsNotif`; após salvar chama `reagendarTodasNotificacoes()`).
- `emSilencio(ms, silencio) -> bool`; `ajustarSilencio(ms, silencio) -> ms` (dentro do silêncio → próximo `fim`; fora → igual; `ini === fim` → silêncio desligado).

- [ ] Teste: silêncio 22:00–07:00: 23:30 → true e ajusta p/ 07:00 do dia seguinte; 06:59 → true, ajusta p/ 07:00 mesmo dia; 07:00 → false; 21:59 → false. Silêncio 13:00–14:00: 13:30 → 14:00 mesmo dia. `ini===fim` → nunca silêncio.
- [ ] Rodar → FAIL. Implementar puras + UI (chips toggláveis, mínimo 1 antecedência; erro "Escolha ao menos um lembrete.").
- [ ] `npm test` → PASS. Commit `feat: preferências de lembretes, silêncio e resumo`.

### Task 4: Lembretes nativos + acompanhamento + ações

**Files:** Modify `app/js/app.js` (`_NOTIF_OFFSETS` ~1795, agendarNotificacoesAg ~1904, cancelarNotificacoesAg, prepararNotifUpdate ~4310, criarCanaisNotif; boot). Test `tests/notificacoes.test.js`.

**Interfaces — Produces:**
- `planoNotificacoesAg(ag, prefs, agoraMs) -> [{ id, at:ms, tipo:'lembrete'|'alarme'|'acomp', titulo, corpo, canal }]` — offsets de `prefs.offsets` (índice i = posição em `[1440,720,360,120,60,30]`), só futuros, lembretes passam por `ajustarSilencio` e são descartados se ficarem ≥ horário do compromisso; alarme (30) ignora silêncio; acompanhamento em +120 min: se em silêncio, **não agenda** (vai pro resumo); nada se `notifOn===false`, `concluido` ou `naoAconteceu`.
- `prepararAcoesNotif()` substitui o registro em `prepararNotifUpdate`: registra os 4 tipos; ações `EB_LEMBRETE`: `adiar15` "Lembrar em 15 min", `concluir` "Concluído"; `EB_ACOMP`: `concluir` "Concluído", `nao` "Não aconteceu"; `EB_COBRAR`: `cobrar` "Cobrar no WhatsApp". Listener: `extra.tipo` ∈ `update|ag|cobranca`; `ag` + `concluir` → `resolverAgendamento(id,'concluido')`; `nao` → `resolverAgendamento(id,'nao_aconteceu')`; `adiar15` → agenda id `hash*10+7` em now+15min (se < horário); corpo sem ação → `abrirDetalheAgendamento(id)`; `cobranca` → `cobrarPagamento(id)`.

- [ ] Teste: ag 2026-11-28 10:00, agora 2026-11-27 09:00, prefs padrão + silêncio 22–07 → ids `[b*10+0, b*10+4, b*10+5, b*10+6]`, at = 27/11 10:00, 28/11 09:00, 28/11 09:30, 28/11 12:00. Ag 2026-11-28 07:30 com offset 60: lembrete 06:30 cai no silêncio → ajustado 07:00 (< 07:30, mantém); alarme 07:00 mantém. Ag 21:00 → acompanhamento 23:00 em silêncio → ausente. Ag `concluido` → `[]`.
- [ ] Rodar → FAIL. Implementar; `agendarNotificacoesAg` usa o plano; cancelar cobre i 0–7.
- [ ] `npm test` → PASS. Commit `feat: lembretes com ações e pergunta pós-compromisso`.

### Task 5: Resumo da manhã

**Files:** Modify `app/js/app.js`. Test `tests/notificacoes.test.js`.

**Interfaces — Produces:**
- `textoResumoDia(dataISO, agendamentos, pagamentos, agoraMs) -> {titulo, corpo} | null` — conta compromissos do dia não resolvidos, `a_confirmar` (de qualquer dia anterior) e "a receber" = saldo vencendo no dia + saldo atrasado; `null` se tudo zero. Título `'Seu dia: ' + dd/mm`; corpo partes não-zero unidas por ' · ' ex. `'2 compromissos · 1 a confirmar · R$ 350,00 a receber'`.
- `agendarResumos()` — se toggle `notif-resumo` ligado, agenda ids 3000000/3000001 para hoje (se a hora ainda não passou) e amanhã às `prefs.resumoHora`; cancela antes. Chamado no boot, em `appStateChange` ativo e após salvar agendamento/pagamento.

- [ ] Teste: 2 compromissos no dia + 1 a confirmar ontem + pagamento R$ 200 vence no dia + R$ 150 atrasado → corpo `'2 compromissos · 1 a confirmar · R$ 350,00 a receber'`; dia vazio → `null`; 1 compromisso → singular `'1 compromisso'`.
- [ ] Rodar → FAIL. Implementar (usar `fmtBR`, `statusAgendamento`, `saldoPagamento`).
- [ ] `npm test` → PASS. Commit `feat: resumo da manhã`.

### Task 6: Cobrança escalonada

**Files:** Modify `app/js/app.js` (prorrogarPagamento, aplicarRecebimento, desfazerRecebimento, criação de pagamento; boot), `app/index.html:739` (`notif-atraso` ligado). Test `tests/notificacoes.test.js`.

**Interfaces — Produces:**
- `diasCobranca(dataVencimento, hojeISO, horizonteDias) -> string[]` — datas ISO com atraso 1, 3, 7, 14, 21… que caem em `[hoje, hoje+horizonte]`.
- `agendarCobrancas(p)` / `cancelarCobrancas(p)` — até 10 passos, às 09:00 (via `ajustarSilencio`), horizonte 60 dias, só se toggle `notif-atraso` e saldo > 0; `extra {tipo:'cobranca', id}`, `actionTypeId EB_COBRAR`, canal `eb-lembrete`.

- [ ] Teste: venc 2026-11-20, hoje 2026-11-27, horizonte 30 → `['2026-11-27','2026-12-04','2026-12-11','2026-12-18','2026-12-25']` (dias 7,14,21,28,35); venc 2026-11-26 hoje 2026-11-27 → começa com `'2026-11-27'`(1) e `'2026-11-29'`(3).
- [ ] Rodar → FAIL. Implementar; reagendar em todo ponto que muda saldo/vencimento; `reagendarTodasNotificacoes` inclui pagamentos e resumos.
- [ ] `npm test` → PASS. Commit `feat: cobrança escalonada de atrasados`.

### Task 7: Verificação + README

- [ ] `node --check app/js/app.js`; `npm test` todo verde.
- [ ] Navegador (`python -m http.server --directory app`): criar compromisso passado → A CONFIRMAR na agenda/home/central; concluir, não aconteceu, reagendar; migração aparece uma vez; prefs persistem após reload.
- [ ] Agente `readme-updater`; commit junto. Sem tag/versao.json (release só quando o usuário pedir).
