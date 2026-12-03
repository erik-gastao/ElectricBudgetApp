# Contatos: sincronizar ao voltar pro app — design (projeto 4)

## Por quê
O usuário adiciona contato fora do app (ou pelo "+", que abre a agenda do celular) e quer vê-lo no app
assim que voltar. Hoje `sincronizarContatos()` roda só no boot, então um app que estava em segundo plano
não vê o contato novo até ser fechado ou até alguém tocar em SINCRONIZAR.

O Android não avisa um app fechado sobre mudança na agenda: o gatilho confiável é o app voltar pra frente.

## Abordagens
- A: sync completo (com fotos) a cada retorno. É simples, mas o app volta muitas vezes (WhatsApp,
  notificações) e ler todas as fotos pesa em agenda grande.
- **B (escolhida): sync leve ao voltar + completo no boot.** Ao voltar, lê nome, telefone e endereço,
  sem foto. Busca a foto (`getContact` com `image`) só dos contatos novos. Foto trocada no celular é
  atualizada no próximo boot.
- C: observador nativo da agenda. Exige código Android novo e não ganha nada sobre o B pra quem usa.

## Comportamento
- Listener `appStateChange` (isActive) dispara o sync leve, silencioso. Reaproveita a trava
  `_syncEmAndamento`. Fora do app nativo, não faz nada.
- O sync leve **não mexe na foto** de cliente já espelhado (sem foto na leitura ≠ foto removida).
- **Contato apagado no celular (decidido): o cliente fica no app** com orçamentos e pagamentos, e só perde
  o vínculo (`contatoId` limpo). Assim a edição dele no app não recria o contato na agenda
  (`atualizarContatoNoCelular` só age com `contatoId`).
  - Segurança (escolha minha): "apagado" é calculado sobre a lista **bruta** de ids devolvida pelo plugin,
    antes do filtro de sem-nome/sem-telefone. Leitura que falhou, ou que veio vazia enquanto existem
    clientes vinculados, não desvincula ninguém.
  - Vale para o sync de boot, o manual e o leve.
- Se a tela de clientes estiver aberta, ela é redesenhada (como já acontece hoje).

## Fora
- Apagar o cliente junto com o contato.
- Atualizar foto trocada no sync leve.
