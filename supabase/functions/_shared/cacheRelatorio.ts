// ============================================================
// cacheRelatorio — camada de cache para lojas em modo_sync = 'diario_d1'
//
// Regra: a loja nunca e consultada ao vivo durante o dia.
//  - `fim` acima de ontem e recortado para ontem (D-1); `inicio` > ontem devolve vazio
//  - cache hit (qualquer idade) -> devolve o cache, sem tocar na ponte
//  - cache miss -> consulta a ponte UMA vez, grava e devolve
//  - forcar = true (botao Atualizar) -> consulta a ponte e sobrescreve
// O job sync-diario-d1 renova, as 08:00, tudo que esta no cache.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja, type ConfigLoja, type ResultadoConsulta } from "./consultaLoja.ts";
import { bloqueioPassageiro, diaVazioProvisorio, diario, diasEntre, escolherLeituraAnterior, houveVenda, juntarDias, paramsParaLoja, precisaConferirVenda } from "./hubDados.ts";

export interface ConfigLojaCache extends ConfigLoja {
  modo_sync?: string | null;
}

export interface ResultadoCache extends ResultadoConsulta {
  /** origem dos dados: 'cache' | 'ponte' */
  origem?: "cache" | "ponte";
  /** timestamp da gravacao do cache */
  cache_em?: string;
  /** true quando a data final pedida foi recortada para D-1 */
  recortado_d1?: boolean;
}

const FUSO = "America/Sao_Paulo";

export function hojeBrasilia(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
}

export function ontemBrasilia(): string {
  const hoje = new Date(`${hojeBrasilia()}T12:00:00Z`);
  hoje.setUTCDate(hoje.getUTCDate() - 1);
  return hoje.toISOString().slice(0, 10);
}

function normalizarData(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return s;
}

/** Recorta o periodo para D-1. Retorna null quando o periodo fica vazio. */
export function recortarParaD1(params: Record<string, unknown>): { params: Record<string, unknown>; recortado: boolean; fim: string | null } | null {
  const ontem = ontemBrasilia();
  const p: Record<string, unknown> = { ...params };
  let recortado = false;

  // relatorios de um dia so (param `data`)
  if (p.data !== undefined) {
    const d = normalizarData(p.data);
    if (d && d > ontem) { p.data = ontem; recortado = true; }
    return { params: p, recortado, fim: normalizarData(p.data) };
  }

  const inicio = normalizarData(p.inicio);
  let fim = normalizarData(p.fim);
  if (fim && fim > ontem) { fim = ontem; p.fim = ontem; recortado = true; }
  if (inicio && inicio > ontem) return null;
  return { params: p, recortado, fim };
}

export function chaveParams(params: Record<string, unknown>): string {
  const limpo: Record<string, string> = {};
  for (const k of Object.keys(params).sort()) {
    const v = params[k];
    if (v === undefined || v === null || v === "") continue;
    if (k === "chave") continue;
    limpo[k] = String(v);
  }
  return JSON.stringify(limpo);
}

const ESPERAS_BLOQUEIO = [2000, 5000];
export async function consultarComCache(opts: {
  supabaseUrl: string;
  serviceKey: string;
  storeId: string;
  relatorio: string;
  params?: Record<string, unknown>;
  cfg: ConfigLojaCache;
  forcar?: boolean;
  origem?: "proxy" | "job" | "manual";
  timeoutMs?: number;
}): Promise<ResultadoCache> {
  const { supabaseUrl, serviceKey, storeId, relatorio, cfg, forcar = false, origem = "proxy" } = opts;
  const service = createClient(supabaseUrl, serviceKey);

  const rec = recortarParaD1(opts.params ?? {});
  if (!rec) return { ok: true, dados: [], origem: "cache", recortado_d1: true };
  const chave = chaveParams(rec.params);

  if (!forcar) {
    const { data } = await service
      .from("relatorio_cache")
      .select("dados, linhas, atualizado_em")
      .eq("store_id", storeId)
      .eq("relatorio", relatorio)
      .eq("params_chave", chave)
      .maybeSingle();
    // Leitura gravada antes do fim do periodo terminar esta incompleta
    // (ex.: setembro inteiro gravado em 23/09): consulta de novo.
    const gravadoEm = data?.atualizado_em
      ? new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(data.atualizado_em as string))
      : null;
    const incompleto = !!(gravadoEm && rec.fim && gravadoEm <= rec.fim);
    // Empty sales day read too early: the store may not have had the day's sales yet.
    const provisorio = !!data && diaVazioProvisorio(relatorio, rec.params, data.linhas as number | null, data.atualizado_em as string);
    if (data && !incompleto && !provisorio) {
      return {
        ok: true,
        dados: (data.dados as Record<string, unknown>[]) ?? [],
        origem: "cache",
        cache_em: data.atualizado_em as string,
        recortado_d1: rec.recortado,
      };
    }
  }

  // Never submit a long movement report to the bridge. Each successful day
  // survives interruptions; retrying loads only the missing days.
  if (diario(relatorio) && typeof rec.params.inicio === "string" && typeof rec.params.fim === "string" && rec.params.inicio !== rec.params.fim) {
    const dias = diasEntre(rec.params.inicio, rec.params.fim);
    const linhas: Record<string, unknown>[][] = [];
    const datas: string[] = [];
    let ponte = false;
    for (const dia of dias) {
      const r = await consultarComCache({ ...opts, params: { ...rec.params, inicio: dia, fim: dia } });
      if (!r.ok) return { ...r, dados: [], erro: `Falha no dia ${dia}: ${r.erro ?? "consulta não concluída"}. Os dias concluídos ficaram salvos.`, origem: "ponte" };
      linhas.push(r.dados);
      if (r.cache_em) datas.push(r.cache_em);
      ponte ||= r.origem === "ponte";
    }
    return { ok: true, dados: juntarDias(relatorio, linhas), origem: ponte ? "ponte" : "cache", cache_em: datas.sort().pop(), recortado_d1: rec.recortado };
  }

  // SQL Server cancels one of two queries that lock each other and asks to run it again:
  // the failure is immediate, so a short wait and a new attempt usually succeeds.
  let r = await consultarRelatorioLoja({
    supabaseUrl, serviceKey, storeId, relatorio,
    params: paramsParaLoja(relatorio, rec.params), cfg, timeoutMs: opts.timeoutMs ?? 25000,
  });
  for (const espera of ESPERAS_BLOQUEIO) {
    if (r.ok || !bloqueioPassageiro(r.erro)) break;
    await new Promise((ok) => setTimeout(ok, espera));
    r = await consultarRelatorioLoja({
      supabaseUrl, serviceKey, storeId, relatorio,
      params: paramsParaLoja(relatorio, rec.params), cfg, timeoutMs: opts.timeoutMs ?? 25000,
    });
  }
  if (!r.ok) return { ...r, origem: "ponte", recortado_d1: rec.recortado };

  // Zero products on a day the store had revenue is a failed read: keep
  // whatever is saved and report it, instead of saving "nothing sold".
  if (precisaConferirVenda(relatorio, rec.params, r.dados.length)) {
    const dia = { inicio: rec.params.inicio, fim: rec.params.fim };
    for (const resumo of ["vendas_secao_periodo", "kpis_periodo"]) {
      const v = await consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId, relatorio: resumo, params: dia, cfg, timeoutMs: opts.timeoutMs ?? 25000 });
      if (!v.ok) continue;
      if (houveVenda(v.dados)) {
        const br = String(rec.params.fim).split("-").reverse().join("/");
        return { ok: false, dados: [], origem: "ponte", recortado_d1: rec.recortado, erro: `A loja vendeu em ${br}, mas a consulta de produtos vendidos voltou vazia. Nada foi salvo; confira a consulta ranking_produtos e o código da loja na conexão.` };
      }
      break;
    }
  }

  const agora = new Date().toISOString();
  const { error: erroGravacao } = await service.from("relatorio_cache").upsert({
    store_id: storeId,
    relatorio,
    params_chave: chave,
    params: rec.params,
    fim: rec.fim,
    dados: r.dados,
    linhas: r.dados.length,
    origem,
    atualizado_em: agora,
  }, { onConflict: "store_id,relatorio,params_chave" });
  if (erroGravacao) return { ok: false, dados: [], origem: "ponte", erro: "Não foi possível guardar a consulta no Hub. Tente novamente." };

  return { ...r, origem: "ponte", cache_em: agora, recortado_d1: rec.recortado };
}

// ============================================================
// Ultima leitura guardada (vale para TODAS as lojas, inclusive
// as em modo ao vivo). Quando a ponte nao responde, a tela mostra
// a ultima leitura em vez de "sem conexao".
// ============================================================
export async function lerUltimaLeitura(opts: {
  supabaseUrl: string;
  serviceKey: string;
  storeId: string;
  relatorio: string;
  params?: Record<string, unknown>;
}): Promise<{ dados: Record<string, unknown>[]; atualizado_em: string } | null> {
  const service = createClient(opts.supabaseUrl, opts.serviceKey);
  const chave = chaveParams(opts.params ?? {});
  const { data } = await service
    .from("relatorio_cache")
    .select("dados, atualizado_em")
    .eq("store_id", opts.storeId)
    .eq("relatorio", opts.relatorio)
    .eq("params_chave", chave)
    .maybeSingle();
  if (data) {
    return {
      dados: (data.dados as Record<string, unknown>[]) ?? [],
      atualizado_em: data.atualizado_em as string,
    };
  }

  // Sem leitura com a chave exata: no modo D-1 o periodo em aberto e gravado
  // com fim = ontem, que muda todo dia. Usa a leitura salva mais recente do
  // mesmo periodo. Relatorios diarios ficam de fora (sao gravados dia a dia).
  const params = opts.params ?? {};
  const inicio = normalizarData(params.inicio);
  if (!inicio || diario(opts.relatorio)) return null;
  const { data: salvos } = await service
    .from("relatorio_cache")
    .select("id, params, fim, linhas, atualizado_em")
    .eq("store_id", opts.storeId)
    .eq("relatorio", opts.relatorio)
    .eq("params->>inicio", inicio)
    .gt("linhas", 0)
    .order("fim", { ascending: false })
    .limit(60);
  const escolhida = escolherLeituraAnterior(
    (salvos ?? []) as { id: number; params: unknown; fim: unknown; linhas: number; atualizado_em: string }[],
    { ...params, inicio, fim: normalizarData(params.fim) },
    ontemBrasilia(),
  );
  if (!escolhida) return null;
  const { data: anterior } = await service
    .from("relatorio_cache")
    .select("dados, atualizado_em")
    .eq("id", escolhida.id)
    .maybeSingle();
  if (!anterior || !Array.isArray(anterior.dados) || anterior.dados.length === 0) return null;
  return {
    dados: anterior.dados as Record<string, unknown>[],
    atualizado_em: anterior.atualizado_em as string,
  };
}

export async function gravarUltimaLeitura(opts: {
  supabaseUrl: string;
  serviceKey: string;
  storeId: string;
  relatorio: string;
  params?: Record<string, unknown>;
  dados: Record<string, unknown>[];
  origem?: string;
}): Promise<string> {
  const agora = new Date().toISOString();
  if (!Array.isArray(opts.dados) || opts.dados.length === 0) return agora;
  const service = createClient(opts.supabaseUrl, opts.serviceKey);
  const params = opts.params ?? {};
  await service.from("relatorio_cache").upsert({
    store_id: opts.storeId,
    relatorio: opts.relatorio,
    params_chave: chaveParams(params),
    params,
    fim: normalizarData((params as Record<string, unknown>).fim ?? (params as Record<string, unknown>).data),
    dados: opts.dados,
    linhas: opts.dados.length,
    origem: opts.origem ?? "proxy",
    atualizado_em: agora,
  }, { onConflict: "store_id,relatorio,params_chave" });
  return agora;
}
