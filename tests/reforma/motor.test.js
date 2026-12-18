// Testes do motor da Precificação Reforma — formato da reprecificação:
// 2026: ICMS sobre o preço; PIS/COFINS sobre (preço − ICMS); receita líquida = preço − ICMS − PIS/COFINS.
// 2027: CBS/IBS = receita líquida × alíquota (por fora); novo preço total NF = (receita líquida + CBS) ÷ (1 − ICMS);
//       ICMS sobre o total da nota; valor do produto = total − CBS. Comissão sobre o valor do produto.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../public/reforma/motor.js');

const perfil = M.perfilPadrao();
const H = M.aliquotasAno(perfil, 2026), F = M.aliquotasAno(perfil, 2027);
const v = (o, k) => M.num(o[k]);
// premissas do exemplo de reprecificação: ICMS 12%, PIS/COFINS 9,25%, CBS 10,5%, sem IBS
function exemplo() { const pf = M.perfilPadrao(); pf.params.icmsNominal = 0.12; pf.anos[1].cbs.valor = 0.105; pf.anos[1].ibs.valor = 0; return [M.aliquotasAno(pf, 2026), M.aliquotasAno(pf, 2027)]; }

test('exemplo da reprecificação: 100,00 → receita líquida 79,86 → novo preço total NF 100,28', () => {
  const [h, f] = exemplo(), r = M.calcularDoPreco(100, 0, h, f);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(['T', 'icms', 'basePis', 'pis', 'receita'].map((k) => v(r.hoje, k)), [100, 12, 88, 8.14, 79.86]);
  assert.deepEqual(['receita', 'cbs', 'vp', 'baseIcms', 'T', 'icms'].map((k) => v(r.novo, k)), [79.86, 8.39, 91.89, 100.28, 100.28, 12.03]);
  assert.equal(M.num(r.difLiquido), 0, 'diferença receita líquida = 0');
  assert.ok(Math.abs(M.num(r.varP) - 0.0028) < 1e-9, 'variação preço total +0,28%');
  assert.ok(Math.abs(M.num(r.varVP) - (-0.0811)) < 1e-9, 'redução de valor do produto −8,11%');
  // valores exatos (sem arredondar), como na planilha
  const t = M.tributos(79.86, f, 0);
  assert.deepEqual(['cbs', 'vProd', 'baseIcms', 'preco', 'icms'].map((k) => M.num(t[k])), [8.3853, 91.89345, 100.27875, 100.27875, 12.03345]);
});

test('comissão sobre o valor do produto: a empresa mantém o mesmo líquido após a comissão', () => {
  const [h, f] = exemplo(), r = M.calcularDoPreco(100, 0.03, h, f);
  assert.deepEqual([v(r.hoje, 'com'), v(r.hoje, 'liquido')], [3, 76.86]);
  assert.equal(v(r.novo, 'com'), M.num(M.centavos(r.novo.vp.times(0.03))));
  assert.equal(v(r.novo, 'liquido'), 76.86);
  assert.equal(v(r.novo, 'T'), 99.97);
  const s = M.calcularDoPreco(1641, 0.03, H, F);
  assert.deepEqual(['icms', 'basePis', 'pis', 'receita', 'com', 'liquido'].map((k) => v(s.hoje, k)), [278.97, 1362.03, 125.99, 1236.04, 49.23, 1186.81]);
  assert.deepEqual(['receita', 'cbs', 'ibs', 'vp', 'icms', 'com', 'liquido', 'T'].map((k) => v(s.novo, k)), [1232.2, 138.01, 1.23, 1513.1, 280.9, 45.39, 1186.81, 1652.34]);
});

test('as linhas fecham em centavos e o líquido nunca fica abaixo do de hoje', () => {
  for (const P0 of [1641, 999.9, 16.41, 2500, 123.45, 77.77]) for (const w of [0, 0.03, 0.05]) {
    const r = M.calcularDoPreco(P0, w, H, F), n = r.novo, h = r.hoje;
    assert.equal(M.num(h.T.minus(h.icms).minus(h.pis)), v(h, 'receita'));
    assert.equal(M.num(n.T.minus(n.icms).minus(n.cbs).minus(n.ibs)), v(n, 'receita'));
    assert.equal(M.num(n.vp.plus(n.cbs).plus(n.ibs)), v(n, 'T'));
    assert.ok(n.liquido.gte(h.liquido) && n.liquido.minus(h.liquido).lte(0.03), 'líquido mantido em ' + P0 + ' / ' + w);
  }
  assert.ok(M.calcularDoPreco(1641, 0.95, H, F).erros.length, 'comissão impossível gera mensagem');
  assert.ok(M.calcularDoPreco(null, 0.03, H, F).erros.length, 'sem preço: pede o preço');
});

test('calculadora 2: custo + lucro + comissão = receita líquida; margem sobre o valor do produto', () => {
  const r = M.calcularDoCusto(800, 0.30, 0.03, H, F);
  assert.deepEqual(r.erros, []);
  for (const col of [r.hoje, r.novo]) {
    assert.equal(M.num(col.custo.plus(col.lucro).plus(col.com)), v(col, 'receita'));
    assert.ok(Math.abs(M.num(col.margem) - 0.30) < 0.0001, 'margem de 30%');
  }
  assert.deepEqual([v(r.hoje, 'T'), v(r.novo, 'T'), v(r.novo, 'vp')], [1890.25, 1803.67, 1651.67]);
  assert.ok(M.calcularDoCusto(800, 0.9, 0.03, H, F).erros.length, 'margem impossível');
});

test('fatores: hoje 1/[(1 − ICMS)(1 − PIS/COFINS)]; 2027 (1 + CBS + IBS)/(1 − ICMS)', () => {
  assert.ok(Math.abs(M.num(H.k) - 1 / (0.83 * 0.9075)) < 1e-12);
  assert.ok(Math.abs(M.num(F.k) - 1.113 / 0.83) < 1e-12);
  assert.ok(Math.abs(M.num(F.kV) - (1.113 / 0.83 - 0.113)) < 1e-12, 'valor do produto = total − CBS/IBS');
  const pf = M.perfilPadrao(); pf.params.ibsCbsNaBaseIcms = false; const f2 = M.aliquotasAno(pf, 2027);
  assert.ok(Math.abs(M.num(f2.k) - (1 / 0.83 + 0.113)) < 1e-12, 'CBS/IBS fora da base do ICMS');
  assert.deepEqual(perfil.anos.map((a) => a.ano), [2026, 2027], 'sem transição ano a ano');
});

test('reprecificação (todos os itens): A manter, B preservar margem, C preservar resultado', () => {
  const out = M.reprecificar({ P: 16.41, C: 8.3, f: 0, v: 0 }, { C: 8.3, f: 0, v: 0 }, 'P', H, F);
  assert.deepEqual(out.erros, []);
  assert.deepEqual([M.num(out.A.P), M.num(out.B.P), M.num(out.C.P)], [16.41, 15.99, 16.57]);
  assert.ok(Math.abs(M.num(out.B.mP) - M.num(out.atual.mP)) < 0.0005, 'margem mantida sobre o preço arredondado');
  const r = M.reprecificar({ P: 1641, C: 800, f: 0, v: 0, w: 0.03 }, { C: 800, f: 0, v: 0, w: 0.03 }, 'P', H, F);
  assert.equal(M.num(r.C.P), M.num(M.calcularDoPreco(1641, 0.03, H, F).novo.T), 'preservar resultado = calculadora 1 (R$ 1.652,34)');
  assert.ok(Math.abs(M.num(r.atual.G) - (1641 * 0.83 * 0.9075 - 800 - 0.03 * 1641)) < 1e-9, 'resultado de hoje');
});

test('produto novo e pendências', () => {
  assert.equal(M.num(M.precoPorMargem({ C: 8.3, f: 0, v: 0, m: 0, base: 'P' }, F).P), 11.13, 'custo 8,30 sem margem → (8,30 + CBS/IBS) ÷ (1 − ICMS)');
  const semCusto = M.aPartirDoPreco(16.41, { C: null, f: 0, v: 0 }, F);
  assert.ok(semCusto.L && semCusto.G === null && semCusto.pendentes.includes('custo'));
  assert.ok(M.aPartirDoPreco(16.41, { C: 8.3, f: null, v: 0 }, F).pendentes.includes('despesa fixa'), 'despesa vazia ≠ zero');
  assert.ok(M.precoPorMargem({ C: 8.3, f: 0.5, v: 0.3, m: 0.3, base: 'P' }, F).erros[0].startsWith('Divisor'));
  assert.ok(M.aliquotasAno({ params: { ...perfil.params, icmsNominal: 1.2 }, anos: perfil.anos }, 2027).erros.length, 'ICMS ≥ 100%');
  assert.ok(M.aliquotasAno(perfil, 2040).erros.length, 'ano inexistente');
});

test('perfil antigo com transição ano a ano é convertido para hoje + 2027', () => {
  const antigo = { nome: 'X', vigencia: '2026 a 2033', params: { cbsRef: 0.113, ibsRef: 0.187, reducaoCbs2728: 0.001, ibsTeste: 0.001, pisNaoCumulativo: 0.0925, pisCumulativo: 0.0365, regimePis: 'nao_cumulativo', icmsNominal: 0.17, reducaoBaseIcms: 0, reducaoSetorial: 0, ibsCbsNaBaseIcms: true },
    anos: [{ ano: 2026, fracaoIbs: 'teste', cbs: { tipo: 'valor', valor: 0.009 }, ibs: { tipo: 'valor', valor: 0.001 }, fatorIcms: 1, pisVigente: true, somaTotal: false },
      { ano: 2027, fracaoIbs: 'teste', cbs: { tipo: 'ref_menos_reducao' }, ibs: { tipo: 'teste' }, fatorIcms: 1, pisVigente: false, somaTotal: true },
      { ano: 2029, fracaoIbs: 0.1, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.9, pisVigente: false, somaTotal: true }] };
  M.normalizarPerfil(antigo);
  assert.deepEqual(antigo.anos.map((a) => a.ano), [2026, 2027]);
  assert.deepEqual([antigo.anos[1].cbs, antigo.anos[1].ibs], [{ tipo: 'valor', valor: 0.112 }, { tipo: 'valor', valor: 0.001 }]);
  assert.equal(M.num(M.calcularDoPreco(1641, 0.03, M.aliquotasAno(antigo, 2026), M.aliquotasAno(antigo, 2027)).novo.T), 1652.34, 'mesmo cálculo do perfil padrão');
});
