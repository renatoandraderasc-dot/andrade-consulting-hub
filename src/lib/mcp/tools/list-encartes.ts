import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, comErroVisivel } from "../supabase";


export default defineTool({
  name: "list_encartes",
  title: "Listar encartes",
  description:
    "Lista os encartes (flyers) do usuário autenticado, com nome, tema, formato, validade e data de criação.",
  inputSchema: {
    limit: z.number().int().min(1).max(50).optional().describe("Máximo de resultados (default 20)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: comErroVisivel(async ({ limit }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Não autenticado" }], isError: true };
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("encartes")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit ?? 20);
    if (error)
      return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? []) }],
      structuredContent: { encartes: data ?? [] },
    };
  }),
});
