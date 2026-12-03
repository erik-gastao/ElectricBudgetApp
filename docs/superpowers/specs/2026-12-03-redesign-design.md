# Redesign do app (projeto 6) — design

Status: decisões visuais aprovadas pelo usuário em 2026-12-03, uma por uma, sobre mockups.
O relatório do projeto 3 (`2026-12-02-relatorio-analises-design.md`) é implementado junto, já no estilo novo.
Histórico da conversa e fontes da pesquisa: `DISCUSSAO-CORES.md`. Mockups: `docs/redesign/*.html`
(abrir no navegador; são a referência visual deste documento).

## Por quê

O usuário trabalha sozinho, no campo, muitas vezes no sol. Ele acha o app "muito simples": quer dizer
**sem acabamento, com cara de protótipo**, não com pouca função. O que ele mais valoriza é **usabilidade e
simplicidade no uso**. O pedido original: "simplista, mas mais moderno", com psicologia das cores nos botões,
nas funções e nas animações.

## Metas

- O app parecer um produto acabado: cores, letra, ícones e movimento consistentes em todas as telas.
- Achar qualquer área com 1 toque (barra de abas) e criar qualquer coisa a partir de um botão só (o +).
- Ler bem no sol: tema claro, contraste mínimo 4,5:1 para texto e 3:1 para ícones e bordas de controle.
- O PDF que o cliente recebe com a mesma cara do app e o nome do eletricista em destaque.

## Fora do escopo

- Modo escuro (o sol pede tema claro; o app já trava `color-scheme: light`).
- Funcionalidade nova além do relatório do projeto 3.
- Trocar a stack: continua HTML/CSS/JS sem build, empacotado com Capacitor.
- Mudança no modelo de dados, fora o campo "quanto disso foi material?" que o relatório já prevê.
- Release: só quando o usuário pedir (a v1.10.0 também está pendente).

## Anti-metas (seria fracasso mesmo funcionando)

- Qualquer fluxo ficar com mais toques ou mais difícil de achar do que hoje.
- Animação que faça o usuário esperar (nada passa de 350 ms, nada bloqueia o toque).
- Texto ou ícone que some no sol (amarelo como texto sobre branco, cinza claro em letra miúda).
- Cor de status confundida com cor do app ou com o botão de ação.
- Perder os princípios de IHC do `SPEC.md` §9 (voltar em toda tela secundária, confirmar antes de apagar,
  validação inline, `aria-label`, `aria-live` na busca).

## Abordagens consideradas

1. **Por camadas, nos arquivos atuais** *(escolhida, decisão minha; o usuário falou de resultado e deixou o
   "como" comigo)*: primeiro os tokens (cores, espaço, raio, sombra, movimento) e a limpeza das cores escritas
   direto; depois letra e ícones; depois a casca (cabeçalho, abas, menu do +); depois tela por tela; depois
   animações, PDF e relatório. Cada etapa deixa o app funcionando e pode ser vista no navegador.
2. **Reescrever `style.css` e `index.html` de uma vez**: mais rápido no começo, mas com 1.386 linhas de CSS e
   6.800 de JS que montam HTML, quebraria coisas sem perceber e nada seria testável até o fim.
3. **Trocar para framework (React, Tailwind)**: não cabe. O app é PWA sem etapa de build, o Capacitor empacota
   a pasta `app/` direto, e o ganho visual vem das decisões abaixo, não da ferramenta.

## Decisões do usuário

### 1. Cor: direção B, azul elétrico + amarelo

Mockup: `docs/redesign/direcao-visual.html` (coluna B).

| Papel | Cor | Uso |
|---|---|---|
| Marca | `#1D4ED8` | cabeçalho, aba ativa, links, bloco de total |
| Marca clara | `#2563EB` | início do degradê do cartão de destaque (`135deg, #2563EB → #1D4ED8`) |
| Fundo da tela | `#F4F7FF` | fundo de todas as telas |
| Borda/preenchimento suave | `#DCE5FB` | borda dos cartões, preenchimento de ícone, aba ativa |
| Superfície | `#FFFFFF` | cartões, campos, barra de abas |
| Ação | `#FACC15` com texto `#1D1300` | **só** o botão principal de cada tela e o + |
| Texto | `#0B1530` | texto principal |
| Texto secundário | `#53608A` | linhas de apoio |
| Texto terciário | `#7A86A8` | só ícone/rótulo de aba inativa; conferir contraste (ver regra abaixo) |
| Texto sobre a marca | `#FFFFFF`, apoio `#C7D7FE` / `#DBE6FF` | dentro do cabeçalho e do cartão de destaque |

Regras (propostas minhas, aceitas pelo usuário):
- **Amarelo nunca é texto sobre fundo claro.** Só preenchimento, com texto escuro por cima.
- **Toda combinação de texto passa de 4,5:1.** Se algum tom acima não passar no par em que for usado,
  escurecer o tom, sem mudar o matiz.

**Cores de status:** o significado continua o do `SPEC.md` §9; muda o tom, e duas mudam de matiz para não
colidir com a cor do app ou com o botão amarelo:

| Status | Fundo / texto do selo | Observação |
|---|---|---|
| Pago, concluído, feito | `#DCFCE7` / `#166534` | igual |
| Atrasado, recusado | `#FEE2E2` / `#991B1B` | igual |
| Pendente, enviado/aguardando, a confirmar | `#FFEDD5` / `#9A3412` | **era amarelo, vira laranja-claro** (não confunde com o botão) |
| Aprovado | `#EDE9FE` / `#5B21B6` | **era azul, vira roxo** (não confunde com a marca) |
| Parcial | `#E0E7FF` / `#3730A3` | igual |
| Rascunho, não aconteceu | `#F3F4F6` / `#4B5563` | igual |
| Hoje (agenda) | `#FEF9C3` / `#713F12` | selo, não botão |

O `SPEC.md` §9 deve ser atualizado com essas cores.

### 2. Navegação: barra de abas

Mockup: `docs/redesign/navegacao.html` (opção 2) e `telas.html`.

- Barra fixa embaixo: **Início · Agenda · + · Orçamentos · Pagamentos**, com ícone e rótulo.
- O **+** é um botão redondo amarelo, saltado da barra. Ao tocar, sobe um menu de baixo com três itens, cada um
  com ícone, cor e uma linha de explicação:
  - Agendar serviço (azul, "marcar dia e hora com um cliente") → tela de novo agendamento;
  - Novo orçamento (amarelo, "montar com materiais e mão de obra") → `novoOrcamento()`;
  - Registrar pagamento (verde, "lançar o que o cliente pagou") → tela de novo pagamento.
- Clientes, Materiais, PDFs e Relatório viram atalhos com ícone no Início.
- As abas correspondem às telas que já existem: Início = `screen-home`, Agenda = `screen-agenda`,
  Orçamentos = `screen-lista-orcamentos`, Pagamentos = `screen-pagamentos`.

Comportamento (decisões minhas, mostradas no mockup e aceitas):
- **Telas de preencher escondem as abas** e mostram os botões de salvar fixos embaixo: novo/editar orçamento,
  novo pagamento, novo cliente, novo material, novo agendamento, editar perfil e os seletores (pickers).
- **Telas de detalhe e as dos atalhos** (perfil do cliente, detalhe do orçamento, detalhe do agendamento,
  clientes, materiais, PDFs, relatório, notificações, perfil do eletricista) mostram o botão de voltar no
  cabeçalho e mantêm as abas visíveis.
- **Pilha do voltar:** tocar numa aba zera a pilha para `[Início, aba]` (Início zera para `[Início]`).
  O voltar do Android continua desempilhando um nível e saindo só a partir do Início, como hoje.
- Os botões "+" fixos que cada lista tem hoje (Agendar, Novo orçamento, Registrar pagamento) saem; o + da barra
  substitui todos.

### 3. Ícones: desenho próprio, linha + preenchimento claro

Mockup: `docs/redesign/icones.html` (estilo C, os desenhos estão lá em SVG).

- Substituem **todos os emojis** da interface (18 no `index.html`, 5 no `app.js`).
- Traço 2 px, pontas arredondadas, preenchimento `#DCE5FB` nas formas fechadas, cor do traço = cor do texto do
  contexto. No cabeçalho azul: traço branco, preenchimento branco a 18%.
- Aba inativa: só o traço, sem preenchimento; aba ativa: com preenchimento e na cor da marca.
- Conjunto mínimo: início, agenda, orçamento, pagamento, clientes, materiais, PDF, relatório, notificações,
  buscar, agendar, novo orçamento, registrar pagamento, voltar, mais. Os outros emojis que aparecerem
  (telefone, WhatsApp, editar, apagar etc.) ganham ícone no mesmo traço.

### 4. Letra: Inter

Mockup: `docs/redesign/fonte.html`.

- Inter embutida no app (funciona sem internet), pesos 400, 500, 700 e 800.
- Valores em dinheiro com números tabulares (`font-variant-numeric: tabular-nums`), alinhados pela vírgula.
- O PDF **não** usa Inter (fica Helvetica): embutir a fonte deixa o arquivo pesado pra mandar no WhatsApp.

### 5. Animações: as 6

Mockup: `docs/redesign/animacoes.html` (dá pra ver cada uma rodando).

| Animação | Como | Duração |
|---|---|---|
| Botão afunda ao tocar | escala 0,96 e sombra menor enquanto pressionado | 120 ms |
| Troca de tela | ao avançar, a nova entra da direita e a antiga recua um pouco; ao voltar, o contrário; ao trocar de aba, só um esmaecer rápido | 300 ms |
| Cartões entrando | as listas sobem 12 px e aparecem, um atrás do outro (50 ms de intervalo, até ~6 itens) | 320 ms |
| Menu do + | sobe de baixo enquanto o fundo escurece | 300 ms |
| Aviso (toast) | sobe de baixo, fica 2,5 s, some | 300 ms |
| Check ao concluir | ao marcar pago, aprovado ou serviço concluído, um check verde se desenha no centro e some sozinho | ~600 ms |

- Curva padrão `cubic-bezier(0.2, 0, 0, 1)` (Material 3).
- Nenhuma bloqueia o toque.
- Com "reduzir animações" ligado no celular (`prefers-reduced-motion`), tudo desliga.

### 6. PDF: redesenhado com a cara do app

Mockup: `docs/redesign/pdf.html`. Vale para orçamento e recibo; o conteúdo continua o de hoje.

- **Nome do eletricista grande no topo**, no lugar de "ELECTRIC BUDGET". Embaixo dele, em tom claro:
  subtítulo, telefone, e-mail e CPF/CNPJ.
- Faixa azul `#1D4ED8` no topo, com o tipo do documento (ORÇAMENTO / RECIBO), a data e o status à direita.
  Embaixo da faixa, um filete amarelo; no recibo, o filete é verde.
- O aviso de "revisado" vira uma etiqueta amarela-clara com texto escuro.
- Cliente num cartão azul-claro (`#F4F7FF`) com cantos arredondados.
- Títulos de seção em azul, com um quadradinho de ícone.
- Tabelas com linhas alternadas (`#F7F9FF`), valores alinhados à direita.
- Totais numa caixa com borda clara; o **TOTAL** num bloco azul cheio, com o valor grande em branco.
  Desconto em verde.
- Recibo: valor recebido grande, em verde, num cartão verde-claro com check; se for parcial, uma faixa
  vermelho-clara com o saldo em aberto. Assinatura embaixo, como hoje.
- Rodapé: "Gerado pelo Electric Budget em dd/mm/aaaa" (+ revisão) e número da página `n/N`.
- Anexos (fotos de nota fiscal): uma foto por página, no maior tamanho possível, como hoje. *Decisão minha:*
  em vez da faixa grande, uma faixa azul fina com o nome do eletricista e "Anexo i de n", para não diminuir a
  foto.
- Letra Helvetica (ver item 4).

### 7. Telas principais

Mockup: `docs/redesign/telas.html`. As decisões abaixo foram minhas, mostradas no mockup e aceitas
("pode seguir assim").

- **Início vira um painel do dia**, de cima pra baixo:
  1. cartão de destaque "A receber", com o total em aberto e uma linha de resumo ("2 atrasados · 1 vence esta
     semana"). *Decisão minha:* o total é **o mesmo número do "EM ABERTO" de Pagamentos** (saldo das cobranças
     pendentes, atrasadas e parciais; orçamento aprovado sem cobrança não entra) e do "a receber" do
     relatório: os três saem da mesma função. "Vence esta semana" = vence nos próximos 7 dias;
  2. busca global (a de hoje);
  3. atalhos com ícone: Clientes, Materiais, PDFs, Relatório;
  4. **Hoje**: os compromissos do dia, com "ver agenda";
  5. **Precisa de você**: o que pede ação, ou seja, pagamentos atrasados, compromissos passados sem resposta e
     orçamentos aguardando resposta. Reaproveitar a lógica de `listaNotificacoes`. *Decisões minhas:* entram o
     grupo ATENÇÃO (compromissos a confirmar e pagamentos atrasados) e os orçamentos enviados **há 3 dias ou
     mais** (os mais novos ainda não pedem cobrança e encheriam a home). Compromissos de hoje ficam só no
     bloco "Hoje". O sino e a tela de notificações **não mudam**. Se a lista passar de 5 itens, mostra 5 e um
     "ver todos" que abre as notificações.

  Os blocos que hoje estão na home (chips de orçamentos, últimos orçamentos, rolagem de pagamentos) saem dela:
  esses dados passam a ficar nas abas.
- **Agenda**: faixa de dias da semana no topo, com o dia selecionado em azul cheio; compromissos com o horário
  à esquerda e o cartão com borda colorida à esquerda (azul = a fazer, verde = feito). O calendário mensal
  de hoje continua disponível (decisão do builder: tocar no mês ou num ícone abre o mês inteiro).
- **Orçamentos (aba)**: a lista atual (`screen-lista-orcamentos`), com chips de filtro por status no topo.
- **Pagamentos**: três resumos no topo (semana, mês, em aberto; "em aberto" em vermelho-claro), chips de
  filtro, cartões com nome, serviço e situação à esquerda, valor e selo à direita. Ícone de relatório no
  cabeçalho.
- **Novo orçamento** (modelo de todas as telas de preencher): campos em cartões brancos com rótulo pequeno azul,
  "+ ADICIONAR" nas seções, total no bloco azul, botões fixos embaixo (Rascunho com contorno azul e Salvar PDF
  amarelo).
- **Cabeçalho** de todas as telas: azul cheio, título em caixa normal (não mais em CAIXA ALTA), voltar com o
  ícone de seta. O filete âmbar embaixo do cabeçalho sai.
- As outras telas (clientes, materiais, PDFs, perfis, notificações, detalhes, modais, aviso de atualização,
  diagnóstico) seguem os mesmos componentes: cartão, selo, chip, campo, botão principal amarelo, botão
  secundário com contorno.

### 8. Relatório (projeto 3)

Implementar o `2026-12-02-relatorio-analises-design.md` como está, com os componentes deste documento.
O relatório é acessado pelo atalho no Início e pelo ícone no cabeçalho de Pagamentos.
- O layout aprovado (opção B, três abas) está em `docs/redesign/relatorio-layout.html`. O caminho
  `.superpowers/...` citado naquele documento não existe mais.
- *Decisão minha:* o campo novo "quanto disso foi material?" aparece ao criar **e** ao editar um pagamento
  avulso (sem `orcamentoId`); em pagamento ligado a orçamento ele não aparece, porque a divisão vem do orçamento.

## Restrições técnicas

- **Sem etapa de build.** Tudo em `app/` (`index.html`, `style.css`, `js/app.js`), servido como está e
  empacotado pelo Capacitor.
- **Offline.** Os arquivos da fonte vão para `app/vendor/fonts/` e entram na lista `ASSETS` do `app/sw.js`,
  com o número do `CACHE` incrementado. Ícones como SVG embutido no `index.html` (sprite de `<symbol>`), sem
  arquivo externo. A licença da Inter (OFL) vai junto dos arquivos.
- **Tokens no `:root`**: cor, espaço (4/8/12/16/24), raio (10/12/14/20), sombra e movimento (durações e curva).
  As cores escritas direto no CSS e nos `style="..."` montados pelo JS passam a usar os tokens.
- **Convenção de CSS do `SPEC.md` §9** (prefixos `pay-`, `orc-`, `cal-` etc.) é mantida.
- **Tema claro travado** (`color-scheme: light`) continua.
- No desktop, a moldura de celular (`.phone`) continua, só com as cores novas.
- **Branch própria** *(decisão minha)*: o trabalho vai numa branch `redesign`, com um commit por etapa, e só
  entra na `main` quando estiver completo e o usuário aprovar. Assim a v1.10.0 (pendente) pode sair da `main` a
  qualquer momento sem levar um visual pela metade. Não criar branch `release/*` à mão (regra do `CLAUDE.md`).

## O que fica para o builder

- A ordem exata das etapas e o tamanho de cada commit (a abordagem 1 dá a sequência geral).
- Os nomes dos tokens e das classes novas, dentro da convenção atual.
- O desenho dos ícones que não estão no mockup, no mesmo traço.
- Ajustes finos de espaçamento e tamanhos que o mockup não fixa.
- Como verificar: os testes de `tests/` (Node, só funções puras) continuam passando, e funções puras novas
  ganham teste (por exemplo, a lista "Precisa de você" e a regra da pilha ao trocar de aba). A parte visual é
  conferida abrindo o app no navegador e comparando cada tela com o mockup.
- Atualizar `SPEC.md` §9 e, antes do commit, rodar o `readme-updater` (regra do `CLAUDE.md`).
