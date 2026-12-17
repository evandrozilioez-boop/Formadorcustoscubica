/* ============================================================
   PRECIFICAÇÃO REFORMA — MOTOR DE CÁLCULO (hoje × 2027 com IBS/CBS)
   Puro: sem tela e sem dados. Percentuais SEMPRE em fração (0,17 = 17%).
   Aritmética decimal (decimal.js).
     t = ICMS nominal × (1 − redução da base)
     p = PIS/COFINS aplicável (só onde vigente)          r = IBS efetivo + CBS efetiva
     k = P / L:
       IBS/CBS não somam ao total (hoje) ..... k = 1 / (1 − t − p)   (ICMS e PIS/COFINS sobre o preço cheio)
       somam e entram na base do ICMS ........ k = (1 + r) / (1 − t)
       somam e ficam fora da base do ICMS .... k = 1 / (1 − t) + r
     L = receita líquida, P = preço ao cliente, C = custo líquido,
     f = despesa fixa sobre L, v = despesa variável sobre P,
     w = comissão sobre o VALOR DO PRODUTO (vProd = receita líquida + ICMS, sem CBS/IBS); q = vProd / L
     P = L × k     resultado G = L − C − f·L − v·P − w·q·L
     preço por margem m:   L = C / [1 − f − v·k − w·q − m·b]   (b = 1 margem sobre L; b = k margem sobre P)
     a partir de preço:    L = P / k
     preservar resultado:  L = (C + G) / (1 − f − v·k − w·q)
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
      if (!soma) k = d(1).div(d(1).minus(t).minus(p));   // hoje: ICMS e PIS/COFINS calculados sobre o preço cheio
      else if (naBase) k = d(1).plus(r).div(d(1).minus(t));
      else k = d(1).div(d(1).minus(t)).plus(r);
    }
    if (!soma && r.gt(0)) avisos.push('IBS/CBS destacados apenas de forma informativa (não somam ao total da nota).');
    return { ano: Number(ano), cbs, ibs, r, t, p, somaTotal: soma, naBase, k, erros, avisos, obs: linha.obs || '' };
  }

  /* ---------- Tributos e valores da nota ---------- */
  function tributos(L, a, creditavelCliente) {
    L = d(L);
    const cbs = L.times(a.cbs), ibs = L.times(a.ibs);
    let vProd;
    if (!a.somaTotal) vProd = L.div(d(1).minus(a.t).minus(a.p));
    else if (a.naBase) vProd = L.plus(cbs).plus(ibs).div(d(1).minus(a.t)).minus(cbs.plus(ibs));
    else vProd = L.div(d(1).minus(a.t));
    const baseIcms = a.naBase ? vProd.plus(cbs).plus(ibs) : vProd;
    const icms = baseIcms.times(a.t);
    const preco = vProd.plus(a.somaTotal ? cbs.plus(ibs) : 0);
    const pisCofins = vProd.times(a.p);                       // PIS/COFINS sobre o preço cheio do produto
    const tribTotal = icms.plus(pisCofins).plus(a.somaTotal ? cbs.plus(ibs) : 0);
    // visão do lojista: só desconta IBS/CBS se somaram ao total E se marcados como creditáveis para o cliente
    const custoLojista = (a.somaTotal && creditavelCliente) ? preco.minus(cbs.plus(ibs)) : preco;
    return { cbs, ibs, destaqueInformativo: !a.somaTotal, vProd, baseIcms, icms, pisCofins, preco, tribTotal,
      cargaPreco: preco.gt(0) ? tribTotal.div(preco) : d(0), cargaL: L.gt(0) ? tribTotal.div(L) : d(0), custoLojista };
  }

  const centavos = (x) => d(x).toDecimalPlaces(2, D.ROUND_HALF_UP);
  // q = valor do produto ÷ receita líquida (hoje q = k, pois o valor do produto é o próprio preço)
  function fatorProduto(a) { return tributos(1, a).vProd; }
  const wDe = (c) => (vazio(c.w) ? d(0) : d(c.w));   // comissão sobre o valor do produto (vazia = 0)

  // Resultado e margens a partir de L e P (P pode ser o preço arredondado)
  function resultado(L, P, c, q) {
    const out = { L: d(L), P: d(P), G: null, mL: null, mP: null, pendentes: [] };
    if (vazio(c.C)) out.pendentes.push('custo');
    if (vazio(c.f)) out.pendentes.push('despesa fixa');
    if (vazio(c.v)) out.pendentes.push('despesa variável');
    if (out.pendentes.length) return out;
    out.comissao = wDe(c).times(q || 0).times(out.L);
    out.G = out.L.minus(d(c.C)).minus(d(c.f).times(out.L)).minus(d(c.v).times(out.P)).minus(out.comissao);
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
    const div = d(1).minus(d(c.f)).minus(d(c.v).times(a.k)).minus(wDe(c).times(fatorProduto(a))).minus(d(c.m).times(b));
    if (div.lte(0)) return { erros: ['Divisor ≤ 0: margem, comissão e despesas altas demais para este cenário.'], divisor: div };
    const L = d(c.C).div(div);
    return finalizar(L, c, a, { divisor: div });
  }

  // a partir de L: calcula P exato, arredonda para centavos e recalcula a margem sobre o preço arredondado
  function finalizar(L, c, a, extra) {
    const Pexato = L.times(a.k);
    const P = centavos(Pexato);
    const Lr = P.div(a.k);
    const res = resultado(Lr, P, c, fatorProduto(a));
    return Object.assign({ erros: [], Lexato: L, Pexato, P, L: Lr, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes,
      trib: tributos(Lr, a, c.creditavelCliente) }, extra || {});
  }

  /* ---------- A partir de preço informado (caminho inverso) ---------- */
  function aPartirDoPreco(P, c, a) {
    if (a.erros && a.erros.length) return { erros: a.erros.slice() };
    if (vazio(P)) return { erros: [], pendentes: ['preço'] };
    const Pd = d(P); if (Pd.lt(0)) return { erros: ['Preço negativo.'] };
    const L = Pd.div(a.k);
    const res = resultado(L, Pd, c, fatorProduto(a));
    return { erros: [], P: Pd, L, G: res.G, mL: res.mL, mP: res.mP, pendentes: res.pendentes, trib: tributos(L, a, c.creditavelCliente) };
  }

  /* ---------- Reprecificação: atual → futuro (políticas A, B, C) ---------- */
  // atual = {P, C, f, v, w}  futuro = {C, f, v, w}  base = 'L'|'P'
  function reprecificar(atual, futuro, base, aAtual, aFuturo, opts) {
    opts = opts || {};
    const cA = { C: atual.C, f: atual.f, v: atual.v, w: atual.w, creditavelCliente: opts.creditavelCliente };
    const cF = { C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, creditavelCliente: opts.creditavelCliente };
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
    else out.B = precoPorMargem({ C: futuro.C, f: futuro.f, v: futuro.v, w: futuro.w, m: m0, base, creditavelCliente: opts.creditavelCliente }, aFuturo);
    // C. preservar o resultado unitário atual em R$ (custo e despesas do futuro)
    const G0 = out.atual.G;
    const faltaF = []; if (vazio(futuro.C)) faltaF.push('custo futuro'); if (vazio(futuro.f)) faltaF.push('despesa fixa futura'); if (vazio(futuro.v)) faltaF.push('despesa variável futura');
    if (G0 == null || faltaF.length) out.C = { erros: [], pendentes: G0 == null ? (out.atual.pendentes.length ? out.atual.pendentes : ['resultado atual']) : faltaF };
    else {
      const div = d(1).minus(d(futuro.f)).minus(d(futuro.v).times(aFuturo.k)).minus(wDe(futuro).times(fatorProduto(aFuturo)));
      if (div.lte(0)) out.C = { erros: ['Divisor ≤ 0: comissão e despesas altas demais no cenário futuro.'] };
      else out.C = finalizar(d(futuro.C).plus(G0).div(div), cF, aFuturo, { divisor: div });
    }
    return out;
  }

  /* ---------- Calculadoras "linha a linha" (as linhas somam exatamente o preço em centavos) ---------- */
  // Uma coluna de preço montada a partir da receita líquida L (exata) no cenário a, com comissão c sobre o valor do produto.
  function colunaDePreco(Lexato, a, c, custo) {
    const P = centavos(d(Lexato).times(a.k));
    const tr = tributos(P.div(a.k), a);
    const cbs = a.somaTotal ? centavos(tr.cbs) : d(0), ibs = a.somaTotal ? centavos(tr.ibs) : d(0);
    const vProd = P.minus(cbs).minus(ibs);
    const icms = centavos(tr.icms), pis = centavos(tr.pisCofins);
    const L = vProd.minus(icms).minus(pis);                 // receita líquida (sem impostos)
    const com = centavos(vProd.times(d(c)));             // comissão sobre o valor do produto (receita + ICMS)
    const out = { P, cbs, ibs, vProd, icms, pis, L, com, somaTotal: a.somaTotal, liquido: L.minus(com) };
    if (custo != null) { out.custo = d(custo); out.lucro = L.minus(com).minus(d(custo)); out.margem = P.gt(0) ? out.lucro.div(P) : null; }
    return out;
  }
  // Cálculo 1 — a partir do preço de venda de hoje: mantém o líquido da empresa (após impostos e comissão),
  // com o ICMS embutido no preço novo e CBS/IBS por fora.
  function calcularDoPreco(P0, c, aHoje, a27) {
    const erros = [].concat((aHoje.erros || []).map((e) => 'Hoje: ' + e), (a27.erros || []).map((e) => '2027: ' + e));
    if (vazio(P0) || Number(P0) <= 0) erros.push('Informe o preço de venda de hoje.');
    if (vazio(c) || Number(c) < 0) erros.push('Informe a comissão (0 é aceito).');
    if (erros.length) return { erros };
    const hoje = colunaDePreco(d(P0).div(aHoje.k), aHoje, c);   // P0 já é um preço em centavos: reconstrói as linhas de hoje
    const div = d(1).minus(d(c).times(fatorProduto(a27)));
    if (div.lte(0)) return { erros: ['Comissão alta demais: não há preço que cubra a comissão em 2027.'] };
    let novo = colunaDePreco(hoje.liquido.div(div), a27, c);
    // centavos: escolhe o menor preço em que a empresa recebe pelo menos o mesmo líquido de hoje
    for (let delta = -2; delta <= 3; delta++) {
      const cand = colunaDePreco(novo.P.plus(d(delta).div(100)).div(a27.k), a27, c);
      if (cand.liquido.gte(hoje.liquido)) { if (cand.P.lt(novo.P) || novo.liquido.lt(hoje.liquido)) novo = cand; break; }
    }
    return { erros: [], hoje, novo, varR: novo.P.minus(hoje.P), varP: novo.P.div(hoje.P).minus(1) };
  }
  // Cálculo 2 — a partir do custo da matéria-prima: preço de venda para a margem (sobre o preço) e a comissão (sobre o valor do produto).
  function calcularDoCusto(C, m, c, aHoje, a27) {
    const erros = [];
    if (vazio(C) || Number(C) <= 0) erros.push('Informe o custo da matéria-prima.');
    if (vazio(m) || vazio(c)) erros.push('Informe a margem e a comissão (0 é aceito).');
    if (erros.length) return { erros };
    const col = (a, rot) => {
      if (a.erros && a.erros.length) return { erros: a.erros.map((e) => rot + ': ' + e) };
      const div = d(1).minus(d(c).times(fatorProduto(a))).minus(d(m).times(a.k));
      if (div.lte(0)) return { erros: [rot + ': margem + comissão altas demais (não há preço possível).'] };
      return Object.assign({ erros: [] }, colunaDePreco(d(C).div(div), a, c, C));
    };
    const hoje = col(aHoje, 'Hoje'), novo = col(a27, '2027');
    const out = { erros: [].concat(hoje.erros, novo.erros), hoje, novo };
    if (!out.erros.length) { out.varR = novo.P.minus(hoje.P); out.varP = novo.P.div(hoje.P).minus(1); }
    return out;
  }

  // Conversões para a tela (Decimal → número; tudo continua exato até aqui)
  function num(x) { return x == null ? null : (x instanceof D || (x && typeof x.toNumber === 'function') ? x.toNumber() : Number(x)); }

  return { Decimal: D, d, num, vazio, centavos, fatorProduto, perfilPadrao, normalizarPerfil, calcularDoPreco, calcularDoCusto, aliquotasAno, tributos, resultado, precoPorMargem, aPartirDoPreco, reprecificar };
});
