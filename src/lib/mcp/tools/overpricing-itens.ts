import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function supabaseForUser(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const COLUNAS = ["codigo", "descricao", "status", "preco_original", "preco_programado", "preco_erp_antes", "preco_erp_ultimo", "preco_retorno_aplicado", "custo", "id_familia", "curva", "tentativas", "observacao"] as const;

export default defineTool({
  name: "overpricing_itens",
  title: "Produtos de uma campanha do Overpricing",
  description:
    "Produtos de uma campanha do Overpricing com a situação de cada um: preço original, preço programado, último preço lido no ERP, status e observação. Devolve também a contagem por status da campanha inteira. As linhas vêm em formato compacto (colunas + linhas), em páginas de até 1000: use offset para a página seguinte. Somente leitura.",
  inputSchema: {
    campanha_id: z.string().uuid().describe("Id da campanha (use overpricing_campanhas para achar)."),
    status: z.string().optional().describe("Só os produtos com este status (ex: conflito, programado, ativo, erro). Opcional."),
    offset: z.number().int().min(0).optional().describe("Quantos produtos pular (default 0)."),
    limit: z.number().int().min(1).max(1000).optional().describe("Máximo de produtos nesta página (default 500, teto 1000)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ campanha_id, status, offset, limit }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Não autenticado" }], isError: true };
    const sb = supabaseForUser(ctx);
    // Contagem por status da campanha inteira (em páginas, porque a API devolve no máximo 1000 linhas por vez).
    const porStatus: Record<string, number> = {};
    let total = 0;
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error } = await sb.from("overpricing_itens").select("status").eq("campanha_id", campanha_id).order("id").range(de, de + 999);
      if (error) return { content: [{ type: "text", text: error.message }], isError: true };
      for (const l of data ?? []) { porStatus[l.status] = (porStatus[l.status] ?? 0) + 1; total++; }
      if (!data || data.length < 1000) break;
    }
    const inicio = offset ?? 0;
    const tamanho = limit ?? 500;
    let q = sb.from("overpricing_itens").select(COLUNAS.join(", ")).eq("campanha_id", campanha_id).order("codigo").range(inicio, inicio + tamanho - 1);
    if (status) q = q.eq("status", status);
    const { data: itens, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    type Celula = string | number | null;
    const linhas: Celula[][] = ((itens ?? []) as unknown as Record<string, Celula | undefined>[]).map((i) => COLUNAS.map((c) => i[c] ?? null));
    const saida = { campanha_id, total_na_campanha: total, por_status: porStatus, filtro_status: status ?? null, offset: inicio, devolvidos: linhas.length, colunas: [...COLUNAS], linhas };
    return { content: [{ type: "text", text: JSON.stringify(saida) }], structuredContent: saida };
  },
});
