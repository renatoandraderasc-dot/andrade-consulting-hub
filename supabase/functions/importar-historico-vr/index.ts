// ============================================================
// importar-historico-vr
// Importa o REALIZADO de um periodo (ex.: o mes base das metas)
// para store_daily_metrics. Funciona tanto para lojas VR quanto
// WebSac (delegando para a websac-proxy).
// Body: { store_id, inicio: "AAAA-MM-DD", fim: "AAAA-MM-DD" }
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { consultarComCache, type ConfigLojaCache } from "../_shared/cacheRelatorio.ts";
import { chaveDia, diasEntre } from "../_shared/hubDados.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function pick(o: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    for (const v of [k, k.toUpperCase(), k.toLowerCase()]) {
      if (o[v] !== undefined && o[v] !== null) return o[v];
    }
  }
  return undefined;
}

function norm(s: string): string {
  return (s || "").toUpperCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

// Fallback quando a loja nao tem mapeamento secao->departamento cadastrado
function inferirDepartamento(texto: string): string {
  const t = norm(texto);
  if (/PADAR|PANIF|CONFEIT|BOLO|PAO/.test(t)) return "PADARIA";
  if (/ACOUG|CARNE|BOVIN|SUIN|AVE|FRANGO|FRIOS E CARNES|PEIXE|PESCAD/.test(t)) return "AÇOUGUE";
  if (/HORTI|FRUTA|VERDUR|LEGUM|FLV/.test(t)) return "HORTIFRUTI";
  return "OUTROS";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    const { store_id, inicio, fim } = await req.json();
    if (!store_id || !inicio || !fim) {
      return json({ erro: "informe store_id, inicio e fim" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // Only a signed-in admin or a user approved for this store may import: the
    // function queries the store's system and writes realized sales.
    const authorization = req.headers.get("Authorization") ?? "";
    if (authorization !== `Bearer ${serviceKey}`) {
      if (!authorization.startsWith("Bearer ")) return json({ erro: "Não autenticado" }, 401);
      const { data: sessao, error: sessaoErro } = await supabase.auth.getUser(authorization.slice(7));
      const userId = sessao?.user?.id;
      if (sessaoErro || !userId) return json({ erro: "Sessão inválida" }, 401);
      const [{ data: papeis }, { data: acesso }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
        supabase.from("user_store_access").select("id").eq("user_id", userId).eq("store_id", store_id).eq("approved", true).limit(1),
      ]);
      if (!papeis?.length && !acesso?.length) return json({ erro: "Sem permissão para esta loja" }, 403);
    }

    const { data: cfg, error: cfgErr } = await supabase
      .from("store_vr_config")
      .select("api_url, api_key, sistema, codigo_loja, modo_sync")
      .eq("store_id", store_id)
      .single();
    if (cfgErr || !cfg) return json({ erro: "loja sem conexao cadastrada" }, 400);

    const { data: mapas } = await supabase
      .from("vr_secao_departamento")
      .select("secao_vr, department")
      .eq("store_id", store_id);
    const mapa = new Map<string, string>();
    for (const m of mapas ?? []) mapa.set(norm(m.secao_vr), m.department);

    // --- busca um relatorio no sistema da loja (VR ou WebSac) ---
    async function buscar(relatorio: string, obrigatorio: boolean): Promise<Record<string, string>[]> {
      const r = await consultarRelatorioLoja({
        supabaseUrl, serviceKey, storeId: store_id, relatorio,
        params: { inicio, fim }, cfg,
      });
      if (!r.ok) {
        if (!obrigatorio) return [];
        throw new Error(r.erro ?? "falha ao consultar o sistema da loja");
      }
      return r.dados as Record<string, string>[];
    }

    let linhas: Record<string, string>[] = [];
    let mixLinhas: Record<string, string>[] = [];
    const dias = diasEntre(inicio, fim);
    // Stores whose period report has no day column are read one day at a time; the
    // days already saved in the Hub (single-day readings) are reused, never asked again.
    const { count: diasNoHub } = await supabase.from("relatorio_cache").select("id", { count: "exact", head: true })
      .eq("store_id", store_id).eq("relatorio", "vendas_secao_dia")
      // The keys are JSON strings: each one goes quoted with its inner quotes escaped, or the filter matches no row.
      .filter("params_chave", "in", `(${dias.map((d) => `"${chaveDia({ fim: d, inicio: d }).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`);
    let porDia = (diasNoHub ?? 0) > 0;
    if (!porDia) {
      try {
        linhas = await buscar("vendas_secao_periodo", true);
      } catch (e) {
        return json({ erro: e instanceof Error ? e.message : String(e) }, 502);
      }
      porDia = linhas.length > 0 && !linhas.some((l) => pick(l, "data", "dia"));
    }
    if (porDia) {
      const lidas: Record<string, string>[] = [];
      const comeco = Date.now();
      let faltam = 0;
      for (const dia of dias) {
        // The function answers within the gateway limit: what does not fit is reported, not guessed.
        if (Date.now() - comeco > 100000) { faltam++; continue; }
        const r = await consultarComCache({
          supabaseUrl, serviceKey, storeId: store_id, relatorio: "vendas_secao_dia",
          params: { inicio: dia, fim: dia }, cfg: cfg as ConfigLojaCache, origem: "manual", timeoutMs: 60000,
        });
        if (!r.ok) return json({ erro: `${r.erro ?? "falha"} em ${dia}. Os dias já lidos ficaram salvos; carregue o histórico em Conexões e Dados e importe de novo.` }, 502);
        for (const l of r.dados as Record<string, string>[]) lidas.push({ ...l, data: dia });
      }
      if (faltam > 0) {
        return json({ erro: `Faltam ${faltam} dias deste período no Hub. Os dias já lidos ficaram salvos; carregue o histórico em Conexões e Dados (Dados do cliente) e importe de novo.` }, 502);
      }
      linhas = lidas;
    }
    // Positivacao de mix: produtos distintos vendidos pela 1a vez no dia
    // (day-by-day stores already bring the mix in each sales row; a month-long extra query would only time out)
    mixLinhas = porDia ? [] : await buscar("mix_positivacao_periodo", false).catch(() => []);

    // --- agrega por (data, departamento) + total da LOJA -------
    const acc = new Map<string, { date: string; department: string; vendas: number; lucro: number; volume: number; mix: number }>();
    const somar = (date: string, department: string, vendas: number, lucro: number, volume: number, mix: number) => {
      const k = `${date}|${department}`;
      const cur = acc.get(k) ?? { date, department, vendas: 0, lucro: 0, volume: 0, mix: 0 };
      cur.vendas += vendas; cur.lucro += lucro; cur.volume += volume; cur.mix += mix;
      acc.set(k, cur);
    };

    const temPositivacao = mixLinhas.length > 0;

    for (const l of linhas) {
      const secao = String(pick(l, "secao", "departamento") ?? "");
      const dep = mapa.get(norm(secao)) ??
        inferirDepartamento(`${secao} ${pick(l, "categoria") ?? ""} ${pick(l, "grupo") ?? ""}`);
      const date = String(pick(l, "data", "dia") ?? "").slice(0, 10);
      if (!date) continue;
      const vendas = parseFloat(String(pick(l, "total_vendido", "venda", "vendas") ?? "")) || 0;
      const lucro = parseFloat(String(pick(l, "lucro") ?? "")) || 0;
      const volume = parseFloat(String(pick(l, "volume", "qtde", "quantidade") ?? "")) || 0;
      const mix = temPositivacao ? 0 : (parseFloat(String(pick(l, "mix") ?? "")) || 0);
      somar(date, dep, vendas, lucro, volume, mix);
      somar(date, "LOJA", vendas, lucro, volume, mix);
    }

    for (const l of mixLinhas) {
      const secao = String(pick(l, "secao", "departamento", "categoria") ?? "");
      const dep = mapa.get(norm(secao)) ?? inferirDepartamento(`${secao} ${pick(l, "categoria") ?? ""}`);
      const date = String(pick(l, "data", "dia") ?? "").slice(0, 10);
      if (!date) continue;
      const mix = parseFloat(String(pick(l, "mix") ?? "")) || 0;
      somar(date, dep, 0, 0, 0, mix);
      somar(date, "LOJA", 0, 0, 0, mix);
    }


    const registros = [...acc.values()].map((r) => ({
      store_id,
      department: r.department,
      date: r.date,
      realizado_vendas: Math.round(r.vendas * 100) / 100,
      realizado_lucro: Math.round(r.lucro * 100) / 100,
      realizado_margem_pct: r.vendas > 0 ? Math.round((r.lucro / r.vendas) * 10000) / 100 : 0,
      realizado_volume: Math.round(r.volume * 1000) / 1000,
      realizado_mix: Math.round(r.mix),
    }));

    let gravadas = 0;
    for (let i = 0; i < registros.length; i += 500) {
      const lote = registros.slice(i, i + 500);
      const { error } = await supabase
        .from("store_daily_metrics")
        .upsert(lote, { onConflict: "store_id,department,date" });
      if (error) return json({ erro: error.message, gravadas }, 500);
      gravadas += lote.length;
    }

    return json({
      ok: true,
      periodo: { inicio, fim },
      linhas_api: linhas.length,
      gravadas,
      linhas_gravadas: gravadas,
    });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
