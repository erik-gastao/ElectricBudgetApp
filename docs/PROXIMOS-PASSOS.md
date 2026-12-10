# Próximos passos — retomar daqui (atualizado em 2026-12-10)

Os 6 projetos da lista original (ajustes rápidos, compromissos e notificações, análises/relatório, contatos,
auditoria cliente↔compromisso, redesign) estão prontos e foram lançados até a v1.10.0 (2026-12-05).
Os documentos de decisão e planos deles saíram do repositório; continuam no histórico do git (commit `326ee5a` e anteriores).

## Agora
- **Usuário testa a v1.10.0 no celular** e traz o que achar para corrigir numa 1.10.1 (sempre atualizando
  `app/versao.json` no mesmo commit da tag). Conferir: voltar do Android, teclado nos formulários,
  abrir/compartilhar PDF, relatório, perfil do cliente, agendar do orçamento, contatos aparecendo ao voltar pro app.
- **Parte nativa das notificações no APK:** lembretes com botões, alarme 30 min, pergunta "Como foi?" 2 h depois,
  resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Pendências menores
- Vírgula faltando antes de "notificações" na seção Testes do README.
- Toast do SINCRONIZAR conta contato desvinculado como "sincronizado".
- Salvar cobrança criada pelo perfil vai pra lista de pagamentos em vez de voltar ao perfil.

## Decisões que continuam valendo
- Botões em CAIXA ALTA de propósito (letra normal só nos títulos).
- "Preços dinâmicos" descartado: virou o preço editável no orçamento.
- Alarme de tela cheia dentro do app (Rota A de `docs/PLANO-ALARME-ANDROID.md`) só se o Relógio do sistema não bastar.
