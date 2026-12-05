# Próximos passos — retomar daqui (atualizado em 2026-12-05)

Lista original pedida pelo usuário, dividida em 6 projetos. Status:

| # | Projeto | Status |
|---|---|---|
| 1 | Ajustes rápidos (preço editável no orçamento, nome do PDF `Cliente_Servico_DDMMAAAA`, prorrogar atrasado, categoria automática) | ✅ feito — commit `178b95c` |
| 2 | Compromissos A CONFIRMAR + notificações profissionais | ✅ feito — commit `6347973` |
| 3 | Análises completas (mês a mês, comparar, gráficos anteriores, bugs) | 🔍 implementado na branch `redesign`, aguardando aprovação — spec `docs/superpowers/specs/2026-12-02-relatorio-analises-design.md`; commit `8d09999` |
| 4 | Contatos: sincronizar ao voltar pro app; apagado desvincula | ✅ feito — `c91ed46`, `b8f2290` |
| 5 | Auditoria: compromisso↔cliente por id, perfil do cliente, VER TODOS na home, agendar do orçamento | ✅ feito — `c3bff11`, `e8ab2a6`, `1083a2d` |
| 6 | **Redesign: pesquisa + paleta com psicologia das cores, botões, animações, mockups antes de aplicar** | 🔍 implementado na branch `redesign`, aguardando aprovação — plano `docs/superpowers/plans/2026-12-03-redesign.md`, Tasks 0–11 feitas |

"Preços dinâmicos" foi descartado pelo usuário: virou o preço editável no orçamento (projeto 1).

## Pendências fora dos projetos
- **Release v1.10.0 continua não publicada.** `app/versao.json` segue em 1.9.5, sem tag. Só publicar quando o usuário mandar
  ("sobe a 1.10"): atualizar `ultima`/`notas`/`apk` no mesmo commit da tag `v1.10.0`.
- **Testar no celular** (APK) a parte nativa do projeto 2: lembretes com botões, alarme 30 min, pergunta
  "Como foi?" 2 h depois, resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Redesign pronto na branch `redesign` (não enviada pro GitHub): falta o usuário ver e aprovar
Próximo passo (decidido em 2026-12-05: manter a branch até testar): o usuário testa o APK da branch no celular
(voltar do Android, teclado nos formulários, abrir/compartilhar PDF, relatório) e depois decide o merge na `main`
e a release v1.10.0. Botões ficaram em CAIXA ALTA de propósito (design só pedia letra normal nos títulos).
Plano: `docs/superpowers/plans/2026-12-03-redesign.md`. Fluxo usado: um agente implementa cada task, outro revisa, e
depois o resultado é conferido no navegador.

| Task | Status |
|---|---|
| 0–2 Branch, funções do Início, tokens/paleta + Inter | ✅ `f1092ea`, `fa546ae`, `e0e1138` |
| 3 Ícones SVG no lugar dos emojis | ✅ `4471138`, `a3769fe` |
| 4 Barra de abas + menu do + + pilha por aba | ✅ `1ca0c82` |
| 5 Início como painel do dia | ✅ `a8b0acb` |
| 6 Agenda, Orçamentos, Pagamentos | ✅ `64d7342`, `56881af` |
| 7 Formulários, detalhes, modais | ✅ `8027774` |
| 8 Animações (+ correções do revisor) | ✅ `0333390`, `87e5d34` |
| 9 PDF de orçamento e recibo com a cara do app | ✅ `05fb0a6`, `444ec37`, `1e6e77e` |
| 10 Relatório (projeto 3: abas Mês / Quem deve / Ano; lucro = mão de obra) | ✅ `8d09999`, `81fb0cd` |
| 11 Documentação e conferência final | ✅ SPEC §9, README e próximos passos; `app/sw.js` em `electricbudget-v30` |
| Revisão final da branch + correções | ✅ `e7ade83` (voltar após salvar pelo +, EM ABERTO com centavos, contraste, byte NUL no app.js, barras do Ano), README `34af2a0` |

- Pendência menor: vírgula faltando antes de "notificações" na seção Testes do README.
- Pendências menores anotadas: toast do SINCRONIZAR conta contato desvinculado como "sincronizado";
  salvar cobrança criada pelo perfil vai pra lista de pagamentos em vez de voltar ao perfil.
- Testar no APK: perfil do cliente novo, agendar do orçamento, contatos aparecendo ao voltar pro app.
