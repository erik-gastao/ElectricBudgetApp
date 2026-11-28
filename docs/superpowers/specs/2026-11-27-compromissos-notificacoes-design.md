# Compromissos perdidos + notificações profissionais — design

Projeto 2 de 6. Status: **aprovado 2026-11-27**.

## Intenção (palavras do usuário)
"Sistema de notificações robusto para compromissos, como lidar com os perdidos
para não ficarem aparecendo como se estivessem ok." Causa real: ele **vai ao
serviço e esquece de marcar concluído**. Pediu "o mesmo que apps profissionais";
o *como* ficou comigo.

## Objetivos
- Compromisso que passou sem resolução nunca parece "ok": fica **A CONFIRMAR**
  até ele resolver.
- Resolver em 1 toque, inclusive pela notificação, sem abrir o app.
- Menos ruído: poucos avisos, cada um com ação.

## Não-objetivos
- Push de servidor (app é offline, sem backend).
- Duração/hora de fim de compromisso (não existe hoje; não vamos pedir mais campo).
- Redesign visual (projeto 6) — usar tokens/cores atuais.

## Anti-objetivos (falha mesmo funcionando)
- Mais notificações que hoje sem botão de ação.
- Compromisso concluído ou cancelado voltando a cobrar resposta.
- Alarme de 30 min deixar de tocar por causa do horário de silêncio.

## Approaches
- **A (escolhida): pacote completo dos apps de serviço de campo** (Jobber,
  Housecall Pro, Google Agenda): estado derivado "a confirmar" + pergunta de
  acompanhamento com botões + botões de ação nos lembretes + resumo da manhã +
  lembretes padrão enxutos e configuráveis + cobrança escalonada + horário de
  silêncio + central "Precisa de atenção".
- B: só o estado "a confirmar" dentro do app. Resolve a mentira visual, mas ele
  esquece de abrir o app — o problema dele continua.
- C: só a notificação de acompanhamento. Sem estado no app, quem dispensa a
  notificação perde o rastro.

## Design

### 1. Estado do compromisso (derivado, nunca salvo — igual `atrasado`)
`statusAgendamento(ag, agora) -> 'concluido' | 'nao_aconteceu' | 'a_confirmar' | 'hoje' | 'futuro'`
- `concluido`: `ag.concluido === true`.
- `nao_aconteceu`: `ag.naoAconteceu === true` (campo novo, persistido, com
  `ag.motivo` opcional: "Cliente desmarcou" / "Não fui" / texto livre).
- `a_confirmar`: data+hora + **2 h de tolerância** já passou e nenhum dos acima.
- Concluir limpa `naoAconteceu`; marcar "não aconteceu" limpa `concluido`.
- Reagendar = editar data/hora (já existe); compromisso volta a futuro sozinho.

Visual: badge **A CONFIRMAR** em âmbar (vermelho fica reservado a dinheiro
atrasado), linha com 3 botões: **CONCLUÍDO · REAGENDAR · NÃO ACONTECEU**.
Aparece na agenda, no detalhe, na home (bloco "Precisa de atenção" no topo
quando houver) e na central. `nao_aconteceu` aparece riscado/esmaecido.

### 2. Pergunta de acompanhamento (APK)
Notificação agendada em data+hora+2h: "Como foi o serviço com João?" com botões
**Concluído** / **Não aconteceu** (resolvem sem abrir o app) e toque no corpo
abre o detalhe (para reagendar). Cancelada/reagendada junto com o compromisso.
Se ficar sem resposta, entra no resumo da manhã seguinte.

### 3. Botões nos lembretes (APK)
Lembretes antes do compromisso ganham **Lembrar em 15 min** (reagenda uma
cópia +15 min, sem passar do horário do compromisso) e **Concluído**.
Todos os tipos de ação registrados numa única chamada `registerActionTypes`
junto com o `ACAO_UPDATE` existente (no Android a chamada substitui a lista);
um único listener `localNotificationActionPerformed` despacha por
`actionTypeId`.

### 4. Lembretes padrão configuráveis
Padrão novo: **1 dia antes + 1 h antes + alarme 30 min**. Em *Meu Perfil*,
checklist de antecedências (1 dia, 12 h, 6 h, 2 h, 1 h, 30 min-alarme) salvo em
`preferencias`. Liga/desliga por compromisso continua.

### 5. Resumo da manhã (APK)
Notificação diária no horário escolhido (padrão **07:00**, toggle no perfil):
"Hoje: 2 compromissos · 1 a confirmar · R$ 350 a receber". Conteúdo calculado
ao agendar; reagendado (hoje+amanhã) a cada abertura/retorno do app e a cada
mudança em agenda/pagamentos. Limitação aceita: se o app não for aberto, o
resumo pode estar desatualizado — sai mesmo assim. Sem nada no dia → não agenda.

### 6. Cobrança escalonada
Pagamento atrasado avisa no **1º, 3º e 7º dia** de atraso e depois **a cada 7
dias**, às 09:00, com botão **Cobrar no WhatsApp** (abre o app no fluxo de
cobrança existente). No APK agendado; no PWA, na abertura do app. Toggle
"Avisos de pagamento atrasado" passa a vir **ligado** por padrão.
Prorrogar/receber cancela os agendados daquele pagamento.

### 7. Horário de silêncio
Padrão **22:00–07:00**, configurável. Lembretes, resumo e cobrança que cairiam
nele são movidos para o fim do silêncio (ou descartados se o compromisso já
tiver passado). **Alarme de 30 min ignora o silêncio.**

### 8. Central de notificações
Grupos: **PRECISA DE ATENÇÃO** (a confirmar + pagamentos atrasados, com botões
inline), HOJE, PRÓXIMOS DIAS. Badge do sino conta só "precisa de atenção" +
hoje. Item some quando resolvido (é derivado do estado — não há "lido").

### PWA
Sem agendamento em segundo plano: estado "a confirmar", central e home
funcionam; notificações só com o app aberto (fallback atual).

## Fica a critério do builder
Layout exato dos botões, textos secundários, ids numéricos de notificação
(manter o esquema hash*10+i, estendendo a faixa), organização interna das funções.

## Decisões do builder check (minhas, corrigíveis)
- **Acompanhamento × silêncio:** se data+hora+2h cair no silêncio, a pergunta
  não sai à noite; o compromisso entra no resumo da manhã (sem duplicar).
- **"A receber" do resumo:** saldo que vence hoje + saldo atrasado. Dia só com
  atrasados ainda gera resumo.
- **PWA:** mantém um aviso combinado por dia (`notifAtrasoDia`); escalonamento
  1º/3º/7º/semanal só no APK, onde é agendado.

## Decisões do usuário
- **Botões da notificação abrem o app por um instante** (aceito). Listener JS
  faz o trabalho, toast confirma. Sem código Android novo.
- **Histórico antigo:** na primeira abertura com a versão nova, se houver
  compromissos `a_confirmar`, pergunta UMA vez "Você tem N compromissos
  passados sem marcação. Marcar todos como concluídos?" — sim conclui todos;
  não deixa para resolver um a um. Flag `preferencias.migrouAConfirmar`.
