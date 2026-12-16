# Precificação Reforma

Menu **Precificação Reforma** do precificador: tabela B2B (lojistas e revendedores) da Cúbica no Lucro Real,
com IBS/CBS e a transição 2026–2033. Reproduz a planilha `Simulador_IBS_CBS_v2.xlsx`
(abas Simulador, Parâmetros, Comparativo 2026-2033 e Validação).

> As alíquotas vêm da planilha como **exemplo**. Confirme com a contabilidade as alíquotas e a inclusão do
> IBS/CBS na base do ICMS para a operação da Cúbica antes do uso comercial.
> Referência: LC 214/2025 (planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm).

## Como usar

O menu fica logo abaixo de **Precificação** e usa **os mesmos itens**: cada produto e variação
(tamanho × classe de tecido; colchões por medida).

- **Custo e preço atual** vêm da Precificação (preço digitado ou, sem ele, o sugerido pelo markup ativo).
  Aparecem em cinza; digitar um valor na Reforma ajusta **só a Reforma** (a Precificação não muda) e apagar
  volta ao valor da Precificação. Mudou na Precificação → muda na Reforma.
- **Despesas e margem** vêm do markup ativo: despesas + comissão viram despesa variável sobre o preço; a margem
  desejada é a da variação (ou a margem-alvo do markup). Os **impostos do markup são substituídos pelo cenário
  fiscal** — por isso a margem atual da Reforma pode diferir um pouco da Precificação. Ajuste o ICMS do perfil
  fiscal para o da sua operação.

1. **Parâmetros fiscais**: já existe o perfil "Planilha Simulador IBS/CBS v2" (origem e vigência visíveis).
   Edite em % (CBS/IBS de referência, ICMS nominal, redução da base, redução setorial, PIS/COFINS, inclusão na
   base do ICMS) e as regras de cada ano 2026–2033. Cada alteração gera uma nova **versão**; todas as linhas
   ligadas ao perfil são recalculadas e o preço atual não muda. "Aplicar a toda a tabela" ou, na Tabela,
   selecione linhas → "perfil".
2. **Tabela**: escolha o **cenário atual** e o **cenário futuro** (anos), a **política** e a base da margem.
   Linhas agrupadas por produto; clique numa linha para a **memória de cálculo** (cenários, k, tributos e as
   políticas A/B/C lado a lado). Selecione linhas para ajustes em lote (custo futuro, despesas, margem, IPI),
   perfil, política, ativar/desativar e exportação **XLSX comercial** e **interno**.
3. **Tabelas salvas**: guarda os preços e a versão das premissas usadas; reabre e exporta depois.

## Regras de cálculo (motor: `public/reforma/motor.js`)

- `t = ICMS nominal × (1 − redução da base) × fator do ano`, `p = PIS/COFINS` (só onde vigente), `r = IBS + CBS` efetivos.
- `k = P / L`: não somam ao total → `1/[(1−t)(1−p)]`; somam e entram na base do ICMS → `(1+r)/(1−t)`;
  somam e ficam fora → `1/(1−t) + r`. IBS/CBS somando ao total com PIS/COFINS vigente é sinalizado como incompatível.
- `P = L × k`; resultado `G = L − C − f·L − v·P` (f = despesa fixa sobre L; v = despesa variável sobre P).
- Produto novo / preservar margem: `L = C / [1 − f − v·k − m·b]` (b = 1 margem sobre L; b = k margem sobre P).
- Produto em linha: a partir do preço atual, `L = P / k`. Cenário futuro: **A** manter preço, **B** preservar margem %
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

Conferem a aba **Validação** (R$ 51.386,85 · 53.185,39 · 53.135,03 · ICMS 1.438,83), o **Comparativo 2026–2033**
(k e preço de cada ano), o Simulador 2027 (R$ 11,13; preço 16,41 → receita líquida 12,24 e margem 23,99%),
a reprecificação 2026 → 2027 (16,41 · 16,66 · 16,57), itens/custo/preço vindos da Precificação com ajuste só na
Reforma, grade completa e parcial, sobrescrita por variante, IPI e recálculo em lote ao alterar um perfil.

## Arquivos

- `public/reforma/motor.js` — cálculo (sem tela, sem dados) · `public/vendor/decimal.js` — aritmética decimal (MIT)
- `public/reforma/dados.js` — itens da Precificação → linhas, herança de valores e exportação
  (também contém o catálogo próprio/importação, testados mas fora da tela)
- `public/reforma/tela.js` — interface (usa o login, o banco, a sincronização e as permissões do app)
- `tests/reforma/` — testes
