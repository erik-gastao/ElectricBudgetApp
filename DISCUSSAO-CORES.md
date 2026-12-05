# Discussão de cores e redesign (projeto 6) — retomar daqui

Salvo em 2026-12-02. Status: **implementado** na branch `redesign` (aguardando aprovação do usuário); o histórico abaixo é a discussão original.
Fluxo: brainstorming → mockups → design em `docs/superpowers/specs/` → plano → implementar.
O relatório do projeto 3 (`docs/superpowers/specs/2026-12-02-relatorio-analises-design.md`, layout B em abas)
vai ser implementado junto, já no estilo novo.

## O que o usuário disse
- Usa o app **sozinho**, com **bastante claridade** (no campo, no sol).
- Acha o app **"muito simples"**: entendido como **sem acabamento**, com cara de protótipo. Não é pedido de
  colocar mais coisa na tela.
- O que mais valoriza em app: **usabilidade, simplicidade no uso.** Não tem um app de referência que ache "gostoso".
- Pedido original: simplista, mas mais moderno, com análise da psicologia das cores em botões, funções e animações.

## Como está hoje
- Paleta: marinho `#1E3A5F` + âmbar `#F5A623`, fundo creme `#FFFBF5`. Fonte do sistema.
- `app/style.css` com ~1.386 linhas, e muitas cores escritas direto (fora das variáveis). O redesign deve
  começar organizando isso em tokens (cor, espaço, raio, sombra, movimento).
- **Zero animações** (nenhum `@keyframes`).
- Não há barra de navegação: a home é o centro de tudo (atalhos Clientes / Materiais / PDFs no topo).
- O SPEC original pede para **preservar as cores de status** (verde pago, vermelho atrasado etc.) e os princípios
  de usabilidade. Proposta: manter o significado e ajustar só o tom.
- PDF do orçamento: visual próprio, **fora do escopo** por enquanto (confirmar com o usuário).

## O que a pesquisa trouxe
- **Sol:** tela clara ganha da escura, porque o fundo escuro some na claridade. Contraste mínimo de 4,5:1 para
  texto e 3:1 para botões e ícones (WCAG, seguido por Android, Apple e Samsung). → **Tema claro.**
- **Psicologia das cores** (as fontes são de prática, não científicas):
  - azul/marinho = confiança, seriedade (padrão de apps de dinheiro);
  - verde = positivo, pago;
  - laranja/âmbar = ação, energia, chama sem assustar como o vermelho;
  - vermelho = atraso, perigo.
- **Movimento (Material 3):** transições de 200 a 350 ms com curva suave (`cubic-bezier(0.2, 0, 0, 1)`), e ao
  tocar o botão afunda levemente (escala 0.98) por 100 a 150 ms.
- **Apps de prestador de serviço** (Jobber, Housecall Pro): agenda → orçamento → cobrança como um fluxo só.

## Direções mostradas (mockup: `docs/redesign/direcao-visual.html`)
- **A · Marinho + âmbar, caprichado** *(minha recomendação)*: evolução da identidade atual. Marinho no destaque
  (confiança), âmbar **só** no botão principal (ação), fundo quase branco, cartões com sombra leve, números grandes.
- **B · Azul elétrico + amarelo**: mais vibrante, "eletricidade". Cansa mais a vista e se parece com muitos apps.
- **C · Verde-escuro "dinheiro"**: sóbrio, lembra lucro. O problema é que o verde também é a cor de "pago", e a
  cor do app se confunde com a cor de status.

**Decidido (2026-12-03): B · Azul elétrico + amarelo.** Ajustes propostos: amarelo só como
preenchimento de botão, com texto escuro (amarelo como texto sobre branco não passa no contraste); status
"aprovado" sai do azul (conflita com a cor do app) e vira roxo (`#EDE9FE` / `#5B21B6`).

**Navegação decidida (2026-12-03): barra de abas** Início · Agenda · + · Orçamentos · Pagamentos. O + amarelo
abre Agendar / Novo orçamento / Registrar pagamento. Clientes, Materiais e PDFs viram atalhos na home.
Usuário pediu **ícones próprios para cada operação** (SVG, no lugar dos emojis). Mockup: `icones.html`.
**Ícones decididos (2026-12-03): estilo linha + preenchimento claro** (traço 2px, preenchimento `#DCE5FB`).
No menu do +, cada operação com cor própria: Agendar azul, Orçamento amarelo, Pagamento verde.
**Fonte decidida (2026-12-03): Inter**, embutida no app (offline), números tabulares nos valores.
**Animações decididas (2026-12-03): as 6** — toque no botão (escala 0.96, 120 ms), troca de tela deslizando
(300 ms), cartões entrando em sequência, menu do + subindo, aviso (toast), check ao concluir. Todas ≤ 350 ms,
curva `cubic-bezier(0.2, 0, 0, 1)`, desligadas com `prefers-reduced-motion`. Mockup: `animacoes.html`.
**PDF decidido (2026-12-03): acompanha o redesign — redesenhar com a cara do app** (orçamento e recibo).
Proposta em `pdf.html`: nome do eletricista no topo, faixa azul + filete amarelo, cartão do cliente, tabela
zebrada, total em bloco azul; Helvetica mantida (arquivo leve). **Aprovado pelo usuário**, inclusive o nome
dele no topo no lugar de "ELECTRIC BUDGET" (nome do app vai pro rodapé).
Telas principais em `telas.html` (Início, Agenda, Pagamentos, Novo orçamento) — aceitas.
**Design escrito:** `docs/superpowers/specs/2026-12-03-redesign-design.md` (aprovado em 2026-12-03).

## Próximas perguntas (na ordem)
1. Escolha da direção de cor (A/B/C).
2. **Navegação** (impacto direto na usabilidade): manter a home como centro ou criar uma barra inferior
   (ex.: Início · Agenda · Orçamentos · Pagamentos · Clientes). Mostrar em mockup.
3. Ícones: trocar emojis por ícones de linha consistentes (SVG)?
4. Tipografia: fonte do sistema ou uma fonte própria (ex.: Inter) com números tabulares para valores.
5. Animações: quais (troca de tela, toque no botão, cartões entrando, toast, check ao concluir).
6. PDF acompanha o redesign ou fica como está?
7. Mockups das telas principais no estilo escolhido → design escrito → plano.

## Mockups
- `docs/redesign/direcao-visual.html`: as 3 direções de cor (home).
- `docs/redesign/relatorio-layout.html`: layout do relatório (escolhido: B, abas).
- Para ver de novo com o "companheiro visual": iniciar o servidor do brainstorming com
  `--project-dir C:\ElectricBudgetApp` e copiar os HTML para a pasta `content` da sessão.

## Fontes
- Android, contraste: https://support.google.com/accessibility/android/answer/7158390
- Apple HIG, modo escuro: https://developer.apple.com/design/human-interface-guidelines/dark-mode.md
- Samsung One UI, cores: https://developer.samsung.com/one-ui/color/theme.html
- Light vs Dark: https://thisisglance.com/blog/light-vs-dark-designing-apps-that-look-great-in-any-mode
- Cores em fintech: https://www.progress.com/blogs/how-choose-right-colors-fintech
- Psicologia das cores em apps financeiros: https://windmill.digital/insights/psychology-of-color-in-financial-app-design
- Esquemas de cor (UXPin): https://www.uxpin.com/studio/blog/color-schemes-in-design/
- Material motion, duração e curva: https://m1.material.io/motion/duration-easing.html
- Material Components, Motion: https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md
- Jobber, apps de campo: https://getjobber.com/academy/best-mobile-field-service-apps
- Housecall Pro, apps para eletricistas: https://www.housecallpro.com/resources/best-electrician-apps/
