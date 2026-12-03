# Compromisso ligado ao cliente pelo id — design curto (projeto 5, item 1)

## Por quê
O compromisso guarda só o **nome** do cliente (`a.cliente`). Quando o nome muda (edição no app ou sync
da agenda), os compromissos antigos se soltam: perdem o avatar e o link pro perfil, ficam fora da exclusão
em cascata e ficariam fora da agenda do relatório (projeto 3). Aprovado pelo usuário: ligar pelo id e
converter os antigos pelo nome.

## Abordagens
- **Escolhida: `clienteId` + nome guardado como reserva.** O compromisso ganha `clienteId`. O `cliente`
  (nome) continua sendo gravado: serve de reserva pra cliente digitado à mão (o seletor aceita nome sem
  cadastro) e pra backups antigos.
- Trocar `cliente` por `clienteId` de vez: quebra cliente digitado à mão e backups antigos. Descartada.

## Comportamento
- `salvarAgendamento` grava `clienteId = pickerClienteId('ag')` (vazio se digitado à mão) e `cliente` = nome.
- O nome exibido em listas, detalhe, busca e notificações vem do cadastro (`clienteById`) e cai no nome
  guardado quando não há cadastro: `nomeClienteAg(a)`.
- O cliente do compromisso (avatar, perfil, "criar orçamento", edição) é buscado por id, com o nome como
  reserva: `clienteDoAg(a)`.
- **Conversão (escolha minha):** `vincularAgendamentos(agendamentos, clientes)` (pura) roda em todo boot
  e depois de importar backup. Compromisso sem `clienteId` recebe o id do cliente de **mesmo nome**
  (sem diferença de maiúsculas e espaços), só quando há **exatamente um** cliente com esse nome; com
  homônimos fica sem vínculo. Compromisso já vinculado tem o nome guardado atualizado se o cliente foi
  renomeado. Devolve a lista do que mudou, pra gravar e reagendar as notificações nativas (que levam o
  nome no texto).
- Exclusão em cascata do cliente: compromissos com `clienteId` igual, ou sem `clienteId` e com o mesmo nome.
- `salvarCliente`, ao renomear, roda `vincularAgendamentos` pra atualizar o nome guardado e as notificações.

## Fora
- Detecção de dados de demonstração (`_ehAgendamentoDemo`) continua pelo nome, de propósito.

## Plano (pequeno, execução direta)
1. Testes em `tests/agenda-cliente.test.js` para `vincularAgendamentos`, `nomeClienteAg`,
   `agendamentosDoCliente(c, agendamentos)`: vincula por nome único; homônimo não vincula; já vinculado
   renomeado atualiza `cliente`; digitado à mão sem cadastro segue sem id; filtro da cascata pega por id e
   por nome sem id, mas não pega outro cliente de mesmo nome que tem id diferente.
2. Implementar as funções e trocar os usos de `a.cliente` (detalhe, listas, busca, notificações,
   criarOrcamentoDoCompromisso, editarAgendamento, excluirCliente).
3. Ligar `vincularAgendamentos` no boot, após importar backup e em `salvarCliente`.
4. `npm test`, `node --check`, readme-updater se couber, commit.
