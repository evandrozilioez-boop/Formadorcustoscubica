/* ============================================================
   PRECIFICAÇÃO REFORMA — TELA
   Usa ReformaMotor (cálculo) e ReformaDados (linhas). Itens = produtos/variações da Precificação.
   Dados próprios no DB do app: DB.reformaAjustes (ajustes por variação), DB.reformaPerfis, DB.reformaTabelas
   (sincronizados por registro) e DB.reformaCfg.
   ============================================================ */
let RF = { aba: 'tabela', busca: '', status: '', modelo: '', exp: {}, sel: new Set(), det: null, editId: null, campo: 'precoAtual',
  previa: null, previaArq: '', acao: 'atualizar', aberta: null, pfSel: null, compraEscopo: 'todas', massaCampo: 'precoAtual' };
const RF_POL = { A: 'A · Manter preço', B: 'B · Preservar margem %', C: 'C · Preservar resultado R$' };
const RF_CAMPOS_MATRIZ = [['precoAtual', 'Preço atual'], ['custoAtual', 'Custo líquido atual'], ['custoFuturo', 'Custo líquido futuro'], ['margem', 'Margem desejada'],
  ['despFixa', 'Desp. fixa (% receita líq.)'], ['despVar', 'Desp. variável (% preço)'], ['despFixaF', 'Desp. fixa futura'], ['despVarF', 'Desp. variável futura'],
  ['ipi', 'Alíquota de IPI'], ['precoComIpi', 'Preço atual inclui IPI'], ['ativo', 'Ativa']];
const RF_PCT = new Set(['margem', 'despFixa', 'despVar', 'despFixaF', 'despVarF', 'ipi']);
const RF_BOOL = new Set(['precoComIpi', 'ativo']);

function rfEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
function rfM(v) { return v == null || !isFinite(v) ? '—' : money(v); }
function rfP(fr) { return fr == null || !isFinite(fr) ? '—' : pct(fr * 100); }
function rfN(x) { return x == null ? null : ReformaMotor.num(x); }
// valor para mostrar num campo editável (moeda 1.641,00 · percentual 25 · texto como está)
function rfFmtIn(v, campo) {
  if (v == null || v === '') return '';
  if (RF_PCT.has(campo)) return (Math.round(Number(v) * 1e6) / 1e4).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  if (typeof v === 'number') return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return String(v);
}
function rfOk() { return typeof ReformaMotor !== 'undefined' && typeof ReformaDados !== 'undefined'; }
function rfGarantir() {
  if (!rfOk()) return;
  if (!Array.isArray(DB.reformaAjustes)) DB.reformaAjustes = [];
  if (!Array.isArray(DB.reformaTabelas)) DB.reformaTabelas = [];
  if (!Array.isArray(DB.reformaPerfis) || !DB.reformaPerfis.length) DB.reformaPerfis = [Object.assign(ReformaMotor.perfilPlanilha(), { id: 'rf_planilha', versao: 1, hist: [] })];
  const c = DB.reformaCfg || (DB.reformaCfg = {});
  if (!c.anoAtual) c.anoAtual = 2026; if (!c.anoFuturo) c.anoFuturo = 2027;
  if (!c.perfilPadraoId || !DB.reformaPerfis.some((p) => p.id === c.perfilPadraoId)) c.perfilPadraoId = DB.reformaPerfis[0].id;
  if (!c.politicaPadrao) c.politicaPadrao = 'B'; if (!c.baseMargemPadrao) c.baseMargemPadrao = 'P';
}
function rfCtx() { const c = DB.reformaCfg; const perfis = {}; DB.reformaPerfis.forEach((p) => { perfis[p.id] = p; });
  return { perfis, perfilPadraoId: c.perfilPadraoId, anoAtual: c.anoAtual, anoFuturo: c.anoFuturo, politicaPadrao: c.politicaPadrao, baseMargemPadrao: c.baseMargemPadrao, creditavelCliente: !!c.creditavelCliente }; }
// Itens = produtos/variações da Precificação. Custo e preço atual vêm da Precificação; despesas e margem, do markup ativo.
let RF_MODELOS = null;
function rfDespVar() { return ReformaMotor.num(ReformaMotor.d(sumPct(DB.desp)).plus(num(DB.comissao)).div(100)); }
// preço efetivo da Precificação (digitado, ou o sugerido pelo markup ativo) — sem depender da tela da Precificação
function rfPrecoPrec(v) {
  if (num(v.precoManual) > 0) return num(v.precoManual);
  if (num(v.custoTotal) <= 0) return 0;
  const mg = (v.margemVar != null && v.margemVar !== '') ? num(v.margemVar) : num(DB.margemAlvo);
  const r = precificar({ custo: num(v.custoTotal), taxes: DB.taxes, desp: DB.desp, comissao: num(DB.comissao), margem: mg, margemExtra: num(DB.margemExtra) });
  return isFinite(r.preco) ? r.preco : 0;
}
function rfModelos() {
  RF_MODELOS = ReformaDados.modelosDeProdutos(DB.produtos, { precoDe: rfPrecoPrec, despVar: rfDespVar(), margemPadrao: ReformaMotor.num(ReformaMotor.d(num(DB.margemAlvo)).div(100)), ajustes: DB.reformaAjustes });
  return RF_MODELOS;
}
function rfLinhas() { return ReformaDados.calcularTudo(rfModelos(), rfCtx()); }
function rfModelo(id) { return (RF_MODELOS || rfModelos()).find((m) => m.id === id); }
// ajustes feitos na Reforma ficam em DB.reformaAjustes (um registro por produto); a Precificação não muda
function rfGarantirAjuste(m) {
  let aj = DB.reformaAjustes.find((a) => a.id === m.produtoId);
  if (!aj) { aj = { id: m.produtoId, porComb: {} }; DB.reformaAjustes.push(aj); }
  m.porComb = aj.porComb; return aj;
}
function rfHist(acao, campo, novo) { DB.historico.push({ id: uid(), user: SESSION.nome, acao: 'Reforma: ' + acao, campo: campo || '—', ant: '—', novo: novo || '—', data: new Date().toISOString() }); }
function rfAnos() { const p = DB.reformaPerfis.find((x) => x.id === DB.reformaCfg.perfilPadraoId) || DB.reformaPerfis[0]; return (p.anos || []).map((a) => a.ano); }
function rfAba(a) { RF.aba = a; render(); }

function viewReforma() {
  if (!menuAllowed('reforma')) return lockView('Seu perfil não tem acesso a este menu.');
  if (!rfOk()) return `<div class="card"><div class="bd">Não foi possível carregar o motor de cálculo da Precificação Reforma. Atualize a página (F5).</div></div>`;
  rfGarantir();
  const abas = [['tabela', '📋 Tabela'], ['params', '⚖️ Parâmetros fiscais'], ['salvas', '💾 Tabelas salvas']];
  let h = `<div class="sub-tabs no-print">${abas.map(([k, l]) => `<button class="${RF.aba === k ? 'active' : ''}" onclick="rfAba('${k}')">${l}</button>`).join('')}</div>`;
  if (RF.aba === 'params') h += rfTabParams();
  else if (RF.aba === 'salvas') h += rfTabSalvas();
  else h += rfTabTabela();
  return h;
}

/* ======================= TABELA ======================= */
function rfFiltrar(linhas) {
  const q = RF.busca.trim().toLowerCase();
  return linhas.filter((l) => (!q || [l.skuBase, l.skuReal, l.modelo, l.tamanho, l.cor.codigo, l.cor.nome].join(' ').toLowerCase().includes(q))
    && (!RF.status || l.status === RF.status) && (!RF.modelo || l.modeloId === RF.modelo));
}
function rfStatusTag(st) { const cor = { ok: 'green', abaixo: 'red', pendente: 'amber', erro: 'red', inativa: '' }[st] || ''; return `<span class="tag ${cor} rf-st-${st}">${ReformaDados.STATUS[st] || st}</span>`; }
function rfTabTabela() {
  const ed = can('editar'), c = DB.reformaCfg, anos = rfAnos();
  const todas = rfLinhas(); const linhas = rfFiltrar(todas); const MODS = RF_MODELOS;
  const porMod = new Map(); linhas.forEach((l) => { if (!porMod.has(l.modeloId)) porMod.set(l.modeloId, []); porMod.get(l.modeloId).push(l); });
  const cont = {}; todas.forEach((l) => { cont[l.status] = (cont[l.status] || 0) + 1; });
  const selAtivas = [...RF.sel].filter((k) => todas.some((l) => l.key === k));
  RF.sel = new Set(selAtivas);
  const optAno = (v) => anos.map((a) => `<option ${Number(v) === a ? 'selected' : ''}>${a}</option>`).join('');
  let h = `<div class="rf-top card no-print"><div class="bd">
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end">
      <div class="field" style="margin:0"><label>Cenário atual</label><select class="inp" onchange="rfSetCfg('anoAtual',+this.value)">${optAno(c.anoAtual)}</select></div>
      <div class="field" style="margin:0"><label>Cenário futuro</label><select class="inp" onchange="rfSetCfg('anoFuturo',+this.value)">${optAno(c.anoFuturo)}</select></div>
      <div class="field" style="margin:0;min-width:200px"><label>Perfil fiscal padrão</label><select class="inp" onchange="rfSetCfg('perfilPadraoId',this.value)">${DB.reformaPerfis.map((p) => `<option value="${p.id}" ${p.id === c.perfilPadraoId ? 'selected' : ''}>${rfEsc(p.nome)} (v${p.versao || 1})</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label>Política (tabela)</label><select class="inp" onchange="rfSetCfg('politicaPadrao',this.value)">${Object.entries(RF_POL).map(([k, l]) => `<option value="${k}" ${c.politicaPadrao === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label>Margem sobre</label><select class="inp" onchange="rfSetCfg('baseMargemPadrao',this.value)"><option value="P" ${c.baseMargemPadrao === 'P' ? 'selected' : ''}>Preço ao cliente</option><option value="L" ${c.baseMargemPadrao === 'L' ? 'selected' : ''}>Receita líquida</option></select></div>
      <label class="row" style="gap:6px;font-size:12.5px;margin-bottom:8px"><input type="checkbox" ${c.creditavelCliente ? 'checked' : ''} onchange="rfSetCfg('creditavelCliente',this.checked)"> IBS/CBS creditáveis para o cliente</label>
    </div>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center;margin-top:10px">
      <input class="inp" id="rfBusca" style="max-width:260px" placeholder="🔎 Buscar SKU, modelo, tamanho, cor…" value="${rfEsc(RF.busca)}" oninput="rfBuscar(this.value)">
      <select class="inp" style="width:auto" onchange="rfFiltro('status',this.value)"><option value="">Todos os status</option>${Object.entries(ReformaDados.STATUS).map(([k, l]) => `<option value="${k}" ${RF.status === k ? 'selected' : ''}>${l} (${cont[k] || 0})</option>`).join('')}</select>
      <select class="inp" style="width:auto;max-width:220px" onchange="rfFiltro('modelo',this.value)"><option value="">Todos os produtos</option>${MODS.map((m) => `<option value="${m.id}" ${RF.modelo === m.id ? 'selected' : ''}>${rfEsc(m.skuExibir)} · ${rfEsc(m.modelo)}</option>`).join('')}</select>
      <button class="btn sm" onclick="rfExpandir(true)">Expandir</button><button class="btn sm" onclick="rfExpandir(false)">Recolher</button>
      <span style="flex:1"></span>
      ${ed ? `<button class="btn sm" onclick="rfSalvarTabela()">💾 Salvar tabela</button>` : ''}
      <button class="btn sm" onclick="rfExportar('comercial')">⬇ XLSX comercial</button><button class="btn sm" onclick="rfExportar('interno')">⬇ XLSX interno</button>
    </div>
    <div class="muted" style="font-size:11.5px;margin-top:8px">Itens, custo e preço atual: <b>Precificação</b> (em cinza; digite para ajustar só aqui) · despesas e margem: markup ativo <b>${rfEsc((typeof markupAtivoObj === 'function' && markupAtivoObj() || {}).nome || '')}</b> — despesas ${rfP(sumPct(DB.desp) / 100)} + comissão ${rfP(num(DB.comissao) / 100)} = ${rfP(rfDespVar())} sobre o preço, margem-alvo ${rfP(num(DB.margemAlvo) / 100)} (impostos do markup substituídos pelo cenário fiscal).</div>
    <div class="muted" style="font-size:11.5px;margin-top:4px">Valores do perfil "${rfEsc((DB.reformaPerfis.find((p) => p.id === c.perfilPadraoId) || {}).nome)}" — ${rfEsc((DB.reformaPerfis.find((p) => p.id === c.perfilPadraoId) || {}).aviso || '')}</div>
  </div></div>`;
  if (RF.sel.size) h += rfBarraSelecao(ed);
  if (RF.det) { const l = todas.find((x) => x.key === RF.det); if (l) h += rfMemoriaHTML(l); }
  if (!MODS.length) return h + `<div class="card"><div class="bd" style="text-align:center;padding:40px"><div style="font-size:36px">▤</div><h3>Nenhum produto cadastrado</h3><p class="muted">A Precificação Reforma usa os mesmos produtos e variações da <b>Precificação</b>. Cadastre-os em <b>Produtos</b>.</p></div></div>`;
  const cab = `<tr><th class="rf-ck"><input type="checkbox" title="Selecionar todas as linhas visíveis" onclick="event.stopPropagation()" onchange="rfSelTodas(this.checked)"></th><th>SKU</th><th>Modelo</th><th>Tamanho</th><th>Tecido / medida</th><th>Custo líquido</th><th>Preço atual</th><th>Margem atual</th><th>Preço sugerido</th><th>Var. R$</th><th>Var. %</th><th>Margem futura</th><th>Status</th></tr>`;
  let body = '';
  for (const m of MODS) {
    const ls = porMod.get(m.id); if (!ls) continue;
    const aberto = RF.exp[m.id] !== false;
    const ativos = ls.filter((l) => l.ativo), sug = ativos.map((l) => l.sugerido).filter((x) => x != null);
    const pend = ls.filter((l) => l.status === 'pendente' || l.status === 'erro').length, abx = ls.filter((l) => l.status === 'abaixo').length;
    const todasSel = ls.every((l) => RF.sel.has(l.key));
    body += `<tr class="rf-grupo" onclick="rfToggleGrupo('${m.id}')"><td class="rf-ck"><input type="checkbox" ${todasSel ? 'checked' : ''} onclick="event.stopPropagation()" onchange="rfSelGrupo('${m.id}',this.checked)"></td>
      <td colspan="12"><b>${aberto ? '▾' : '▸'} ${rfEsc(m.skuExibir)}</b> · ${rfEsc(m.modelo)} <span class="muted">· ${ativos.length}/${ls.length} variantes ativas${sug.length ? ` · sugerido ${rfM(Math.min(...sug))}${sug.length > 1 ? ' a ' + rfM(Math.max(...sug)) : ''}` : ''}</span>${pend ? ` <span class="tag amber">${pend} pendente(s)</span>` : ''}${abx ? ` <span class="tag red">${abx} abaixo da meta</span>` : ''}
</td></tr>`;
    if (!aberto) continue;
    for (const l of ls) body += rfLinhaHTML(m, l, ed);
  }
  return h + `<div class="card"><div class="bd rf-grade" style="padding:0"><table class="rf-tab"><thead>${cab}</thead><tbody>${body || `<tr><td colspan="13" class="muted" style="padding:16px">Nenhuma linha com esses filtros.</td></tr>`}</tbody></table></div></div>`;
}
function rfCelEdit(m, l, campo, ed) {
  const R = ReformaDados.resolver(m, l.tamanho, l.cor.codigo, campo);
  const v = rfFmtIn(R.valor, campo);
  const herd = R.origem && R.origem !== 'combinação';
  const tit = R.origem ? (herd ? `Vem da ${R.origem === 'Precificação' ? 'Precificação' : R.origem}. Digite para ajustar só na Reforma (a Precificação não muda).` : 'Ajustado na Reforma (apague para voltar ao valor da Precificação).') : 'Sem informação';
  if (!ed) return `<td class="num">${R.valor == null ? '<span class="muted">—</span>' : rfM(Number(R.valor))}</td>`;
  return `<td class="num"><input class="inp rf-ed ${herd ? 'rf-herdado' : ''}" value="${rfEsc(v)}" title="${rfEsc(tit)}" placeholder="—" onclick="event.stopPropagation()" onchange="rfEditar('${rfEsc(l.key)}','${campo}',this.value)"></td>`;
}
function rfLinhaHTML(m, l, ed) {
  const custoCel = rfCelEdit(m, l, 'custoAtual', ed);
  const mf = l.margemFutura, abaixo = l.status === 'abaixo';
  const cls = ['rf-linha', l.ativo ? '' : 'rf-inativa', RF.det === l.key ? 'rf-sel' : '', l.status === 'pendente' ? 'rf-pend' : '', l.status === 'erro' ? 'rf-erro' : ''].join(' ');
  return `<tr class="${cls}" onclick="rfDet('${rfEsc(l.key)}')"><td class="rf-ck"><input type="checkbox" ${RF.sel.has(l.key) ? 'checked' : ''} onclick="event.stopPropagation()" onchange="rfSel('${rfEsc(l.key)}',this.checked)"></td>
    <td><b>${rfEsc(l.skuBase)}</b></td><td>${rfEsc(l.modelo)}</td><td>${rfEsc(l.tamanho)}</td><td>${rfEsc(l.cor.nome || '—')}</td>
    ${custoCel}${rfCelEdit(m, l, 'precoAtual', ed)}
    <td class="num">${rfP(l.margemAtual)}</td><td class="num"><b>${rfM(l.sugerido)}</b>${l.tipo === 'novo' ? ' <span class="tag blue" style="font-size:10px">novo</span>' : ''}</td>
    <td class="num">${l.varR == null ? '—' : (l.varR > 0 ? '+' : '') + rfM(l.varR)}</td><td class="num">${l.varP == null ? '—' : (l.varP > 0 ? '+' : '') + rfP(l.varP)}</td>
    <td class="num ${abaixo ? 'rf-abaixo' : ''}">${rfP(mf)}${l.meta != null ? `<div class="muted" style="font-size:10.5px">meta ${rfP(l.meta)}</div>` : ''}</td>
    <td>${rfStatusTag(l.status)}${l.pendencias.length ? `<div class="muted" style="font-size:10.5px">falta: ${rfEsc(l.pendencias.join(', '))}</div>` : ''}</td></tr>`;
}
function rfBarraSelecao(ed) {
  const n = RF.sel.size;
  const campos = RF_CAMPOS_MATRIZ.filter(([k]) => !RF_BOOL.has(k) && k !== 'skuReal');
  return `<div class="card no-print rf-massa"><div class="bd row" style="gap:8px;flex-wrap:wrap;align-items:center">
    <b>${n} linha(s) selecionada(s)</b>
    ${ed ? `<span class="muted">· preencher</span><select class="inp sm" style="width:auto" id="rfMassaCampo" onchange="RF.massaCampo=this.value">${campos.map(([k, l]) => `<option value="${k}" ${RF.massaCampo === k ? 'selected' : ''}>${l}${RF_PCT.has(k) ? ' (%)' : ''}</option>`).join('')}</select>
    <input class="inp sm" id="rfMassaValor" style="width:110px" placeholder="valor"><button class="btn sm primary" onclick="rfMassa('aplicar')">Aplicar</button><button class="btn sm" onclick="rfMassa('limpar')" title="Remove o valor próprio dessas variantes (voltam a herdar)">Voltar a herdar</button>
    <span class="muted">· perfil</span><select class="inp sm" style="width:auto" onchange="rfMassaPerfil(this.value)"><option value="">—</option>${DB.reformaPerfis.map((p) => `<option value="${p.id}">${rfEsc(p.nome)}</option>`).join('')}<option value="__padrao">(usar o padrão da tabela)</option></select>
    <span class="muted">· política</span><select class="inp sm" style="width:auto" onchange="rfMassaPolitica(this.value)"><option value="">—</option>${Object.entries(RF_POL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}<option value="__padrao">(usar a da tabela)</option></select>
    <span class="muted">· preço inclui IPI</span><button class="btn sm" onclick="rfMassaBool('precoComIpi',true)">Sim</button><button class="btn sm" onclick="rfMassaBool('precoComIpi',undefined)">Não</button>
    <button class="btn sm" onclick="rfMassaAtivo(true)">Ativar</button><button class="btn sm" onclick="rfMassaAtivo(false)">Desativar</button>` : ''}
    <button class="btn sm" onclick="rfExportar('comercial',true)">⬇ Comercial (selecionadas)</button>
    <button class="btn sm" onclick="rfSelLimpar()">Limpar seleção</button></div></div>`;
}
function rfMemoriaHTML(l) {
  const N = rfN, tr = (rot, v, cls) => `<tr><td>${rot}</td><td class="num ${cls || ''}">${v}</td></tr>`;
  const aliq = (a, rot) => !a ? '' : (a.erros && a.erros.length ? `<div class="rf-msg-erro">${a.erros.map(rfEsc).join('<br>')}</div>` :
    `<table class="rf-mini"><tbody>${tr(rot, '')}${tr('ICMS efetivo (t)', rfP(N(a.t)))}${tr('PIS/COFINS (p)', rfP(N(a.p)))}${tr('CBS', rfP(N(a.cbs)))}${tr('IBS', rfP(N(a.ibs)))}
      ${tr('IBS/CBS somam ao total?', a.somaTotal ? 'sim' : 'não (destaque informativo)')}${tr('IBS/CBS na base do ICMS?', a.naBase ? 'sim' : 'não')}${tr('<b>Fator k</b> (preço ÷ receita líq.)', '<b>' + N(a.k).toLocaleString('pt-BR', { maximumFractionDigits: 6 }) + '</b>')}</tbody></table>`);
  const ci = l.custoInfo || {}, orig = (x) => x && x.origem ? ` <span class="muted" style="font-size:11px">(${x.origem})</span>` : '';
  const pol = (r, k) => {
    if (!r) return `<td class="muted">—</td>`;
    if (r.erros && r.erros.length) return `<td class="rf-msg-erro">${r.erros.map(rfEsc).join('<br>')}</td>`;
    if (!r.P) return `<td class="muted">pendente: ${rfEsc((r.pendentes || []).join(', '))}</td>`;
    const P = N(r.P), P0 = l.precoAtual;
    return `<td class="${l.politica === k ? 'rf-escolhida' : ''}">${[['Preço exato', r.Pexato != null ? N(r.Pexato).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : '—'], ['<b>Preço de tabela</b>', '<b>' + rfM(P) + '</b>'],
      ['Var. R$ / %', P0 ? `${rfM(P - P0)} / ${rfP(P / P0 - 1)}` : '—'], ['Receita líquida', rfM(N(r.L))], ['Resultado R$', r.G == null ? 'pendente' : rfM(N(r.G))], ['Margem s/ receita líq.', rfP(N(r.mL))], ['Margem s/ preço', rfP(N(r.mP))]]
      .map(([a, b]) => `<div class="row" style="justify-content:space-between;gap:8px"><span class="muted">${a}</span><span>${b}</span></div>`).join('')}</td>`;
  };
  const t = l.escolhido && l.escolhido.trib;
  const trib = !t ? '' : `<table class="rf-mini"><tbody>${tr('<b>Tributos — cenário futuro (política escolhida)</b>', '')}
    ${tr('CBS (por fora)' + (t.destaqueInformativo ? ' — destaque informativo' : ''), rfM(N(t.cbs)))}${tr('IBS (por fora)' + (t.destaqueInformativo ? ' — destaque informativo' : ''), rfM(N(t.ibs)))}
    ${tr('vProd (ICMS e PIS/COFINS por dentro)', rfM(N(t.vProd)))}${tr('Base do ICMS', rfM(N(t.baseIcms)))}${tr('ICMS', rfM(N(t.icms)))}${tr('PIS/COFINS', rfM(N(t.pisCofins)))}
    ${tr('<b>Preço ao cliente</b>', '<b>' + rfM(N(t.preco)) + '</b>')}${tr('Carga sobre o preço', rfP(N(t.cargaPreco)))}${tr('Custo para o lojista' + (DB.reformaCfg.creditavelCliente ? ' (IBS/CBS creditáveis)' : ''), rfM(N(t.custoLojista)))}</tbody></table>`;
  const at = l.atual;
  return `<div class="card no-print rf-memoria"><div class="hd"><div><h3>🧮 Memória de cálculo — ${rfEsc(l.skuBase)} · ${rfEsc(l.tamanho)}${l.cor.nome ? ' · ' + rfEsc(l.cor.nome) : ''}</h3><div class="desc">${rfEsc(l.modelo)} · perfil <b>${rfEsc(l.perfilNome)}</b> (premissas v${l.perfilVersao || 1}) · margem sobre ${l.base === 'L' ? 'receita líquida' : 'preço ao cliente'}</div></div><button class="btn sm" onclick="rfDet(null)">✕</button></div>
    <div class="bd">
      ${l.mensagens && l.mensagens.length ? `<div class="rf-msg-erro" style="margin-bottom:10px">${l.mensagens.map(rfEsc).join('<br>')}</div>` : ''}
      ${l.pendencias.length ? `<div class="rf-msg-pend" style="margin-bottom:10px">Pendente: ${rfEsc(l.pendencias.join(', '))}. Os cálculos com dados suficientes continuam disponíveis.</div>` : ''}
      <div class="grid g-3">
        <table class="rf-mini"><tbody>${tr('<b>Valores usados</b>', '')}${tr('Custo líquido atual' + orig(ci.atual), rfM(l.custoAtual))}${tr('Custo líquido futuro' + orig(ci.futuro), rfM(l.custoFuturo))}
          ${l.ipiRetirado != null ? tr('Preço atual digitado (com IPI)', rfM(l.precoInformado)) + tr('(−) IPI retirado do cálculo', rfM(l.ipiRetirado)) : ''}${tr('Preço atual' + (l.ipiRetirado != null ? ' sem IPI' : ''), rfM(l.precoAtual))}${tr('Desp. fixa atual / futura', `${l.desp.f0 == null ? 'sem informação' : rfP(l.desp.f0)} / ${l.desp.fF == null ? 'sem informação' : rfP(l.desp.fF)}`)}
          ${tr('Desp. variável atual / futura', `${l.desp.v0 == null ? 'sem informação' : rfP(l.desp.v0)} / ${l.desp.vF == null ? 'sem informação' : rfP(l.desp.vF)}`)}${tr('Margem desejada (meta)', rfP(l.meta))}</tbody></table>
        <div>${aliq(l.aliqAtual, '<b>Cenário atual — ' + DB.reformaCfg.anoAtual + '</b>')}</div>
        <div>${aliq(l.aliqFuturo, '<b>Cenário futuro — ' + DB.reformaCfg.anoFuturo + '</b>')}</div>
      </div>
      ${l.tipo === 'em_linha' && at ? `<table class="rf-mini" style="margin-top:10px"><tbody>${tr('<b>Hoje, a partir do preço atual</b>', '')}${tr('Receita líquida (preço ÷ k)', rfM(rfN(at.L)))}${tr('Resultado unitário', at.G == null ? 'pendente' : rfM(rfN(at.G)))}${tr('Margem s/ receita líquida', rfP(rfN(at.mL)))}${tr('Margem s/ preço ao cliente', rfP(rfN(at.mP)))}</tbody></table>
        <div class="muted" style="margin:12px 0 6px;font-size:12.5px"><b>Simulação no cenário futuro</b> — a coluna destacada é a política aplicada a esta linha.</div>
        <table class="rf-pol"><thead><tr><th>${RF_POL.A}</th><th>${RF_POL.B}</th><th>${RF_POL.C}</th></tr></thead><tbody><tr>${pol(l.rep.A, 'A')}${pol(l.rep.B, 'B')}${pol(l.rep.C, 'C')}</tr></tbody></table>`
      : `<div class="muted" style="margin:12px 0 6px;font-size:12.5px"><b>Produto novo</b> — preço formado por custo + despesas + margem desejada.</div>
        <table class="rf-pol"><thead><tr><th>Cenário atual (${DB.reformaCfg.anoAtual})</th><th>Cenário futuro (${DB.reformaCfg.anoFuturo}) — preço sugerido</th></tr></thead><tbody><tr>${pol(l.novoAtual, '')}${pol(l.escolhido, l.politica)}</tr></tbody></table>`}
      <div style="margin-top:10px">${trib}</div>
    </div></div>`;
}
// --- ações da tabela
function rfSetCfg(k, v) { DB.reformaCfg[k] = v; save(); render(); }
let rfBuscaT = null;
function rfBuscar(v) { RF.busca = v; clearTimeout(rfBuscaT); rfBuscaT = setTimeout(() => { render(); const b = el('rfBusca'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 250); }
function rfFiltro(k, v) { RF[k] = v; render(); }
function rfExpandir(v) { (RF_MODELOS || rfModelos()).forEach((m) => { RF.exp[m.id] = v; }); render(); }
function rfToggleGrupo(id) { RF.exp[id] = RF.exp[id] === false; render(); }
function rfDet(k) { RF.det = (k && RF.det !== k) ? k : null; render(); }
function rfSel(k, v) { if (v) RF.sel.add(k); else RF.sel.delete(k); render(); }
function rfSelGrupo(id, v) { const m = rfModelo(id); if (!m) return; ReformaDados.variantes(m).forEach((x) => { if (v) RF.sel.add(x.key); else RF.sel.delete(x.key); }); render(); }
function rfSelTodas(v) { rfFiltrar(rfLinhas()).forEach((l) => { if (v) RF.sel.add(l.key); else RF.sel.delete(l.key); }); render(); }
function rfSelLimpar() { RF.sel.clear(); render(); }
function rfAchar(key) { for (const m of (RF_MODELOS || rfModelos())) { const v = ReformaDados.variantes(m).find((x) => x.key === key); if (v) { rfGarantirAjuste(m); return { m, v }; } } return {}; }
function rfValor(campo, txt) {
  if (RF_BOOL.has(campo)) return txt;
  const s = String(txt == null ? '' : txt).trim(); if (s === '') return undefined;
  if (campo === 'skuReal' || campo === 'perfilId' || campo === 'politica') return s;
  const n = ReformaDados.numBR(s); if (n === null || isNaN(n)) { alert('Número inválido: "' + s + '". Use o formato 1.234,56.'); return null; }
  if (n < 0) { alert('Valor negativo não é permitido.'); return null; }
  return RF_PCT.has(campo) ? ReformaMotor.num(ReformaMotor.d(n).div(100)) : n;
}
function rfEditar(key, campo, txt) {
  if (!can('editar')) return; const { m, v } = rfAchar(key); if (!m) return;
  const val = rfValor(campo, txt); if (val === null) { render(); return; }
  ReformaDados.definir(m, { tipo: 'comb', tamanho: v.tamanho, cor: v.cor.codigo }, campo, val); save(); render();
}
function rfMassa(modo) {
  if (!can('editar')) return; const campo = RF.massaCampo;
  let val; if (modo === 'aplicar') { val = rfValor(campo, (el('rfMassaValor') || {}).value); if (val === null) return; if (val === undefined) { alert('Informe um valor (0 é aceito).'); return; } }
  RF.sel.forEach((k) => { const { m, v } = rfAchar(k); if (m) ReformaDados.definir(m, { tipo: 'comb', tamanho: v.tamanho, cor: v.cor.codigo }, campo, modo === 'aplicar' ? val : undefined); });
  rfHist(modo === 'aplicar' ? 'edição em lote' : 'voltar a herdar (lote)', campo, RF.sel.size + ' variante(s)'); save(); render();
}
function rfMassaPerfil(id) { if (!id || !can('editar')) return; RF.sel.forEach((k) => { const { m, v } = rfAchar(k); if (m) ReformaDados.definir(m, { tipo: 'comb', tamanho: v.tamanho, cor: v.cor.codigo }, 'perfilId', id === '__padrao' ? undefined : id); }); rfHist('perfil aplicado a linhas', id, RF.sel.size + ' variante(s)'); save(); render(); }
function rfMassaPolitica(p) { if (!p || !can('editar')) return; RF.sel.forEach((k) => { const { m, v } = rfAchar(k); if (m) ReformaDados.definir(m, { tipo: 'comb', tamanho: v.tamanho, cor: v.cor.codigo }, 'politica', p === '__padrao' ? undefined : p); }); save(); render(); }
function rfMassaBool(campo, v) { if (!can('editar')) return; RF.sel.forEach((k) => { const r = rfAchar(k); if (r.m) ReformaDados.definir(r.m, { tipo: 'comb', tamanho: r.v.tamanho, cor: r.v.cor.codigo }, campo, v); }); save(); render(); }
function rfMassaAtivo(v) { if (!can('editar')) return; RF.sel.forEach((k) => { const r = rfAchar(k); if (r.m) ReformaDados.definir(r.m, { tipo: 'comb', tamanho: r.v.tamanho, cor: r.v.cor.codigo }, 'ativo', v); }); save(); render(); }

/* ======================= PARÂMETROS FISCAIS (perfis) ======================= */
function rfTabParams() {
  const ed = can('editar'), dis = ed ? '' : 'disabled';
  const pf = DB.reformaPerfis.find((p) => p.id === RF.pfSel) || DB.reformaPerfis.find((p) => p.id === DB.reformaCfg.perfilPadraoId) || DB.reformaPerfis[0];
  RF.pfSel = pf.id; const P = pf.params;
  const inPct = (k, rot) => `<div class="field"><label>${rot}</label><input class="inp" value="${String(Math.round((P[k] || 0) * 1e6) / 1e4).replace('.', ',')}" ${dis} onchange="rfPfParam('${k}',this.value,true)"></div>`;
  const uso = ((RF_MODELOS || rfModelos()).reduce((a, m) => a + ReformaDados.variantes(m).filter((v) => (ReformaDados.resolver(m, v.tamanho, v.cor.codigo, 'perfilId').valor || DB.reformaCfg.perfilPadraoId) === pf.id).length, 0));
  const linhasAno = pf.anos.map((a, i) => { const al = ReformaMotor.aliquotasAno(pf, a.ano); const N = rfN;
    const sel = (qual, opts) => `<span style="white-space:nowrap"><select class="inp sm" style="width:auto" ${dis} onchange="rfPfAno(${i},'${qual}.tipo',this.value)">${opts.map(([v, l]) => `<option value="${v}" ${a[qual].tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${a[qual].tipo === 'valor' ? `<input class="inp sm" style="width:70px" value="${String(Math.round((a[qual].valor || 0) * 1e6) / 1e4).replace('.', ',')}" ${dis} onchange="rfPfAno(${i},'${qual}.valor',this.value)">%` : ''}</span>`;
    return `<tr><td><b>${a.ano}</b></td>
      <td>${sel('cbs', [['valor', 'valor'], ['ref', 'referência'], ['ref_menos_reducao', 'ref. − redução']])}</td>
      <td>${sel('ibs', [['valor', 'valor'], ['teste', 'teste'], ['ref_x_fracao', 'ref. × fração']])}</td>
      <td><input class="inp sm" style="width:64px" value="${a.fracaoIbs === 'teste' ? 'teste' : String(Math.round(a.fracaoIbs * 1e4) / 100).replace('.', ',')}" ${dis} onchange="rfPfAno(${i},'fracaoIbs',this.value)"></td>
      <td><input class="inp sm" style="width:64px" value="${String(Math.round(a.fatorIcms * 1e4) / 100).replace('.', ',')}" ${dis} onchange="rfPfAno(${i},'fatorIcms',this.value)"></td>
      <td style="text-align:center"><input type="checkbox" ${a.pisVigente ? 'checked' : ''} ${dis} onchange="rfPfAno(${i},'pisVigente',this.checked)"></td>
      <td style="text-align:center"><input type="checkbox" ${a.somaTotal ? 'checked' : ''} ${dis} onchange="rfPfAno(${i},'somaTotal',this.checked)"></td>
      ${al.erros.length ? `<td colspan="5" class="rf-msg-erro">${al.erros.map(rfEsc).join('<br>')}</td>` : `<td class="num">${rfP(N(al.cbs))}</td><td class="num">${rfP(N(al.ibs))}</td><td class="num">${rfP(N(al.t))}</td><td class="num">${rfP(N(al.p))}</td><td class="num"><b>${N(al.k).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}</b></td>`}
      <td class="muted" style="font-size:11px;max-width:260px">${rfEsc(a.obs || '')}</td></tr>`; }).join('');
  return `<div class="row" style="gap:16px;align-items:flex-start;flex-wrap:wrap">
    <div class="card" style="flex:0 0 260px;max-width:100%"><div class="hd"><h3>Perfis fiscais</h3></div><div class="bd" style="padding:6px">
      ${DB.reformaPerfis.map((p) => `<button class="btn sm" style="display:block;width:100%;text-align:left;margin:3px 0;${p.id === pf.id ? 'border-color:var(--primary);background:var(--primary-weak)' : ''}" onclick="RF.pfSel='${p.id}';render()">${rfEsc(p.nome)}<div class="muted" style="font-size:11px">v${p.versao || 1}${p.id === DB.reformaCfg.perfilPadraoId ? ' · padrão da tabela' : ''}</div></button>`).join('')}
      ${ed ? `<button class="btn sm" style="margin-top:8px" onclick="rfPfNovo(false)">＋ Duplicar este</button> <button class="btn sm" onclick="rfPfNovo(true)">＋ Da planilha</button>` : ''}</div></div>
    <div style="flex:1;min-width:320px">
    <div class="card" style="margin-bottom:14px"><div class="hd"><div><h3>${rfEsc(pf.nome)} <span class="tag blue">versão ${pf.versao || 1}</span></h3><div class="desc">Usado por ${uso} variante(s). Alterar o perfil recalcula todas as linhas vinculadas; o preço atual digitado não muda.</div></div>
      <div class="row" style="gap:6px">${ed ? `<button class="btn sm primary" onclick="rfPfAplicarTudo('${pf.id}')">Aplicar a toda a tabela</button>${DB.reformaPerfis.length > 1 ? `<button class="btn sm danger" onclick="rfPfExcluir('${pf.id}')">🗑</button>` : ''}` : ''}</div></div>
      <div class="bd">
        <div class="rf-msg-pend" style="margin-bottom:10px">⚠ ${rfEsc(pf.aviso || 'Confirme as premissas com a contabilidade antes do uso comercial.')}</div>
        <div class="grid g-3">
          <div class="field"><label>Nome</label><input class="inp" value="${rfEsc(pf.nome)}" ${dis} onchange="rfPfMeta('nome',this.value)"></div>
          <div class="field"><label>Origem</label><input class="inp" value="${rfEsc(pf.origem || '')}" ${dis} onchange="rfPfMeta('origem',this.value)"></div>
          <div class="field"><label>Vigência</label><input class="inp" value="${rfEsc(pf.vigencia || '')}" ${dis} onchange="rfPfMeta('vigencia',this.value)"></div>
          ${inPct('cbsRef', 'CBS de referência (%)')}${inPct('ibsRef', 'IBS de referência — 2029+ (%)')}${inPct('reducaoCbs2728', 'Redução da CBS 2027–2028 (p.p. %)')}
          ${inPct('ibsTeste', 'IBS de teste 2027–2028 (%)')}${inPct('icmsNominal', 'ICMS nominal (%)')}${inPct('reducaoBaseIcms', 'Redução da base do ICMS (%)')}
          ${inPct('reducaoSetorial', 'Redução setorial IBS/CBS (%)')}${inPct('pisNaoCumulativo', 'PIS/COFINS não cumulativo (%)')}${inPct('pisCumulativo', 'PIS/COFINS cumulativo (%)')}
          <div class="field"><label>Regime PIS/COFINS (2026)</label><select class="inp" ${dis} onchange="rfPfParam('regimePis',this.value)"><option value="nao_cumulativo" ${P.regimePis !== 'cumulativo' ? 'selected' : ''}>Não cumulativo</option><option value="cumulativo" ${P.regimePis === 'cumulativo' ? 'selected' : ''}>Cumulativo</option></select></div>
          <div class="field"><label>IBS/CBS entram na base do ICMS (2027+)?</label><select class="inp" ${dis} onchange="rfPfParam('ibsCbsNaBaseIcms',this.value==='S')"><option value="S" ${P.ibsCbsNaBaseIcms ? 'selected' : ''}>Sim</option><option value="N" ${!P.ibsCbsNaBaseIcms ? 'selected' : ''}>Não</option></select></div>
        </div></div></div>
    <div class="card" style="margin-bottom:14px"><div class="hd"><div><h3>Transição 2026–2033</h3><div class="desc">Regras de cada ano ligadas aos parâmetros de referência (como na aba Parâmetros da planilha). À direita, as alíquotas efetivas após reduções e o fator k.</div></div></div>
      <div class="bd" style="padding:0;overflow:auto"><table class="rf-tab"><thead><tr><th>Ano</th><th>Regra CBS</th><th>Regra IBS</th><th>Fração IBS (%)</th><th>ICMS (% da alíq.)</th><th>PIS/COFINS vigente</th><th>IBS/CBS somam ao total</th><th>CBS efetiva</th><th>IBS efetivo</th><th>ICMS (t)</th><th>PIS/COFINS (p)</th><th>k</th><th>Observação</th></tr></thead><tbody>${linhasAno}</tbody></table></div></div>
    <div class="card"><div class="hd"><h3>Histórico de versões</h3></div><div class="bd" style="font-size:12.5px">${(pf.hist || []).slice(-8).reverse().map((x) => `<div>v${x.versao} · ${new Date(x.em).toLocaleString('pt-BR')} · ${rfEsc(x.por)} · ${rfEsc(x.o)}</div>`).join('') || '<span class="muted">Sem alterações desde a importação da planilha.</span>'}</div></div>
    </div></div>`;
}
function rfPfAtual() { return DB.reformaPerfis.find((p) => p.id === RF.pfSel); }
function rfPfVersao(pf, o) { pf.versao = (pf.versao || 1) + 1; (pf.hist || (pf.hist = [])).push({ versao: pf.versao, em: new Date().toISOString(), por: SESSION.nome, o }); }
function rfPfParam(k, v, ehPct) {
  if (!can('editar')) return; const pf = rfPfAtual(); let val = v;
  if (ehPct) { const n = ReformaDados.numBR(v); if (n === null || isNaN(n)) { alert('Percentual inválido.'); render(); return; } val = ReformaMotor.num(ReformaMotor.d(n).div(100)); }
  pf.params[k] = val; rfPfVersao(pf, k + ' = ' + (ehPct ? v + '%' : v)); rfHist('perfil fiscal alterado', pf.nome, k); save(); render();
}
function rfPfMeta(k, v) { if (!can('editar')) return; const pf = rfPfAtual(); pf[k] = String(v).trim(); save(); render(); }
function rfPfAno(i, k, v) {
  if (!can('editar')) return; const pf = rfPfAtual(); const a = pf.anos[i];
  if (k === 'pisVigente' || k === 'somaTotal') a[k] = !!v;
  else if (k === 'fracaoIbs' && String(v).trim().toLowerCase() === 'teste') a.fracaoIbs = 'teste';
  else if (k === 'cbs.tipo' || k === 'ibs.tipo') { const q = k.split('.')[0]; a[q] = { tipo: v, valor: a[q].valor || 0 }; }
  else { const n = ReformaDados.numBR(v); if (n === null || isNaN(n)) { alert('Valor inválido.'); render(); return; } const fr = ReformaMotor.num(ReformaMotor.d(n).div(100));
    if (k.endsWith('.valor')) a[k.split('.')[0]].valor = fr; else a[k] = fr; }
  rfPfVersao(pf, a.ano + ': ' + k + ' = ' + v); save(); render();
}
function rfPfNovo(daPlanilha) {
  if (!can('editar')) return; const base = daPlanilha ? ReformaMotor.perfilPlanilha() : JSON.parse(JSON.stringify(rfPfAtual()));
  const nome = prompt('Nome do novo perfil (ex.: SP — 18%):', daPlanilha ? base.nome : base.nome + ' (cópia)'); if (nome === null) return;
  const pf = Object.assign(base, { id: 'rfp' + uid(), nome: nome.trim() || base.nome, versao: 1, hist: [] }); DB.reformaPerfis.push(pf); RF.pfSel = pf.id; rfHist('perfil fiscal criado', pf.nome); save(); render();
}
function rfPfAplicarTudo(id) {
  if (!can('editar')) return; const pf = DB.reformaPerfis.find((p) => p.id === id);
  if (!confirm(`Aplicar o perfil "${pf.nome}" a TODA a tabela? (vira o padrão e remove perfis específicos de linhas)`)) return;
  DB.reformaCfg.perfilPadraoId = id; DB.reformaAjustes.forEach((aj) => Object.values(aj.porComb || {}).forEach((o) => { delete o.perfilId; }));
  rfHist('perfil aplicado a toda a tabela', pf.nome); save(); render();
}
function rfPfExcluir(id) {
  const pf = DB.reformaPerfis.find((p) => p.id === id); const usado = id === DB.reformaCfg.perfilPadraoId || (RF_MODELOS || rfModelos()).some((m) => ReformaDados.variantes(m).some((v) => ReformaDados.resolver(m, v.tamanho, v.cor.codigo, 'perfilId').valor === id));
  if (usado) { alert('Este perfil está em uso (padrão da tabela ou aplicado a linhas). Aplique outro perfil antes de excluir.'); return; }
  if (!confirm(`Excluir o perfil "${pf.nome}"?`)) return; DB.reformaPerfis = DB.reformaPerfis.filter((p) => p.id !== id); RF.pfSel = null; save(); render();
}

/* ======================= EXPORTAR ======================= */
function rfExportar(tipo, soSel) {
  let linhas = RF.aberta ? RF.aberta.linhas : rfLinhas();
  if (soSel) linhas = linhas.filter((l) => RF.sel.has(l.key));
  const cfg = RF.aberta ? RF.aberta.cfg : DB.reformaCfg; const data = new Date().toISOString().slice(0, 10);
  if (tipo === 'comercial') baixarXlsx(ReformaDados.aoaComercial(linhas, 'Tecido / medida'), `tabela-b2b-reforma-${data}.xlsx`, 'Tabela B2B');
  else baixarXlsx(ReformaDados.aoaInterno(linhas, cfg, 'Tecido / medida'), `reforma-interno-${data}.xlsx`, 'Interno');
}

/* ======================= TABELAS SALVAS ======================= */
function rfSalvarTabela() {
  if (!can('editar')) return; const nome = prompt('Nome da tabela (ex.: Tabela B2B 2027 — preservar margem):', `Tabela ${DB.reformaCfg.anoFuturo} — ${RF_POL[DB.reformaCfg.politicaPadrao]}`); if (nome === null) return;
  const linhas = rfLinhas(), usados = [...new Set(linhas.map((l) => l.perfilId))];
  const enxuta = (l) => ({ key: l.key, skuReal: l.skuReal, skuBase: l.skuBase, modelo: l.modelo, tamanho: l.tamanho, cor: l.cor, ativo: l.ativo, perfilId: l.perfilId, perfilNome: l.perfilNome, perfilVersao: l.perfilVersao,
    politica: l.politica, base: l.base, tipo: l.tipo, custoAtual: l.custoAtual, custoFuturo: l.custoFuturo, desp: l.desp, precoAtual: l.precoAtual, Latual: l.Latual, margemAtual: l.margemAtual, meta: l.meta,
    sugerido: l.sugerido, varR: l.varR, varP: l.varP, margemFutura: l.margemFutura, resultadoFuturo: l.resultadoFuturo, status: l.status, pendencias: l.pendencias, mensagens: l.mensagens });
  const t = { id: 'rft' + uid(), nome: nome.trim() || 'Tabela', em: new Date().toISOString(), por: SESSION.nome, cfg: JSON.parse(JSON.stringify(DB.reformaCfg)),
    premissas: DB.reformaPerfis.filter((p) => usados.includes(p.id)).map((p) => ({ id: p.id, nome: p.nome, versao: p.versao || 1, origem: p.origem, vigencia: p.vigencia, params: JSON.parse(JSON.stringify(p.params)), anos: JSON.parse(JSON.stringify(p.anos)) })),
    linhas: linhas.map(enxuta) };
  DB.reformaTabelas.push(t); rfHist('tabela salva', t.nome, linhas.length + ' linha(s)'); save(); RF.aba = 'salvas'; render();
}
function rfTabSalvas() {
  const ed = can('editar'), T = DB.reformaTabelas.slice().sort((a, b) => (b.em > a.em ? 1 : -1));
  if (RF.aberta) {
    const t = RF.aberta;
    const rows = t.linhas.map((l) => `<tr class="${l.ativo ? '' : 'rf-inativa'}"><td>${rfEsc(l.skuReal || l.skuBase)}</td><td>${rfEsc(l.modelo)}</td><td>${rfEsc(l.tamanho)}</td><td>${rfEsc(l.cor.nome || '—')}</td><td class="num">${rfM(l.custoAtual)}</td><td class="num">${rfM(l.precoAtual)}</td><td class="num">${rfP(l.margemAtual)}</td><td class="num"><b>${rfM(l.sugerido)}</b></td><td class="num">${l.varR == null ? '—' : rfM(l.varR)}</td><td class="num">${rfP(l.varP)}</td><td class="num">${rfP(l.margemFutura)}</td><td>${rfStatusTag(l.status)}</td></tr>`).join('');
    return `<div class="card" style="margin-bottom:14px"><div class="hd"><div><h3>📄 ${rfEsc(t.nome)}</h3><div class="desc">Salva em ${new Date(t.em).toLocaleString('pt-BR')} por ${rfEsc(t.por)} · cenário ${t.cfg.anoAtual} → ${t.cfg.anoFuturo} · ${rfEsc(RF_POL[t.cfg.politicaPadrao] || '')} · premissas: ${t.premissas.map((p) => rfEsc(p.nome) + ' v' + p.versao).join(', ')}</div></div>
      <div class="row" style="gap:6px"><button class="btn sm" onclick="rfExportar('comercial')">⬇ Comercial</button><button class="btn sm" onclick="rfExportar('interno')">⬇ Interno</button>${ed ? `<button class="btn sm" onclick="rfRestaurarCenario()">Usar este cenário na tabela</button>` : ''}<button class="btn sm" onclick="rfFecharTabela()">✕ Fechar</button></div></div>
      <div class="bd" style="padding:0;max-height:70vh;overflow:auto"><table class="rf-tab"><thead><tr><th>SKU</th><th>Modelo</th><th>Tamanho</th><th>Tecido / medida</th><th>Custo</th><th>Preço atual</th><th>Margem atual</th><th>Preço sugerido</th><th>Var. R$</th><th>Var. %</th><th>Margem futura</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }
  return `<div class="card"><div class="hd"><div><h3>Tabelas salvas</h3><div class="desc">Cada tabela guarda os preços calculados e a versão das premissas fiscais usadas.</div></div>${ed ? `<button class="btn sm primary" onclick="rfSalvarTabela()">💾 Salvar tabela atual</button>` : ''}</div>
    <div class="bd" style="padding:0"><table class="rf-tab"><thead><tr><th>Nome</th><th>Salva em</th><th>Por</th><th>Cenário</th><th>Premissas</th><th>Linhas</th><th></th></tr></thead><tbody>
    ${T.map((t) => `<tr><td><b>${rfEsc(t.nome)}</b></td><td>${new Date(t.em).toLocaleString('pt-BR')}</td><td>${rfEsc(t.por)}</td><td>${t.cfg.anoAtual} → ${t.cfg.anoFuturo} · ${rfEsc((RF_POL[t.cfg.politicaPadrao] || '').split(' · ')[1] || '')}</td><td>${t.premissas.map((p) => rfEsc(p.nome) + ' v' + p.versao).join(', ')}</td><td>${t.linhas.length}</td>
      <td style="white-space:nowrap"><button class="btn sm primary" onclick="rfAbrirTabela('${t.id}')">Abrir</button>${ed ? ` <button class="btn sm danger" onclick="rfExcluirTabela('${t.id}')">🗑</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted" style="padding:16px">Nenhuma tabela salva.</td></tr>'}</tbody></table></div></div>`;
}
function rfAbrirTabela(id) { RF.aberta = DB.reformaTabelas.find((t) => t.id === id) || null; render(); }
function rfFecharTabela() { RF.aberta = null; render(); }
function rfRestaurarCenario() { if (!can('editar') || !RF.aberta) return; const c = RF.aberta.cfg; ['anoAtual', 'anoFuturo', 'politicaPadrao', 'baseMargemPadrao', 'creditavelCliente'].forEach((k) => { if (c[k] !== undefined) DB.reformaCfg[k] = c[k]; });
  if (DB.reformaPerfis.some((p) => p.id === c.perfilPadraoId)) DB.reformaCfg.perfilPadraoId = c.perfilPadraoId; RF.aberta = null; RF.aba = 'tabela'; save(); render(); }
function rfExcluirTabela(id) { const t = DB.reformaTabelas.find((x) => x.id === id); if (!t || !confirm(`Excluir a tabela salva "${t.nome}"?`)) return; DB.reformaTabelas = DB.reformaTabelas.filter((x) => x.id !== id); save(); render(); }
