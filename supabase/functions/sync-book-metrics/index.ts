// sync-book-metrics — grava os números mensais do Book (indicadores e venda por produto).
// Recebe { store_id?, mes? }. Com store_id: sincroniza a loja e devolve o resultado.
// Sem store_id (agendamento do dia 1): percorre todas as lojas conectadas em segundo plano.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { consultarRelatorioLoja, type ConfigLoja } from "../_shared/consultaLoja.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { classificarFalha, mapearKpis, mapearProdutos, mesFechado, periodoDoMes, type Linha, type StatusSync } from "./mapear.ts";

const Body = z.object({
  store_id: z.string().uuid().optional(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
});
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const RELATORIOS = ["book_kpis_mes", "book_produtos_mes"] as const;
type Relatorio = (typeof RELATORIOS)[number];
interface Resultado { relatorio: Relatorio; status: StatusSync; linhas: number; erro: string | null }
type Cfg = ConfigLoja & { store_id: string };

const LIMITE_MS = 330_000; // folga antes do limite de execução da função

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, serviceKey);

    // Quem pode chamar: o agendamento, ou um administrador com sessão válida.
    const auth = req.headers.get("Authorization") || "";
    const agendado = auth === `Bearer ${serviceKey}` ||
      (!!Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null);
    if (!agendado) {
      const uc = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
      const { data: u } = await uc.auth.getUser();
      if (!u.user) return json({ error: "Não autenticado" }, 401);
      const { data: adm } = await db.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      if (!adm) return json({ error: "Sem permissão" }, 403);
    }

    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return json({ error: p.error.flatten().fieldErrors }, 400);
    const mes = p.data.mes ?? mesFechado();
    const { inicio, fim } = periodoDoMes(mes);

    const registrar = async (storeId: string, r: Resultado) => {
      if (r.status !== "ok") console.error("sync-book", storeId, mes, r.relatorio, r.status, r.erro);
      const { error } = await db.from("book_sync_status").upsert({
        store_id: storeId, mes, relatorio: r.relatorio, status: r.status, linhas: r.linhas,
        erro: r.erro ? r.erro.slice(0, 500) : null, atualizado_em: new Date().toISOString(),
      }, { onConflict: "store_id,mes,relatorio" });
      if (error) console.error("sync-book status", storeId, error.message);
    };

    const gravar = async (tabela: string, conflito: string, storeId: string, linhas: Record<string, unknown>[], agora: string) => {
      for (let i = 0; i < linhas.length; i += 500) {
        const { error } = await db.from(tabela).upsert(linhas.slice(i, i + 500), { onConflict: conflito });
        if (error) throw new Error(error.message);
      }
      // remove o que sobrou de uma sincronização anterior deste mês
      const { error } = await db.from(tabela).delete().eq("store_id", storeId).eq("mes", mes).lt("atualizado_em", agora);
      if (error) throw new Error(error.message);
    };

    // Um relatório por vez: pontes lentas caem com consultas em paralelo.
    const sincronizarLoja = async (cfg: Cfg): Promise<Resultado[]> => {
      const out: Resultado[] = [];
      for (const relatorio of RELATORIOS) {
        let res: Resultado;
        try {
          const r = await consultarRelatorioLoja({
            supabaseUrl: url, serviceKey, storeId: cfg.store_id, relatorio,
            params: { inicio, fim, mes }, cfg, timeoutMs: 60000,
          });
          if (!r.ok) {
            res = { relatorio, status: classificarFalha(r), linhas: 0, erro: r.erro ?? "falha na consulta" };
          } else {
            const agora = new Date().toISOString();
            const dados = (r.dados || []) as Linha[];
            const linhas = relatorio === "book_kpis_mes"
              ? mapearKpis(dados, cfg.store_id, mes, agora)
              : mapearProdutos(dados, cfg.store_id, mes, agora);
            if (linhas.length === 0) {
              res = { relatorio, status: "vazio", linhas: 0, erro: dados.length ? "formato não reconhecido" : "relatório sem linhas" };
            } else {
              await gravar(
                relatorio === "book_kpis_mes" ? "book_kpis_mensais" : "book_produtos_mensais",
                relatorio === "book_kpis_mes" ? "store_id,mes,departamento" : "store_id,mes,codigo",
                cfg.store_id, linhas as unknown as Record<string, unknown>[], agora,
              );
              res = { relatorio, status: "ok", linhas: linhas.length, erro: null };
            }
          }
        } catch (e) {
          res = { relatorio, status: "erro", linhas: 0, erro: e instanceof Error ? e.message : String(e) };
        }
        await registrar(cfg.store_id, res);
        out.push(res);
      }
      return out;
    };

    let q = db.from("store_vr_config").select("store_id, api_url, api_key, sistema, codigo_loja").eq("enabled", true);
    if (p.data.store_id) q = q.eq("store_id", p.data.store_id);
    const { data: configs, error } = await q;
    if (error) return json({ error: error.message }, 500);

    // ---- uma loja: responde com o resultado ----
    if (p.data.store_id) {
      const cfg = (configs || [])[0] as Cfg | undefined;
      if (!cfg) {
        const relatorios: Resultado[] = RELATORIOS.map((relatorio) => ({
          relatorio, status: "sem_conexao", linhas: 0, erro: "loja sem conexão cadastrada",
        }));
        for (const r of relatorios) await registrar(p.data.store_id, r);
        return json({ mes, store_id: p.data.store_id, relatorios });
      }
      return json({ mes, store_id: cfg.store_id, relatorios: await sincronizarLoja(cfg) });
    }

    // ---- todas as lojas: segue em segundo plano, loja a loja ----
    const fila = [...((configs || []) as Cfg[])];
    const t0 = Date.now();
    const trabalhador = async () => {
      for (let cfg = fila.shift(); cfg; cfg = fila.shift()) {
        if (Date.now() - t0 > LIMITE_MS) {
          for (const relatorio of RELATORIOS) {
            await registrar(cfg.store_id, { relatorio, status: "pendente", linhas: 0, erro: "tempo esgotado; sincronize pela Carteira" });
          }
          continue;
        }
        try { await sincronizarLoja(cfg); } catch (e) { console.error("sync-book loja", cfg.store_id, e); }
      }
    };
    const total = fila.length;
    const tudo = Promise.all(Array.from({ length: 6 }, trabalhador));
    // @ts-ignore EdgeRuntime existe no ambiente das funções
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(tudo); else await tudo;
    return json({ mes, iniciado: total }, 202);
  } catch (e) {
    console.error("sync-book", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
