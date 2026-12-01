import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { identificarProdutos } from '../../supabase/functions/recebimento/identificacao';
import { conferirItens } from '../../supabase/functions/recebimento/conferencia';

function chave() {
  const prefix = `3526111234567800019055001000000123110000000`;
  let soma = 0, peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(prefix[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const resto = soma % 11;
  return prefix + (resto <= 1 ? 0 : 11 - resto);
}
const xml = (k: string) => `<?xml version="1.0"?><nfeProc><NFe><infNFe versao="4.00" Id="NFe${k}"><ide><nNF>123</nNF><serie>1</serie><dhEmi>2026-11-30T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000190</CNPJ><xNome>DOCES &amp; CIA LTDA</xNome></emit>
<det nItem="1"><prod><cProd>A10</cProd><cEAN>7891000100103</cEAN><xProd>BALA CX 12</xProd><uCom>CX</uCom><qCom>10.0000</qCom><vUnCom>24.00</vUnCom><vProd>240.00</vProd><cEANTrib>7891000100103</cEANTrib><uTrib>UN</uTrib><qTrib>120.0000</qTrib></prod></det>
<det nItem="2"><prod><cProd>B20</cProd><cEAN>SEM GTIN</cEAN><xProd>PIRULITO NOVO</xProd><uCom>UN</uCom><qCom>5</qCom><vUnCom>2</vUnCom><vProd>10</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>UN</uTrib><qTrib>5</qTrib></prod></det>
<total><ICMSTot><vNF>250.00</vNF></ICMSTot></total><cobr><dup><nDup>001</nDup><dVenc>2026-12-28</dVenc><vDup>250.00</vDup></dup></cobr></infNFe></NFe></nfeProc>`;

function harness({ config, relatorios, recs = [] as Record<string, unknown>[] }: { config: Record<string, unknown>; relatorios: Record<string, Record<string, unknown>[]>; recs?: Record<string, unknown>[] }) {
  const writes: { table: string; operation: string; payload: any }[] = [];
  const tables: Record<string, Record<string, unknown>[]> = { user_roles: [{ user_id: 'user-1', role: 'supervisor' }], user_store_access: [{ id: 'a', user_id: 'user-1', store_id: 'store-1', approved: true }], recebimento_config: [{ store_id: 'store-1', ...config }], recebimentos: recs, recebimento_criterios: [] };
  const consultarRelatorioLoja = vi.fn(async ({ relatorio }: { relatorio: string }) => relatorio in relatorios ? { ok: true, dados: relatorios[relatorio] } : { ok: false, dados: [], erro: 'API DIRECTOR 404: relatorio nao encontrado' });
  const db = { auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) }, from: (table: string) => {
    const filters: [string, unknown][] = []; let last: any = null;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every(([k, v]) => String(r[k]) === String(v)));
    const q: Record<string, any> = { select: () => q, eq: (k: string, v: unknown) => { filters.push([k, v]); return q; }, in: () => q, is: () => q, limit: () => q,
      maybeSingle: async () => ({ data: rows()[0] ?? null }), single: async () => ({ data: last ?? rows()[0] ?? null }),
      upsert: (payload: any) => { writes.push({ table, operation: 'upsert', payload }); last = { id: 'rec-1', ...payload }; return q; },
      insert: (payload: any) => { writes.push({ table, operation: 'insert', payload }); return q; },
      update: (payload: any) => { writes.push({ table, operation: 'update', payload }); return q; },
      delete: () => q, then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows() }).then(resolve) };
    return q; } };
  const source = readFileSync('supabase/functions/recebimento/index.ts', 'utf8').replace(/^import .*;\s*$/gm, '');
  let handler: (r: Request) => Promise<Response> = async () => new Response();
  const exports: Record<string, any> = {};
  const fetchMock = vi.fn(async () => new Response('{}'));
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Response, Request, TextDecoder, Uint8Array, atob, fetch: fetchMock, corsHeaders: {}, console,
    Deno: { env: { get: () => 'test' }, serve: (fn: typeof handler) => { handler = fn; } }, createClient: () => db, consultarRelatorioLoja, identificarProdutos, conferirItens });
  const call = async (body: Record<string, unknown>) => { const r = await handler(new Request('https://x.test', { method: 'POST', body: JSON.stringify({ store_id: 'store-1', ...body }) })); return { status: r.status, body: await r.json() }; };
  return { call, writes, consultarRelatorioLoja, fetchMock, exports, tables };
}
const visual = { xml_origem: 'upload', usa_pedido: false, exigir_pedido: false, entrada_automatica: false };
const rels = { nfe_recebida_por_chave: [], fornecedor_por_cnpj: [{ codfornec: 77, status: 'A', nome: 'DOCES' }], produto_por_ean: [{ codproduto: 4521, descricao: 'BALA', eans_cadastro: '7891000100103' }] };

describe('recebimento com XML enviado ao Hub (loja sem caixa de NF-e)', () => {
  it('sem XML pede o arquivo', async () => {
    const h = harness({ config: visual, relatorios: rels }); const r = await h.call({ acao: 'validar', chave: chave() });
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ estado: 'AGUARDANDO_NFE', precisa_xml: true });
    expect(h.consultarRelatorioLoja).toHaveBeenCalledWith(expect.objectContaining({ relatorio: 'nfe_recebida_por_chave', params: { chave: chave(), chave_nfe: chave() } }));
  });
  it('recusa XML de outra nota', async () => {
    const h = harness({ config: visual, relatorios: rels }); const outra = chave().slice(0, 43) + ((Number(chave()[43]) + 1) % 10);
    const r = await h.call({ acao: 'validar', chave: chave(), xml: xml(outra) }); expect(r.status).toBe(400);
  });
  it('valida com XML: fecha critérios 3 e 4 sem pedido, calcula fator e aponta item sem cadastro', async () => {
    const h = harness({ config: visual, relatorios: rels }); const r = await h.call({ acao: 'validar', chave: chave(), xml: xml(chave()) });
    expect(r.status).toBe(200); expect(r.body.estado).toBe('EM_CONTAGEM');
    const c = Object.fromEntries(r.body.criterios.map((x: any) => [x.criterio, x]));
    expect(c[1].resultado).toBe('OK'); expect(c[3].resultado).toBe('AVISO'); expect(c[3].detalhe.itens_sem_cadastro).toHaveLength(1);
    expect(c[4].resultado).toBe('OK'); expect(c[4].detalhe.vencimentos_nota[0]).toMatchObject({ vencimento: '2026-12-28', valor: 250 }); expect(c[5].resultado).toBe('PENDENTE');
    const itens = h.writes.filter((w) => w.table === 'recebimento_itens' && w.operation === 'insert').flatMap((w) => w.payload);
    expect(itens[0]).toMatchObject({ seq_xml: 1, codproduto: 4521, fator: 12, situacao_pedido: 'OK' });
    expect(itens[1]).toMatchObject({ seq_xml: 2, codproduto: null, fator: 1, situacao_pedido: 'NAO_CASADO' });
    const up = h.writes.find((w) => w.table === 'recebimentos' && w.operation === 'upsert')!.payload;
    expect(up).toMatchObject({ nome_emitente: 'DOCES & CIA LTDA', numero_nf: 123, total_nf: 250, data_emissao: '2026-11-30' }); expect(up.xml_nfe).toContain('<infNFe');
    expect(h.consultarRelatorioLoja.mock.calls.map((x: any) => x[0].relatorio)).not.toContain('pedidos_abertos_fornecedor');
    expect(h.consultarRelatorioLoja.mock.calls.map((x: any) => x[0].relatorio)).not.toContain('nfe_recebida_itens');
  });
  it('nota já lançada no ERP volta como entrada confirmada', async () => {
    const h = harness({ config: visual, relatorios: { ...rels, nfe_recebida_por_chave: [{ idnotafiscal_entrada: 9001, dtentrada: '2026-12-01' }] } });
    const r = await h.call({ acao: 'validar', chave: chave(), xml: xml(chave()) }); expect(r.body.estado).toBe('ENTRADA_CONFIRMADA');
  });
  it('reaproveita o XML já salvo ao revalidar', async () => {
    const h = harness({ config: visual, relatorios: rels, recs: [{ id: 'rec-1', store_id: 'store-1', chave: chave(), estado: 'BLOQUEADA', xml_nfe: xml(chave()) }] });
    const r = await h.call({ acao: 'validar', chave: chave() }); expect(r.body.estado).toBe('EM_CONTAGEM');
  });
  it('aprovar não chama a entrada automática do WebSac', async () => {
    const h = harness({ config: { ...visual, entrada_automatica: true }, relatorios: rels, recs: [{ id: 'rec-1', store_id: 'store-1', chave: chave(), estado: 'EM_CONTAGEM' }] });
    h.tables.recebimento_criterios = [1, 2, 3, 4, 5].map((n) => ({ recebimento_id: 'rec-1', criterio: n, nome: 'X', resultado: 'OK' }));
    const r = await h.call({ acao: 'aprovar', recebimento_id: 'rec-1' }); expect(r.status).toBe(200); expect(r.body.estado).toBe('APROVADA'); expect(h.fetchMock).not.toHaveBeenCalled();
  });
  it('fatorXml só aceita razão inteira maior que 1', () => {
    const { exports } = harness({ config: visual, relatorios: rels });
    expect(exports.fatorXml({ qCom: 10, qTrib: 120, uCom: 'CX', uTrib: 'UN' })).toBe(12);
    expect(exports.fatorXml({ qCom: 2, qTrib: 18.5, uCom: 'CX', uTrib: 'KG' })).toBe(1);
    expect(exports.fatorXml({ qCom: 5, qTrib: 5, uCom: 'UN', uTrib: 'UN' })).toBe(1);
  });
  it('usa o código do fornecedor como código de barras quando a nota vem SEM GTIN', async () => {
    const { exports } = harness({ config: visual, relatorios: rels });
    expect(exports.eanDoCodigoFornecedor('7891097101892')).toBe('7891097101892');
    expect(exports.eanDoCodigoFornecedor('17891097000710')).toBe('7891097000713');
    expect(exports.eanDoCodigoFornecedor('7891097101893')).toBe('');
    expect(exports.eanDoCodigoFornecedor('A10')).toBe('');
    expect(exports.eanDoCodigoFornecedor('328')).toBe('');
    const x = xml(chave()).replace('<cProd>B20</cProd>', '<cProd>17891097000710</cProd>');
    const h = harness({ config: visual, relatorios: { ...rels, produto_por_ean: [] } }); await h.call({ acao: 'validar', chave: chave(), xml: x });
    const itens = h.writes.filter((w) => w.table === 'recebimento_itens' && w.operation === 'insert').flatMap((w) => w.payload);
    expect(itens[1]).toMatchObject({ seq_xml: 2, cprod: '17891097000710', ean: '7891097000713', codproduto: null });
    expect(h.consultarRelatorioLoja).toHaveBeenCalledWith(expect.objectContaining({ relatorio: 'produto_por_ean', params: { ean: '7891097000713' } }));
  });
  it('loja WebSac continua igual (sem config nova)', async () => {
    const b64 = Buffer.from(xml(chave())).toString('base64');
    const h = harness({ config: {}, relatorios: { ...rels, nfe_recebida_por_chave: [{ idnfeestabelec: 5, numnotafiscal: 123, serie: '1', nome_emitente: 'DOCES', total: 250, idnotafiscal_entrada: null, xmlnfe_b64: b64 }], pedidos_abertos_fornecedor: [], nfe_recebida_itens: [] } });
    const r = await h.call({ acao: 'validar', chave: chave() }); expect(r.status).toBe(200); expect(r.body.estado).toBe('BLOQUEADA');
    const c = Object.fromEntries(r.body.criterios.map((x: any) => [x.criterio, x])); expect(c[3].resultado).toBe('BLOQUEIO'); expect(c[4].resultado).toBe('PENDENTE');
    const itens = h.writes.filter((w) => w.table === 'recebimento_itens' && w.operation === 'insert').flatMap((w) => w.payload); expect(itens[0].fator).toBe(1);
  });
});
