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
  comissão do markup (hoje sobre o preço; 2027 sobre preço líquido + ICMS); a margem
  desejada é a da variação (ou a margem-alvo do markup). Os **impostos do markup são substituídos pelo cenário
  fiscal** — por isso a margem atual da Reforma pode diferir um pouco da Precificação. Ajuste o ICMS do perfil
  fiscal para o da sua operação.

**Calculadora** (tela principal) — a conta aparece linha a linha:

- **1 · A partir do preço de venda**: informe o preço de hoje e a comissão. Hoje: preço − ICMS − PIS/COFINS −
  comissão (todos sobre o preço cheio) = **preço líquido da empresa**. Em 2027 a empresa recebe o mesmo preço líquido:
  preço líquido + CBS + IBS = **base do ICMS**; ICMS embutido = base ÷ (1 − ICMS) − base; comissão sobre
  (preço líquido + ICMS); **preço de venda 2027** = preço líquido + ICMS + comissão; + CBS e IBS por fora =
  **total da nota**. Ex.: 1.641,00 hoje → líquido 1.161,01 → base 1.292,20 → ICMS 264,67 → comissão 42,77 →
  preço 1.468,45 → nota 1.599,64.
- **2 · A partir do custo da matéria-prima**: informe o custo, a margem (% do preço de venda) e a comissão. Mostra
  hoje e 2027 lado a lado: custo + lucro = preço líquido; + ICMS (+ PIS/COFINS hoje) + comissão = **preço de
  venda**; + CBS e IBS por fora (2027) = total da nota.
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
- `L` = preço líquido, `P` = preço de venda (sem CBS/IBS), `w` = comissão, `k = P / L`:
  hoje `1/(1 − t − p − w)`, com ICMS, PIS/COFINS e comissão sobre o **preço cheio** (ex.: 100 − 12,00 de ICMS 12%
  − 9,25 de PIS/COFINS = 78,75); 2027 `(1 + (1 + r)·t/(1 − t))·(1 + w)` — ICMS embutido sobre `L + CBS + IBS`
  (sem a CBS/IBS na base se desmarcado), comissão sobre `L + ICMS`, CBS/IBS sobre `L`, por fora (total da nota = P + CBS + IBS).
- `P = L × k`; resultado `G = L − C − f·L − v·P` (f = despesa fixa sobre L; v = despesa variável sobre P;
  a comissão já está fora de L).
- Produto novo / preservar margem: `L = C / [1 − f − v·k − m·b]` (b = 1 margem sobre L; b = k margem sobre P).
- Produto em linha: a partir do preço atual, `L = P / k` (hoje). Em 2027: **A** manter preço, **B** preservar margem %
  (mesma base), **C** preservar resultado em R$ `L = (C + G) / (1 − f − v·k)` com custo e despesas futuros.
- Aritmética decimal; preço de tabela arredondado para centavos; margem exibida recalculada sobre o preço arredondado.
- Falta de custo/despesa: preço líquido implícito continua disponível; margem e resultado ficam **pendentes**.
  Despesa vazia (sem informação) ≠ despesa 0. Divisor ≤ 0 e alíquotas inválidas geram mensagem na linha.
- Fora do cálculo: IPI (e, por não se aplicarem à Cúbica, ICMS-ST, DIFAL e IS). Se o preço atual digitado inclui
  IPI, marque "Preço atual inclui IPI" e informe a alíquota: o IPI (alíquota × vProd) é retirado antes do cálculo.
- Visão do lojista: só desconta IBS/CBS (por fora) se marcados como creditáveis para o cliente.

## Testes

```
npm test        # node --test (motor + catálogo/importação)
```

Conferem PIS/COFINS sobre o preço cheio (100 − 12,00 − 9,25 = 78,75), o exemplo 1.641,00 → 1.468,45 (nota 1.599,64)
linha a linha, a calculadora pelo custo (800,00 com 30% → 1.963,19 hoje e 1.630,53 em 2027), k de hoje e de 2027,
a reprecificação hoje → 2027 (16,41 · 14,25 · 14,86; preservar resultado = calculadora 1), a conversão de perfis antigos para hoje + 2027, itens/custo/preço vindos da Precificação com ajuste só na
Reforma, grade completa e parcial, sobrescrita por variante, IPI e recálculo em lote ao alterar um perfil.

## Arquivos

- `public/reforma/motor.js` — cálculo (sem tela, sem dados) · `public/vendor/decimal.js` — aritmética decimal (MIT)
- `public/reforma/dados.js` — itens da Precificação → linhas, herança de valores e exportação
  (também contém o catálogo próprio/importação, testados mas fora da tela)
- `public/reforma/tela.js` — interface (usa o login, o banco, a sincronização e as permissões do app)
- `tests/reforma/` — testes
