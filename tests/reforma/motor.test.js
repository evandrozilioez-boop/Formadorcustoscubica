// Testes do motor da Precificação Reforma
// Hoje: preço − ICMS − PIS/COFINS − comissão (sobre o preço cheio) = preço líquido.
// 2027: CBS/IBS sobre o preço líquido (por fora, na nota); ICMS embutido sobre (preço líquido + CBS/IBS);
//       comissão sobre (preço líquido + ICMS); preço de venda = preço líquido + ICMS + comissão.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../public/reforma/motor.js');

const perfil = M.perfilPadrao();
const H = M.aliquotasAno(perfil, 2026), F = M.aliquotasAno(perfil, 2027);
const v = (o, k) => M.num(o[k]);

test('hoje: ICMS e PIS/COFINS sobre o preço cheio — 100 − 12,00 − 9,25 = 78,75', () => {
  const pf = M.perfilPadrao(); pf.params.icmsNominal = 0.12; const h = M.aliquotasAno(pf, 2026);
  const N = M.d(100).div(M.fatorPreco(h, 0)), t = M.tributos(N, h, 0);
  assert.deepEqual([M.num(M.centavos(t.icms)), M.num(M.centavos(t.pisCofins)), M.num(M.centavos(N))], [12, 9.25, 78.75]);
  const c = M.calcularDoPreco(100, 0.03, h, M.aliquotasAno(pf, 2027));
  assert.deepEqual(['icms', 'pis', 'com', 'liquido'].map((k) => v(c.hoje, k)), [12, 9.25, 3, 75.75], 'com comissão 3% sobre o preço');
});

test('2027: exemplo confirmado — preço líquido 1.161,01 → preço de venda 1.468,45 e nota 1.599,64', () => {
  const r = M.calcularDoPreco(1641, 0.03, H, F);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(['P', 'icms', 'pis', 'com', 'liquido'].map((k) => v(r.hoje, k)), [1641, 278.97, 151.79, 49.23, 1161.01]);
  const n = r.novo;
  assert.deepEqual(['liquido', 'cbs', 'ibs', 'baseIcms', 'icms', 'com', 'P', 'nota'].map((k) => v(n, k)), [1161.01, 130.03, 1.16, 1292.2, 264.67, 42.77, 1468.45, 1599.64]);
  assert.equal(M.num(n.liquido.plus(n.icms).plus(n.com)), v(n, 'P'), 'preço de venda = preço líquido + ICMS + comissão');
  assert.equal(M.num(n.P.plus(n.cbs).plus(n.ibs)), v(n, 'nota'), 'nota = preço de venda + CBS + IBS (por fora)');
  assert.equal(v(n, 'com'), M.num(M.centavos(n.liquido.plus(n.icms).times(0.03))), 'comissão = 3% de (preço líquido + ICMS)');
  assert.ok(Math.abs(M.num(n.icms) - M.num(n.baseIcms) * 0.17 / 0.83) < 0.01, 'ICMS embutido sobre (preço líquido + CBS/IBS)');
  assert.equal(v(n, 'cbs'), M.num(M.centavos(n.liquido.times(0.112))), 'CBS sobre o preço líquido');
});

test('calculadora 1: a empresa recebe pelo menos o mesmo líquido (centavos) em vários preços', () => {
  for (const P0 of [1641, 999.9, 16.41, 2500, 123.45, 77.77]) {
    const r = M.calcularDoPreco(P0, 0.03, H, F);
    assert.ok(r.novo.liquido.gte(r.hoje.liquido) && r.novo.liquido.minus(r.hoje.liquido).lte(0.03), 'líquido mantido em ' + P0);
  }
  assert.ok(M.calcularDoPreco(1641, 0.8, H, F).erros.length, 'comissão impossível (hoje) gera mensagem');
  assert.ok(M.calcularDoPreco(null, 0.03, H, F).erros.length, 'sem preço: pede o preço');
});

test('calculadora 2: do custo ao preço de venda com margem sobre o preço de venda', () => {
  const r = M.calcularDoCusto(800, 0.30, 0.03, H, F);
  assert.deepEqual(r.erros, []);
  for (const col of [r.hoje, r.novo]) {
    assert.equal(M.num(col.custo.plus(col.lucro)), M.num(col.liquido), 'custo + lucro = preço líquido');
    assert.ok(Math.abs(M.num(col.margem) - 0.30) < 0.0001, 'margem de 30% sobre o preço de venda');
  }
  assert.equal(M.num(r.hoje.liquido.plus(r.hoje.icms).plus(r.hoje.pis).plus(r.hoje.com)), v(r.hoje, 'P'));
  assert.equal(M.num(r.novo.liquido.plus(r.novo.icms).plus(r.novo.com)), v(r.novo, 'P'));
  assert.deepEqual([v(r.hoje, 'P'), v(r.novo, 'P'), v(r.novo, 'nota')], [1963.19, 1630.53, 1776.21]);
  assert.ok(M.calcularDoCusto(800, 0.9, 0.03, H, F).erros.length, 'margem impossível');
});

test('fator k: hoje 1/(1 − ICMS − PIS/COFINS − comissão); 2027 (1 + (1 + CBS + IBS)·ICMS/(1 − ICMS))·(1 + comissão)', () => {
  assert.ok(Math.abs(M.num(M.fatorPreco(H, 0.03)) - 1 / (1 - 0.17 - 0.0925 - 0.03)) < 1e-12);
  assert.ok(Math.abs(M.num(M.fatorPreco(F, 0.03)) - (1 + 1.113 * 0.17 / 0.83) * 1.03) < 1e-12);
  assert.deepEqual(perfil.anos.map((a) => a.ano), [2026, 2027], 'sem transição ano a ano');
});

test('reprecificação (todos os itens): A manter, B preservar margem, C preservar resultado', () => {
  const out = M.reprecificar({ P: 16.41, C: 8.3, f: 0, v: 0 }, { C: 8.3, f: 0, v: 0 }, 'P', H, F);
  assert.deepEqual(out.erros, []);
  assert.deepEqual([M.num(out.A.P), M.num(out.B.P), M.num(out.C.P)], [16.41, 14.25, 14.86]);
  assert.ok(Math.abs(M.num(out.B.mP) - M.num(out.atual.mP)) < 0.0005, 'margem mantida sobre o preço arredondado');
  const r = M.reprecificar({ P: 1641, C: 800, f: 0, v: 0, w: 0.03 }, { C: 800, f: 0, v: 0, w: 0.03 }, 'P', H, F);
  assert.equal(M.num(r.C.P), M.num(M.calcularDoPreco(1641, 0.03, H, F).novo.P), 'preservar resultado = calculadora 1 (R$ 1.468,45)');
  assert.ok(Math.abs(M.num(r.atual.G) - (1641 * (1 - 0.17 - 0.0925 - 0.03) - 800)) < 1e-9, 'resultado de hoje');
});

test('produto novo e pendências', () => {
  assert.equal(M.num(M.precoPorMargem({ C: 8.3, f: 0, v: 0, m: 0, base: 'P' }, F).P), 10.19, 'custo 8,30 sem margem → 8,30 + ICMS');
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
  assert.equal(M.num(M.calcularDoPreco(1641, 0.03, M.aliquotasAno(antigo, 2026), M.aliquotasAno(antigo, 2027)).novo.P), 1468.45, 'mesmo cálculo do perfil padrão');
});
