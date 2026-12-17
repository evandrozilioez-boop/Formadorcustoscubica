# Precificação Reforma

Menu **Precificação Reforma** do precificador: tabela B2B (lojistas e revendedores) da Cúbica no Lucro Real,
comparando o preço de **hoje** (ICMS + PIS/COFINS) com **2027** (CBS + IBS, PIS/COFINS extintos, ICMS integral).

## Como usar

O menu fica logo abaixo de **Precificação** e usa **os mesmos itens**: cada produto e variação
(tamanho × classe de tecido; colchões por medida).

- **Custo e preço atual** vêm da Precificação (preço digitado ou, sem ele, o sugerido pelo markup ativo).
  Aparecem em cinza; digitar um valor na Reforma ajusta **só a Reforma** (a Precificação não muda) e apagar
  volta ao valor da Precificação. Mudou na Precificação → muda na Reforma.
- **Despesas e margem** vêm do markup ativo: despesas viram despesa variável sobre o preço e a comissão incide
  sobre o valor do produto (receita + ICMS); a margem
  desejada é a da variação (ou a margem-alvo do markup). Os **impostos do markup são substituídos pelo cenário
  fiscal** — por isso a margem atual da Reforma pode diferir um pouco da Precificação. Ajuste o ICMS do perfil
  fiscal para o da sua operação.

**Calculadora** (tela principal) — a conta aparece linha a linha:

- **1 · A partir do preço de venda**: informe o preço de hoje e a comissão. Hoje: preço − ICMS (embutido) −
  PIS/COFINS − comissão = **líquido da empresa**. Em 2027 o preço é montado para a empresa receber o mesmo líquido:
  líquido + comissão + ICMS embutido = valor do produto; + CBS e IBS por fora = **preço de venda 2027**.
- **2 · A partir do custo da matéria-prima**: informe o custo, a margem e a comissão (% do preço). Mostra hoje e
  2027 lado a lado: custo + comissão + lucro = receita sem impostos; + ICMS (e PIS/COFINS hoje) = valor do produto;
  + CBS e IBS por fora (2027) = **preço de venda**.
- **Comissão**: paga sobre o **valor do produto** (receita sem impostos + ICMS), sem CBS/IBS. Hoje o valor do
  produto é o próprio preço; em 2027 a comissão não incide sobre a CBS e o IBS.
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
- `k = P / L`: hoje (não somam ao total) → `1/(1 − t − p)`, com ICMS e PIS/COFINS sobre o **preço cheio**
  (ex.: 100 − 12,00 de ICMS 12% − 9,25 de PIS/COFINS = 78,75); somam e entram na base do ICMS → `(1+r)/(1−t)`;
  somam e ficam fora → `1/(1−t) + r`. IBS/CBS somando ao total com PIS/COFINS vigente é sinalizado como incompatível.
- `P = L × k`; resultado `G = L − C − f·L − v·P − w·vProd` (f = despesa fixa sobre L; v = despesa variável sobre P;
  w = comissão sobre o valor do produto `vProd = L + ICMS`, sem CBS/IBS).
- Produto novo / preservar margem: `L = C / [1 − f − v·k − m·b]` (b = 1 margem sobre L; b = k margem sobre P).
- Produto em linha: a partir do preço atual, `L = P / k` (hoje). Em 2027: **A** manter preço, **B** preservar margem %
  (mesma base), **C** preservar resultado em R$ `L = (C + G) / (1 − f − v·k)` com custo e despesas futuros.
- Aritmética decimal; preço de tabela arredondado para centavos; margem exibida recalculada sobre o preço arredondado.
- Falta de custo/despesa: receita líquida implícita continua disponível; margem e resultado ficam **pendentes**.
  Despesa vazia (sem informação) ≠ despesa 0. Divisor ≤ 0 e alíquotas inválidas geram mensagem na linha.
- Fora do cálculo: IPI (e, por não se aplicarem à Cúbica, ICMS-ST, DIFAL e IS). Se o preço atual digitado inclui
  IPI, marque "Preço atual inclui IPI" e informe a alíquota: o IPI (alíquota × vProd) é retirado antes do cálculo.
- Visão do lojista: só desconta IBS/CBS se somaram ao total e se marcados como creditáveis para o cliente.

## Testes

```
npm test        # node --test (motor + catálogo/importação)
```

Conferem PIS/COFINS sobre o preço cheio (100 − 12,00 − 9,25 = 78,75), casos publicados de formação de preço (R$ 51.386,85 · 53.185,39 · 53.135,03 · ICMS 1.438,83), k e preço
de hoje e de 2027 (R$ 11,13; preço 16,41 → receita líquida 12,24 e margem 23,99%), a reprecificação
hoje → 2027 (16,41 · 16,15 · 16,23), a conversão de perfis antigos para hoje + 2027, itens/custo/preço vindos da Precificação com ajuste só na
Reforma, grade completa e parcial, sobrescrita por variante, IPI e recálculo em lote ao alterar um perfil.

## Arquivos

- `public/reforma/motor.js` — cálculo (sem tela, sem dados) · `public/vendor/decimal.js` — aritmética decimal (MIT)
- `public/reforma/dados.js` — itens da Precificação → linhas, herança de valores e exportação
  (também contém o catálogo próprio/importação, testados mas fora da tela)
- `public/reforma/tela.js` — interface (usa o login, o banco, a sincronização e as permissões do app)
- `tests/reforma/` — testes
