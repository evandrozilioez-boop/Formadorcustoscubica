/* ============================================================
   PRECIFICAÇÃO REFORMA — MOTOR DE CÁLCULO (hoje × 2027 com IBS/CBS)
   Puro: sem tela e sem dados. Percentuais SEMPRE em fração (0,17 = 17%).
   Aritmética decimal (decimal.js).
     Hoje:  preço − ICMS − PIS/COFINS − comissão (todos sobre o preço cheio) = preço líquido (N)
     2027:  CBS/IBS = N × alíquota (por fora, só no total da nota); ICMS embutido sobre (N + CBS/IBS);
            comissão = % × (N + ICMS);  preço de venda = N + ICMS + comissão
     k = preço de venda ÷ N  (fatorPreco).  Resultado G = N − C − f·N − v·P
     preço por margem m:   N = C / [1 − f − v·k − m·b]   (b = 1 margem sobre N; b = k margem sobre o preço de venda)
     a partir de preço:    N = P / k        preservar resultado:  N = (C + G) / (1 − f − v·k)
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
    if (!soma && t.plus(p).gte(1)) erros.push('ICMS + PIS/COFINS ≥ 100%: fator k impossível.');
    if (soma && p.gt(0)) erros.push('Perfil incompatível: IBS/CBS somam ao total e há PIS/COFINS vigente — combinação não suportada pelo cálculo.');
    [['CBS', cbs], ['IBS', ibs], ['ICMS', t], ['PIS/COFINS', p]].forEach(([nm, x]) => { if (x.lt(0)) erros.push(nm + ' negativo.'); });
    let k = null;
    if (!erros.length) {
      if (!soma) k = d(1).div(d(1).minus(t).minus(p));                       // hoje: ICMS e PIS/COFINS sobre o preço cheio
      else k = d(1).plus(d(1).plus(naBase ? r : 0).times(t).div(d(1).minus(t)));   // 2027: (preço líquido + ICMS) ÷ preço líquido
    }
    return { ano: Number(ano), cbs, ibs, r, t, p, somaTotal: soma, naBase, k, erros, avisos, obs: linha.obs || '' };
  }

  const centavos = (x) => d(x).toDecimalPlaces(2, D.ROUND_HALF_UP);
  const wDe = (c) => (vazio(c && c.w) ? d(0) : d(c.w));   // comissão (vazia = 0)

  /* ---------- Fator k: preço de venda ÷ preço líquido (N), já com a comissão w ----------
     Hoje:  preço − ICMS − PIS/COFINS − comissão (todos sobre o preço cheio) = N   →  k = 1 / (1 − t − p − w)
     2027:  CBS/IBS = N × alíquota;  ICMS embutido sobre (N + CBS/IBS);  comissão = w × (N + ICMS);
            preço de venda = N + ICMS + comissão  →  k = [1 + (1 + r)·t/(1 − t)] × (1 + w);  CBS/IBS por fora (total da nota). */
  function fatorPreco(a, w) {
    w = d(w || 0);
    if (!a.somaTotal) return d(1).div(d(1).minus(a.t).minus(a.p).minus(w));
    return a.k.times(d(1).plus(w));
  }
  function validarFator(a, w) {
    if (a.erros && a.erros.length) return a.erros.slice();
    if (!a.somaTotal && d(1).minus(a.t).minus(a.p).minus(d(w || 0)).lte(0)) return ['ICMS + PIS/COFINS + comissão ≥ 100%: não há preço possível.'];
    return [];
  }

  /* ---------- Tributos e valores a partir do preço líquido N ---------- */
  function tributos(N, a, w, creditavelCliente) {
    N = d(N); w = d(w || 0);
    let cbs, ibs, icms, pis, com, P, baseIcms;
    if (!a.somaTotal) {
      P = N.times(fatorPreco(a, w)); icms = P.times(a.t); pis = P.times(a.p); com = P.times(w);
      cbs = N.times(a.cbs); ibs = N.times(a.ibs); baseIcms = P;            // hoje CBS/IBS só informativos
    } else {
      cbs = N.times(a.cbs); ibs = N.times(a.ibs);
      const base = N.plus(a.naBase ? cbs.plus(ibs) : 0);
      icms = base.times(a.t).div(d(1).minus(a.t)); baseIcms = base.plus(icms);
      pis = d(0); com = N.plus(icms).times(w); P = N.plus(icms).plus(com);
    }
    const nota = P.plus(a.somaTotal ? cbs.plus(ibs) : 0);
    const tribTotal = icms.plus(pis).plus(a.somaTotal ? cbs.plus(ibs) : 0);
    return { N, cbs, ibs, destaqueInformativo: !a.somaTotal, icms, baseIcms, pisCofins: pis, comissao: com, preco: P, vProd: P, nota, tribTotal,
      cargaPreco: nota.gt(0) ? tribTotal.div(nota) : d(0), custoLojista: (a.somaTotal && !creditavelCliente) ? nota : P };
  }

  // Resultado e margens a partir do preço líquido N e do preço de venda P
  function resultado(N, P, c) {
    const out = { L: d(N), P: d(P), G: null, mL: null, mP: null, pendentes: [] };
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
    // c = {C, f, v, w, m, base:'L'|'P'}   (margem sobre o preço líquido ou sobre o preço de venda)
    const ev = validarFator(a, c.w); if (ev.length) return { erros: ev };
    const falta = [];
    if (vazio(c.C)) falta.push('custo'); if (vazio(c.f)) falta.push('despesa fixa'); if (vazio(c.v)) falta.push('despesa variável'); if (vazio(c.m)) falta.push('margem');
    if (falta.length) return { erros: [], pendentes: falta };
    const k = fatorPreco(a, c.w), b = c.base === 'L' ? d(1) : k;
    const div = d(1).minus(d(c.f)).minus(d(c.v).times(k)).minus(d(c.m).times(b));
    if (div.lte(0)) return { erros: ['Divisor ≤ 0: margem, comissão e despesas altas demais para este cenário.'], divisor: div };
    return finalizar(d(c.C).div(div), c, a, { divisor: div });
  }

  // a partir de N: preço exato, arredondado para centavos; margem recalculada sobre o preço arredondado
  function finalizar(N, c, a, extra) {
    const k = fatorPreco(a, c.w);
    const Pexato = N.times(k), P = centavos(Pexato), Nr = P.div(k);
    const res = resultado(Nr, P, c);
    return Object.assign({ erros: [], Lexato: N, Pexato, P, L: Nr, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes,
      trib: tributos(Nr, a, c.w, c.creditavelCliente) }, extra || {});
  }

  /* ---------- A partir de preço informado (caminho inverso) ---------- */
  function aPartirDoPreco(P, c, a) {
    const ev = validarFator(a, c.w); if (ev.length) return { erros: ev };
    if (vazio(P)) return { erros: [], pendentes: ['preço'] };
    const Pd = d(P); if (Pd.lt(0)) return { erros: ['Preço negativo.'] };
    const N = Pd.div(fatorPreco(a, c.w));
    const res = resultado(N, Pd, c);
    return { erros: [], P: Pd, L: N, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes, trib: tributos(N, a, c.w, c.creditavelCliente) };
  }

  /* ---------- Reprecificação: hoje → 2027 (políticas A, B, C) ---------- */
  // atual = {P, C, f, v, w}  futuro = {C, f, v, w}  base = 'L'|'P'
  function reprecificar(atual, futuro, base, aAtual, aFuturo, opts) {
    opts = opts || {};
    const cA = { C: atual.C, f: atual.f, v: atual.v, w: atual.w, creditavelCliente: opts.creditavelCliente };
    const cF = { C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, creditavelCliente: opts.creditavelCliente };
    const out = { erros: [], atual: null, A: null, B: null, C: null };
    out.atual = aPartirDoPreco(atual.P, cA, aAtual);
    const eF = validarFator(aFuturo, futuro.w); if (eF.length) out.erros.push(...eF.map((e) => 'Cenário futuro: ' + e));
    if (out.atual.erros && out.atual.erros.length) out.erros.push(...out.atual.erros.map((e) => 'Cenário atual: ' + e));
    if (out.erros.length || vazio(atual.P)) return out;
    out.A = aPartirDoPreco(atual.P, cF, aFuturo); out.A.Pexato = d(atual.P);          // A. manter o preço
    const m0 = base === 'L' ? out.atual.mL : out.atual.mP;                          // B. preservar a margem %
    if (m0 == null) out.B = { erros: [], pendentes: out.atual.pendentes.length ? out.atual.pendentes : ['margem atual'] };
    else out.B = precoPorMargem({ C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, m: m0, base, creditavelCliente: opts.creditavelCliente }, aFuturo);
    const G0 = out.atual.G;                                                          // C. preservar o resultado em R$
    const faltaF = []; if (vazio(futuro.C)) faltaF.push('custo futuro'); if (vazio(futuro.f)) faltaF.push('despesa fixa futura'); if (vazio(futuro.v)) faltaF.push('despesa variável futura');
    if (G0 == null || faltaF.length) out.C = { erros: [], pendentes: G0 == null ? (out.atual.pendentes.length ? out.atual.pendentes : ['resultado atual']) : faltaF };
    else {
      const div = d(1).minus(d(futuro.f)).minus(d(futuro.v).times(fatorPreco(aFuturo, futuro.w)));
      if (div.lte(0)) out.C = { erros: ['Divisor ≤ 0: despesas altas demais no cenário futuro.'] };
      else out.C = finalizar(d(futuro.C).plus(G0).div(div), cF, aFuturo, { divisor: div });
    }
    return out;
  }

  /* ---------- Calculadoras "linha a linha" (as linhas somam exatamente em centavos) ---------- */
  function colunaDePreco(Nexato, a, c, custo) {
    const k = fatorPreco(a, c), P = centavos(d(Nexato).times(k)), tr = tributos(P.div(k), a, c);
    const out = { P, somaTotal: a.somaTotal };
    if (!a.somaTotal) {
      out.icms = centavos(tr.icms); out.pis = centavos(tr.pisCofins); out.com = centavos(tr.comissao);
      out.cbs = d(0); out.ibs = d(0); out.liquido = P.minus(out.icms).minus(out.pis).minus(out.com); out.nota = P;
    } else {
      out.cbs = centavos(tr.cbs); out.ibs = centavos(tr.ibs); out.icms = centavos(tr.icms); out.com = centavos(tr.comissao); out.pis = d(0);
      out.liquido = P.minus(out.icms).minus(out.com); out.nota = P.plus(out.cbs).plus(out.ibs);
      out.baseIcms = out.liquido.plus(out.cbs).plus(out.ibs);           // preço líquido + CBS/IBS (sem o ICMS)
    }
    if (custo != null) { out.custo = d(custo); out.lucro = out.liquido.minus(d(custo)); out.margem = P.gt(0) ? out.lucro.div(P) : null; }
    return out;
  }
  // Cálculo 1 — a partir do preço de venda de hoje: mantém o preço líquido da empresa.
  function calcularDoPreco(P0, c, aHoje, a27) {
    const erros = [].concat(validarFator(aHoje, c).map((e) => 'Hoje: ' + e), validarFator(a27, c).map((e) => '2027: ' + e));
    if (vazio(P0) || Number(P0) <= 0) erros.push('Informe o preço de venda de hoje.');
    if (vazio(c) || Number(c) < 0) erros.push('Informe a comissão (0 é aceito).');
    if (erros.length) return { erros: [...new Set(erros)] };
    const hoje = colunaDePreco(d(P0).div(fatorPreco(aHoje, c)), aHoje, c);
    let novo = colunaDePreco(hoje.liquido, a27, c);
    // centavos: o menor preço em que a empresa recebe pelo menos o mesmo líquido de hoje
    const k27 = fatorPreco(a27, c);
    for (let delta = -2; delta <= 3; delta++) {
      const cand = colunaDePreco(novo.P.plus(d(delta).div(100)).div(k27), a27, c);
      if (cand.liquido.gte(hoje.liquido)) { if (cand.P.lt(novo.P) || novo.liquido.lt(hoje.liquido)) novo = cand; break; }
    }
    return { erros: [], hoje, novo, varR: novo.P.minus(hoje.P), varP: novo.P.div(hoje.P).minus(1) };
  }
  // Cálculo 2 — a partir do custo da matéria-prima: margem sobre o preço de venda e comissão.
  function calcularDoCusto(C, m, c, aHoje, a27) {
    const erros = [];
    if (vazio(C) || Number(C) <= 0) erros.push('Informe o custo da matéria-prima.');
    if (vazio(m) || vazio(c)) erros.push('Informe a margem e a comissão (0 é aceito).');
    if (erros.length) return { erros };
    const col = (a, rot) => {
      const ev = validarFator(a, c); if (ev.length) return { erros: ev.map((e) => rot + ': ' + e) };
      const div = d(1).minus(d(m).times(fatorPreco(a, c)));
      if (div.lte(0)) return { erros: [rot + ': margem alta demais (não há preço possível).'] };
      return Object.assign({ erros: [] }, colunaDePreco(d(C).div(div), a, c, C));
    };
    const hoje = col(aHoje, 'Hoje'), novo = col(a27, '2027');
    const out = { erros: [].concat(hoje.erros, novo.erros), hoje, novo };
    if (!out.erros.length) { out.varR = novo.P.minus(hoje.P); out.varP = novo.P.div(hoje.P).minus(1); }
    return out;
  }

  // Conversões para a tela (Decimal → número; tudo continua exato até aqui)
  function num(x) { return x == null ? null : (x instanceof D || (x && typeof x.toNumber === 'function') ? x.toNumber() : Number(x)); }

  return { Decimal: D, d, num, vazio, centavos, fatorPreco, perfilPadrao, normalizarPerfil, calcularDoPreco, calcularDoCusto, aliquotasAno, tributos, resultado, precoPorMargem, aPartirDoPreco, reprecificar };
});
