# Próximos passos — retomar daqui (atualizado em 2026-12-02)

Lista original pedida pelo usuário, dividida em 6 projetos. Status:

| # | Projeto | Status |
|---|---|---|
| 1 | Ajustes rápidos (preço editável no orçamento, nome do PDF `Cliente_Servico_DDMMAAAA`, prorrogar atrasado, categoria automática) | ✅ feito — commit `178b95c` |
| 2 | Compromissos A CONFIRMAR + notificações profissionais | ✅ feito — commit `6347973` |
| 3 | Análises completas (mês a mês, comparar, gráficos anteriores, bugs) | 📐 design aprovado — `docs/superpowers/specs/2026-12-02-relatorio-analises-design.md`; implementar **junto com o 6** |
| 4 | Contatos: sincronizar ao voltar pro app; apagado desvincula | ✅ feito — `c91ed46`, `b8f2290` |
| 5 | Auditoria: compromisso↔cliente por id, perfil do cliente, VER TODOS na home, agendar do orçamento | ✅ feito — `c3bff11`, `e8ab2a6`, `1083a2d` |
| 6 | **Redesign: pesquisa + paleta com psicologia das cores, botões, animações, mockups antes de aplicar** | 📐 design aprovado — `docs/superpowers/specs/2026-12-03-redesign-design.md`; próximo: plano (relatório do 3 nasce no estilo novo) |

"Preços dinâmicos" foi descartado pelo usuário: virou o preço editável no orçamento (projeto 1).

## Pendências fora dos projetos
- **Release v1.10.0 NÃO publicada.** `app/versao.json` segue em 1.9.5, sem tag. Só publicar quando o usuário mandar
  ("sobe a 1.10"): atualizar `ultima`/`notas`/`apk` no mesmo commit da tag `v1.10.0`.
- **Testar no celular** (APK) a parte nativa do projeto 2: lembretes com botões, alarme 30 min, pergunta
  "Como foi?" 2 h depois, resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Retomar aqui: projeto 6 (redesign) + projeto 3 (relatório)
- Fluxo: brainstorming → pesquisa de referências → mockups no navegador (visual companion) → design → plano → implementar.
- Relatório já decidido (layout B em abas: Mês / Quem deve / Ano; lucro = mão de obra). Ver o spec do projeto 3.
- Pendências menores anotadas: toast do SINCRONIZAR conta contato desvinculado como "sincronizado";
  salvar cobrança criada pelo perfil vai pra lista de pagamentos em vez de voltar ao perfil.
- Testar no APK: perfil do cliente novo, agendar do orçamento, contatos aparecendo ao voltar pro app.
