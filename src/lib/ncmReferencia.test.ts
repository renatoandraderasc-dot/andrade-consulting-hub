// Regras da referência de NCM no banco: testa a própria migration num Postgres em memória.
import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { normalizarEan, ncmDoFiscal } from "@/lib/conferenciaCadastro";

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [A1, A2, B, C, D, SEM] = [1, 2, 3, 4, 5, 6].map(id);
// Códigos de barras válidos
const E1 = "7891000100103", E2 = "7891910000197", E3 = "7894900011517", E4 = "7896004400914", E5 = "7622300862367";
const vr = (ncm: string) => ({ ncm1: Number(ncm.slice(0, 4)), ncm2: Number(ncm.slice(4, 6)), ncm3: Number(ncm.slice(6)) });
const linha = (codigo: string | number, ean: string, fiscal: unknown) => ({ codigo, codigo_barras: ean, fiscal });
const db = new PGlite();
const usuario = async (admin: boolean, lojas: string[], demo = false) =>
  db.exec(`SET test.admin='${admin}'; SET test.lojas='${lojas.join(",")}'; SET test.demo='${demo}';`);
const consultar = async (loja: string) => (await db.query<{ r: { referencias: { ean: string; ncm: string; qtd: number }[]; loja_na_referencia: boolean } }>(
  "SELECT public.ncm_referencia_consultar($1) r", [loja])).rows[0].r;
const mapa = (r: { referencias: { ean: string; ncm: string; qtd: number }[] }) => Object.fromEntries(r.referencias.map((x) => [`${x.ean}:${x.ncm}`, x.qtd]));

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-0000-0000-0000000000aa''::uuid';
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT current_setting('test.admin',true)='true'$$;
    CREATE FUNCTION public.is_demo_account() RETURNS boolean LANGUAGE sql AS $$SELECT current_setting('test.demo',true)='true'$$;
    CREATE FUNCTION public.tem_acesso_loja(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT current_setting('test.admin',true)='true' OR position($1::text in coalesce(current_setting('test.lojas',true),''))>0$$;
    CREATE TABLE stores(id uuid PRIMARY KEY, name text);
    CREATE TABLE relatorio_cache(id bigint,store_id uuid,relatorio text,dados jsonb,linhas int,atualizado_em timestamptz);
    INSERT INTO stores VALUES ('${A1}','Rede A - Loja 1'),('${A2}','Rede A - Loja 2'),('${B}','Loja B'),('${C}','Loja C'),('${D}','Loja D'),('${SEM}','Loja só com idncm');`);
  const inserir = (n: number, loja: string, quando: string, dados: unknown[]) =>
    db.query("INSERT INTO relatorio_cache VALUES ($1,$2,'inventario_abertura',$3::jsonb,$4,$5)", [n, loja, JSON.stringify(dados), dados.length, quando]);
  // A1 e A2 dividem o cadastro: mesmos códigos internos para os códigos de barras em comum.
  await inserir(1, A1, "2026-12-30", [linha(10, E1, vr("22021000")), linha(11, E2, vr("02012020")), linha(12, E3, vr("19053100")), linha(13, "149", vr("02013000")), linha(14, "2000000000008", vr("02013000"))]);
  await inserir(2, A2, "2026-12-30", [linha(10, E1, vr("22021000")), linha(11, E2, vr("02012020")), linha(12, E3, vr("19053100"))]);
  // Leitura antiga da loja B (ignorada) e a mais recente, com fiscal em texto JSON.
  await inserir(3, B, "2026-12-01", [linha(900, E1, '{"ncm":"99999999"}')]);
  await inserir(4, B, "2026-12-31", [linha(500, E1, '{"ncm":"22021000"}'), linha(501, E2, '{"ncm":"02013000"}'), linha(502, `000${E4}`, '{"ncm":"1905.31.00"}'), linha(503, E5, '{"ncm":"00000000"}')]);
  await inserir(5, C, "2026-12-31", [linha(70, E1, vr("22029900")), linha(71, E2, vr("02013000")), linha(72, E4, vr("19053100"))]);
  await inserir(6, D, "2026-12-31", [linha(1, E2, vr("02012020")), linha(2, E4, vr("19059090"))]);
  await inserir(7, SEM, "2026-12-31", [linha(1, E1, '{ "idncm" : 1360 }'), linha(2, E2, '{ "idncm" : 77 }')]);
  await db.exec(readFileSync("supabase/migrations/20261231150000_ncm_referencia.sql", "utf8"));
});
afterAll(async () => { await db.close(); });

it("banco e tela normalizam código de barras e NCM do mesmo jeito", async () => {
  const eans = ["7891000100103", "0007891000100103", "36000291452", "036000291452", "96385074", "96385075", "2000000000008", "20000004", "00000017", "149", "", "789.1000-100103", "7891000100104"];
  for (const e of eans) expect((await db.query<{ r: string | null }>("SELECT public.ncm_ref_ean($1) r", [e])).rows[0].r, e).toBe(normalizarEan(e));
  const fiscais: unknown[] = [{ ncm1: 201, ncm2: 20, ncm3: 20 }, { ncm1: 1601, ncm2: 0, ncm3: 0 }, { ncm1: 0, ncm2: 0, ncm3: 0 }, { ncm1: 12345, ncm2: 1, ncm3: 1 }, { ncm: "02101200" }, { ncm: "2202.10.00" },
    { ncm: "" }, { ncm: "00000000" }, { ncm: "2202" }, { idncm: 1360 }, '{"ncm":"02101200"}', '{ "idncm" : 1360 }', "não é json", [1]];
  for (const f of fiscais) expect((await db.query<{ r: string | null }>("SELECT public.ncm_ref_ncm($1::jsonb) r", [JSON.stringify(f)])).rows[0].r, JSON.stringify(f)).toBe(ncmDoFiscal(f));
});

it("usa só a leitura mais recente de cada loja e ignora códigos internos, de balança e NCM zerado", async () => {
  const r = (await db.query<{ ean: string; ncm: string; qtd: number }>("SELECT ean, ncm, qtd FROM ncm_referencia ORDER BY ean, ncm")).rows;
  expect(r.find((x) => x.ncm === "99999999")).toBeUndefined();
  expect(r.find((x) => x.ncm === "02013000" && x.ean !== E2)).toBeUndefined();
  expect(r.find((x) => x.ean === E5)).toBeUndefined();
  expect(r.find((x) => x.ean === E4 && x.ncm === "19053100")?.qtd).toBe(2); // 000+EAN na loja B conta como o mesmo código
});

it("lojas que dividem o cadastro contam como um só", async () => {
  const cad = (await db.query<{ store_id: string; cadastro: string }>("SELECT DISTINCT store_id, cadastro FROM ncm_referencia_loja")).rows;
  const de = (s: string) => cad.find((c) => c.store_id === s)?.cadastro;
  expect(de(A1)).toBe(de(A2));
  expect(new Set([de(A1), de(B), de(C), de(D), de(SEM)]).size).toBe(5);
  // E1 com 22021000: A1 + A2 (um cadastro) + B = 2, não 3.
  expect((await db.query<{ qtd: number }>("SELECT qtd FROM ncm_referencia WHERE ean=$1 AND ncm='22021000'", [E1])).rows[0].qtd).toBe(2);
});

it("a loja consultada e as que dividem cadastro com ela não contam como referência", async () => {
  await usuario(false, [A1, A2, B, SEM]);
  const a1 = mapa(await consultar(A1));
  // E1: fora o cadastro A, sobram B (22021000) e C (22029900).
  expect(a1[`${E1}:22021000`]).toBe(1);
  expect(a1[`${E1}:22029900`]).toBe(1);
  // E2: A usa 02012020; dos outros, só D usa o mesmo; B e C usam 02013000.
  expect(a1[`${E2}:02012020`]).toBe(1);
  expect(a1[`${E2}:02013000`]).toBe(2);
  // E3 só existe no cadastro A (lojas 1 e 2): a loja 2 não serve de referência para a loja 1.
  expect(Object.keys(a1).some((k) => k.startsWith(E3))).toBe(false);
  // E4 não é vendido pela loja A1: não é devolvido.
  expect(Object.keys(a1).some((k) => k.startsWith(E4))).toBe(false);
  expect(mapa(await consultar(A2))).toEqual(a1);
  // Loja B: o próprio NCM sai da contagem; o cadastro A conta uma vez só.
  const b = mapa(await consultar(B));
  expect(b[`${E1}:22021000`]).toBe(1);
  expect(b[`${E2}:02013000`]).toBe(1);
  expect(b[`${E2}:02012020`]).toBe(2);
});

it("loja que só tem idncm não entra na referência, mas pode ser conferida", async () => {
  await usuario(false, [SEM]);
  const r = await consultar(SEM);
  expect(r.loja_na_referencia).toBe(true);
  expect(mapa(r)[`${E1}:22021000`]).toBe(2);
  expect(mapa(r)[`${E2}:02013000`]).toBe(2);
});

it("devolve só código de barras, NCM e quantidade", async () => {
  await usuario(false, [B]);
  const r = await consultar(B);
  expect(Object.keys(r).sort()).toEqual(["atualizada_em", "loja_na_referencia", "referencias"]);
  for (const x of r.referencias) expect(Object.keys(x).sort()).toEqual(["ean", "ncm", "qtd"]);
  expect(JSON.stringify(r)).not.toMatch(/Loja|Rede|00000000-0000/);
});

it("bloqueia loja sem acesso, conta de demonstração e atualização por quem não é administrador", async () => {
  await usuario(false, [B]);
  await expect(consultar(C)).rejects.toThrow(/Sem permissão/);
  await expect(db.query("SELECT public.ncm_referencia_atualizar()")).rejects.toThrow(/Sem permissão/);
  await usuario(true, [], true);
  await expect(consultar(B)).rejects.toThrow(/Sem permissão/);
  await expect(db.query("SELECT public.ncm_referencia_atualizar()")).rejects.toThrow(/Sem permissão/);
  await usuario(true, []);
  const r = (await db.query<{ r: { cadastros: number } }>("SELECT public.ncm_referencia_atualizar() r")).rows[0].r;
  expect(r.cadastros).toBe(4); // A (duas lojas), B, C e D; a loja só com idncm fica fora
});

it("usuários não leem as tabelas nem executam a montagem direto", async () => {
  const p = (await db.query<{ t: boolean; l: boolean; f: boolean; a: boolean; c: boolean }>(`SELECT
    has_table_privilege('authenticated','public.ncm_referencia','SELECT') t,
    has_table_privilege('authenticated','public.ncm_referencia_loja','SELECT') l,
    has_function_privilege('authenticated','public.ncm_referencia_recalcular()','EXECUTE') f,
    has_function_privilege('anon','public.ncm_referencia_consultar(uuid)','EXECUTE') a,
    has_function_privilege('authenticated','public.ncm_referencia_consultar(uuid)','EXECUTE') c`)).rows[0];
  expect(p).toEqual({ t: false, l: false, f: false, a: false, c: true });
  const rls = (await db.query<{ n: number }>("SELECT count(*)::int n FROM pg_class WHERE relname IN ('ncm_referencia','ncm_referencia_loja') AND relrowsecurity")).rows[0].n;
  expect(rls).toBe(2);
});
