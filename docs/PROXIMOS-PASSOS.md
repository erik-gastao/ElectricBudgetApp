# Próximos passos — retomar daqui (salvo em 2026-11-27)

Lista original pedida pelo usuário, dividida em 6 projetos. Status:

| # | Projeto | Status |
|---|---|---|
| 1 | Ajustes rápidos (preço editável no orçamento, nome do PDF `Cliente_Servico_DDMMAAAA`, prorrogar atrasado, categoria automática) | ✅ feito — commit `178b95c` |
| 2 | Compromissos A CONFIRMAR + notificações profissionais | ✅ feito — commit `6347973` |
| 3 | **Análises completas (mês a mês, comparar, gráficos anteriores, bugs)** | ⏸ **em brainstorm — retomar aqui** |
| 4 | Contatos: sincronizar ao abrir o app (Android não avisa com app fechado; reler no boot/resume) | a fazer |
| 5 | Auditoria: itens/botões/funções incompletas ou sem ligação com outras | a fazer |
| 6 | Redesign: pesquisa + paleta com psicologia das cores, botões, animações, mockups antes de aplicar | a fazer (por último) |

"Preços dinâmicos" foi descartado pelo usuário: virou o preço editável no orçamento (projeto 1).

## Pendências fora dos projetos
- **Release v1.10.0 NÃO publicada.** `app/versao.json` segue em 1.9.5, sem tag. Só publicar quando o usuário mandar
  ("sobe a 1.10"): atualizar `ultima`/`notas`/`apk` no mesmo commit da tag `v1.10.0`.
- **Testar no celular** (APK) a parte nativa do projeto 2: lembretes com botões, alarme 30 min, pergunta
  "Como foi?" 2 h depois, resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Projeto 3 — onde paramos

Fluxo: brainstorming (superpowers) → design em `docs/superpowers/specs/` → plano → implementar → readme-updater → commit.

**Achados na tela atual** (`renderRelatorio` em `app/js/app.js`, tela `screen-relatorio` em `app/index.html`):
- Cartões "RESUMO GERAL" somam tudo desde sempre — não há seletor de mês.
- Gráfico "RECEITA MENSAL": fixo nos últimos 6 meses, sem valor nas barras, sem navegar para meses anteriores
  (soma recebimentos pela data do recebimento — isso está certo).
- Top clientes: só 3, desde sempre.
- Rótulos confusos: "PAGAMENTOS" conta cobranças; "PAGOS" mistura quitado; "RECUSADOS" sem taxa de aprovação.
- Dado ignorado: separação **material × mão de obra** (o orçamento guarda; material é repasse, mão de obra é o ganho real).
- Agenda fora do relatório (concluídos / não aconteceu por mês).

**Pergunta feita:** "quando você abrir o relatório de um mês, o que quer descobrir ou decidir?" — exemplos dados:
saber se o mês foi melhor que o anterior, quanto sobrou para você, quem está devendo.
**Resposta do usuário:** "isso" — entendido como: **os três** (comparar com mês anterior, quanto sobrou = mão de obra,
quem deve). Confirmar essa leitura em 1 linha ao retomar, depois apresentar as abordagens.

Ideias levantadas para o design (ainda não aprovadas): seletor de mês com ‹ ›; cartões do mês com variação % vs mês
anterior; recebido dividido em mão de obra × material; ticket médio; taxa de aprovação de orçamentos; quem deve
(atrasados) no topo; gráfico 12 meses rolável com valores; top clientes do mês e do ano; compromissos concluídos /
não aconteceu no mês.
