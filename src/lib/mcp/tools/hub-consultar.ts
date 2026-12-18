import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { HUB_TABELAS } from "../hub-tabelas";

function supabaseForUser(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const OPERADORES = ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "in", "is_null", "not_null"] as const;
type Celula = string | number | boolean | null;
type Json = Celula | Json[] | { [k: string]: Json };

const erro = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });

export default defineTool({
  name: "hub_consultar",
  title: "Consultar uma tabela do Hub",
  description:
    "Lê linhas de qualquer tabela do Hub listada em hub_tabelas, com colunas, filtros, ordenação e paginação. Só leitura: não grava, não apaga, não dispara nada. Vale a permissão do usuário conectado (as mesmas lojas e módulos que ele vê no Hub). Devolve também o total de linhas que atendem ao filtro. Colunas de senha, token e chave de API não são devolvidas.",
  inputSchema: {
    tabela: z.string().describe("Nome da tabela (veja hub_tabelas)."),
    colunas: z.array(z.string()).max(60).optional().describe("Colunas a devolver. Sem isso, vêm todas as liberadas."),
    filtros: z.array(z.object({
      coluna: z.string(),
      operador: z.enum(OPERADORES),
      valor: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()])).max(300)]).optional()
        .describe("Valor do filtro. Para 'in' uma lista; para 'ilike' o texto com % (ex: %uniao%); sem valor em is_null e not_null."),
    })).max(12).optional().describe("Filtros, todos combinados com E."),
    ordenar_por: z.string().optional().describe("Coluna para ordenar."),
    decrescente: z.boolean().optional().describe("true = do maior para o menor."),
    limit: z.number().int().min(1).max(1000).optional().describe("Máximo de linhas (default 100, teto 1000)."),
    offset: z.number().int().min(0).optional().describe("Quantas linhas pular (default 0)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ tabela, colunas, filtros, ordenar_por, decrescente, limit, offset }, ctx) => {
    if (!ctx.isAuthenticated()) return erro("Não autenticado");
    const liberadas = Object.prototype.hasOwnProperty.call(HUB_TABELAS, tabela) ? HUB_TABELAS[tabela] : null;
    if (!liberadas) return erro(`Tabela "${tabela}" não está liberada para consulta. Use hub_tabelas para ver as disponíveis.`);
    const cols = colunas && colunas.length ? colunas : liberadas;
    const usadas = [...cols, ...(filtros ?? []).map((f) => f.coluna), ...(ordenar_por ? [ordenar_por] : [])];
    const fora = usadas.filter((c) => !liberadas.includes(c));
    if (fora.length) return erro(`Coluna não liberada ou inexistente em ${tabela}: ${[...new Set(fora)].join(", ")}`);

    const sb = supabaseForUser(ctx);
    // deno-lint-ignore no-explicit-any
    let q = (sb.from(tabela) as any).select(cols.join(", "), { count: "exact" }); // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const f of filtros ?? []) {
      const v = f.valor;
      if (f.operador === "is_null") q = q.is(f.coluna, null);
      else if (f.operador === "not_null") q = q.not(f.coluna, "is", null);
      else if (f.operador === "in") {
        if (!Array.isArray(v)) return erro(`O filtro 'in' em ${f.coluna} precisa de uma lista`);
        q = q.in(f.coluna, v);
      } else {
        if (v === undefined || Array.isArray(v)) return erro(`O filtro '${f.operador}' em ${f.coluna} precisa de um valor único`);
        q = q[f.operador](f.coluna, v);
      }
    }
    if (ordenar_por) q = q.order(ordenar_por, { ascending: !decrescente });
    const inicio = offset ?? 0;
    const tamanho = limit ?? 100;
    const { data, error, count } = await q.range(inicio, inicio + tamanho - 1);
    if (error) return erro(error.message);
    const linhas = ((data ?? []) as Record<string, Json | undefined>[]).map((l) => cols.map((c) => l[c] ?? null));
    const saida = { tabela, total_no_filtro: count ?? null, offset: inicio, devolvidas: linhas.length, colunas: cols, linhas };
    return { content: [{ type: "text", text: JSON.stringify(saida) }], structuredContent: saida as { [k: string]: Json } };
  },
});
