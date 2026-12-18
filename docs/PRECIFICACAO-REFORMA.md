# Precificação Reforma

Menu **Precificação Reforma** do precificador: tabela B2B (lojistas e revendedores) da Cúbica no Lucro Real,
comparando o preço de **hoje** (ICMS + PIS/COFINS) com **2027** (CBS + IBS, PIS/COFINS extintos, ICMS integral).

## Como usar

O menu fica logo abaixo de **Precificação** e usa **os mesmos itens**: cada produto e variação
(tamanho × classe de tecido; colchões por medida).

- **Custo e preço atual** vêm da Precificação (preço digitado ou, sem ele, o sugerido pelo markup ativo).
  Aparecem em cinza; digitar um valor na Reforma ajusta **só a Reforma** (a Precificação não muda) e apagar
  volta ao valor da Precificação. Mudou na Precificação → muda na Reforma.
- **Despesas e margem** vêm do markup ativo: despesas viram despesa variável sobre o preço e a comissão vem da
  comissão do markup (sobre o valor do produto); a margem
  desejada é a da variação (ou a margem-alvo do markup). Os **impostos do markup são substituídos pelo cenário
  fiscal** — por isso a margem atual da Reforma pode diferir um pouco da Precificação. Ajuste o ICMS do perfil
  fiscal para o da sua operação.

**Calculadora** (tela principal) — a conta aparece linha a linha:

- **1 · Reprecificação a partir do preço de hoje**: informe o preço total da nota de 2026 e a comissão.
  2026: preço − ICMS; base PIS/COFINS = preço − ICMS; − PIS/COFINS sobre a base = **receita líquida (preço net)**.
  2027: CBS/IBS = receita líquida × alíquota (por fora); **novo preço total NF = (receita líquida + CBS) ÷ (1 − ICMS)**
  (a base do ICMS inclui a CBS); valor do produto = total − CBS. Mostra a diferença da receita líquida, a variação
  do preço total e a redução do valor do produto. Ex. (ICMS 12%, PIS/COFINS 9,25%, CBS 10,5%): 100,00 → ICMS 12,00
  → base 88,00 → PIS/COFINS 8,14 → receita 79,86 → CBS 8,39 → valor do produto 91,89 → novo total NF 100,28
  (ICMS 12,03; +0,28% no total; −8,11% no valor do produto).
- **Comissão**: sobre o valor do produto (hoje = preço total; 2027 = total − CBS/IBS). Com comissão, o novo preço
  mantém o líquido da empresa após a comissão; com comissão 0 a conta é exatamente a de cima.
- **2 · A partir do custo da matéria-prima**: informe o custo, a margem (% do valor do produto) e a comissão.
  Custo + lucro + comissão = receita líquida; + PIS/COFINS (2026) + ICMS = valor do produto; + CBS/IBS (2027) =
  **preço total NF**.
- Os dois podem puxar o preço/custo de um item da Precificação. As linhas somam exatamente o preço em centavos.

1. **Parâmetros fiscais**: perfil "Padrão" com só o que é configurado, em %: **Hoje** (ICMS, redução da base
   do ICMS, PIS/COFINS) e **2027** (CBS, IBS, redução setorial, IBS/CBS na base do ICMS). Não há variação por
   ano. Cada alteração gera uma nova **versão**; todas as linhas ligadas ao perfil são recalculadas e o preço
   atual não muda. "Aplicar a toda a tabela" ou, na Tabela,
   selecione linhas → "perfil".
2. **Todos os itens**: cenários fixos **Hoje → 2027**; escolha a **política** e a base da margem.
   Linhas agrupadas por produto; clique numa linha para a **memória de cálculo** (cenários, k, tributos e as
   políticas A/B/C lado a lado). Selecione linhas para ajustes em lote (custo futuro, despesas, margem, IPI),
   perfil, política, ativar/desativar e exportação **XLSX comercial** e **interno**.
3. **Tabelas salvas**: guarda os preços e a versão das premissas usadas; reabre e exporta depois.

## Regras de cálculo (motor: `public/reforma/motor.js`)

- `t = ICMS × (1 − redução da base)`, `p = PIS/COFINS` (só hoje), `r = IBS + CBS` efetivos (2027).
- `R` = receita líquida, `T` = preço total NF, `VP` = valor do produto, `kT = T / R`, `kV = VP / R`:
  hoje `kT = kV = 1 / [(1 − t)(1 − p)]` (PIS/COFINS sobre preço − ICMS); 2027 `kT = (1 + r) / (1 − t)` e
  `kV = kT − r` (sem a CBS/IBS na base do ICMS: `kV = 1/(1 − t)`, `kT = kV + r`).
- Resultado `G = R − C − f·R − (v + w)·VP` (f = despesa fixa sobre R; v = despesa variável e w = comissão sobre VP).
- Preço por margem: `R = C / [1 − f − (v + w)·kV − m·b]` (b = 1 margem sobre R; b = kV margem sobre o valor do produto).
- Produto em linha: a partir do preço atual, `R = T / kT` (hoje). Em 2027: **A** manter preço, **B** preservar margem %
  (mesma base), **C** preservar resultado em R$ `R = (C + G) / (1 − f − (v + w)·kV)` com custo e despesas futuros.
- Aritmética decimal; preço de tabela arredondado para centavos; margem exibida recalculada sobre o preço arredondado.
- Falta de custo/despesa: receita líquida implícita continua disponível; margem e resultado ficam **pendentes**.
  Despesa vazia (sem informação) ≠ despesa 0. Divisor ≤ 0 e alíquotas inválidas geram mensagem na linha.
- Fora do cálculo: IPI (e, por não se aplicarem à Cúbica, ICMS-ST, DIFAL e IS). Se o preço atual digitado inclui
  IPI, marque "Preço atual inclui IPI" e informe a alíquota: o IPI (alíquota × valor do produto) é retirado antes do cálculo.
- Visão do lojista: só desconta IBS/CBS (por fora) se marcados como creditáveis para o cliente.

## Testes

```
npm test        # node --test (motor + catálogo/importação)
```

Conferem o exemplo da reprecificação linha a linha (100,00 → 79,86 → 100,28; valores exatos 8,3853 · 91,89345 ·
100,27875 · 12,03345), a comissão sobre o valor do produto (1.641,00 → 1.652,34), a calculadora pelo custo
(800,00 com 30% → 1.890,25 e 1.803,67), os fatores, a reprecificação hoje → 2027 (16,41 · 15,99 · 16,57;
preservar resultado = calculadora 1), a conversão de perfis antigos para hoje + 2027, itens/custo/preço vindos da Precificação com ajuste só na
Reforma, grade completa e parcial, sobrescrita por variante, IPI e recálculo em lote ao alterar um perfil.

## Arquivos

- `public/reforma/motor.js` — cálculo (sem tela, sem dados) · `public/vendor/decimal.js` — aritmética decimal (MIT)
- `public/reforma/dados.js` — itens da Precificação → linhas, herança de valores e exportação
  (também contém o catálogo próprio/importação, testados mas fora da tela)
- `public/reforma/tela.js` — interface (usa o login, o banco, a sincronização e as permissões do app)
- `tests/reforma/` — testes
