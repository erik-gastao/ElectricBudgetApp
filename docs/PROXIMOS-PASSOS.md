# Próximos passos — retomar daqui (atualizado em 2026-12-10)

Os 6 projetos da lista original (ajustes rápidos, compromissos e notificações, análises/relatório, contatos,
auditoria cliente↔compromisso, redesign) estão prontos e foram lançados até a v1.10.0 (2026-12-05). A v1.10.1 (2026-12-10) trouxe as correções menores.
Os documentos de decisão e planos deles saíram do repositório; continuam no histórico do git (commit `326ee5a` e anteriores).

## Agora
- **Usuário testa a v1.10.1 no celular** e traz o que achar para corrigir numa 1.10.2 (sempre atualizando
  `app/versao.json` no mesmo commit da tag). Conferir: voltar do Android, teclado nos formulários,
  abrir/compartilhar PDF, relatório, perfil do cliente, agendar do orçamento, contatos aparecendo ao voltar pro app.
- **Parte nativa das notificações no APK:** lembretes com botões, alarme 30 min, pergunta "Como foi?" 2 h depois,
  resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Pendências menores
- Nenhuma. As três anotadas (vírgula no README, toast do SINCRONIZAR, voltar ao perfil após salvar cobrança) foram corrigidas na v1.10.1.

## Decisões que continuam valendo
- Botões em CAIXA ALTA de propósito (letra normal só nos títulos).
- "Preços dinâmicos" descartado: virou o preço editável no orçamento.
- Alarme de tela cheia dentro do app (Rota A de `docs/PLANO-ALARME-ANDROID.md`) só se o Relógio do sistema não bastar.
