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
  name: "overpricing_eventos",
  title: "Histórico de uma campanha do Overpricing",
  description:
    "Histórico e auditoria de uma campanha do Overpricing (o que o Hub enviou ao VR, o que leu, erros e avisos), do mais recente para o mais antigo. Filtre por tipo de evento ou por código de produto. Somente leitura.",
  inputSchema: {
    campanha_id: z.string().uuid().describe("Id da campanha."),
    tipo: z.string().optional().describe("Tipo do evento (ex: lote_enviado, item_conflito, item_ativo, falha). Opcional."),
    codigo: z.string().optional().describe("Código do produto. Opcional."),
    limit: z.number().int().min(1).max(500).optional().describe("Máximo de eventos (default 100)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ campanha_id, tipo, codigo, limit }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Não autenticado" }], isError: true };
    const sb = supabaseForUser(ctx);
    let q = sb.from("overpricing_eventos").select("*").eq("campanha_id", campanha_id).order("created_at", { ascending: false }).limit(limit ?? 100);
    if (tipo) q = q.eq("tipo", tipo);
    if (codigo) q = q.eq("codigo", codigo);
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return { content: [{ type: "text", text: JSON.stringify(data ?? []) }], structuredContent: { eventos: data ?? [] } };
  },
});
