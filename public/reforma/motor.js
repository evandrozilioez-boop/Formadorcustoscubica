/* ============================================================
   PRECIFICAÇÃO REFORMA — MOTOR DE CÁLCULO (IBS/CBS, transição 2026–2033)
   Puro: sem tela e sem dados. Percentuais SEMPRE em fração (0,17 = 17%).
   Aritmética decimal (decimal.js). Reproduz a planilha Simulador_IBS_CBS_v2.xlsx:
     t = ICMS nominal × (1 − redução da base) × fator anual
     p = PIS/COFINS aplicável (só onde vigente)          r = IBS efetivo + CBS efetiva
     k = P / L:
       IBS/CBS não somam ao total ............ k = 1 / [(1 − t)(1 − p)]
       somam e entram na base do ICMS ........ k = (1 + r) / (1 − t)
       somam e ficam fora da base do ICMS .... k = 1 / (1 − t) + r
     L = receita líquida, P = preço ao cliente, C = custo líquido,
     f = despesa fixa sobre L, v = despesa variável sobre P
     P = L × k     resultado G = L − C − f·L − v·P
     preço por margem m:   L = C / [1 − f − v·k − m·b]   (b = 1 margem sobre L; b = k margem sobre P)
     a partir de preço:    L = P / k
     preservar resultado:  L = (C + G) / (1 − f − v·k)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/decimal.js'));
  else root.ReformaMotor = factory(root.Decimal);
})(typeof self !== 'undefined' ? self : this, function (Decimal) {
  'use strict';
  const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
  const d = (x) => new D(x == null || x === '' ? 0 : x);
  const n = (x) => (x == null ? null : x.toNumber());
  const vazio = (x) => x === null || x === undefined || x === '' || (typeof x === 'number' && !isFinite(x));

  /* ---------- Perfil fiscal padrão: importado da planilha (aba Parâmetros, A3:H18) ---------- */
  function perfilPlanilha() {
    return {
      nome: 'Planilha Simulador IBS/CBS v2',
      origem: 'Simulador_IBS_CBS_v2.xlsx — abas Parâmetros (A3:H18) e Simulador (B5:B9)',
      vigencia: '2026 a 2033 · notícias de 27/10/2026 a 07/11/2026',
      aviso: 'Alíquotas de exemplo. Confirme com a contabilidade as alíquotas e a inclusão do IBS/CBS na base do ICMS para a operação da Cúbica antes do uso comercial.',
      params: {
        cbsRef: 0.113,           // Parâmetros!B3 — referência da CBS
        ibsRef: 0.187,           // Parâmetros!B4 — referência do IBS (projeção 2029+)
        reducaoCbs2728: 0.001,   // Parâmetros!B5 — redução da CBS em 2027–2028 (p.p.)
        ibsTeste: 0.001,         // Parâmetros!B6 — IBS de teste 2027–2028
        pisNaoCumulativo: 0.0925,// Parâmetros!B7
        pisCumulativo: 0.0365,   // Parâmetros!B8
        regimePis: 'nao_cumulativo', // Simulador!B8
        icmsNominal: 0.17,       // Simulador!B5
        reducaoBaseIcms: 0,      // Simulador!B6
        reducaoSetorial: 0,      // Simulador!B9
        ibsCbsNaBaseIcms: true,  // Simulador!B7 (2027+)
      },
      // Linhas anuais (Parâmetros!A11:H18). cbs/ibs: {tipo:'valor', valor} | {tipo:'ref'} | {tipo:'ref_menos_reducao'} | {tipo:'teste'} | {tipo:'ref_x_fracao'}
      anos: [
        { ano: 2026, fracaoIbs: 'teste', cbs: { tipo: 'valor', valor: 0.009 }, ibs: { tipo: 'valor', valor: 0.001 }, fatorIcms: 1, pisVigente: true, somaTotal: false, obs: 'Ano-teste: 0,9% CBS + 0,1% IBS destacados e compensados com PIS/COFINS. Não somam ao total da nota nem entram na base do ICMS.' },
        { ano: 2027, fracaoIbs: 'teste', cbs: { tipo: 'ref_menos_reducao' }, ibs: { tipo: 'teste' }, fatorIcms: 1, pisVigente: false, somaTotal: true, obs: 'CBS = referência − 0,1 p.p.; PIS/COFINS extintos; IBS 0,1%. ICMS/ISS integrais.' },
        { ano: 2028, fracaoIbs: 'teste', cbs: { tipo: 'ref_menos_reducao' }, ibs: { tipo: 'teste' }, fatorIcms: 1, pisVigente: false, somaTotal: true, obs: 'Mesmos parâmetros de 2027.' },
        { ano: 2029, fracaoIbs: 0.1, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.9, pisVigente: false, somaTotal: true, obs: 'ICMS/ISS a 90%; IBS ≈ 10% do pleno.' },
        { ano: 2030, fracaoIbs: 0.2, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.8, pisVigente: false, somaTotal: true, obs: 'ICMS/ISS a 80%; IBS ≈ 20% do pleno.' },
        { ano: 2031, fracaoIbs: 0.3, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.7, pisVigente: false, somaTotal: true, obs: 'ICMS/ISS a 70%; IBS ≈ 30% do pleno.' },
        { ano: 2032, fracaoIbs: 0.4, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0.6, pisVigente: false, somaTotal: true, obs: 'ICMS/ISS a 60%; IBS ≈ 40% do pleno.' },
        { ano: 2033, fracaoIbs: 1, cbs: { tipo: 'ref' }, ibs: { tipo: 'ref_x_fracao' }, fatorIcms: 0, pisVigente: false, somaTotal: true, obs: 'ICMS e ISS extintos; IBS e CBS plenos.' },
      ],
    };
  }

  /* ---------- Alíquotas do ano (Simulador B17:B23) ---------- */
  function aliquotasAno(perfil, ano) {
    const P = (perfil && perfil.params) || {};
    const linha = (perfil && perfil.anos || []).find((a) => Number(a.ano) === Number(ano));
    const erros = [], avisos = [];
    if (!linha) return { ano, erros: ['Ano ' + ano + ' não existe no perfil "' + ((perfil && perfil.nome) || '—') + '".'], avisos };
    const red = d(P.reducaoSetorial);
    const base = (spec, qual) => {
      const s = spec || {};
      if (s.tipo === 'valor') return d(s.valor);
      if (qual === 'cbs') {
        if (s.tipo === 'ref') return d(P.cbsRef);
        if (s.tipo === 'ref_menos_reducao') return d(P.cbsRef).minus(d(P.reducaoCbs2728));
      } else {
        if (s.tipo === 'teste') return d(P.ibsTeste);
        if (s.tipo === 'ref_x_fracao') return d(P.ibsRef).times(d(linha.fracaoIbs === 'teste' ? 0 : linha.fracaoIbs));
      }
      erros.push('Regra de ' + qual.toUpperCase() + ' inválida no ano ' + ano + '.'); return d(0);
    };
    const cbs = base(linha.cbs, 'cbs').times(d(1).minus(red));
    const ibs = base(linha.ibs, 'ibs').times(d(1).minus(red));
    const t = d(P.icmsNominal).times(d(1).minus(d(P.reducaoBaseIcms))).times(d(linha.fatorIcms));
    const p = linha.pisVigente ? d(P.regimePis === 'cumulativo' ? P.pisCumulativo : P.pisNaoCumulativo) : d(0);
    const soma = !!linha.somaTotal;
    const naBase = soma && !!P.ibsCbsNaBaseIcms && t.gt(0);
    const r = cbs.plus(ibs);
    if (t.gte(1)) erros.push('ICMS efetivo (t) ≥ 100%: fator k impossível.');
    if (p.gte(1)) erros.push('PIS/COFINS ≥ 100%: fator k impossível.');
    if (soma && p.gt(0)) erros.push('Perfil incompatível: IBS/CBS somam ao total e há PIS/COFINS vigente — as fórmulas da planilha não cobrem esse caso.');
    [['CBS', cbs], ['IBS', ibs], ['ICMS', t], ['PIS/COFINS', p]].forEach(([nm, x]) => { if (x.lt(0)) erros.push(nm + ' negativo.'); });
    let k = null;
    if (!erros.length) {
      if (!soma) k = d(1).div(d(1).minus(t).times(d(1).minus(p)));
      else if (naBase) k = d(1).plus(r).div(d(1).minus(t));
      else k = d(1).div(d(1).minus(t)).plus(r);
    }
    if (!soma && r.gt(0)) avisos.push('IBS/CBS destacados apenas de forma informativa (não somam ao total da nota).');
    return { ano: Number(ano), cbs, ibs, r, t, p, somaTotal: soma, naBase, k, erros, avisos, obs: linha.obs || '' };
  }

  /* ---------- Tributos e valores da nota (Simulador B32:B47) ---------- */
  function tributos(L, a, creditavelCliente) {
    L = d(L);
    const cbs = L.times(a.cbs), ibs = L.times(a.ibs);
    let vProd;
    if (!a.somaTotal) vProd = L.div(d(1).minus(a.t).times(d(1).minus(a.p)));
    else if (a.naBase) vProd = L.plus(cbs).plus(ibs).div(d(1).minus(a.t)).minus(cbs.plus(ibs));
    else vProd = L.div(d(1).minus(a.t));
    const baseIcms = a.naBase ? vProd.plus(cbs).plus(ibs) : vProd;
    const icms = baseIcms.times(a.t);
    const preco = vProd.plus(a.somaTotal ? cbs.plus(ibs) : 0);
    const pisCofins = vProd.minus(icms).times(a.p);
    const tribTotal = icms.plus(pisCofins).plus(a.somaTotal ? cbs.plus(ibs) : 0);
    // visão do lojista: só desconta IBS/CBS se somaram ao total E se marcados como creditáveis para o cliente
    const custoLojista = (a.somaTotal && creditavelCliente) ? preco.minus(cbs.plus(ibs)) : preco;
    return { cbs, ibs, destaqueInformativo: !a.somaTotal, vProd, baseIcms, icms, pisCofins, preco, tribTotal,
      cargaPreco: preco.gt(0) ? tribTotal.div(preco) : d(0), cargaL: L.gt(0) ? tribTotal.div(L) : d(0), custoLojista };
  }

  const centavos = (x) => d(x).toDecimalPlaces(2, D.ROUND_HALF_UP);

  // Resultado e margens a partir de L e P (P pode ser o preço arredondado)
  function resultado(L, P, c) {
    const out = { L: d(L), P: d(P), G: null, mL: null, mP: null, pendentes: [] };
    if (vazio(c.C)) out.pendentes.push('custo');
    if (vazio(c.f)) out.pendentes.push('despesa fixa');
    if (vazio(c.v)) out.pendentes.push('despesa variável');
    if (out.pendentes.length) return out;
    out.G = out.L.minus(d(c.C)).minus(d(c.f).times(out.L)).minus(d(c.v).times(out.P));
    out.mL = out.L.gt(0) ? out.G.div(out.L) : null;
    out.mP = out.P.gt(0) ? out.G.div(out.P) : null;
    return out;
  }

  /* ---------- Preço por margem (produto novo / preservar margem) ---------- */
  function precoPorMargem(c, a) {
    // c = {C, f, v, m, base:'L'|'P'}
    const erros = [];
    if (a.erros && a.erros.length) return { erros: a.erros.slice() };
    const falta = [];
    if (vazio(c.C)) falta.push('custo'); if (vazio(c.f)) falta.push('despesa fixa'); if (vazio(c.v)) falta.push('despesa variável'); if (vazio(c.m)) falta.push('margem');
    if (falta.length) return { erros, pendentes: falta };
    const b = c.base === 'L' ? d(1) : a.k;
    const div = d(1).minus(d(c.f)).minus(d(c.v).times(a.k)).minus(d(c.m).times(b));
    if (div.lte(0)) return { erros: ['Divisor ≤ 0 (1 − desp. fixa − desp. variável × k − margem × base): margem e despesas altas demais para este cenário.'], divisor: div };
    const L = d(c.C).div(div);
    return finalizar(L, c, a, { divisor: div });
  }

  // a partir de L: calcula P exato, arredonda para centavos e recalcula a margem sobre o preço arredondado
  function finalizar(L, c, a, extra) {
    const Pexato = L.times(a.k);
    const P = centavos(Pexato);
    const Lr = P.div(a.k);
    const res = resultado(Lr, P, c);
    return Object.assign({ erros: [], Lexato: L, Pexato, P, L: Lr, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes,
      trib: tributos(Lr, a, c.creditavelCliente) }, extra || {});
  }

  /* ---------- A partir de preço informado (caminho inverso, Simulador B53:B56) ---------- */
  function aPartirDoPreco(P, c, a) {
    if (a.erros && a.erros.length) return { erros: a.erros.slice() };
    if (vazio(P)) return { erros: [], pendentes: ['preço'] };
    const Pd = d(P); if (Pd.lt(0)) return { erros: ['Preço negativo.'] };
    const L = Pd.div(a.k);
    const res = resultado(L, Pd, c);
    return { erros: [], P: Pd, L, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes, trib: tributos(L, a, c.creditavelCliente) };
  }

  /* ---------- Reprecificação: atual → futuro (políticas A, B, C) ---------- */
  // atual = {P, C, f, v}  futuro = {C, f, v}  base = 'L'|'P'
  function reprecificar(atual, futuro, base, aAtual, aFuturo, opts) {
    opts = opts || {};
    const cA = { C: atual.C, f: atual.f, v: atual.v, creditavelCliente: opts.creditavelCliente };
    const cF = { C: futuro.C, f: futuro.f, v: futuro.v, creditavelCliente: opts.creditavelCliente };
    const out = { erros: [], atual: null, A: null, B: null, C: null };
    out.atual = aPartirDoPreco(atual.P, cA, aAtual);
    if (aFuturo.erros && aFuturo.erros.length) { out.erros.push(...aFuturo.erros.map((e) => 'Cenário futuro: ' + e)); }
    if (out.atual.erros && out.atual.erros.length) out.erros.push(...out.atual.erros.map((e) => 'Cenário atual: ' + e));
    if (out.erros.length || vazio(atual.P)) return out;
    // A. manter o preço atual
    out.A = aPartirDoPreco(atual.P, cF, aFuturo);
    out.A.Pexato = d(atual.P);
    // B. preservar a margem percentual atual (mesma base)
    const m0 = base === 'L' ? out.atual.mL : out.atual.mP;
    if (m0 == null) out.B = { erros: [], pendentes: out.atual.pendentes.length ? out.atual.pendentes : ['margem atual'] };
    else out.B = precoPorMargem({ C: futuro.C, f: futuro.f, v: futuro.v, m: m0, base, creditavelCliente: opts.creditavelCliente }, aFuturo);
    // C. preservar o resultado unitário atual em R$ (custo e despesas do futuro)
    const G0 = out.atual.G;
    const faltaF = []; if (vazio(futuro.C)) faltaF.push('custo futuro'); if (vazio(futuro.f)) faltaF.push('despesa fixa futura'); if (vazio(futuro.v)) faltaF.push('despesa variável futura');
    if (G0 == null || faltaF.length) out.C = { erros: [], pendentes: G0 == null ? (out.atual.pendentes.length ? out.atual.pendentes : ['resultado atual']) : faltaF };
    else {
      const div = d(1).minus(d(futuro.f)).minus(d(futuro.v).times(aFuturo.k));
      if (div.lte(0)) out.C = { erros: ['Divisor ≤ 0 (1 − desp. fixa − desp. variável × k) no cenário futuro.'] };
      else out.C = finalizar(d(futuro.C).plus(G0).div(div), cF, aFuturo, { divisor: div });
    }
    return out;
  }

  // Conversões para a tela (Decimal → número; tudo continua exato até aqui)
  function num(x) { return x == null ? null : (x instanceof D || (x && typeof x.toNumber === 'function') ? x.toNumber() : Number(x)); }

  return { Decimal: D, d, num, vazio, centavos, perfilPlanilha, aliquotasAno, tributos, resultado, precoPorMargem, aPartirDoPreco, reprecificar };
});
