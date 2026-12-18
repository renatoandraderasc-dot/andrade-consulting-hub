import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function supabaseForUser(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "overpricing_campanhas",
  title: "Campanhas do Overpricing",
  description:
    "Lista as campanhas do Overpricing (reajuste temporário de preços) das lojas que o usuário acessa: id, nome, loja, status, datas, último erro e a configuração da loja (forma de aplicar, usuário do VR, limite). Filtre por nome da loja ou por status. Somente leitura.",
  inputSchema: {
    loja: z.string().optional().describe("Parte do nome da loja (ex: 'uniao'). Opcional."),
    status: z.string().optional().describe("Status da campanha (ex: ativa, programada, em_execucao, cancelada). Opcional."),
    limit: z.number().int().min(1).max(100).optional().describe("Máximo de campanhas (default 30), das mais recentes para as mais antigas."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ loja, status, limit }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Não autenticado" }], isError: true };
    const sb = supabaseForUser(ctx);
    const { data: lojas, error: e1 } = await sb.from("stores").select("id, name").limit(500);
    if (e1) return { content: [{ type: "text", text: e1.message }], isError: true };
    const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const escolhidas = (lojas ?? []).filter((l) => !loja || sem(String(l.name)).includes(sem(loja)));
    if (!escolhidas.length) return { content: [{ type: "text", text: "Nenhuma loja encontrada com esse nome" }], isError: true };
    const ids = escolhidas.map((l) => l.id);
    let q = sb.from("overpricing_campanhas")
      .select("id, store_id, nome, status, tipo_reajuste, regra_retorno, data_inicio, data_fim, cancelado_em, ultimo_erro, falhas_seguidas, executando_ate, aprovado_em, created_at, updated_at")
      .in("store_id", ids).order("created_at", { ascending: false }).limit(limit ?? 30);
    if (status) q = q.eq("status", status);
    const { data: campanhas, error: e2 } = await q;
    if (e2) return { content: [{ type: "text", text: e2.message }], isError: true };
    const { data: configs } = await sb.from("overpricing_config")
      .select("*")
      .in("store_id", ids);
    const nome = new Map(escolhidas.map((l) => [l.id, l.name]));
    const saida = {
      campanhas: (campanhas ?? []).map((c) => ({ ...c, loja: nome.get(c.store_id) ?? null })),
      configuracoes: (configs ?? []).map((c) => ({ ...c, loja: nome.get(c.store_id) ?? null })),
    };
    return { content: [{ type: "text", text: JSON.stringify(saida) }], structuredContent: saida };
  },
});
