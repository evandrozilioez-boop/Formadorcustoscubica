// Testes do motor da Precificação Reforma contra a planilha Simulador_IBS_CBS_v2.xlsx
// Rodar: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../public/reforma/motor.js');

const perfil = M.perfilPlanilha();
const near = (got, exp, tol, msg) => assert.ok(Math.abs(M.num(got) - exp) <= tol, `${msg}: obtido ${M.num(got)}, esperado ${exp}`);
const C = 8.3; // custo das células E10/B10 (o texto de abertura da planilha cita R$ 100, mas o exemplo usa 8,30)

test('Validação — casos publicados (aba Validação)', () => {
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

test('Comparativo 2026-2033 — k, receita líquida e preço ano a ano', () => {
  const esperado = { // aba Comparativo: H (k) e O (preço ao cliente), custo 8,30, margem 0, despesas 0
    2026: [1.3276245477778885, 11.019283746556475], 2027: [1.3409638554216867, 11.130000000000003], 2028: [1.3409638554216867, 11.130000000000003],
    2029: [1.3361275088547815, 11.08985832349469], 2030: [1.3314814814814817, 11.051296296296298], 2031: [1.3270147559591374, 11.01422247446084],
    2032: [1.3227171492204899, 10.978552338530067], 2033: [1.3, 10.790000000000001] };
  for (const [ano, [k, P]] of Object.entries(esperado)) {
    const a = M.aliquotasAno(perfil, ano);
    assert.deepEqual(a.erros, [], 'sem erros ' + ano);
    near(a.k, k, 1e-12, 'k ' + ano);
    const t = M.tributos(C, a);
    near(t.preco, P, 1e-9, 'preço ' + ano);
  }
  // detalhes de 2026 (PIS/COFINS por dentro) e 2029
  const t26 = M.tributos(C, M.aliquotasAno(perfil, 2026));
  near(t26.icms, 1.8732782369146008, 1e-12, 'ICMS 2026'); near(t26.pisCofins, 0.8460055096418734, 1e-12, 'PIS/COFINS 2026');
  assert.equal(t26.destaqueInformativo, true); near(t26.cbs, 0.0747, 1e-12, 'CBS informativa 2026');
  near(t26.cargaPreco, 0.24677500000000002, 1e-12, 'carga 2026');
  const t29 = M.tributos(C, M.aliquotasAno(perfil, 2029));
  near(t29.vProd, 9.99674832349469, 1e-12, 'vProd 2029'); near(t29.icms, 1.696748323494688, 1e-12, 'ICMS 2029'); near(t29.ibs, 0.15521, 1e-12, 'IBS 2029');
});

test('Simulador 2027 — preço formado R$ 11,13 e conferências', () => {
  const a = M.aliquotasAno(perfil, 2027);
  near(a.cbs, 0.112, 1e-15, 'CBS'); near(a.ibs, 0.001, 1e-15, 'IBS'); near(a.t, 0.17, 1e-15, 't');
  const r = M.precoPorMargem({ C, f: 0, v: 0, m: 0, base: 'P' }, a);
  assert.equal(M.num(r.P), 11.13);
  near(r.Pexato, 11.130000000000003, 1e-9, 'preço exato');
  near(r.trib.vProd.minus(r.trib.icms).minus(r.trib.pisCofins).minus(r.L), 0, 1e-12, 'conferência 1');
  near(r.trib.custoLojista, 11.13, 1e-9, 'sem marcar creditável, lojista não desconta IBS/CBS');
  const r2 = M.precoPorMargem({ C, f: 0, v: 0, m: 0, base: 'P', creditavelCliente: true }, a);
  near(r2.trib.custoLojista, 10.192100000000002, 0.006, 'creditável: preço − IBS/CBS (B47)');
});

test('Caminho inverso — preço informado R$ 16,41 (2027)', () => {
  const r = M.aPartirDoPreco(16.41, { C, f: 0, v: 0 }, M.aliquotasAno(perfil, 2027));
  assert.equal(M.num(M.centavos(r.L)), 12.24);
  near(r.mP, 0.2399431022107025, 1e-12, 'margem sobre preço');
  assert.equal((M.num(r.mP) * 100).toFixed(2), '23.99');
});

test('Reprecificação 2026 → 2027: manter preço, preservar margem, preservar resultado', () => {
  const out = M.reprecificar({ P: 16.41, C, f: 0, v: 0 }, { C, f: 0, v: 0 }, 'P', M.aliquotasAno(perfil, 2026), M.aliquotasAno(perfil, 2027));
  assert.deepEqual(out.erros, []);
  assert.equal(M.num(out.A.P), 16.41);
  assert.equal(M.num(out.B.P), 16.66);
  assert.equal(M.num(out.C.P), 16.57);
  near(out.C.Pexato, 16.5749, 0.0001, 'resultado preservado antes do arredondamento');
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
