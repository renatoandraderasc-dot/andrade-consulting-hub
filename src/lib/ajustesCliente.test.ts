import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { camposAjustaveis, numeroAjuste, valorAjuste, type PaginaAjustes } from "./ajustesCliente";

const loja = "00000000-0000-0000-0000-000000000001";
const outra = "00000000-0000-0000-0000-000000000002";
const id = "00000000-0000-0000-0000-000000000004";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-000000000003''::uuid';
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.admin',true),'true')='true'$$;
    CREATE FUNCTION public.is_demo_account() RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.demo',true),'false')='true'$$;
    CREATE TABLE stores(id uuid, name text);
    CREATE TABLE store_sync_jobs(store_id uuid,status text);
    CREATE TABLE relatorio_cache(id bigint,store_id uuid,relatorio text,params jsonb,params_chave text,fim date,linhas int,dados jsonb,atualizado_em timestamptz);
    CREATE TABLE store_daily_metrics(id uuid,store_id uuid,date date,department text,meta_vendas numeric,realizado_vendas numeric,meta_lucro numeric,realizado_lucro numeric,meta_margem_pct numeric,realizado_margem_pct numeric,meta_volume numeric,realizado_volume numeric,meta_mix numeric,realizado_mix numeric);
    CREATE TABLE store_metrics(id uuid,store_id uuid,year int,month int,faturamento numeric,margem numeric,meta_faturamento numeric,clientes int,ticket_medio numeric,updated_at timestamptz);
    INSERT INTO stores VALUES ('${loja}','Cliente Teste'),('${outra}','Outro Cliente');
    INSERT INTO relatorio_cache VALUES (1,'${loja}','ranking_produtos','{"inicio":"2026-11-01","fim":"2026-11-01"}','chave','2026-11-01',2,'[{"codigo":123,"descricao":"Produto Teste","venda":"100.00","custo":50},{"codigo":456,"venda":200}]',now());
    INSERT INTO store_daily_metrics VALUES('${id}','${loja}','2026-11-01','PADARIA',100,80);
    INSERT INTO store_metrics VALUES('${id}','${loja}',2026,11,1000,25,1200,100,10,now());`);
  await db.exec(readFileSync("supabase/sql/admin_ajustes_cliente.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0112_proteger_ajustes_cliente_exclusao.sql", "utf8"));
}, 20000);
afterAll(async () => { await db.close(); });
async function ler(tipo = "diario", leitura: number | null = null) {
  return (await db.query<{ resultado: PaginaAjustes }>("SELECT public.admin_dados_edicao($1,$2,'2026-11-01','2026-11-30','ranking_produtos',0,$3,'') resultado", [loja,tipo,leitura])).rows[0].resultado;
}
async function ajustar(tipo: string, campo: string, valor: number, token: string, liberar = false, store = loja) {
  return db.query("SELECT public.admin_ajustar_dado_cliente($1,$2,$3,0,$4,$5,$6,'Cliente Teste',$7)", [store,tipo,tipo === "relatorio" ? "1" : id,campo,valor,token,liberar]);
}
it("aceita vírgula decimal e recusa texto ou milhares ambíguos", () => {
  expect(numeroAjuste("1234,56")).toBe(1234.56);
  expect(() => numeroAjuste("1.234,56")).toThrow();
  expect(() => numeroAjuste("NaN")).toThrow();
  expect(valorAjuste("margem", 27.9)).toBe("27,90%");
});
it("identidades e cadastro fiscal não entram como indicador editável", () => {
  expect(camposAjustaveis("relatorio", { codigo: 123, ean: "12345", ncm: "1234", custo: 5, venda: "10.2", descricao: "Texto" })).toEqual(["custo", "venda"]);
});
it("bloqueia usuários comuns, demonstração e ajustes de outro cliente", async () => {
  await db.exec("SET test.admin='false'"); await expect(ler()).rejects.toThrow(/Sem permissão/);
  await db.exec("SET test.admin='true'; SET test.demo='true'"); await expect(ler()).rejects.toThrow(/Sem permissão/);
  await db.exec("SET test.demo='false'");
  await expect(ajustar("diario","meta_vendas",110,(await ler()).rows[0].token,false,outra)).rejects.toThrow();
});
it("confirma uma meta, preserva realizado e protege somente o campo corrigido", async () => {
  const p = await ler();
  await ajustar("diario","meta_vendas",110,p.rows[0].token);
  await db.exec(`UPDATE store_daily_metrics SET meta_vendas=1,realizado_vendas=90 WHERE id='${id}'`);
  expect((await ler()).rows[0].valores).toMatchObject({ meta_vendas:110,realizado_vendas:90 });
  await expect(ajustar("diario","meta_vendas",120,p.rows[0].token)).rejects.toThrow(/mudou/);
});
it("liberação de meta permite nova importação sem mudar o valor imediatamente", async () => {
  await ajustar("diario","meta_vendas",0,(await ler()).rows[0].token,true);
  expect((await ler()).rows[0].valores?.meta_vendas).toBe(110);
  await db.exec(`UPDATE store_daily_metrics SET meta_vendas=120 WHERE id='${id}'`);
  expect((await ler()).rows[0].valores?.meta_vendas).toBe(120);
});
it("corrige realizado e indicador mensal existentes", async () => {
  await ajustar("diario","realizado_vendas",95,(await ler()).rows[0].token);
  expect((await ler()).rows[0].valores?.realizado_vendas).toBe(95);
  await ajustar("mensal","margem",27.97,(await ler("mensal")).rows[0].token);
  expect((await ler("mensal")).rows[0].valores?.margem).toBe(27.97);
});
it("corrige uma linha de relatório sem alterar as outras e preserva tipo texto", async () => {
  const p = await ler("relatorio",1);
  await expect(ajustar("relatorio","codigo",9,p.rows[0].token)).rejects.toThrow(/identidades/);
  await ajustar("relatorio","venda",125.5,p.rows[0].token);
  const depois = await ler("relatorio",1);
  expect(depois.rows[0].valores?.venda).toBe("125.5");
  expect(depois.rows[1].valores?.venda).toBe(200);
  await expect(db.exec("UPDATE relatorio_cache SET dados='[]' WHERE id=1")).rejects.toThrow(/protegido/);
  await ajustar("relatorio","",0,depois.rows[0].token,true);
  await db.exec("UPDATE relatorio_cache SET dados='[]' WHERE id=1");
});
it("carga em andamento impede salvar", async () => {
  await db.query("INSERT INTO store_sync_jobs VALUES($1,'running')",[loja]);
  await expect(ajustar("mensal","margem",30,(await ler("mensal")).rows[0].token)).rejects.toThrow(/carga/);
});
it("importação que apaga e recria não remove correções diárias ou mensais", async () => {
  await expect(db.exec(`DELETE FROM store_daily_metrics WHERE id='${id}'`)).rejects.toThrow(/protegido/);
  await expect(db.exec(`DELETE FROM store_metrics WHERE id='${id}'`)).rejects.toThrow(/protegido/);
  await db.exec(`INSERT INTO store_daily_metrics(id,store_id,date,department,meta_vendas) VALUES('00000000-0000-0000-0000-000000000005','${loja}','2026-11-02','PADARIA',100)`);
  await db.exec("DELETE FROM store_daily_metrics WHERE id='00000000-0000-0000-0000-000000000005'");
  expect((await ler()).rows).toHaveLength(1);
});