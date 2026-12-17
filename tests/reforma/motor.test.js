// Testes do motor da Precificação Reforma (casos de referência)
// Rodar: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../public/reforma/motor.js');

const perfil = M.perfilPadrao();
const near = (got, exp, tol, msg) => assert.ok(Math.abs(M.num(got) - exp) <= tol, `${msg}: obtido ${M.num(got)}, esperado ${exp}`);
const C = 8.3; // custo líquido do caso de referência

test('Casos publicados de formação de preço com ICMS e IBS/CBS', () => {
  const L = 49948.02;
  const p = (soma, naBase, r) => ({ params: { icmsNominal: 0.07, reducaoBaseIcms: 0.6, reducaoSetorial: 0, ibsCbsNaBaseIcms: naBase, regimePis: 'nao_cumulativo', pisNaoCumulativo: 0, cbsRef: r, ibsRef: 0, reducaoCbs2728: 0, ibsTeste: 0 },
    anos: [{ ano: 2026, cbs: { tipo: 'valor', valor: r }, ibs: { tipo: 'valor', valor: 0 }, fatorIcms: 1, pisVigente: false, somaTotal: soma }] });
  const a1 = M.aliquotasAno(p(false, false, 0), 2026);
  assert.equal(M.num(M.centavos(M.d(L).times(a1.k))), 51386.85);
  assert.equal(M.num(M.centavos(M.tributos(L, a1).icms)), 1438.83, 'ICMS do caso 2026');
  assert.equal(M.num(M.centavos(M.tributos(L, a1).preco.minus(M.tributos(L, a1).icms))), 49948.02, 'prova: preço − ICMS = L');
  const a2 = M.aliquotasAno(p(true, true, 0.035), 2026);
  assert.equal(M.num(M.centavos(M.d(L).times(a2.k))), 53185.39);
  const a3 = M.aliquotasAno(p(true, false, 0.035), 2026);
  assert.equal(M.num(M.centavos(M.d(L).times(a3.k))), 53135.03);
});

test('Hoje e 2027 — k e preço', () => {
  const esperado = { 2026: [1 / (1 - 0.17 - 0.0925), 8.3 / (1 - 0.17 - 0.0925)], 2027: [1.3409638554216867, 11.130000000000003] }; // custo 8,30, margem 0, despesas 0
  for (const [ano, [k, P]] of Object.entries(esperado)) {
    const a = M.aliquotasAno(perfil, ano);
    assert.deepEqual(a.erros, [], 'sem erros ' + ano);
    near(a.k, k, 1e-12, 'k ' + ano);
    near(M.tributos(C, a).preco, P, 1e-9, 'preço ' + ano);
  }
  assert.deepEqual(perfil.anos.map((a) => a.ano), [2026, 2027], 'sem transição ano a ano');
  const t26 = M.tributos(C, M.aliquotasAno(perfil, 2026));
  near(t26.icms, M.num(t26.preco) * 0.17, 1e-12, 'ICMS hoje sobre o preço cheio'); near(t26.pisCofins, M.num(t26.preco) * 0.0925, 1e-12, 'PIS/COFINS hoje sobre o preço cheio');
  near(t26.cargaPreco, 0.2625, 1e-12, 'carga hoje = 17% + 9,25%');
});

test('perfil antigo com transição ano a ano é convertido para hoje + 2027 sem mudar o cálculo', () => {
  const antigo = { nome: 'X', vigencia: '2026 a 2033', params: { cbsRef: 0.113, ibsRef: 0.187, reducaoCbs2728: 0.001, ibsTeste: 0.001, pisNaoCumulativo: 0.0925, pisCumulativo: 0.0365, regimePis: 'nao_cumulativo', icmsNominal: 0.17, reducaoBaseIcms: 0, reducaoSetorial: 0, ibsCbsNaBaseIcms: true },
    anos: [{ ano: 2026, fracaoIbs: 'teste', cbs: { tipo: 'valor', valor: 0.009 }, ibs: { tipo: 'valor', valor: 0.001 }, fatorIcms: 1, pisVigente: true, somaTotal: false },
      { ano: 2027, fracaoIbs: 'teste', cbs: { tipo: 'ref_menos_reducao' }, ibs: { tipo: 'teste' }, fatorIcms: 1, pisVigente: false, somaTotal: true },
      { ano: 2029, fracaoIbs: 0.1, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.9, pisVigente: false, somaTotal: true }] };
  const antes = M.reprecificar({ P: 16.41, C, f: 0, v: 0 }, { C, f: 0, v: 0 }, 'P', M.aliquotasAno(antigo, 2026), M.aliquotasAno(antigo, 2027));
  M.normalizarPerfil(antigo);
  assert.deepEqual(antigo.anos.map((a) => a.ano), [2026, 2027]);
  assert.deepEqual([antigo.anos[1].cbs, antigo.anos[1].ibs], [{ tipo: 'valor', valor: 0.112 }, { tipo: 'valor', valor: 0.001 }]);
  assert.ok(antigo.params.cbsRef === undefined && antigo.vigencia === undefined, 'sem parâmetros de transição');
  const depois = M.reprecificar({ P: 16.41, C, f: 0, v: 0 }, { C, f: 0, v: 0 }, 'P', M.aliquotasAno(antigo, 2026), M.aliquotasAno(antigo, 2027));
  assert.deepEqual(['A', 'B', 'C'].map((k) => M.num(depois[k].P)), ['A', 'B', 'C'].map((k) => M.num(antes[k].P)));
});

test('2027 — preço formado R$ 11,13 e conferências', () => {
  const a = M.aliquotasAno(perfil, 2027);
  near(a.cbs, 0.112, 1e-15, 'CBS'); near(a.ibs, 0.001, 1e-15, 'IBS'); near(a.t, 0.17, 1e-15, 't');
  const r = M.precoPorMargem({ C, f: 0, v: 0, m: 0, base: 'P' }, a);
  assert.equal(M.num(r.P), 11.13);
  near(r.Pexato, 11.130000000000003, 1e-9, 'preço exato');
  near(r.trib.vProd.minus(r.trib.icms).minus(r.trib.pisCofins).minus(r.L), 0, 1e-12, 'conferência 1');
  near(r.trib.custoLojista, 11.13, 1e-9, 'sem marcar creditável, lojista não desconta IBS/CBS');
  const r2 = M.precoPorMargem({ C, f: 0, v: 0, m: 0, base: 'P', creditavelCliente: true }, a);
  near(r2.trib.custoLojista, 10.192100000000002, 0.006, 'creditável: preço − IBS/CBS');
});

test('Caminho inverso — preço informado R$ 16,41 (2027)', () => {
  const r = M.aPartirDoPreco(16.41, { C, f: 0, v: 0 }, M.aliquotasAno(perfil, 2027));
  assert.equal(M.num(M.centavos(r.L)), 12.24);
  near(r.mP, 0.2399431022107025, 1e-12, 'margem sobre preço');
  assert.equal((M.num(r.mP) * 100).toFixed(2), '23.99');
});

test('PIS/COFINS de hoje sobre o preço cheio: 100 − 12,00 (ICMS 12%) − 9,25 = 78,75', () => {
  const pf = M.perfilPadrao(); pf.params.icmsNominal = 0.12; const h = M.aliquotasAno(pf, 2026);
  const L = M.d(100).div(h.k), t = M.tributos(L, h);
  assert.deepEqual([M.num(M.centavos(t.icms)), M.num(M.centavos(t.pisCofins)), M.num(M.centavos(L))], [12, 9.25, 78.75]);
});

test('Reprecificação 2026 → 2027: manter preço, preservar margem, preservar resultado', () => {
  const out = M.reprecificar({ P: 16.41, C, f: 0, v: 0 }, { C, f: 0, v: 0 }, 'P', M.aliquotasAno(perfil, 2026), M.aliquotasAno(perfil, 2027));
  assert.deepEqual(out.erros, []);
  assert.equal(M.num(out.A.P), 16.41);
  assert.equal(M.num(out.B.P), 16.15);
  assert.equal(M.num(out.C.P), 16.23);
  near(out.C.G, M.num(out.atual.G), 0.01, 'resultado em R$ mantido (após arredondar)');
  near(out.B.mP, M.num(out.atual.mP), 0.0005, 'margem recalculada sobre o preço arredondado');
});

test('Pendências e erros', () => {
  const a = M.aliquotasAno(perfil, 2027);
  const semCusto = M.aPartirDoPreco(16.41, { C: null, f: 0, v: 0 }, a);
  assert.ok(semCusto.L && semCusto.G === null && semCusto.pendentes.includes('custo'), 'receita líquida implícita sem custo');
  const semDesp = M.aPartirDoPreco(16.41, { C, f: null, v: 0 }, a);
  assert.ok(semDesp.pendentes.includes('despesa fixa'), 'despesa sem informação ≠ despesa zero');
  const div = M.precoPorMargem({ C, f: 0.5, v: 0.2, m: 0.3, base: 'P' }, a);
  assert.ok(div.erros[0].startsWith('Divisor'), 'divisor ≤ 0 gera mensagem');
  const ruim = M.aliquotasAno({ params: { ...perfil.params, icmsNominal: 1.2 }, anos: perfil.anos }, 2027);
  assert.ok(ruim.erros.length && ruim.k === null, 't ≥ 100% gera erro');
  const incompat = M.aliquotasAno({ params: perfil.params, anos: [{ ...perfil.anos[1], pisVigente: true }] }, 2027);
  assert.ok(incompat.erros.some((e) => /incompatível/.test(e)), 'perfil incompatível sinalizado');
  assert.ok(M.aliquotasAno(perfil, 2040).erros.length, 'ano inexistente');
});

test('Cálculo 1 (do preço de venda): mantém o líquido da empresa, ICMS embutido, CBS/IBS por fora, comissão sobre o valor do produto', () => {
  const pf = M.perfilPadrao(); const h = M.aliquotasAno(pf, 2026), f = M.aliquotasAno(pf, 2027);
  const r = M.calcularDoPreco(1641, 0.03, h, f);
  assert.deepEqual(r.erros, []);
  const v = (o, k) => M.num(o[k]);
  assert.deepEqual(['P', 'icms', 'pis', 'L', 'com', 'liquido'].map((k) => v(r.hoje, k)), [1641, 278.97, 151.79, 1210.24, 49.23, 1161.01]);
  assert.equal(v(r.novo, 'liquido'), 1161.01, 'líquido da empresa igual (também após os centavos)');
  assert.equal(M.num(r.novo.L.plus(r.novo.icms)), v(r.novo, 'vProd'), 'receita + ICMS embutido = valor do produto');
  assert.equal(M.num(r.novo.vProd.plus(r.novo.cbs).plus(r.novo.ibs)), v(r.novo, 'P'), 'valor do produto + CBS + IBS = preço');
  assert.equal(v(r.novo, 'P'), 1616.43);
  assert.equal(v(r.novo, 'com'), M.num(M.centavos(r.novo.vProd.times(0.03))), 'comissão = 3% do valor do produto (sem CBS/IBS)');
  assert.equal(v(r.hoje, 'com'), M.num(M.centavos(r.hoje.P.times(0.03))), 'hoje o valor do produto é o próprio preço');
  assert.equal(v(r.novo, 'pis'), 0, 'sem PIS/COFINS em 2027');
  assert.ok(M.calcularDoPreco(1641, 0.9, h, f).erros.length, 'comissão impossível gera mensagem');
  assert.ok(M.calcularDoPreco(null, 0.03, h, f).erros.length, 'sem preço: pede o preço');
});

test('Cálculo 2 (do custo): preço de hoje e de 2027 com a margem e a comissão pedidas', () => {
  const pf = M.perfilPadrao(); const h = M.aliquotasAno(pf, 2026), f = M.aliquotasAno(pf, 2027);
  const r = M.calcularDoCusto(800, 0.30, 0.03, h, f);
  assert.deepEqual(r.erros, []);
  for (const col of [r.hoje, r.novo]) {
    assert.equal(M.num(col.custo.plus(col.com).plus(col.lucro)), M.num(col.L), 'custo + comissão + lucro = receita líquida');
    assert.equal(M.num(col.L.plus(col.icms).plus(col.pis).plus(col.cbs).plus(col.ibs)), M.num(col.P), 'linhas somam o preço');
    assert.ok(Math.abs(M.num(col.margem) - 0.30) < 0.0001, 'margem de 30% sobre o preço');
  }
  assert.deepEqual([M.num(r.hoje.P), M.num(r.novo.P)], [1963.19, 1912.68]);
  assert.equal(M.num(r.hoje.pis), M.num(M.centavos(r.hoje.P.times(0.0925))), 'PIS/COFINS hoje sobre o preço cheio');
  assert.equal(M.num(r.novo.com), M.num(M.centavos(r.novo.vProd.times(0.03))), 'comissão sobre o valor do produto');
  // conferência com a fórmula geral (2027, margem 0, sem comissão = R$ 11,13 para custo 8,30)
  assert.equal(M.num(M.calcularDoCusto(8.3, 0, 0, h, f).novo.P), 11.13);
  assert.ok(M.calcularDoCusto(800, 0.6, 0.2, h, f).erros.length, 'margem + comissão impossíveis');
});

test('comissão sobre o valor do produto na reprecificação (hoje igual; 2027 sem CBS/IBS na base)', () => {
  const pf = M.perfilPadrao(); const h = M.aliquotasAno(pf, 2026), f = M.aliquotasAno(pf, 2027);
  assert.equal(M.num(M.fatorProduto(h)), M.num(h.k), 'hoje valor do produto = preço');
  const r = M.reprecificar({ P: 1641, C: 800, f: 0, v: 0, w: 0.03 }, { C: 800, f: 0, v: 0, w: 0.03 }, 'P', h, f);
  const G0 = M.num(r.atual.G); assert.ok(Math.abs(G0 - (1641 / M.num(h.k) - 800 - 0.03 * 1641)) < 1e-9, 'hoje: comissão sobre o preço');
  assert.ok(Math.abs(M.num(r.C.G) - G0) < 0.01, 'preservar resultado com a nova base de comissão');
  assert.ok(Math.abs(M.num(r.C.P) - M.num(M.calcularDoPreco(1641, 0.03, h, f).novo.P)) <= 0.01, 'mesmo preço da calculadora 1 (diferença máx. de 1 centavo do arredondamento)');
});
