// ============================================================
// vr-proxy
// Consulta relatorios da ponte da loja (VR/ORACLE/WEBSAC/DIRECTOR).
// Body: { store_id, relatorio, params: Record<string,string>, forcar?: boolean }
//
// Lojas com store_vr_config.modo_sync = 'diario_d1' NAO sao consultadas
// ao vivo: a resposta vem do relatorio_cache (D-1), alimentado pelo job
// sync-diario-d1 as 08:00. `forcar: true` (botao Atualizar) consulta a
// ponte e renova o cache daquele relatorio/periodo.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { consultarComCache, gravarUltimaLeitura, lerUltimaLeitura, ontemBrasilia, type ConfigLojaCache } from "../_shared/cacheRelatorio.ts";
import { diario } from "../_shared/hubDados.ts";
import { fatiasDoPeriodo, inicioVendaRecente, montarOportunidadeFestas } from "./festas.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) =>
    new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ erro: "nao autenticado" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) return json({ erro: "nao autorizado" }, 401);
    const userId = claimsData.claims.sub;

    const { store_id, relatorio, params, forcar } = await req.json();
    if (!store_id || !relatorio) return json({ erro: "informe store_id e relatorio" }, 400);

    const service = createClient(supabaseUrl, serviceKey);

    // valida acesso a loja (admin ou user_store_access aprovado)
    const [{ data: roleRows }, { data: accessRows }] = await Promise.all([
      service.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
      service.from("user_store_access").select("id").eq("user_id", userId).eq("store_id", store_id).eq("approved", true),
    ]);
    const isAdmin = (roleRows?.length ?? 0) > 0;
    if (!isAdmin && (accessRows?.length ?? 0) === 0) return json({ erro: "sem acesso a esta loja" }, 403);

    // config da loja (com modo_sync)
    const { data: cfgRow } = await service
      .from("store_vr_config")
      .select("api_url, api_key, sistema, codigo_loja, modo_sync, max_dias_consulta")
      .eq("store_id", store_id)
      .maybeSingle();
    const cfg = (cfgRow as ConfigLojaCache | null) ?? null;

    // ultima leitura guardada (usada sempre que a loja nao responder)
    const ultima = async () =>
      await lerUltimaLeitura({ supabaseUrl, serviceKey, storeId: store_id, relatorio, params });

    if (!cfg) {
      const u = await ultima();
      if (u) {
        return json({
          ok: true, relatorio, dados: u.dados, origem: "cache",
          cache_em: u.atualizado_em, aviso: "dados da ultima atualizacao",
        });
      }
      return json({ ok: true, relatorio, dados: [], aviso: "loja sem conexao VR cadastrada" });
    }

    // ---------- Oportunidade de Festas (VR): montada no Hub ----------
    // A consulta unica da ponte nao termina em cadastros grandes, qualquer que
    // seja o periodo. As mesmas regras rodam aqui sobre relatorios leves, lidos
    // um de cada vez (pontes lentas caem com consultas em paralelo).
    if (relatorio === "oportunidade_festas" && String(cfg.sistema ?? "VR").toUpperCase() === "VR") {
      const p = (params ?? {}) as Record<string, unknown>;
      const dataOk = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (!dataOk(p.inicio_base) || !dataOk(p.fim_base) || !dataOk(p.inicio_festivo) || !dataOk(p.fim_festivo)
        || p.inicio_base > p.fim_base || p.inicio_festivo > p.fim_festivo) {
        return json({ erro: "informe as datas do periodo base e do periodo de festas", dados: [] }, 200);
      }
      if (forcar !== true) {
        const u = await ultima();
        if (u) return json({ ok: true, relatorio, dados: u.dados, origem: "cache", cache_em: u.atualizado_em });
      }
      const ler = (rel: string, prm: Record<string, unknown>) =>
        consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId: store_id, relatorio: rel, params: prm, cfg, timeoutMs: 60000 });
      const falhar = async (rel: string, erro?: string) => {
        const msg = `Falha ao ler ${rel} no sistema da loja: ${erro ?? "consulta nao concluida"}`;
        console.error("vr-proxy falha (festas)", JSON.stringify({ store_id, relatorio: rel, erro }));
        const u = await ultima();
        if (u) return json({ ok: true, relatorio, dados: u.dados, origem: "cache", cache_em: u.atualizado_em, aviso: "dados da ultima atualizacao" });
        return json({ erro: msg, dados: [] }, 200);
      };
      const vendasDe = async (inicio: string, fim: string, fatia = 31) => {
        const linhas: Record<string, unknown>[] = [];
        // Lojas com limite de dias por consulta recebem fatias desse tamanho.
        const limiteLoja = Number((cfgRow as { max_dias_consulta?: number | null } | null)?.max_dias_consulta ?? 0);
        for (const f of fatiasDoPeriodo(inicio, fim, limiteLoja > 0 ? Math.min(fatia, limiteLoja) : fatia)) {
          const r = await ler("ranking_produtos", { inicio: f.inicio, fim: f.fim, limite: 100000 });
          if (!r.ok) return { erro: r.erro ?? "consulta nao concluida", linhas };
          for (const l of r.dados) linhas.push({ id_produto: l.id_produto ?? l.codigo, volume: l.volume, vendas: l.vendas, cmv: l.cmv });
        }
        return { erro: null as string | null, linhas };
      };

      const cadastro = await ler("produtos", {});
      if (!cadastro.ok) return await falhar("produtos", cadastro.erro);
      const produtos = cadastro.dados.map((l) => ({
        id_produto: l.codigo ?? l.id_produto, codigo_barras: l.codigo_barras, descricao: l.descricao ?? l.produto,
        secao: l.secao, grupo: l.grupo, subgrupo: l.subgrupo, preco_venda: l.preco_venda, custo: l.custo,
      }));
      cadastro.dados = [];
      const saldo = await ler("estoque_atual", {});
      if (!saldo.ok) return await falhar("estoque_atual", saldo.erro);
      const estoque = saldo.dados.map((l) => ({ id_produto: l.id_produto ?? l.codigo, estoque: l.estoque }));
      saldo.dados = [];
      const base = await vendasDe(p.inicio_base, p.fim_base);
      if (base.erro) return await falhar("ranking_produtos", base.erro);
      const festas = await vendasDe(p.inicio_festivo, p.fim_festivo);
      if (festas.erro) return await falhar("ranking_produtos", festas.erro);
      // Venda dos ultimos 6 meses (ate ontem): produto parado sai da lista. Fatias de 92 dias,
      // o mesmo tamanho que as pontes ja respondem no ranking de 90 dias das outras telas.
      const ontem = ontemBrasilia();
      const recentes = await vendasDe(inicioVendaRecente(ontem), ontem, 92);
      if (recentes.erro) return await falhar("ranking_produtos", recentes.erro);
      // Opcional: familia, oferta de hoje, venda em oferta e itens fora de linha.
      const apoio = await ler("oportunidade_festas_apoio", { inicio: p.inicio_base, fim: p.fim_base });
      if (!apoio.ok) console.warn("vr-proxy festas sem apoio", JSON.stringify({ store_id, erro: apoio.erro }));

      const dados = montarOportunidadeFestas({
        loja: cfg.codigo_loja ?? (p.loja as string | number | undefined) ?? 0,
        inicioBase: p.inicio_base, fimBase: p.fim_base, inicioFestivo: p.inicio_festivo, fimFestivo: p.fim_festivo,
        produtos, estoque, vendasBase: base.linhas, vendasFestas: festas.linhas,
        vendasRecentes: recentes.linhas,
        apoio: apoio.ok ? apoio.dados : null,
      });
      const em = await gravarUltimaLeitura({ supabaseUrl, serviceKey, storeId: store_id, relatorio, params: p, dados, origem: "proxy" });
      return json({
        ok: true, relatorio, dados, origem: "ponte", cache_em: em,
        aviso: apoio.ok ? undefined : "sem familias e ofertas: a loja ainda nao tem o relatorio oportunidade_festas_apoio",
      });
    }

    // ---------- limite de periodo: pontes lentas caem com consultas longas ----------
    // Excecoes por relatorio: alguns aceitam ano inteiro; mix_trimestre nao tem limite.
    const LIMITE_RELATORIO: Record<string, number> = { capilaridade_mix: 366, rede_mensal: 366, mix_trimestre: 0, estoque_dinamico: 93 };
    const maxLoja = Number((cfgRow as { max_dias_consulta?: number | null } | null)?.max_dias_consulta ?? 0);
    const maxDias = maxLoja > 0 && relatorio in LIMITE_RELATORIO ? LIMITE_RELATORIO[relatorio] : maxLoja;
    const ini = typeof params?.inicio === "string" ? Date.parse(params.inicio) : NaN;
    const fimP = typeof params?.fim === "string" ? Date.parse(params.fim) : NaN;
    if (!diario(relatorio) && maxDias > 0 && !isNaN(ini) && !isNaN(fimP) && (fimP - ini) / 86400000 + 1 > maxDias) {
      const u = await ultima();
      if (u) {
        return json({ ok: true, relatorio, dados: u.dados, origem: "cache", cache_em: u.atualizado_em, aviso: "dados da ultima atualizacao" });
      }
      return json({ erro: `periodo longo demais para o sistema desta loja (maximo ${maxDias} dias)`, dados: [] }, 200);
    }

    // ---------- modo diario D-1: cache primeiro ----------
    if ((cfg.modo_sync ?? "ao_vivo") === "diario_d1" || diario(relatorio)) {
      const r = await consultarComCache({
        supabaseUrl, serviceKey, storeId: store_id, relatorio, params, cfg,
        forcar: forcar === true, origem: forcar === true ? "manual" : "proxy",
        // oportunidade_festas compares two sales periods in one query: give it the
        // longest wait that still fits the function's own response limit.
        timeoutMs: relatorio === "oportunidade_festas" ? 140000 : relatorio === "analise_compras" ? 120000 : 90000,
      });
      if (!r.ok) {
        console.error("vr-proxy falha (diario_d1)", JSON.stringify({ store_id, relatorio, erro: r.erro }));
        const u = await ultima();
        if (u) {
          return json({
            ok: true, relatorio, dados: u.dados, origem: "cache",
            cache_em: u.atualizado_em, modo: "diario_d1", aviso: "dados da ultima atualizacao",
          });
        }
        return json({ erro: r.erro ?? "falha ao consultar o sistema da loja", dados: [] }, 200);
      }
      return json({
        ok: true, relatorio, dados: r.dados,
        origem: r.origem, cache_em: r.cache_em, modo: "diario_d1",
        aviso: r.recortado_d1 ? "dados ate ontem (D-1)" : undefined,
      });
    }

    // ---------- modo ao vivo (comportamento original) ----------
    const r = await consultarRelatorioLoja({
      supabaseUrl, serviceKey, storeId: store_id, relatorio, params, cfg,
      timeoutMs: relatorio === "oportunidade_festas" ? 140000 : 90000,
    });
    if (!r.ok) {
      const msg = r.erro ?? "falha ao consultar o sistema da loja";
      console.error("vr-proxy falha", JSON.stringify({ store_id, relatorio, erro: msg }));
      const u = await ultima();
      if (u) {
        return json({
          ok: true, relatorio, dados: u.dados, origem: "cache",
          cache_em: u.atualizado_em, modo: "ao_vivo", aviso: "dados da ultima atualizacao",
        });
      }
      return json({ erro: msg, dados: [] }, 200);
    }
    // guarda a leitura para servir de historico quando a loja cair
    const em = await gravarUltimaLeitura({
      supabaseUrl, serviceKey, storeId: store_id, relatorio, params, dados: r.dados, origem: "proxy",
    });
    return json({ ok: true, relatorio, dados: r.dados, modo: "ao_vivo", origem: "ponte", cache_em: em });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
