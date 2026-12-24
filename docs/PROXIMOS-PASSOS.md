# Próximos passos — retomar daqui (atualizado em 2026-12-23)

Os 6 projetos da lista original (ajustes rápidos, compromissos e notificações, análises/relatório, contatos,
auditoria cliente↔compromisso, redesign) estão prontos e foram lançados até a v1.10.0 (2026-12-05). A v1.10.1 (2026-12-10) trouxe as correções menores.
Os documentos de decisão e planos deles saíram do repositório; continuam no histórico do git (commit `326ee5a` e anteriores).

## Agora
- **v1.11.0 (2026-12-23):** compromissos gravados na agenda do celular (plugin EbAgenda → Samsung Calendar,
  Google Agenda e Secretário), alarme de 30 min e botão do Relógio removidos, calendário e relógio próprios
  nos campos de data/hora, ícone de pagamento com cifrão. **Testar no celular:** pedido de acesso à agenda no
  1º compromisso, evento aparece no Samsung Calendar, editar não duplica, excluir apaga, conta no perfil é a
  mesma conectada ao Secretário.
- **Usuário testa a v1.10.1 no celular** e traz o que achar para corrigir numa 1.10.2 (sempre atualizando
  `app/versao.json` no mesmo commit da tag). Conferir: voltar do Android, teclado nos formulários,
  abrir/compartilhar PDF, relatório, perfil do cliente, agendar do orçamento, contatos aparecendo ao voltar pro app.
- **Parte nativa das notificações no APK:** lembretes com botões, pergunta "Como foi?" 2 h depois,
  resumo da manhã, cobrança escalonada, migração "marcar todos como concluídos".

## Pendências menores
- Nenhuma. As três anotadas (vírgula no README, toast do SINCRONIZAR, voltar ao perfil após salvar cobrança) foram corrigidas na v1.10.1.

## Decisões que continuam valendo
- Botões em CAIXA ALTA de propósito (letra normal só nos títulos).
- "Preços dinâmicos" descartado: virou o preço editável no orçamento.
- Lembrete antes do compromisso é da agenda do celular (Samsung Calendar) e do Secretário; o app só repete se "Não repetir o aviso pelo app" for desligado.
