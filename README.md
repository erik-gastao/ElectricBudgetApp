<div align="center">

<img src="app/icons/icon-192.png" alt="Electric Budget" width="96" height="96">

# Electric Budget

**App de gestão para eletricistas autônomos — orçamentos, agenda, clientes, materiais e pagamentos.**

Feito para o celular na mão, no meio da obra, com ou sem internet.

[![Demo](https://img.shields.io/badge/▶_demo_ao_vivo-erik--gastao.github.io-1e3a5f?style=for-the-badge)](https://erik-gastao.github.io/ElectricBudgetApp/)
[![APK](https://img.shields.io/github/v/release/erik-gastao/ElectricBudgetApp?label=⬇_baixar_APK&style=for-the-badge&color=D9890A)](https://github.com/erik-gastao/ElectricBudgetApp/releases/latest)
[![PWA](https://img.shields.io/badge/PWA-instalável-1e3a5f?style=for-the-badge)](#-instalar-no-celular)
[![Offline](https://img.shields.io/badge/offline-first-22c55e?style=for-the-badge)](#-arquitetura)

<br>

| Home | Pagamentos | Orçamento |
|:---:|:---:|:---:|
| ![Home](docs/screenshots/home.png) | ![Pagamentos](docs/screenshots/pagamentos.png) | ![Orçamento](docs/screenshots/orcamento.png) |

| Agenda | Clientes | Relatório |
|:---:|:---:|:---:|
| ![Agenda](docs/screenshots/agenda.png) | ![Clientes](docs/screenshots/clientes.png) | ![Relatório](docs/screenshots/relatorio.png) |

</div>

---

## 💡 O problema

Eletricista autônomo gerencia o negócio em caderno e planilha: orçamento feito de cabeça, pagamento esquecido, agenda no papel. O Electric Budget substitui isso por um app que **funciona offline no canteiro de obra** e cabe no bolso — sem mensalidade, sem cadastro, sem servidor.

## ⚡ Funcionalidades

- **Orçamentos** — monta com materiais cadastrados (preço × quantidade, aceitando **fração: 0,25 / 0,5 / 0,75 metro**) + mão de obra **editável item a item**; **preço do material ajustável na própria linha** (toque no preço), escolhendo **SÓ NESTE ORÇAMENTO** ou **ATUALIZAR CATÁLOGO**; **desconto em R$, em % ou arredondando para o valor final**, sempre mostrando quanto foi abatido; **fotos das notas de compra anexadas ao PDF**; totais automáticos; **gera PDF profissional** na hora, até sem internet, com nome sugerido `NomeCliente_NomeServico_DDMMAAAA` (sufixo `_RevN` na revisão, editável antes de salvar); ao gerar, **pergunta se quer abrir o PDF na tela**; lista geral com filtro por status
- **Ciclo de venda completo** — rascunho → enviado → aprovado/recusado; aprovar gera cobrança automaticamente, e o **recebimento (total ou parcial) pode ser registrado direto na tela do orçamento aprovado** ou pelo atalho na lista de orçamentos; no detalhe do aprovado, a faixa **Serviço ainda não agendado** traz **AGENDAR** (novo compromisso já com cliente e descrição, ligado ao orçamento) ou mostra o compromisso ligado (Agendado / Serviço feito / Não aconteceu, com **VER**)
- **Pagamentos** — resumos de semana, mês e em aberto; cartões compactos com as ações ao tocar; pendente/pago com atraso detectado automaticamente pela data de vencimento; filtros por status e mês; **PRORROGAR** pagamento atrasado para uma nova data (a partir de amanhã), mostrando "prorrogado de dd/mm"; **recibo em PDF** (sufixo `_Parcial` no nome quando o recebimento é parcial)
- **Início** — painel do dia: cartão **A receber** (toque abre Pagamentos), busca, atalhos (**Clientes, Materiais, PDFs, Relatório**), compromissos de hoje e **Precisa de você** (com **VER TODOS** para a central de notificações)
- **Navegação** — barra de abas embaixo (**Início · Agenda · + · Orçamentos · Pagamentos**); o **+** abre um menu de criação (Agendar serviço, Novo orçamento, Registrar pagamento). O botão voltar do Android fecha o menu, volta ao Início a partir das abas e sai do app pelo Início
- **Agenda** — faixa com os dias da semana que lista os compromissos do dia selecionado (o ícone de calendário alterna para o mês inteiro); descrição do serviço **opcional** ("Não definido"); marcar compromisso como **concluído**; compromisso que passou **2 h do horário** sem resposta vira **A CONFIRMAR** (na agenda, no detalhe, no Início em "Precisa de você" e na central), com **CONCLUÍDO / REAGENDAR / NÃO ACONTECEU** (motivo opcional); mudar data/hora zera a resposta; na primeira abertura, o app pergunta uma vez se marca todos os passados como concluídos; **criar orçamento direto do compromisso** (já com o cliente preenchido e ligado a ele; depois o botão vira **VER ORÇAMENTO**)
- **Clientes** — cadastro, edição e exclusão (bloqueada se houver histórico financeiro), perfil com financeiro (faturado × em aberto), botões **LIGAR** e **WHATSAPP** (só com telefone cadastrado), atalhos **+ ORÇAMENTO / + AGENDAR / + COBRANÇA** já com o cliente escolhido (a cobrança salva por ali volta para o perfil), histórico de orçamentos, **cobranças** do cliente (em aberto primeiro, com **COBRAR** e **REGISTRAR RECEBIMENTO**) e **compromissos** (próximos e até 10 anteriores; toque abre o detalhe); no app Android, **sincronização com a agenda de contatos do celular**: roda na abertura, no botão **SINCRONIZAR COM O CELULAR** e, de forma leve (sem fotos e sem pedir permissão), sempre que o app volta para a frente; a foto é buscada só para contatos novos; contato apagado no celular **não apaga o cliente** — ele fica no app, só sem o vínculo com a agenda; o aviso do **SINCRONIZAR** conta à parte os contatos sincronizados e os clientes desvinculados
- **Materiais** — catálogo **em ordem alfabética**, com busca, filtro por categoria, edição e exclusão; no cadastro, a **categoria é sugerida pelo nome** (fio/cabo → FIOS, disjuntor/DR → DISJUNTORES, tomada/interruptor → TOMADAS, lâmpada/luminária → ILUMINAÇÃO, senão OUTROS) até você escolher outra
- **Meu Perfil** — dados do eletricista editáveis; entram no cabeçalho dos PDFs
- **Relatório** — três abas: **Mês** (lucro = mão de obra, variação % contra o mês anterior, recebido, a receber, ticket médio, taxa de aprovação, top clientes e agenda), **Quem deve** (atrasados primeiro) e **Ano** (barras dos 12 meses). O pagamento avulso novo tem o campo opcional **Quanto disso foi material?**, usado para separar material de mão de obra no lucro
- **Notificações** — central em grupos **PRECISA DE ATENÇÃO** (a confirmar e atrasados) / **HOJE** / **PRÓXIMOS DIAS**, com botões na própria linha; o sino conta só atenção + hoje; **cobrança pelo WhatsApp** com mensagem pronta; em *Meu Perfil*: **antecedências dos lembretes** (1 dia, 12 h, 6 h, 2 h, 1 h; padrão 1 dia e 1 h), **resumo da manhã** (padrão 07:00, liga/desliga), **horário de silêncio** (padrão 22:00–07:00; os lembretes do app esperam) e aviso de atraso (ligado por padrão). No app Android, chegam com o app fechado: **lembretes de compromisso** com **Lembrar em 15 min / Concluído**, a pergunta **"Como foi o serviço?"** 2 h depois com **Concluído / Não aconteceu**, o resumo da manhã diário e a **cobrança escalonada** (1º, 3º e 7º dia de atraso, depois semanal, às 09:00) com **Cobrar no WhatsApp**; tocar num botão abre o app por um instante; liga/desliga por compromisso
- **Agenda do celular** — no app Android, cada compromisso vira um **evento na agenda principal da conta Google do aparelho**: o Samsung Calendar lembra com as antecedências escolhidas, o Android sincroniza com o Google Agenda (mesmo se salvou sem internet) e o Secretário lê dali e avisa no WhatsApp. O evento tem título "Cliente - Serviço", 1 h de duração, local = endereço do cliente e descrição com Telefone, Valor do orçamento, Status, Observações e ID no app (linha sem dado não entra); editar atualiza o mesmo evento e excluir apaga. Em *Meu Perfil*, cartão **AGENDA DO CELULAR**: **Gravar na agenda do celular**, **Não repetir o aviso pelo app** (ligado por padrão, evita aviso duplicado) e a conta usada. No detalhe do compromisso, o botão mostra **NA AGENDA DO CELULAR** ou **PENDENTE** (toque grava de novo)
- **Busca global** — clientes, serviços, materiais e agendamentos num campo só, no Início
- **Visual** — azul elétrico `#1D4ED8` com amarelo de ação `#FACC15`, fonte Inter embutida (funciona offline) e ícones SVG próprios. Seis animações (toque, troca de tela, listas, menu, aviso e check de Pago!/Aprovado!/Concluído!), desligadas quando o celular pede menos movimento. Campos de data e hora usam seletores do próprio app: calendário com o mesmo desenho do mês da agenda e relógio de ponteiro 24 h
- **PDFs redesenhados** — orçamento e recibo com o nome do eletricista no topo, faixa azul e totais em bloco azul; o recibo traz o valor em verde e uma faixa de pagamento parcial

## 📱 Instalar no celular

**Opção A — APK (Android):** baixe o `.apk` na [página de Releases](https://github.com/erik-gastao/ElectricBudgetApp/releases/latest), abra no aparelho e autorize a instalação. App nativo via Capacitor. Recursos que **só existem no APK**: lembretes de compromisso agendados, gravação dos compromissos na agenda do celular e importação de clientes dos contatos do celular (o PWA ignora essas partes com segurança).

**Opção B — PWA (qualquer aparelho):**
1. Abra **https://erik-gastao.github.io/ElectricBudgetApp/** no Chrome
2. Menu **⋮** → **"Adicionar à tela inicial"** (ou "Instalar app")
3. Pronto: abre pelo ícone ⚡ em tela cheia e **funciona sem internet**

> Primeiro acesso precisa de internet (o app se guarda no aparelho). Depois, offline total — inclusive a geração de PDF.

### Atualizações

O APK não passa pela Play Store, então o próprio app avisa. A cada abertura ele
consulta `app/versao.json` (publicado junto do PWA) e compara com a versão
instalada:

| Situação | O que acontece |
|---|---|
| Versão nova disponível | Aviso dispensável. **DEPOIS** silencia aquela versão específica. |
| Instalada abaixo de `minima` | Aviso **bloqueante** — o app não abre até atualizar. |
| Sem internet / manifesto fora do ar | Nada. O app abre normal. |

**ATUALIZAR AGORA** baixa o APK e chama o instalador do Android. Na primeira vez
o sistema pede para autorizar "instalar apps desconhecidos" para o Electric
Budget; se o instalador não abrir, o app oferece a página de Releases no
navegador. Em *Meu Perfil* há a versão instalada e um botão para conferir na hora.

Além do aviso dentro do app, sai uma notificação na barra (uma por versão) com o
botão **ATUALIZAR**, que faz o mesmo download e instalação em um toque. A checagem
roda na abertura e ao voltar o app para a frente (no máximo a cada 6 h). A
confirmação final do instalador é do Android e não pode ser pulada.

**Ao publicar uma release:** atualize `ultima`, `notas` e `apk` em
`app/versao.json` no mesmo commit que vira a tag — o build falha de propósito se
eles não baterem. Mexa em `minima` só quando a troca for mesmo obrigatória
(migração de dados, correção crítica, mudança no formato do backup).

**Branch por release:** depois que o APK é publicado, o CI cria a branch
`release/vX.Y.Z` no commit da tag — é o ponto de recuperação daquela versão.
Para corrigir uma release sem levar o que já entrou na main, faça a correção
nessa branch e marque uma tag nova a partir dela. Para voltar a main a uma
versão boa: `git checkout main && git reset --hard release/vX.Y.Z` (só com
certeza, apaga o que veio depois) ou `git revert` dos commits ruins.

📄 [Exemplo de PDF gerado pelo app](docs/orcamento-exemplo.pdf)

## 🏗 Arquitetura

**Vanilla JS, zero framework, zero build.** Decisão consciente: o protótipo validado em IHC já era HTML/CSS/JS — o app real reaproveita ~100% dele e adiciona as camadas que faltavam.

```
app/
├── index.html          22 telas single-page (navegação por classe .active)
├── style.css           design system (azul elétrico + amarelo, Inter)
├── manifest.json       PWA: standalone, ícones, tema
├── sw.js               service worker: precache + stale-while-revalidate
├── js/
│   ├── db.js           camada IndexedDB (7 stores, índices, transações)
│   └── app.js          lógica de negócio + render + persistência
├── vendor/
│   ├── jspdf.umd.min.js  jsPDF local (sem CDN — PDF funciona offline)
│   └── fonts/          Inter 400/500/700/800 (woff2, offline)
└── icons/              ícones PWA (any + maskable)
```

### Dados

IndexedDB `electricbudget` — sete stores: as cinco entidades abaixo com **UUID** (`crypto.randomUUID`), referências por id, seed idempotente (só semeia store vazio), mais `arquivos` (PDFs gerados) e `preferencias` (ajustes chave/valor: toggles, avisos, flags de migração):

| Store | Índices | Observação |
|-------|---------|------------|
| `clientes` | nome | avatar gerado das iniciais |
| `materiais` | cat, nome | catálogo de preços |
| `orcamentos` | clienteId, status, data | itens, fotos e desconto persistidos junto — total sempre revalidado |
| `agendamentos` | data | consulta por dia/mês; `clienteId` (vazio quando o nome foi digitado sem cadastro) e `cliente` (nome, guardado como reserva); `orcamentoId` liga ao orçamento de origem ou ao criado a partir do compromisso; sem id, vincula ao **único** cliente de mesmo nome (no boot, após importar backup, ao salvar cliente e após o sync de contatos) e o nome acompanha o cliente renomeado; `concluido`, `naoAconteceu` + `motivo` e `notifOn` (lembretes) por compromisso; `agendaEventId` guarda o evento gravado na agenda do celular; "a confirmar" **nunca é salvo** — derivado do horário |
| `pagamentos` | clienteId, status, data | `atrasado` **nunca é salvo** — derivado no render; `vencimentoOriginal` guarda a primeira data quando o vencimento é prorrogado |

### Máquina de status

```mermaid
stateDiagram-v2
    direction LR
    [*] --> rascunho
    rascunho --> enviado: ENVIAR
    enviado --> aprovado: APROVAR (pede vencimento)
    enviado --> recusado: RECUSAR
    aprovado --> pendente: gera Pagamento
    state Pagamento {
        direction LR
        pendente --> pago: MARCAR PAGO
    }
```

Orçamento rastreia a *venda*; Pagamento rastreia o *dinheiro*. `atrasado` = `pendente` com vencimento no passado, calculado a cada render — nunca dessincroniza.

### Decisões que importam

- **Datas sempre no fuso do aparelho** — `hojeLocal()` em vez de `toISOString()`, que após ~21h (UTC-3) gravaria o dia seguinte e corromperia vencimentos
- **Relógio verificado na abertura** — compara com header `Date` do servidor (online) e com o maior timestamp já visto (offline); relógio errado → aviso, porque todo vencimento depende dele
- **Gravação nunca finge sucesso** — toda escrita em `try/catch`; falhou (quota, aba anônima), o usuário vê erro e o dado fica na tela
- **Service worker só intercepta GET** — o HEAD da verificação de relógio vai direto à rede para ler um `Date` confiável

## 🖥 Rodar local

Sem build, sem dependência — qualquer servidor estático:

```bash
git clone https://github.com/erik-gastao/ElectricBudgetApp.git
cd ElectricBudgetApp
python -m http.server 8080 --directory app
# abre http://localhost:8080
```

Deploy: push na `main` publica sozinho no GitHub Pages (Actions).

## 🧪 Testes

Suíte E2E com Puppeteer + Chrome real cobrindo: seed e hidratação, CRUDs, fluxo aprovar→cobrança, baixa de pagamento, **persistência pós-reload**, idempotência do seed, service worker, **reload 100% offline** e geração/validação do PDF (`%PDF`, totais, nome de arquivo).

Testes unitários da lógica (`node --test`, em `tests/`): totais e PDF do orçamento, nome sugerido do arquivo, preço editado no item, prorrogação de vencimento, sugestão de categoria, sincronização de contatos (contato novo, adoção de cliente de mesmo nome, foto no sync leve, contato apagado só desvincula, aviso que separa sincronizados de desvinculados), vínculo compromisso ↔ cliente (vínculo pelo nome, homônimos sem vínculo, renomeação, exclusão em cascata, compromissos próximos/passados no perfil, compromisso mostrado no orçamento), notificações (status a confirmar, grupos e badge da central, horário de silêncio, plano de lembretes, sem aviso repetido para o que já está na agenda do celular, formato do evento na agenda, resumo da manhã e dias de cobrança), Início (total em aberto, resumo a receber e lista "Precisa de você"), navegação (pilha de telas, barra de abas, direção da transição, salvar pelo + e cobrança do perfil voltando ao perfil), semana da Agenda (7 dias de segunda a domingo, virada de ano e soma de dias), relógio de ponteiro (anéis de 1–12 e 13–00, minutos) e Relatório (resumo do mês, variação, lucro por mês, quem deve, divisão do recebimento e quantidade de meses). Total: 79 testes. Rode com `npm test`.

## 🗺 Roadmap

- [x] **F0** — estrutura PWA a partir do protótipo
- [x] **F1** — persistência IndexedDB + UUIDs + seed
- [x] **F2** — CRUD real de clientes com `clienteId`
- [x] **F3** — PDF real do orçamento (jsPDF offline)
- [x] **F4** — manifest + service worker → instalável e offline
- [x] **F5** — relatório completo (gráfico real de receita mensal)
- [x] **F6** — notificações (central dinâmica, cobrança via WhatsApp, Notification API)
- [x] **F7** — Capacitor → APK Android nas [Releases](https://github.com/erik-gastao/ElectricBudgetApp/releases) (build automático por tag)
- [x] **F8** (v1.1.0) — recursos nativos: lembretes de compromisso agendados (Local Notifications) e importação de clientes dos contatos do celular; melhorias de UX (últimos orçamentos na home, concluído, orçamento a partir do compromisso, abrir PDF)
- [x] **F9** — orçamento completo: mão de obra editável, quantidade fracionada (0,25 m), desconto/arredondamento com o abatimento explícito, fotos das notas anexadas ao PDF, materiais em ordem alfabética, recebimento (total ou parcial) direto no orçamento aprovado, e alarme no app Relógio do aparelho

## 🎨 Origem

Nasceu como [protótipo de IHC](prototipo-referencia/) ([online](https://erik-gastao.github.io/electricbudget/)) — 17 telas desenhadas sobre princípios de visibilidade de estado, controle do usuário, consistência e design para erro. O protótipo segue no repositório como referência de design.

## 👥 Autores

- **Erik Gastão Tavares** — [@erik-gastao](https://github.com/erik-gastao)
