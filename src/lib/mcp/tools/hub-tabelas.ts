import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { HUB_TABELAS } from "../hub-tabelas";

export default defineTool({
  name: "hub_tabelas",
  title: "Tabelas do Hub",
  description:
    "Lista as tabelas do Hub que podem ser consultadas com hub_consultar e as colunas de cada uma. Cobre todos os módulos (compras, cotação, encartes, escala, jornada, book, overpricing, recebimento, whatsapp, métricas das lojas etc.). Use `busca` para filtrar pelo nome. Somente leitura.",
  inputSchema: {
    busca: z.string().optional().describe("Parte do nome da tabela ou de uma coluna (ex: 'cotacao', 'escala', 'store_id'). Opcional."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ busca }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Não autenticado" }], isError: true };
    const b = (busca ?? "").trim().toLowerCase();
    const tabelas: Record<string, string[]> = {};
    for (const [nome, colunas] of Object.entries(HUB_TABELAS)) {
      if (!b || nome.includes(b) || colunas.some((c) => c.includes(b))) tabelas[nome] = colunas;
    }
    const saida = { total: Object.keys(tabelas).length, tabelas };
    return { content: [{ type: "text", text: JSON.stringify(saida) }], structuredContent: saida };
  },
});
