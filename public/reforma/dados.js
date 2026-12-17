/* ============================================================
   PRECIFICAÇÃO REFORMA — DADOS (catálogo, herança de valores, linhas, importação/exportação)
   Sem tela. Usa o motor (ReformaMotor). Percentuais em fração.
   Modelo (SKU-base) = { id, skuBase, modelo, tamanhos:[..até 4], cores:[{codigo,nome}..até 4],
     padrao:{campos}, porTamanho:{tz:{}}, porCor:{cod:{}}, porComb:{chave:{}}, skuReal:{chave:sku} }
   Precedência de um valor: combinação > tamanho > cor > modelo (padrão). Zero é um valor válido.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./motor.js'));
  else root.ReformaDados = factory(root.ReformaMotor);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  const MAX_TAM = 4, MAX_COR = 4;
  const vazio = M.vazio;
  const SEP = '|';
  const chave = (skuBase, tamanho, corCod) => [String(skuBase), String(tamanho), String(corCod)].join(SEP);

  // Campos que podem ser definidos no modelo, no tamanho, na cor ou na combinação
  const CAMPOS = {
    custoAtual: { rotulo: 'Custo líquido atual', tipo: 'moeda' },
    custoFuturo: { rotulo: 'Custo líquido futuro', tipo: 'moeda', vazioUsa: 'custoAtual' },
    compraAtual: { rotulo: 'Custo pela compra (atual)', tipo: 'compra' },
    compraFuturo: { rotulo: 'Custo pela compra (futuro)', tipo: 'compra', vazioUsa: 'compraAtual' },
    precoAtual: { rotulo: 'Preço atual', tipo: 'moeda' },
    margem: { rotulo: 'Margem desejada', tipo: 'pct' },
    despFixa: { rotulo: 'Desp. fixa (% receita líquida)', tipo: 'pct' },
    despVar: { rotulo: 'Desp. variável (% preço)', tipo: 'pct' },
    comissao: { rotulo: 'Comissão (% do valor do produto)', tipo: 'pct' },
    despFixaF: { rotulo: 'Desp. fixa futura', tipo: 'pct', vazioUsa: 'despFixa' },
    despVarF: { rotulo: 'Desp. variável futura', tipo: 'pct', vazioUsa: 'despVar' },
    precoComIpi: { rotulo: 'Preço atual inclui IPI', tipo: 'bool' },
    ipi: { rotulo: 'Alíquota de IPI', tipo: 'pct' },
    perfilId: { rotulo: 'Perfil fiscal', tipo: 'texto' },
    politica: { rotulo: 'Política', tipo: 'texto' },
    ativo: { rotulo: 'Ativa', tipo: 'bool' },
  };
  const COMPRA = [['valor', 'Valor da compra (nota do fornecedor)', 1], ['credIcms', '(−) ICMS creditável', -1], ['credIbsCbs', '(−) IBS + CBS creditáveis', -1],
    ['credPis', '(−) PIS/COFINS creditáveis', -1], ['frete', '(+) Frete/seguro sem crédito', 1], ['outros', '(+) Outros custos diretos', 1]];

  function novoModelo(o) {
    o = o || {};
    return { id: o.id || ('rm' + Math.random().toString(36).slice(2, 10)), skuBase: String(o.skuBase || '').trim(), modelo: String(o.modelo || '').trim(),
      custoModo: o.custoModo || 'liquido', baseMargem: o.baseMargem || null,
      tamanhos: (o.tamanhos || []).map(String).slice(0, MAX_TAM), cores: (o.cores || []).slice(0, MAX_COR).map((c) => typeof c === 'object' ? { codigo: String(c.codigo), nome: String(c.nome || '') } : { codigo: String(c), nome: '' }),
      padrao: o.padrao || {}, porTamanho: o.porTamanho || {}, porCor: o.porCor || {}, porComb: o.porComb || {}, skuReal: o.skuReal || {} };
  }

  function variantes(m) {
    const out = []; const so = m.somente ? new Set(m.somente) : null;
    m.tamanhos.forEach((tz) => m.cores.forEach((c) => {
      const k = chave(m.skuBase, tz, c.codigo);
      if (so && !so.has(k)) return;
      out.push({ key: k, skuBase: m.skuBase, tamanho: tz, cor: c, skuReal: m.skuReal[k] || '', ativo: ativa(m, tz, c.codigo) });
    }));
    return out;
  }

  // valor do campo com a origem (de onde veio)
  function resolverBruto(m, tz, cor, campo) {
    const k = chave(m.skuBase, tz, cor);
    const niveis = [['combinação', m.porComb[k]], ['tamanho', m.porTamanho[tz]], ['cor', m.porCor[cor]], [m.rotuloExterno || 'externo', m.externo && m.externo[k]], [m.rotuloPadrao || 'modelo', m.padrao]];
    for (const [origem, obj] of niveis) if (obj && Object.prototype.hasOwnProperty.call(obj, campo) && obj[campo] !== undefined) return { valor: obj[campo], origem };
    return { valor: null, origem: null };
  }
  function resolver(m, tz, cor, campo) {
    const r = resolverBruto(m, tz, cor, campo);
    const def = CAMPOS[campo];
    if ((r.valor === null || r.valor === undefined || r.valor === '') && def && def.vazioUsa) {
      const b = resolver(m, tz, cor, def.vazioUsa);
      return { valor: b.valor, origem: b.origem ? 'copiado do atual' : null, copiado: true };
    }
    return r;
  }
  function ativa(m, tz, cor) {
    const k = chave(m.skuBase, tz, cor);
    if (m.porComb[k] && typeof m.porComb[k].ativo === 'boolean') return m.porComb[k].ativo;
    if (m.porTamanho[tz] && m.porTamanho[tz].ativo === false) return false;
    if (m.porCor[cor] && m.porCor[cor].ativo === false) return false;
    return m.padrao.ativo !== false;
  }

  // escopo: {tipo:'todas'} | {tipo:'tamanho', tamanho} | {tipo:'cor', cor} | {tipo:'comb', tamanho, cor}
  // valor undefined → remove (volta a herdar)
  function definir(m, escopo, campo, valor) {
    let alvo;
    if (escopo.tipo === 'todas') alvo = m.padrao;
    else if (escopo.tipo === 'tamanho') alvo = m.porTamanho[escopo.tamanho] || (m.porTamanho[escopo.tamanho] = {});
    else if (escopo.tipo === 'cor') alvo = m.porCor[escopo.cor] || (m.porCor[escopo.cor] = {});
    else { const k = chave(m.skuBase, escopo.tamanho, escopo.cor); alvo = m.porComb[k] || (m.porComb[k] = {}); }
    if (valor === undefined) delete alvo[campo]; else alvo[campo] = valor;
  }
  function limparSobrescritas(m, campo) { [m.porTamanho, m.porCor, m.porComb].forEach((grupo) => Object.values(grupo).forEach((o) => { delete o[campo]; })); }

  // Custo líquido efetivo: valor já apurado (modo "líquido") ou compra − créditos + custos diretos (modo "compra")
  function custo(m, tz, cor, quando) {
    const modo = m.custoModo === 'compra' ? 'compra' : 'liquido';
    if (modo === 'liquido') {
      const r = resolver(m, tz, cor, quando === 'futuro' ? 'custoFuturo' : 'custoAtual');
      return { valor: vazio(r.valor) ? null : Number(r.valor), modo, origem: r.origem, copiado: !!r.copiado };
    }
    const r = resolver(m, tz, cor, quando === 'futuro' ? 'compraFuturo' : 'compraAtual');
    const c = r.valor;
    if (!c || vazio(c.valor)) return { valor: null, modo, origem: r.origem, copiado: !!r.copiado, componentes: c || null };
    let tot = M.d(0); COMPRA.forEach(([k, , s]) => { if (!vazio(c[k])) tot = s > 0 ? tot.plus(M.d(c[k])) : tot.minus(M.d(c[k])); });
    return { valor: M.num(tot), modo, origem: r.origem, copiado: !!r.copiado, componentes: c };
  }

  const ROT_POL = { A: 'Manter preço', B: 'Preservar margem %', C: 'Preservar resultado R$' };
  const STATUS = { ok: 'OK', abaixo: 'Abaixo da meta', pendente: 'Pendente', erro: 'Erro', inativa: 'Inativa' };

  /* ---------- Cálculo de uma variante ----------
     ctx = { perfis:{id:perfil}, perfilPadraoId, anoAtual, anoFuturo, politicaPadrao, baseMargemPadrao, creditavelCliente } */
  function calcular(m, v, ctx) {
    const R = (campo) => resolver(m, v.tamanho, v.cor.codigo, campo);
    const perfilId = R('perfilId').valor || ctx.perfilPadraoId;
    const perfil = ctx.perfis[perfilId];
    const base = m.baseMargem || ctx.baseMargemPadrao || 'P';
    const politica = R('politica').valor || ctx.politicaPadrao || 'B';
    const linha = { key: v.key, skuBase: m.skuExibir || m.skuBase, skuReal: v.skuReal, modelo: m.modelo, modeloId: m.id, produtoId: m.produtoId || null, variacaoId: m.varIds ? m.varIds[v.key] : null, tamanho: v.tamanho, cor: v.cor, ativo: v.ativo,
      perfilId, perfilNome: perfil ? perfil.nome : '—', perfilVersao: perfil ? (perfil.versao || 1) : null, base, politica, erros: [], avisos: [], pendencias: [] };
    const cA = custo(m, v.tamanho, v.cor.codigo, 'atual'), cF = custo(m, v.tamanho, v.cor.codigo, 'futuro');
    const num = (x) => (vazio(x) ? null : Number(x));
    linha.custoAtual = cA.valor; linha.custoFuturo = cF.valor; linha.custoInfo = { atual: cA, futuro: cF };
    linha.meta = num(R('margem').valor);
    const f0 = num(R('despFixa').valor), v0 = num(R('despVar').valor), fF = num(R('despFixaF').valor), vF = num(R('despVarF').valor);
    const w = num(R('comissao').valor);   // comissão sobre o valor do produto (vazia = 0)
    linha.desp = { f0, v0, fF, vF, w };
    let P0 = num(R('precoAtual').valor);
    linha.precoInformado = P0;
    linha.precoAtual = P0;
    const fim = (st) => { linha.status = st; linha.mensagens = linha.erros.concat(linha.avisos); return linha; };
    if (!v.ativo) return fim('inativa');
    if (!perfil) { linha.erros.push('Perfil fiscal não encontrado.'); return fim('erro'); }
    const aA = M.aliquotasAno(perfil, ctx.anoAtual), aF = M.aliquotasAno(perfil, ctx.anoFuturo);
    // IPI fica fora do cálculo: se o preço atual digitado inclui IPI, o IPI é retirado (IPI = alíquota × vProd)
    if (P0 !== null && R('precoComIpi').valor === true) {
      const ipi = num(R('ipi').valor);
      if (ipi === null) { linha.pendencias.push('alíquota de IPI'); linha.avisos.push('O preço atual inclui IPI: informe a alíquota de IPI para retirá-lo do cálculo.'); P0 = null; }
      else if (aA.k) { const t1 = M.tributos(1, aA); const rho = t1.vProd.div(t1.preco); const semIpi = M.d(P0).div(M.d(1).plus(M.d(ipi).times(rho)));
        linha.ipiRetirado = M.num(M.d(P0).minus(semIpi)); P0 = M.num(semIpi); }
      linha.precoAtual = P0;
    }
    linha.aliqAtual = aA; linha.aliqFuturo = aF;
    if (cA.modo === 'compra' && cA.componentes && !vazio(cA.componentes.frete) && Number(cA.componentes.frete) > 0 && ((f0 || 0) > 0 || (v0 || 0) > 0))
      linha.avisos.push('Atenção: frete no custo e despesas cadastradas — confira se o frete não entrou duas vezes.');
    const op = { creditavelCliente: !!ctx.creditavelCliente };
    if (P0 === null && !linha.pendencias.length) {
      // produto novo: custo + despesas + margem desejada → preço (cenário futuro); cenário atual para comparação
      linha.tipo = 'novo';
      linha.novoAtual = M.precoPorMargem({ C: cA.valor, f: f0, v: v0, w, m: linha.meta, base, creditavelCliente: op.creditavelCliente }, aA);
      linha.escolhido = M.precoPorMargem({ C: cF.valor, f: fF, v: vF, w, m: linha.meta, base, creditavelCliente: op.creditavelCliente }, aF);
    } else {
      linha.tipo = 'em_linha';
      linha.rep = M.reprecificar({ P: P0, C: cA.valor, f: f0, v: v0, w }, { C: cF.valor, f: fF, v: vF, w }, base, aA, aF, op);
      linha.atual = linha.rep.atual;
      linha.escolhido = linha.rep[politica] || null;
      (linha.rep.erros || []).forEach((e) => linha.erros.push(e));
      if (linha.atual && linha.atual.pendentes) linha.atual.pendentes.forEach((p) => { if (!linha.pendencias.includes(p)) linha.pendencias.push(p); });
      linha.margemAtual = linha.atual ? M.num(base === 'L' ? linha.atual.mL : linha.atual.mP) : null;
      linha.Latual = linha.atual && linha.atual.L ? M.num(linha.atual.L) : null;
    }
    const e = linha.escolhido;
    if (e) {
      (e.erros || []).forEach((x) => { if (!linha.erros.some((y) => y.endsWith(x))) linha.erros.push(x); });
      (e.pendentes || []).forEach((p) => { if (!linha.pendencias.includes(p)) linha.pendencias.push(p); });
      if (e.P) {
        linha.sugerido = M.num(e.P);
        linha.margemFutura = M.num(base === 'L' ? e.mL : e.mP);
        linha.resultadoFuturo = e.G == null ? null : M.num(e.G);
        if (P0 !== null) { linha.varR = M.num(M.d(linha.sugerido).minus(P0)); linha.varP = P0 > 0 ? M.num(M.d(linha.sugerido).div(P0).minus(1)) : null; }
      }
    }
    if ((aA.erros || []).length && linha.tipo === 'novo') aA.erros.forEach((x) => linha.avisos.push('Cenário atual: ' + x));
    if (linha.erros.length) return fim('erro');
    if (linha.pendencias.length) return fim('pendente');
    return fim(linha.meta != null && linha.margemFutura != null && linha.margemFutura < linha.meta - 1e-9 ? 'abaixo' : 'ok');
  }

  function calcularTudo(modelos, ctx) { const out = []; modelos.forEach((m) => variantes(m).forEach((v) => out.push(calcular(m, v, ctx)))); return out; }

  /* ---------- Itens da Precificação (produtos e variações) → modelos da Reforma ----------
     produtos: DB.produtos. op = { precoDe(v) → preço atual (R$), despVar (fração, sobre o preço), comissao (fração, sobre o valor do produto), margemPadrao (fração), ajustes: [{id, porComb}] }
     Custo e preço vêm da Precificação; a Reforma pode sobrescrever por variação (ajustes). */
  function modelosDeProdutos(produtos, op) {
    const tec = (v) => (v.tecido && v.tecido !== '—') ? String(v.tecido) : '—';
    return (produtos || []).map((p) => {
      const aj = (op.ajustes || []).find((a) => a.id === p.id);
      const tams = [...new Set(p.variacoes.map((v) => String(v.tamanho)))], tecs = [...new Set(p.variacoes.map(tec))];
      const m = novoModelo({ id: 'p:' + p.id, skuBase: p.id, modelo: p.modelo, tamanhos: tams, cores: tecs.map((t) => ({ codigo: t, nome: t === '—' ? '' : 'Classe ' + t })) });
      m.tamanhos = tams; m.cores = tecs.map((t) => ({ codigo: t, nome: t === '—' ? '' : 'Classe ' + t }));   // sem o limite 4×4 do catálogo próprio
      m.skuExibir = p.codigo; m.produtoId = p.id; m.familia = p.familia; m.baseMargem = 'P';
      m.rotuloExterno = 'Precificação'; m.rotuloPadrao = 'markup ativo';
      m.padrao = { despFixa: 0, despVar: op.despVar, comissao: op.comissao == null ? 0 : op.comissao, margem: op.margemPadrao };
      m.porComb = aj ? aj.porComb : {};
      m.externo = {}; m.somente = []; m.varIds = {};
      p.variacoes.forEach((v) => {
        const k = chave(p.id, v.tamanho, tec(v)); m.somente.push(k); m.varIds[k] = v.id;
        const e = {}; const c = Number(v.custoTotal); if (isFinite(c) && c > 0) e.custoAtual = c;
        const pr = op.precoDe ? Number(op.precoDe(v)) : 0; if (isFinite(pr) && pr > 0) e.precoAtual = M.num(M.centavos(pr));
        if (v.margemVar !== '' && v.margemVar != null && isFinite(Number(v.margemVar))) e.margem = M.num(M.d(v.margemVar).div(100));
        m.externo[k] = e;
      });
      return m;
    });
  }

  /* ---------- Números em formato brasileiro ---------- */
  function numBR(s) {
    if (s === null || s === undefined) return null;
    if (typeof s === 'number') return isFinite(s) ? s : null;
    let t = String(s).trim().replace(/^R\$\s*/i, '').replace(/%$/, '').replace(/\s/g, '');
    if (t === '' || t === '-') return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const n = Number(t); return isFinite(n) ? n : NaN;
  }
  const simNao = (s) => { const t = String(s == null ? '' : s).trim().toLowerCase(); if (!t) return null; if (['s', 'sim', 'x', '1', 'true', 'ativo', 'ativa'].includes(t)) return true; if (['n', 'não', 'nao', '0', 'false', 'inativo', 'inativa'].includes(t)) return false; return undefined; };

  /* ---------- Importação (XLSX/CSV → linhas validadas → aplicar) ---------- */
  const COLUNAS = [
    ['skuBase', 'SKU base', 'texto'], ['modelo', 'Modelo', 'texto'], ['tamanho', 'Tamanho', 'texto'], ['corCodigo', 'Cor (código)', 'texto'], ['corNome', 'Cor (nome)', 'texto'],
    ['skuReal', 'SKU real da variante', 'texto'], ['ativo', 'Ativa (S/N)', 'bool'], ['custoAtual', 'Custo líquido atual (R$)', 'moeda'], ['custoFuturo', 'Custo líquido futuro (R$)', 'moeda'],
    ['precoAtual', 'Preço atual (R$)', 'moeda'], ['margem', 'Margem desejada (%)', 'pct'], ['despFixa', 'Desp. fixa (% receita líquida)', 'pct'], ['despVar', 'Desp. variável (% preço)', 'pct'],
    ['precoComIpi', 'Preço atual inclui IPI (S/N)', 'bool'], ['ipi', 'IPI (%)', 'pct'] ];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  function modeloImportacao() { return [COLUNAS.map((c) => c[1]), ['00123', 'Sofá Verona', '1,80', '010', 'Cinza', '00123-180-010', 'S', '850,00', '', '1.990,00', '30', '5', '3', 'N', '']]; }

  // csv: texto com ; ou , (respeita aspas). Tudo como texto (preserva zeros à esquerda).
  function lerCSV(texto) {
    const t = String(texto || '').replace(/^﻿/, '');
    const primeira = t.split(/\r?\n/)[0] || ''; const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
    const linhas = []; let campo = '', linha = [], aspas = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (aspas) { if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += ch; continue; }
      if (ch === '"') aspas = true;
      else if (ch === sep) { linha.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
      else campo += ch;
    }
    if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas.filter((l) => l.some((c) => String(c).trim() !== ''));
  }

  // aoa = [[cabeçalho...], [valores...]...] (texto). Devolve prévia validada por linha.
  function validarImportacao(aoa, modelos) {
    const cab = (aoa[0] || []).map(norm); const idx = {};
    COLUNAS.forEach(([k, rot]) => { const i = cab.indexOf(norm(rot)); if (i >= 0) idx[k] = i; });
    const faltando = ['skuBase', 'tamanho', 'corCodigo'].filter((k) => idx[k] === undefined);
    if (faltando.length) return { erroGeral: 'Colunas obrigatórias ausentes: ' + faltando.map((k) => COLUNAS.find((c) => c[0] === k)[1]).join(', '), linhas: [] };
    const existentes = new Set(); (modelos || []).forEach((m) => variantes(m).forEach((v) => existentes.add(v.key)));
    const vistos = new Map(); const linhas = [];
    for (let r = 1; r < aoa.length; r++) {
      const row = aoa[r] || []; const txt = (k) => idx[k] === undefined ? '' : String(row[idx[k]] == null ? '' : row[idx[k]]).trim();
      if (COLUNAS.every(([k]) => txt(k) === '')) continue;
      const L = { n: r + 1, dados: {}, erros: [], avisos: [] };
      COLUNAS.forEach(([k, rot, tipo]) => {
        if (idx[k] === undefined) return; const s = txt(k);
        if (tipo === 'texto') { L.dados[k] = s; return; }
        if (s === '') return;   // vazio = não informado (diferente de zero)
        if (tipo === 'bool') { const b = simNao(s); if (b === undefined) L.erros.push(rot + ': use S ou N'); else if (b !== null) L.dados[k] = b; return; }
        const n = numBR(s); if (n === null) return; if (isNaN(n)) { L.erros.push(rot + ': número inválido "' + s + '"'); return; }
        if (n < 0) L.erros.push(rot + ': valor negativo');
        L.dados[k] = tipo === 'pct' ? M.num(M.d(n).div(100)) : n;
      });
      if (!L.dados.skuBase) L.erros.push('SKU base vazio'); if (!L.dados.tamanho) L.erros.push('Tamanho vazio'); if (!L.dados.corCodigo) L.erros.push('Código da cor vazio');
      L.key = chave(L.dados.skuBase, L.dados.tamanho, L.dados.corCodigo);
      if (vistos.has(L.key)) { L.duplicada = true; L.erros.push('Duplicada (mesma combinação da linha ' + vistos.get(L.key) + ')'); } else vistos.set(L.key, L.n);
      L.existe = existentes.has(L.key);
      if (L.dados.precoComIpi === true && L.dados.ipi === undefined) L.avisos.push('Preço com IPI sem a alíquota de IPI: a linha ficará pendente.');
      linhas.push(L);
    }
    // limite da grade: até 4 tamanhos e 4 cores por SKU-base
    const porSku = {}; linhas.filter((l) => !l.erros.length).forEach((l) => { const s = porSku[l.dados.skuBase] || (porSku[l.dados.skuBase] = { t: new Set(), c: new Set() }); s.t.add(l.dados.tamanho); s.c.add(l.dados.corCodigo); });
    (modelos || []).forEach((m) => { const s = porSku[m.skuBase]; if (s) { m.tamanhos.forEach((t) => s.t.add(t)); m.cores.forEach((c) => s.c.add(c.codigo)); } });
    linhas.forEach((l) => { const s = porSku[l.dados.skuBase]; if (s && (s.t.size > MAX_TAM || s.c.size > MAX_COR)) l.erros.push(`SKU ${l.dados.skuBase}: a grade passa de ${MAX_TAM} tamanhos × ${MAX_COR} cores`); });
    return { linhas, colunas: Object.keys(idx) };
  }

  // acao para combinações já existentes: 'atualizar' (só os campos preenchidos) | 'substituir' (limpa a combinação antes) | 'ignorar'
  function aplicarImportacao(modelos, previa, acao) {
    const res = { criados: 0, atualizados: 0, ignorados: 0, comErro: 0, modelosNovos: 0 };
    previa.linhas.forEach((L) => {
      if (L.erros.length) { res.comErro++; return; }
      if (L.existe && acao === 'ignorar') { res.ignorados++; return; }
      const D = L.dados;
      let m = modelos.find((x) => x.skuBase === D.skuBase);
      if (!m) { m = novoModelo({ skuBase: D.skuBase, modelo: D.modelo || D.skuBase }); modelos.push(m); res.modelosNovos++; }
      if (D.modelo) m.modelo = D.modelo;
      if (!m.tamanhos.includes(D.tamanho)) m.tamanhos.push(D.tamanho);
      let cor = m.cores.find((c) => c.codigo === D.corCodigo); if (!cor) { cor = { codigo: D.corCodigo, nome: D.corNome || '' }; m.cores.push(cor); } else if (D.corNome) cor.nome = D.corNome;
      const k = chave(m.skuBase, D.tamanho, D.corCodigo);
      if (L.existe && acao === 'substituir') delete m.porComb[k];
      const alvo = m.porComb[k] || (m.porComb[k] = {});
      ['custoAtual', 'custoFuturo', 'precoAtual', 'margem', 'despFixa', 'despVar', 'precoComIpi', 'ipi', 'ativo'].forEach((c) => { if (D[c] !== undefined) alvo[c] = D[c]; });
      if (D.skuReal) m.skuReal[k] = D.skuReal;
      if (L.existe) res.atualizados++; else res.criados++;
    });
    return res;
  }

  /* ---------- Exportação (matrizes de valores puros) ---------- */
  const pct = (x) => (x == null ? '' : Math.round(x * 10000) / 100);
  const corTxt = (c) => c.nome || c.codigo;
  function aoaComercial(linhas, rotCor) {
    return [['SKU', 'SKU base', 'Modelo', 'Tamanho', rotCor || 'Cor', 'Preço de tabela (R$)']]
      .concat(linhas.filter((l) => l.ativo && l.sugerido != null && l.status !== 'erro').map((l) => [l.skuReal || l.skuBase, l.skuBase, l.modelo, l.tamanho, corTxt(l.cor), l.sugerido]));
  }
  function aoaInterno(linhas, cab, rotCor) {
    const h = ['SKU', 'SKU base', 'Modelo', 'Tamanho', rotCor || 'Cor', 'Ativa', 'Perfil fiscal', 'Versão premissas', 'Política', 'Base da margem',
      'Custo hoje', 'Custo 2027', 'Desp. fixa %', 'Desp. variável %', 'Comissão % (valor do produto)', 'Preço atual', 'Receita líquida hoje', 'Margem hoje %', 'Preço sugerido (2027)', 'Var. R$', 'Var. %', 'Margem 2027 %', 'Resultado 2027 R$',
      'k hoje', 'k 2027', 'CBS 2027 R$', 'IBS 2027 R$', 'ICMS 2027 R$', 'PIS/COFINS 2027 R$', 'Status', 'Pendências', 'Mensagens'];
    const rows = linhas.map((l) => { const t = l.escolhido && l.escolhido.trib; return [l.skuReal || l.skuBase, l.skuBase, l.modelo, l.tamanho, corTxt(l.cor), l.ativo ? 'S' : 'N', l.perfilNome, l.perfilVersao,
      ROT_POL[l.politica] || l.politica, l.base === 'L' ? 'Receita líquida' : 'Preço ao cliente',
      l.custoAtual ?? '', l.custoFuturo ?? '', pct(l.desp && l.desp.f0), pct(l.desp && l.desp.v0), pct(l.desp && l.desp.w), l.precoAtual ?? '', l.Latual == null ? '' : Math.round(l.Latual * 100) / 100,
      pct(l.margemAtual), l.sugerido ?? '', l.varR ?? '', pct(l.varP), pct(l.margemFutura), l.resultadoFuturo == null ? '' : Math.round(l.resultadoFuturo * 100) / 100,
      l.aliqAtual && l.aliqAtual.k ? M.num(l.aliqAtual.k) : '', l.aliqFuturo && l.aliqFuturo.k ? M.num(l.aliqFuturo.k) : '',
      t ? M.num(M.centavos(t.cbs)) : '', t ? M.num(M.centavos(t.ibs)) : '', t ? M.num(M.centavos(t.icms)) : '', t ? M.num(M.centavos(t.pisCofins)) : '',
      STATUS[l.status] || l.status, (l.pendencias || []).join(', '), (l.mensagens || []).join(' | ')]; });
    return [h].concat(rows);
  }

  return { MAX_TAM, MAX_COR, CAMPOS, COMPRA, COLUNAS, ROT_POL, STATUS, chave, novoModelo, variantes, resolver, ativa, definir, limparSobrescritas, custo,
    calcular, calcularTudo, modelosDeProdutos, numBR, lerCSV, validarImportacao, aplicarImportacao, modeloImportacao, aoaComercial, aoaInterno };
});
