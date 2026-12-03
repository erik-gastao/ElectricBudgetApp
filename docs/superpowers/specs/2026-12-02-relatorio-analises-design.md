# Relatório / análises — design (projeto 3)

Status: conteúdo e layout aprovados em 2026-12-02. **Implementar junto com o redesign (projeto 6)**,
para a tela já nascer no estilo novo. O estilo visual (cores, tipografia, animações) vem do redesign.

## Por quê
O usuário vai anotar tudo para maximizar o lucro. Ao abrir um mês ele quer saber:
1. se o mês foi melhor que o anterior;
2. quanto sobrou pra ele (lucro);
3. quem está devendo.

## Definições (decididas)
- **Lucro = mão de obra recebida.** Sem tela de gastos: combustível já entra na mão de obra, as
  ferramentas são dele, não tem ajudante, e a sobra de material fica com ele.
- **Material é repasse.** O preço do material no orçamento é o preço de compra (editável, projeto 1).
- **Mês = data do recebimento** (dinheiro que entrou em novembro conta em novembro).
- Pagamento com `orcamentoId`: cada recebimento é dividido entre mão de obra e material na proporção
  do orçamento. *Escolha minha:* o desconto do orçamento sai da mão de obra.
- Pagamento avulso: novo campo opcional "quanto disso foi material?". Vazio conta como tudo mão de obra.
  Os avulsos antigos contam como mão de obra.

## Layout escolhido: B, três abas
- **Mês** — seletor `‹ mês ano ›` (até o 1º mês com dado). Cartão de destaque "Lucro do mês" com a variação
  % em relação ao mês anterior e uma barra mão de obra × material. Cartões: recebido, a receber, ticket
  médio (mão de obra por serviço), taxa de aprovação dos orçamentos (aprovados/enviados). Top clientes
  do mês por mão de obra. Agenda: compromissos concluídos e os que não aconteceram.
- **Quem deve** — cobranças atrasadas e em aberto: nome, valor, dias de atraso ou vencimento. Tocar abre
  o pagamento. As atrasadas vêm primeiro.
- **Ano** — gráfico de lucro de 12 meses com valor nas barras, rolável pra trás. Tocar numa barra abre o
  mês na aba Mês. Top clientes do ano.

Mockup: `.superpowers/brainstorm/*/content/layout.html` (opção B).

## Correções junto
- O resumo geral, que hoje soma tudo desde sempre, passa a ser por mês.
- Rótulos: "PAGAMENTOS" → "cobranças"; "PAGOS" → "quitados". "Recusados" vira a taxa de aprovação.

## Fora (por enquanto)
- Tela de gastos.
- Lucro por tipo de serviço (pode voltar depois).

## Código atual
`renderRelatorio` em `app/js/app.js`, tela `screen-relatorio` em `app/index.html`.
Recebimentos: `recebimentosDe(p)`. Totais do orçamento: `subtotalOrcamento`, `totalMaoDeObra`.
