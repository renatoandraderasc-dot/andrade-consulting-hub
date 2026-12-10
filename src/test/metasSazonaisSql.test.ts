import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let db: PGlite;
const store = "00000000-0000-4000-8000-000000000001";
beforeAll(async () => {
db = new PGlite();
await db.exec(`
create function public.is_demo_account() returns boolean language sql as $$select false$$;
create function public.pode_gerenciar_loja(uuid) returns boolean language sql as $$select true$$;
create table public.store_daily_metrics (
id integer generated always as identity primary key,
store_id uuid, department text, date date, dia_ativo boolean default true,
realizado_vendas numeric, realizado_volume numeric, realizado_mix numeric, realizado_lucro numeric, realizado_margem_pct numeric,
meta_vendas numeric, meta_volume numeric, meta_mix numeric, meta_lucro numeric, meta_margem_pct numeric,
meta_base_vendas numeric, meta_base_volume numeric, meta_base_mix numeric, meta_base_margem_pct numeric,
unique(store_id,department,date));
create table public.vr_calendario(store_id uuid,data date,tipo text,dia_sem text,semana int,editado boolean default false,unique(store_id,data));
create table public.meta_taxas(store_id uuid,department text,tipo text,tx_venda numeric,tx_margem numeric,tx_volume numeric);
create function public.gerar_calendario(p_store_id uuid,p_inicio date,p_fim date) returns integer language plpgsql as $$
begin
insert into public.vr_calendario(store_id,data,tipo,dia_sem,semana)
select p_store_id,d::date,'COMUM',(array['DOM','SEG','TER','QUA','QUI','SEX','SAB'])[extract(dow from d)::int+1],
floor((extract(day from d)::int-1+extract(dow from date_trunc('month',d))::int)/7)::int+1
from generate_series(p_inicio,p_fim,interval '1 day')d on conflict do nothing;
return 1; end;$$;
`);
const orig = readFileSync('supabase/migrations/20260916175248_c1e215d6-e1d4-4300-94ab-4ff2c3d54199.sql','utf8');
await db.exec(orig.slice(orig.indexOf('CREATE OR REPLACE FUNCTION public.redistribuir_metas')));
await db.exec(readFileSync('drizzle/migrations/0089_metas_datas_sazonais.sql','utf8'));
await db.exec(readFileSync('drizzle/migrations/0090_metas_sazonais_escopo_e_fallback.sql','utf8'));
await db.exec(readFileSync('drizzle/migrations/0091_metas_sazonais_zero_confirmado.sql','utf8'));
await db.exec(readFileSync('drizzle/migrations/0092_metas_sazonais_ajuste_centavos.sql','utf8'));
await db.exec(readFileSync('drizzle/migrations/0093_metas_sazonais_zero_sem_media_anual.sql','utf8'));

}, 30000);

beforeEach(async () => {
  await db.exec(`truncate store_daily_metrics, vr_calendario;
  insert into store_daily_metrics(store_id,department,date,realizado_vendas,realizado_volume,realizado_mix,realizado_lucro,realizado_margem_pct)
  select '${store}','LOJA',d::date,case extract(day from d) when 24 then 400 when 31 then 500 else 100 end,10,2,20,20
  from generate_series(date '2025-12-01',date '2025-12-31',interval '1 day')d;
  insert into store_daily_metrics(store_id,department,date,realizado_vendas,realizado_volume,realizado_mix,realizado_lucro,realizado_margem_pct)
  select '${store}','LOJA',d::date,100,10,2,20,20 from generate_series(date '2026-11-01',date '2026-11-30',interval '1 day')d;`);
});
afterAll(async () => { await db?.close(); });
async function vendas(dia: number) {
  const result = await db.query<{meta_vendas: string}>(`select meta_vendas from store_daily_metrics where date='2026-12-${dia}'`);
  return Number(result.rows[0]?.meta_vendas);
}
const distribuir = () => db.query<{total_meta: string}>(`select * from distribuir_metas('${store}','LOJA',2026,12,38000,20,310,62)`);
const gerar = () => db.query<{total_meta: string}>(`select * from gerar_metas('${store}','LOJA',2026,12,'ano_anterior')`);

describe("Funções SQL — metas sazonais", () => {
  it("distribui R$ 38.000 mantendo o pico em 24/12 e 31/12, não em 23 e 30", async () => {
    const result = await distribuir();
    expect(await vendas(24)).toBe(4000);
    expect(await vendas(31)).toBe(5000);
    expect(await vendas(23)).toBe(1000);
    expect(await vendas(30)).toBe(1000);
    expect(Number(result.rows[0]?.total_meta)).toBe(38000);
  });
  it("gera com base anual usando a mesma data nas duas vésperas", async () => {
    const result = await gerar();
    expect(await vendas(24)).toBe(400);
    expect(await vendas(31)).toBe(500);
    expect(await vendas(23)).toBe(100);
    expect(await vendas(30)).toBe(100);
    expect(Number(result.rows[0]?.total_meta)).toBe(3800);
  });
  it("mantém dia fechado e total mensal", async () => {
    await distribuir();
    await db.exec("update store_daily_metrics set dia_ativo=false where date='2026-12-25'");
    const result = await distribuir();
    expect(await vendas(25)).toBe(0);
    expect(Number(result.rows[0]?.total_meta)).toBe(38000);
  });
  it("venda zero registrada na véspera permanece zero nos dois geradores", async () => {
    await db.exec("update store_daily_metrics set realizado_vendas=0,realizado_volume=0,realizado_mix=0 where date in ('2025-12-24','2025-12-31')");
    await distribuir();
    expect(await vendas(24)).toBe(0);
    expect(await vendas(31)).toBe(0);
    await gerar();
    expect(await vendas(24)).toBe(0);
    expect(await vendas(31)).toBe(0);
  });
  it("leitura ausente usa média comum, não pico de quinta-feira", async () => {
    await db.exec("delete from store_daily_metrics where date='2025-12-24'; update store_daily_metrics set realizado_vendas=900 where date='2025-12-25'");
    await gerar();
    const media = await db.query<{v: string}>("select avg(meta_vendas) v from store_daily_metrics where date between '2026-12-01' and '2026-12-31' and not meta_dia_sazonal(date)");
    expect(await vendas(24)).toBeCloseTo(Number(media.rows[0]?.v), 1);
    expect(await vendas(24)).not.toBe(900);
  });
  it("zero confirmado nas vésperas não depende de outros dias do ano anterior", async () => {
    await db.exec("delete from store_daily_metrics where date between '2025-12-01' and '2025-12-31' and date not in ('2025-12-24','2025-12-31'); update store_daily_metrics set realizado_vendas=0 where date in ('2025-12-24','2025-12-31')");
    await distribuir();
    expect(await vendas(24)).toBe(0);
    expect(await vendas(31)).toBe(0);
  });
  it("recálculo autorizado mantém os quatro totais mensais e os dias fechados", async () => {
    await distribuir();
    await db.exec("update store_daily_metrics set dia_ativo=false where date='2026-12-25'");
    const result = await db.query<{venda_preservada: boolean;volume_preservado: boolean;mix_preservado: boolean;lucro_preservado: boolean;fechados_com_meta: number}>(readFileSync("src/test/fixtures/metasDezembro.sql", "utf8"));
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ venda_preservada: true, volume_preservado: true, mix_preservado: true, lucro_preservado: true });
    expect(Number(result.rows[0]?.fechados_com_meta)).toBe(0);
    expect(await vendas(24)).toBeGreaterThan(await vendas(23));
    expect(await vendas(31)).toBeGreaterThan(await vendas(30));
    expect(await vendas(25)).toBe(0);
  });
});
