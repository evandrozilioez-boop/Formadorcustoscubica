// Testes do catálogo/grade, herança, linhas, importação e recálculo em lote — Precificação Reforma
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../public/reforma/motor.js');
const R = require('../../public/reforma/dados.js');

const perfil = Object.assign(M.perfilPadrao(), { id: 'pf1', versao: 1 });
const ctx = (extra) => Object.assign({ perfis: { pf1: perfil }, perfilPadraoId: 'pf1', anoAtual: 2026, anoFuturo: 2027, politicaPadrao: 'B', baseMargemPadrao: 'P' }, extra || {});
const grade = (o) => R.novoModelo(Object.assign({ skuBase: '00123', modelo: 'Sofá Verona', tamanhos: ['1,60', '1,80', '2,00', '2,20'], cores: [{ codigo: '010', nome: 'Cinza' }, { codigo: '020', nome: 'Bege' }, { codigo: '030', nome: 'Azul' }, { codigo: '040', nome: 'Verde' }] }, o || {}));

test('grade completa: 4 tamanhos × 4 cores = 16 combinações; identificação SKU-base + tamanho + cor', () => {
  const m = grade(); const vs = R.variantes(m);
  assert.equal(vs.length, 16);
  assert.equal(vs[0].key, '00123|1,60|010');
  assert.ok(vs.every((v) => v.ativo));
  R.definir(m, { tipo: 'todas' }, 'custoAtual', 8.3); R.definir(m, { tipo: 'todas' }, 'precoAtual', 16.41);
  R.definir(m, { tipo: 'todas' }, 'despFixa', 0); R.definir(m, { tipo: 'todas' }, 'despVar', 0);
  const linhas = R.calcularTudo([m], ctx());
  assert.equal(linhas.length, 16);
  assert.ok(linhas.every((l) => l.sugerido === 15.99 && l.status === 'ok'), 'política B (preservar margem) = 15,99 em todas');
});

test('grade parcial e combinações desativadas ficam fora do cálculo e da exportação comercial', () => {
  const m = grade({ tamanhos: ['1,80', '2,00', '2,20'], cores: [{ codigo: '010' }, { codigo: '020' }] });
  assert.equal(R.variantes(m).length, 6);
  R.definir(m, { tipo: 'comb', tamanho: '2,20', cor: '020' }, 'ativo', false);
  R.definir(m, { tipo: 'cor', cor: '010' }, 'ativo', false);   // desativa a cor inteira
  ['custoAtual', 'precoAtual'].forEach((c, i) => R.definir(m, { tipo: 'todas' }, c, [8.3, 16.41][i]));
  R.definir(m, { tipo: 'todas' }, 'despFixa', 0); R.definir(m, { tipo: 'todas' }, 'despVar', 0);
  const linhas = R.calcularTudo([m], ctx());
  assert.deepEqual(linhas.filter((l) => l.ativo).map((l) => l.key), ['00123|1,80|020', '00123|2,00|020']);
  assert.ok(linhas.filter((l) => !l.ativo).every((l) => l.status === 'inativa' && l.sugerido == null));
  const com = R.aoaComercial(linhas); assert.equal(com.length, 1 + 2, 'exportação comercial só com as ativas');
});

test('sobrescrita por variante (inclusive zero) e origem do valor herdado', () => {
  const m = grade();
  R.definir(m, { tipo: 'todas' }, 'precoAtual', 16.41);
  R.definir(m, { tipo: 'tamanho', tamanho: '2,20' }, 'precoAtual', 19.9);
  R.definir(m, { tipo: 'cor', cor: '040' }, 'despVar', 0.03);
  R.definir(m, { tipo: 'comb', tamanho: '2,20', cor: '040' }, 'precoAtual', 21.5);
  R.definir(m, { tipo: 'comb', tamanho: '1,60', cor: '010' }, 'despVar', 0);   // zero explícito sobrescreve
  assert.deepEqual(R.resolver(m, '1,80', '010', 'precoAtual'), { valor: 16.41, origem: 'modelo' });
  assert.deepEqual(R.resolver(m, '2,20', '010', 'precoAtual'), { valor: 19.9, origem: 'tamanho' });
  assert.deepEqual(R.resolver(m, '2,20', '040', 'precoAtual'), { valor: 21.5, origem: 'combinação' });
  assert.deepEqual(R.resolver(m, '1,80', '040', 'despVar'), { valor: 0.03, origem: 'cor' });
  assert.deepEqual(R.resolver(m, '1,60', '010', 'despVar'), { valor: 0, origem: 'combinação' });
  assert.deepEqual(R.resolver(m, '1,80', '010', 'despVar'), { valor: null, origem: null }, 'sem informação ≠ zero');
  R.definir(m, { tipo: 'comb', tamanho: '2,20', cor: '040' }, 'precoAtual', undefined);
  assert.equal(R.resolver(m, '2,20', '040', 'precoAtual').origem, 'tamanho', 'remover sobrescrita volta a herdar');
});

test('custo: líquido apurado, pela compra (só aí deduz créditos) e futuro copiando o atual', () => {
  const m = grade({ tamanhos: ['1,80'], cores: [{ codigo: '010' }] });
  R.definir(m, { tipo: 'todas' }, 'custoAtual', 8.3);
  assert.deepEqual([R.custo(m, '1,80', '010', 'atual').valor, R.custo(m, '1,80', '010', 'futuro').valor, R.custo(m, '1,80', '010', 'futuro').copiado], [8.3, 8.3, true]);
  R.definir(m, { tipo: 'todas' }, 'custoFuturo', 9.1);
  assert.equal(R.custo(m, '1,80', '010', 'futuro').valor, 9.1);
  m.custoModo = 'compra';
  R.definir(m, { tipo: 'todas' }, 'compraAtual', { valor: 11.3, credIcms: 1.7, credIbsCbs: 1.3, credPis: 0, frete: 0, outros: 0 }); // 11,30 − 1,70 − 1,30 = 8,30
  assert.equal(R.custo(m, '1,80', '010', 'atual').valor, 8.3);
});

test('produto novo: custo + despesas + margem → preço (2027 = R$ 11,13 com margem 0)', () => {
  const m = grade({ tamanhos: ['1,80'], cores: [{ codigo: '010' }] });
  R.definir(m, { tipo: 'todas' }, 'custoAtual', 8.3); R.definir(m, { tipo: 'todas' }, 'margem', 0);
  R.definir(m, { tipo: 'todas' }, 'despFixa', 0); R.definir(m, { tipo: 'todas' }, 'despVar', 0);
  const [l] = R.calcularTudo([m], ctx());
  assert.equal(l.tipo, 'novo'); assert.equal(l.sugerido, 11.13);
});

test('políticas A/B/C na linha e pendências (despesa sem informação, preço fora do escopo)', () => {
  const m = grade({ tamanhos: ['1,80'], cores: [{ codigo: '010' }] });
  R.definir(m, { tipo: 'todas' }, 'custoAtual', 8.3); R.definir(m, { tipo: 'todas' }, 'precoAtual', 16.41);
  R.definir(m, { tipo: 'todas' }, 'despFixa', 0); R.definir(m, { tipo: 'todas' }, 'despVar', 0);
  const preco = (pol) => R.calcularTudo([m], ctx({ politicaPadrao: pol }))[0].sugerido;
  assert.deepEqual([preco('A'), preco('B'), preco('C')], [16.41, 15.99, 16.57]);
  R.definir(m, { tipo: 'todas' }, 'despVar', undefined);
  const l = R.calcularTudo([m], ctx())[0];
  assert.equal(l.status, 'pendente'); assert.ok(l.pendencias.includes('despesa variável')); assert.ok(Math.abs(l.Latual - 16.41 * (1 - 0.17) * (1 - 0.0925)) < 1e-9, 'receita líquida implícita disponível (preço − ICMS − PIS/COFINS sobre preço − ICMS)');
  R.definir(m, { tipo: 'todas' }, 'despVar', 0);
  // preço atual digitado COM IPI: sem a alíquota fica pendente; com ela, o IPI é retirado (IPI = alíquota × vProd)
  R.definir(m, { tipo: 'todas' }, 'precoAtual', 18.05); R.definir(m, { tipo: 'todas' }, 'precoComIpi', true);
  const l2 = R.calcularTudo([m], ctx())[0];
  assert.equal(l2.status, 'pendente'); assert.ok(l2.pendencias.includes('alíquota de IPI'));
  R.definir(m, { tipo: 'todas' }, 'ipi', 0.10);   // 2026: vProd = preço → 16,41 × 1,10 = 18,051
  const l3 = R.calcularTudo([m], ctx())[0];
  assert.ok(Math.abs(l3.precoAtual - 16.41) < 0.001 && l3.ipiRetirado > 1.63 && l3.ipiRetirado < 1.65, 'IPI retirado: ' + l3.precoAtual);
  assert.equal(l3.sugerido, 15.99, 'reprecifica sobre o preço sem IPI (18,05 ÷ 1,10 = 16,409)');
});

test('recálculo em lote ao mudar o perfil: todas as linhas vinculadas, sem mexer no preço atual digitado', () => {
  const pf2 = Object.assign(M.perfilPadrao(), { id: 'pf2', nome: 'SP 18%', versao: 1 }); pf2.params.icmsNominal = 0.18;
  const ms = [grade(), grade({ skuBase: '00456', modelo: 'Sofá Roma' })];
  ms.forEach((m) => { R.definir(m, { tipo: 'todas' }, 'custoAtual', 8.3); R.definir(m, { tipo: 'todas' }, 'precoAtual', 16.41); R.definir(m, { tipo: 'todas' }, 'despFixa', 0); R.definir(m, { tipo: 'todas' }, 'despVar', 0); });
  R.definir(ms[1], { tipo: 'todas' }, 'perfilId', 'pf2');   // aplica o perfil 2 ao grupo do modelo 00456
  const c = ctx({ perfis: { pf1: perfil, pf2 } });
  const antes = R.calcularTudo(ms, c);
  pf2.params.icmsNominal = 0.12; pf2.versao++;                // altera o perfil
  const depois = R.calcularTudo(ms, c);
  const lig = (ls) => ls.filter((l) => l.perfilId === 'pf2');
  assert.equal(lig(depois).length, 16);
  assert.ok(lig(depois).every((l, i) => l.sugerido !== lig(antes)[i].sugerido && l.precoAtual === 16.41 && l.perfilVersao === 2), 'linhas do perfil 2 recalculadas; preço atual intacto');
  assert.deepEqual(depois.filter((l) => l.perfilId === 'pf1').map((l) => l.sugerido), antes.filter((l) => l.perfilId === 'pf1').map((l) => l.sugerido), 'linhas do perfil 1 não mudam');
});

test('números em formato brasileiro', () => {
  assert.deepEqual(['1.234,56', '850', '0,5', '1.990', 'R$ 2.000,10', '30%', '', 'abc'].map(R.numBR), [1234.56, 850, 0.5, 1990, 2000.1, 30, null, NaN]);
});

test('importação CSV: zeros à esquerda, prévia por linha, duplicadas, existentes', () => {
  const csv = 'SKU base;Modelo;Tamanho;Cor (código);Cor (nome);SKU real da variante;Ativa (S/N);Custo líquido atual (R$);Custo líquido futuro (R$);Preço atual (R$);Margem desejada (%);Desp. fixa (% receita líquida);Desp. variável (% preço);Preço atual inclui IPI (S/N);IPI (%)\n'
    + '00123;Sofá Verona;1,80;010;Cinza;00123-180-010;S;850,00;;1.990,00;30;5;3;N;\n'
    + '00123;Sofá Verona;1,80;010;Cinza;;S;900;;;;;;;\n'                        // duplicada
    + '00789;Colchão;Casal;007;Branco;;S;abc;;;;;;;\n'                          // número inválido
    + '00789;Colchão;Queen;007;Branco;;S;1200;;;;;;S;\n';                        // preço com IPI sem alíquota
  const prev = R.validarImportacao(R.lerCSV(csv), []);
  assert.equal(prev.linhas.length, 4);
  assert.equal(prev.linhas[0].dados.skuBase, '00123'); assert.equal(prev.linhas[0].dados.corCodigo, '010'); assert.equal(prev.linhas[0].dados.skuReal, '00123-180-010');
  assert.equal(prev.linhas[0].dados.precoAtual, 1990); assert.equal(prev.linhas[0].dados.margem, 0.3); assert.equal(prev.linhas[0].dados.custoFuturo, undefined, 'vazio ≠ zero');
  assert.ok(prev.linhas[1].duplicada); assert.ok(prev.linhas[2].erros.some((e) => /inválido/.test(e))); assert.ok(prev.linhas[3].avisos.length);
  const modelos = []; const res = R.aplicarImportacao(modelos, prev, 'atualizar');
  assert.deepEqual([res.criados, res.comErro, res.modelosNovos], [2, 2, 2]);
  assert.equal(modelos[0].skuBase, '00123'); assert.equal(modelos[0].cores[0].codigo, '010');
  // reimportar com ação para códigos existentes
  const csv2 = 'SKU base;Tamanho;Cor (código);Preço atual (R$)\n00123;1,80;010;2.100,00\n';
  const p2 = R.validarImportacao(R.lerCSV(csv2), modelos);
  assert.ok(p2.linhas[0].existe);
  assert.equal(R.aplicarImportacao(modelos, p2, 'ignorar').ignorados, 1);
  R.aplicarImportacao(modelos, p2, 'atualizar');
  assert.equal(modelos[0].porComb['00123|1,80|010'].precoAtual, 2100); assert.equal(modelos[0].porComb['00123|1,80|010'].custoAtual, 850, 'atualizar mantém o que não veio');
  R.aplicarImportacao(modelos, R.validarImportacao(R.lerCSV(csv2), modelos), 'substituir');
  assert.equal(modelos[0].porComb['00123|1,80|010'].custoAtual, undefined, 'substituir limpa a combinação');
});

test('importação XLSX: códigos como texto preservam zeros à esquerda', () => {
  let XLSX; try { XLSX = require('xlsx'); } catch (e) { return; } // SheetJS opcional nos testes
  const ws = XLSX.utils.aoa_to_sheet(R.modeloImportacao());
  ['A2', 'D2', 'F2'].forEach((c) => { ws[c].t = 's'; ws[c].z = '@'; });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Modelo');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const ws2 = XLSX.read(buf, { type: 'buffer' }).Sheets.Modelo;
  const aoa = XLSX.utils.sheet_to_json(ws2, { header: 1, raw: false, defval: '' });
  const prev = R.validarImportacao(aoa, []);
  assert.equal(prev.linhas[0].dados.skuBase, '00123'); assert.equal(prev.linhas[0].dados.corCodigo, '010'); assert.equal(prev.linhas[0].dados.precoAtual, 1990);
});

test('itens da Precificação: produtos/variações, custo e preço da Precificação, despesas do markup, ajuste só na Reforma', () => {
  const produtos = [
    { id: 'p1', codigo: 'SOF-VER', modelo: 'Sofá Verona', familia: 'Sofás', variacoes: [
      { id: 'v1', tamanho: '1,80', tecido: 'A', custoTotal: 8.3, precoManual: 16.41 },
      { id: 'v2', tamanho: '1,80', tecido: 'B', custoTotal: 8.3, precoManual: '' , margemVar: 30 },
      { id: 'v3', tamanho: '2,00', tecido: 'A', custoTotal: 0 } ] },          // grade incompleta (sem 2,00 B)
    { id: 'p2', codigo: 'COL-01', modelo: 'Colchão', familia: 'Colchões', variacoes: [{ id: 'c1', tamanho: 'Casal', tecido: '—', medida: 'Casal', custoTotal: 500, precoManual: 990 }] } ];
  const ajustes = [];
  const op = { precoDe: (v) => (Number(v.precoManual) > 0 ? Number(v.precoManual) : (v.custoTotal > 0 ? 20 : 0)), despVar: 0, margemPadrao: 0.25, ajustes };
  const ms = R.modelosDeProdutos(produtos, op);
  const linhas = R.calcularTudo(ms, ctx());
  assert.equal(linhas.length, 4, 'só as variações que existem');
  const l1 = linhas.find((l) => l.variacaoId === 'v1');
  assert.deepEqual([l1.skuBase, l1.tamanho, l1.cor.nome, l1.custoAtual, l1.precoAtual, l1.sugerido], ['SOF-VER', '1,80', 'Classe A', 8.3, 16.41, 15.99]);
  assert.equal(R.resolver(ms[0], '1,80', 'A', 'precoAtual').origem, 'Precificação');
  assert.equal(R.resolver(ms[0], '1,80', 'A', 'despVar').origem, 'markup ativo');
  assert.equal(linhas.find((l) => l.variacaoId === 'v2').meta, 0.3, 'margem da variação na Precificação');
  assert.equal(linhas.find((l) => l.variacaoId === 'v3').status, 'pendente', 'sem custo: pendente');
  assert.equal(linhas.find((l) => l.variacaoId === 'c1').cor.nome, '', 'colchão: sem classe de tecido');
  // ajuste na Reforma (por variação) sobrescreve sem tocar a Precificação
  ajustes.push({ id: 'p1', porComb: {} });
  const ms2 = R.modelosDeProdutos(produtos, op);
  R.definir(ms2[0], { tipo: 'comb', tamanho: '1,80', cor: 'A' }, 'custoFuturo', 9);
  assert.equal(ajustes[0].porComb['p1|1,80|A'].custoFuturo, 9, 'ajuste gravado no registro da Reforma');
  assert.equal(produtos[0].variacoes[0].custoTotal, 8.3, 'Precificação intacta');
  const l1b = R.calcularTudo(ms2, ctx()).find((l) => l.variacaoId === 'v1');
  assert.deepEqual([l1b.custoAtual, l1b.custoFuturo], [8.3, 9]);
  assert.equal(R.aoaComercial(R.calcularTudo(ms2, ctx()), 'Tecido')[1][0], 'SOF-VER', 'SKU do produto na exportação');
});
