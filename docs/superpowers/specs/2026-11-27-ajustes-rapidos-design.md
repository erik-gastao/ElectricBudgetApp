# Ajustes rápidos — design (aprovado 2026-11-27)

Primeiro de 6 projetos pedidos (ordem: ajustes rápidos → compromissos/notificações
→ análises → contatos ao abrir → auditoria de incompletos → redesign).

## Intenção
Eletricista paga preços diferentes por material (sobretudo fios) a cada compra.
Quer ajustar o preço na mão no orçamento — **preço automático/dinâmico foi
rejeitado** ("fica ruim"). Junto: nome de PDF padronizado, prorrogar atrasados,
categoria sugerida pelo nome do material.

## Approaches (preço editável)
- **A (escolhida):** tocar no preço da linha abre modal; ao salvar pergunta
  "Só neste orçamento" / "Atualizar catálogo". Mesmo padrão do ✎ da mão de obra.
- B: input de preço sempre visível na linha — linha já apertada no celular.
- C: editar só no catálogo — lento, e mexe no catálogo sem querer.

## Design
1. **Preço editável no orçamento** — item do orçamento guarda o próprio `preco`
   (já guarda); edição altera só ele; opção explícita de propagar ao material
   do catálogo (`materialId`). Orçamentos salvos não mudam.
2. **Nome do PDF** — sugerido `NomeCliente_NomeServico_DDMMAAAA` (sem acento/
   espaço, palavras em CamelCase). Recibo segue o padrão. Modal de nome continua
   permitindo editar.
3. **Prorrogar atrasado** — botão PRORROGAR no pagamento atrasado; escolhe nova
   data; guarda `vencimentoOriginal` (primeira data) e exibe "prorrogado de dd/mm".
   `atrasado` continua derivado.
4. **Categoria automática** — palavras-chave no nome pré-selecionam a categoria
   no cadastro de material enquanto o usuário não escolheu manualmente.
   fio/cabo/eletroduto/conduite → FIOS; disjuntor/DR/DPS → DISJUNTORES;
   tomada/interruptor/plug(ue) → TOMADAS; senão OUTROS. Categorias criadas pelo
   usuário casam pelo próprio nome.

## Fica a critério do builder
Layout do modal, texto exato dos botões, onde exibir "prorrogado de".
