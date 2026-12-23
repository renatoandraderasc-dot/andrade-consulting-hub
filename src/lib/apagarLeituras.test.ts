import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const loja = "00000000-0000-0000-0000-000000000001";
const outra = "00000000-0000-0000-0000-000000000002";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-000000000003''::uuid';
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.admin',true),'true')='true'$$;
    CREATE FUNCTION public.is_demo_account() RETURNS boolean LANGUAGE sql AS $$SELECT coalesce(current_setting('test.demo',true),'false')='true'$$;
    CREATE TABLE stores(id uuid, name text);
    CREATE TABLE store_sync_jobs(store_id uuid,status text);
    CREATE TABLE relatorio_cache(id bigint,store_id uuid,relatorio text,params jsonb,fim date,linhas int,atualizado_em timestamptz);
    INSERT INTO stores VALUES ('${loja}','Cliente Teste'),('${outra}','Outro Cliente');
    INSERT INTO relatorio_cache VALUES
      (1,'${loja}','ranking_produtos','{"inicio":"2026-11-01","fim":"2026-11-01"}',NULL,3,now()),
      (2,'${outra}','ranking_produtos','{"inicio":"2026-11-01","fim":"2026-11-01"}',NULL,4,now()),
      (3,'${loja}','kpis_periodo','{"inicio":"2026-11-01","fim":"2026-11-30"}',NULL,1,now()),
      (4,'${loja}','ranking_produtos','{"inicio":"2026-10-01","fim":"2026-12-01"}',NULL,5,now());`);
  const sql = readFileSync("drizzle/migrations/0109_admin_apagar_leituras_cliente.sql", "utf8")
    .replace("public.is_demo_user(auth.uid())", "public.is_demo_account()");
  await db.exec(sql);
});
afterAll(async () => { await db.close(); });
const previa = async () => (await db.query<{ resultado: { leituras: number; token: string } }>(
  "SELECT public.admin_apagar_leituras_cliente($1,'ranking_produtos','2026-11-01','2026-11-30') resultado", [loja])).rows[0].resultado;

it("prévia não apaga e inclui só cliente, relatório e leituras inteiramente dentro do período", async () => {
  expect((await previa()).leituras).toBe(1);
  expect((await db.query("SELECT * FROM relatorio_cache")).rows).toHaveLength(4);
});
it("bloqueia usuário comum e conta de demonstração", async () => {
  await db.exec("SET test.admin='false'");
  await expect(previa()).rejects.toThrow(/Sem permissão/);
  await db.exec("SET test.admin='true'; SET test.demo='true'");
  await expect(previa()).rejects.toThrow(/Sem permissão/);
  await db.exec("SET test.demo='false'");
});
it("bloqueia enquanto há uma carga do cliente", async () => {
  await db.query("INSERT INTO store_sync_jobs VALUES($1,'running')", [loja]);
  await expect(previa()).rejects.toThrow(/carga/);
  await db.exec("DELETE FROM store_sync_jobs");
});
it("recusa prévia desatualizada e nome de outro cliente", async () => {
  const p = await previa();
  await expect(db.query("SELECT public.admin_apagar_leituras_cliente($1,'ranking_produtos','2026-11-01','2026-11-30',$2,'Outro Cliente')", [loja,p.token])).rejects.toThrow(/confirmação/);
  await db.exec("UPDATE relatorio_cache SET atualizado_em=now()+interval '1 second' WHERE id=1");
  await expect(db.query("SELECT public.admin_apagar_leituras_cliente($1,'ranking_produtos','2026-11-01','2026-11-30',$2,'Cliente Teste')", [loja,p.token])).rejects.toThrow(/prévia/);
});
it("confirmação atual apaga apenas as leituras previstas", async () => {
  const p = await previa();
  await db.query("SELECT public.admin_apagar_leituras_cliente($1,'ranking_produtos','2026-11-01','2026-11-30',$2,'Cliente Teste')", [loja,p.token]);
  expect((await db.query<{id:number}>("SELECT id FROM relatorio_cache ORDER BY id")).rows.map((r) => r.id)).toEqual([2,3,4]);
});