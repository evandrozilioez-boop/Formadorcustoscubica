/* ============================================================
   PRECIFICAÇÃO REFORMA — MOTOR DE CÁLCULO (hoje × 2027 com IBS/CBS)
   Puro: sem tela e sem dados. Percentuais SEMPRE em fração (0,17 = 17%).
   Aritmética decimal (decimal.js).
     Hoje:  preço total NF (T); ICMS = T × t; base PIS/COFINS = T − ICMS; PIS/COFINS = base × p;
            receita líquida (R, "preço net") = T − ICMS − PIS/COFINS      →  T = R / [(1 − t)(1 − p)]
     2027:  base da CBS = R (sem ICMS e sem CBS); CBS/IBS = R × alíquota (por fora);
            novo preço total NF = (R + CBS + IBS) / (1 − t)  (a base do ICMS inclui a CBS/IBS);
            ICMS = T × t;  valor do produto (VP) = T − CBS − IBS;  R = T − ICMS − CBS − IBS
     kT = T ÷ R (fator do preço total NF)   kV = VP ÷ R (fator do valor do produto)
     Comissão w sobre o valor do produto (hoje VP = T). Resultado G = R − C − f·R − (v + w)·VP
     preço por margem m:   R = C / [1 − f − (v + w)·kV − m·b]   (b = 1 margem sobre R; b = kV margem sobre o valor do produto)
     a partir de preço:    R = T / kT        preservar resultado:  R = (C + G) / (1 − f − (v + w)·kV)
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

  /* ---------- Perfil fiscal padrão: hoje (regime atual) e 2027 ---------- */
  // 2026 = regime atual: ICMS + PIS/COFINS por dentro; CBS/IBS só destacados (não somam ao preço).
  // 2027 = CBS + IBS por fora, PIS/COFINS extintos, ICMS integral.
  function perfilPadrao() {
    return {
      nome: 'Padrão',
      params: { pisNaoCumulativo: 0.0925, regimePis: 'nao_cumulativo', icmsNominal: 0.17, reducaoBaseIcms: 0, reducaoSetorial: 0, ibsCbsNaBaseIcms: true },
      anos: [
        { ano: 2026, cbs: { tipo: 'valor', valor: 0.009 }, ibs: { tipo: 'valor', valor: 0.001 }, fatorIcms: 1, pisVigente: true, somaTotal: false },
        { ano: 2027, cbs: { tipo: 'valor', valor: 0.112 }, ibs: { tipo: 'valor', valor: 0.001 }, fatorIcms: 1, pisVigente: false, somaTotal: true },
      ],
    };
  }
  // Converte perfis antigos (com transição ano a ano) para hoje + 2027, mantendo as alíquotas efetivas.
  function normalizarPerfil(pf) {
    if (!pf || !pf.params) return pf;
    const P = pf.params, anos = pf.anos || [];
    const ef = (a, qual) => { const s = (a && a[qual]) || {}; if (s.tipo === 'valor') return Number(s.valor) || 0;
      if (qual === 'cbs') return s.tipo === 'ref_menos_reducao' ? (Number(P.cbsRef) || 0) - (Number(P.reducaoCbs2728) || 0) : (Number(P.cbsRef) || 0);
      return s.tipo === 'teste' ? (Number(P.ibsTeste) || 0) : (Number(P.ibsRef) || 0) * (Number(a.fracaoIbs) || 0); };
    const a26 = anos.find((a) => Number(a.ano) === 2026), a27 = anos.find((a) => Number(a.ano) === 2027);
    const pad = perfilPadrao();
    pf.anos = [
      { ano: 2026, cbs: { tipo: 'valor', valor: a26 ? M2(ef(a26, 'cbs')) : 0.009 }, ibs: { tipo: 'valor', valor: a26 ? M2(ef(a26, 'ibs')) : 0.001 }, fatorIcms: 1, pisVigente: true, somaTotal: false },
      { ano: 2027, cbs: { tipo: 'valor', valor: a27 ? M2(ef(a27, 'cbs')) : pad.anos[1].cbs.valor }, ibs: { tipo: 'valor', valor: a27 ? M2(ef(a27, 'ibs')) : pad.anos[1].ibs.valor }, fatorIcms: 1, pisVigente: false, somaTotal: true },
    ];
    if (P.regimePis === 'cumulativo' && P.pisCumulativo != null) P.pisNaoCumulativo = P.pisCumulativo;
    P.regimePis = 'nao_cumulativo';
    ['cbsRef', 'ibsRef', 'reducaoCbs2728', 'ibsTeste', 'pisCumulativo'].forEach((k) => { delete P[k]; });
    delete pf.vigencia; delete pf.origem; delete pf.aviso;
    return pf;
  }
  const M2 = (x) => new D(x).toDecimalPlaces(10).toNumber();

  /* ---------- Alíquotas do ano ---------- */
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
    if (soma && p.gt(0)) erros.push('Perfil incompatível: IBS/CBS somam ao total e há PIS/COFINS vigente — combinação não suportada pelo cálculo.');
    [['CBS', cbs], ['IBS', ibs], ['ICMS', t], ['PIS/COFINS', p]].forEach(([nm, x]) => { if (x.lt(0)) erros.push(nm + ' negativo.'); });
    let k = null, kV = null;
    if (!erros.length) {
      if (!soma) { k = d(1).div(d(1).minus(t).times(d(1).minus(p))); kV = k; }       // hoje: PIS/COFINS sobre (preço − ICMS)
      else if (naBase) { k = d(1).plus(r).div(d(1).minus(t)); kV = k.minus(r); }     // 2027: (R + CBS/IBS) ÷ (1 − t)
      else { kV = d(1).div(d(1).minus(t)); k = kV.plus(r); }                         // CBS/IBS fora da base do ICMS
    }
    return { ano: Number(ano), cbs, ibs, r, t, p, somaTotal: soma, naBase, k, kV, erros, avisos, obs: linha.obs || '' };
  }

  const centavos = (x) => d(x).toDecimalPlaces(2, D.ROUND_HALF_UP);
  const wDe = (w) => (vazio(w) ? d(0) : d(w));   // comissão (vazia = 0)

  // Fator do preço total NF (T ÷ receita líquida). A comissão não muda o fator: ela sai da receita líquida.
  function fatorPreco(a) { return a.k; }
  function validarFator(a) { return a.erros && a.erros.length ? a.erros.slice() : []; }

  /* ---------- Tributos e valores a partir da receita líquida R ---------- */
  function tributos(R, a, w, creditavelCliente) {
    R = d(R); w = wDe(w);
    const T = R.times(a.k), VP = R.times(a.kV);
    let cbs = d(0), ibs = d(0), icms, pis = d(0), baseIcms, basePis = null;
    if (!a.somaTotal) { icms = T.times(a.t); basePis = T.minus(icms); pis = basePis.times(a.p); baseIcms = T; }
    else { cbs = R.times(a.cbs); ibs = R.times(a.ibs); baseIcms = a.naBase ? T : VP; icms = baseIcms.times(a.t); }
    const com = VP.times(w);
    const tribTotal = icms.plus(pis).plus(cbs).plus(ibs);
    return { N: R, R, cbs, ibs, icms, baseIcms, basePis, pisCofins: pis, comissao: com, liquido: R.minus(com), preco: T, nota: T, vProd: VP, tribTotal,
      cargaPreco: T.gt(0) ? tribTotal.div(T) : d(0), custoLojista: (a.somaTotal && creditavelCliente) ? VP : T };
  }

  // Resultado e margens a partir da receita líquida R e do preço total NF P
  function resultado(R, P, c, a) {
    const out = { L: d(R), P: d(P), VP: d(R).times(a.kV), G: null, mL: null, mP: null, pendentes: [] };
    if (vazio(c.C)) out.pendentes.push('custo');
    if (vazio(c.f)) out.pendentes.push('despesa fixa');
    if (vazio(c.v)) out.pendentes.push('despesa variável');
    if (out.pendentes.length) return out;
    out.G = out.L.minus(d(c.C)).minus(d(c.f).times(out.L)).minus(d(c.v).plus(wDe(c.w)).times(out.VP));
    out.mL = out.L.gt(0) ? out.G.div(out.L) : null;
    out.mP = out.VP.gt(0) ? out.G.div(out.VP) : null;
    return out;
  }

  /* ---------- Preço por margem (produto novo / preservar margem) ---------- */
  function precoPorMargem(c, a) {
    // c = {C, f, v, w, m, base:'L'|'P'}   (margem sobre a receita líquida ou sobre o valor do produto)
    const ev = validarFator(a); if (ev.length) return { erros: ev };
    const falta = [];
    if (vazio(c.C)) falta.push('custo'); if (vazio(c.f)) falta.push('despesa fixa'); if (vazio(c.v)) falta.push('despesa variável'); if (vazio(c.m)) falta.push('margem');
    if (falta.length) return { erros: [], pendentes: falta };
    const b = c.base === 'L' ? d(1) : a.kV;
    const div = d(1).minus(d(c.f)).minus(d(c.v).plus(wDe(c.w)).times(a.kV)).minus(d(c.m).times(b));
    if (div.lte(0)) return { erros: ['Divisor ≤ 0: margem, comissão e despesas altas demais para este cenário.'], divisor: div };
    return finalizar(d(c.C).div(div), c, a, { divisor: div });
  }

  // a partir de R: preço total NF exato, arredondado para centavos; margem recalculada sobre o preço arredondado
  function finalizar(R, c, a, extra) {
    const Pexato = R.times(a.k), P = centavos(Pexato), Rr = P.div(a.k);
    const res = resultado(Rr, P, c, a);
    return Object.assign({ erros: [], Lexato: R, Pexato, P, L: Rr, VP: res.VP, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes,
      trib: tributos(Rr, a, c.w, c.creditavelCliente) }, extra || {});
  }

  /* ---------- A partir de preço informado (caminho inverso) ---------- */
  function aPartirDoPreco(P, c, a) {
    const ev = validarFator(a); if (ev.length) return { erros: ev };
    if (vazio(P)) return { erros: [], pendentes: ['preço'] };
    const Pd = d(P); if (Pd.lt(0)) return { erros: ['Preço negativo.'] };
    const R = Pd.div(a.k);
    const res = resultado(R, Pd, c, a);
    return { erros: [], P: Pd, L: R, VP: res.VP, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes, trib: tributos(R, a, c.w, c.creditavelCliente) };
  }

  /* ---------- Reprecificação: hoje → 2027 (políticas A, B, C) ---------- */
  // atual = {P, C, f, v, w}  futuro = {C, f, v, w}  base = 'L'|'P'
  function reprecificar(atual, futuro, base, aAtual, aFuturo, opts) {
    opts = opts || {};
    const cA = { C: atual.C, f: atual.f, v: atual.v, w: atual.w, creditavelCliente: opts.creditavelCliente };
    const cF = { C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, creditavelCliente: opts.creditavelCliente };
    const out = { erros: [], atual: null, A: null, B: null, C: null };
    out.atual = aPartirDoPreco(atual.P, cA, aAtual);
    const eF = validarFator(aFuturo); if (eF.length) out.erros.push(...eF.map((e) => 'Cenário futuro: ' + e));
    if (out.atual.erros && out.atual.erros.length) out.erros.push(...out.atual.erros.map((e) => 'Cenário atual: ' + e));
    if (out.erros.length || vazio(atual.P)) return out;
    out.A = aPartirDoPreco(atual.P, cF, aFuturo); out.A.Pexato = d(atual.P);          // A. manter o preço total NF
    const m0 = base === 'L' ? out.atual.mL : out.atual.mP;                          // B. preservar a margem %
    if (m0 == null) out.B = { erros: [], pendentes: out.atual.pendentes.length ? out.atual.pendentes : ['margem atual'] };
    else out.B = precoPorMargem({ C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, m: m0, base, creditavelCliente: opts.creditavelCliente }, aFuturo);
    const G0 = out.atual.G;                                                          // C. preservar o resultado em R$
    const faltaF = []; if (vazio(futuro.C)) faltaF.push('custo futuro'); if (vazio(futuro.f)) faltaF.push('despesa fixa futura'); if (vazio(futuro.v)) faltaF.push('despesa variável futura');
    if (G0 == null || faltaF.length) out.C = { erros: [], pendentes: G0 == null ? (out.atual.pendentes.length ? out.atual.pendentes : ['resultado atual']) : faltaF };
    else {
      const div = d(1).minus(d(futuro.f)).minus(d(futuro.v).plus(wDe(futuro.w)).times(aFuturo.kV));
      if (div.lte(0)) out.C = { erros: ['Divisor ≤ 0: despesas altas demais no cenário futuro.'] };
      else out.C = finalizar(d(futuro.C).plus(G0).div(div), cF, aFuturo, { divisor: div });
    }
    return out;
  }

  /* ---------- Calculadoras "linha a linha" (as linhas fecham exatamente em centavos) ---------- */
  // A partir do preço total NF (já em centavos): linhas no formato da reprecificação.
  function colunaDoTotal(T, a, w, Rexato, custo) {
    T = centavos(T); w = wDe(w);
    const out = { P: T, T, somaTotal: a.somaTotal, cbs: d(0), ibs: d(0), pis: d(0), basePis: null };
    if (!a.somaTotal) {
      out.icms = centavos(T.times(a.t)); out.basePis = T.minus(out.icms); out.pis = centavos(out.basePis.times(a.p));
      out.receita = T.minus(out.icms).minus(out.pis); out.vp = T; out.baseIcms = T;
    } else {
      const R = Rexato != null ? d(Rexato) : T.div(a.k);
      out.cbs = centavos(R.times(a.cbs)); out.ibs = centavos(R.times(a.ibs));
      out.vp = T.minus(out.cbs).minus(out.ibs); out.baseIcms = a.naBase ? T : out.vp;
      out.icms = centavos(out.baseIcms.times(a.t)); out.receita = T.minus(out.icms).minus(out.cbs).minus(out.ibs);
    }
    out.com = centavos(out.vp.times(w)); out.liquido = out.receita.minus(out.com); out.nota = T;
    if (custo != null) { out.custo = d(custo); out.lucro = out.liquido.minus(d(custo)); out.margem = out.vp.gt(0) ? out.lucro.div(out.vp) : null; }
    return out;
  }
  const colunaDaReceita = (R, a, w, custo) => colunaDoTotal(centavos(d(R).times(a.k)), a, w, R, custo);
  // Cálculo 1 — a partir do preço total NF de hoje: a empresa mantém o mesmo líquido (receita líquida − comissão).
  function calcularDoPreco(P0, w, aHoje, a27) {
    const erros = [].concat(validarFator(aHoje).map((e) => 'Hoje: ' + e), validarFator(a27).map((e) => '2027: ' + e));
    if (vazio(P0) || Number(P0) <= 0) erros.push('Informe o preço total da nota de hoje.');
    if (vazio(w) || Number(w) < 0) erros.push('Informe a comissão (0 é aceito).');
    if (!erros.length && d(1).minus(d(w).times(a27.kV)).lte(0)) erros.push('Comissão alta demais: não há preço possível em 2027.');
    if (!erros.length && d(w).gte(1)) erros.push('Comissão alta demais.');
    if (erros.length) return { erros: [...new Set(erros)] };
    const hoje = colunaDoTotal(d(P0), aHoje, w);
    const R27 = hoje.liquido.div(d(1).minus(d(w).times(a27.kV)));   // receita 2027 − comissão 2027 = líquido de hoje
    let novo = colunaDaReceita(R27, a27, w);
    // centavos: preço arredondado; se o arredondamento deixar o líquido abaixo do de hoje, sobe 1 centavo
    for (let i = 0; i < 5 && novo.liquido.lt(hoje.liquido); i++) novo = colunaDoTotal(novo.T.plus(d('0.01')), a27, w);
    return { erros: [], hoje, novo, difLiquido: novo.liquido.minus(hoje.liquido), varR: novo.T.minus(hoje.T), varP: novo.T.div(hoje.T).minus(1),
      varVP: novo.vp.div(hoje.T).minus(1) };
  }
  // Cálculo 2 — a partir do custo da matéria-prima: margem sobre o valor do produto e comissão.
  function calcularDoCusto(C, m, w, aHoje, a27) {
    const erros = [];
    if (vazio(C) || Number(C) <= 0) erros.push('Informe o custo da matéria-prima.');
    if (vazio(m) || vazio(w)) erros.push('Informe a margem e a comissão (0 é aceito).');
    if (erros.length) return { erros };
    const col = (a, rot) => {
      const ev = validarFator(a); if (ev.length) return { erros: ev.map((e) => rot + ': ' + e) };
      const div = d(1).minus(d(m).plus(d(w)).times(a.kV));
      if (div.lte(0)) return { erros: [rot + ': margem e comissão altas demais (não há preço possível).'] };
      return Object.assign({ erros: [] }, colunaDaReceita(d(C).div(div), a, w, C));
    };
    const hoje = col(aHoje, 'Hoje'), novo = col(a27, '2027');
    const out = { erros: [].concat(hoje.erros, novo.erros), hoje, novo };
    if (!out.erros.length) { out.varR = novo.T.minus(hoje.T); out.varP = novo.T.div(hoje.T).minus(1); out.varVP = novo.vp.div(hoje.T).minus(1); }
    return out;
  }

  // Conversões para a tela (Decimal → número; tudo continua exato até aqui)
  function num(x) { return x == null ? null : (x instanceof D || (x && typeof x.toNumber === 'function') ? x.toNumber() : Number(x)); }

  return { Decimal: D, d, num, vazio, centavos, fatorPreco, perfilPadrao, normalizarPerfil, calcularDoPreco, calcularDoCusto, aliquotasAno, tributos, resultado, precoPorMargem, aPartirDoPreco, reprecificar };
});
