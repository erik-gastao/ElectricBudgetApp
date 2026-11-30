# Totais do orçamento numa função só — design

Data: 2026-11-30 · Tamanho: mudança pequena · Status: aprovado

## Intenção

Garantir que os números do orçamento (materiais, mão de obra, subtotal,
desconto, total) sejam os mesmos no PDF e nas telas. Hoje a conta está
repetida: a soma de materiais aparece escrita à mão em 4 lugares
(`subtotalOrcamento`, editor `renderOrcamento`, `gerarPdfOrcamento`,
detalhe `renderOrcDetalhe`) e "subtotal − desconto" é refeito inline em 3.
O PDF arredonda a soma de materiais e as telas não — hoje sem diferença
visível, mas é como as cópias começam a divergir.

## Objetivos

- Uma função pura `totaisOrcamento(o)` → `{ materiais, maoDeObra, subtotal, desconto, total }`.
- PDF, editor e detalhe leem os números dela; `gerarPdfOrcamento` só desenha.
- `subtotalOrcamento`, `descontoOrcamento`, `totalOrcamento` mantêm assinatura
  e resultado (outros pontos do app chamam essas funções).
- Testes cobrindo valores e a igualdade PDF ↔ `totaisOrcamento`.

## Não-objetivos

- Quebrar o desenho do PDF em partes (layout fica como está).
- Mudar visual, textos ou comportamento visível. Sem release.

## Anti-objetivos

- Qualquer centavo diferente do que o app mostra hoje.
- Recursão: `descontoOrcamento` usa o subtotal; `totaisOrcamento` não pode
  depender de `descontoOrcamento` se este passar a depender dela.

## Abordagens consideradas

1. **Função única de totais usada por todos** — escolhida. Remove as cópias
   e dá um ponto só para testar.
2. Só adicionar testes, sem mexer no código — rejeitada: as 4 cópias continuam.
3. Também modularizar o desenho do PDF — rejeitada: custo alto, ganho pequeno
   para o objetivo (números iguais).

## Decisões

- Arredondamento: cada linha com `round2`, somas com `round2` (como o PDF faz
  hoje). Em valores reais o resultado formatado é idêntico ao das telas.
- O cálculo do abatimento sai de `descontoOrcamento` para uma função interna
  que recebe o subtotal já calculado; `descontoOrcamento(o)` continua existindo
  e delega.
- Testes no padrão existente (`tests/helpers.js` + `node --test`), em
  `tests/orcamento.test.js`, usando o harness `ctxPdf` que já captura os textos.

## Fica com quem implementa

Nome da função interna do abatimento; organização dos casos de teste.
