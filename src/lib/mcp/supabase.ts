import { createClient } from "@supabase/supabase-js";
import type { ToolContext } from "@lovable.dev/mcp-js";

// Cliente do banco com o login de quem conectou (vale a permissao dele).
// A chave publica pode estar em nomes diferentes conforme o projeto; sem nenhuma, o erro diz qual falta.
export function supabaseForUser(ctx: ToolContext) {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url) throw new Error("Configuração ausente na função mcp: SUPABASE_URL");
  if (!chave) throw new Error("Configuração ausente na função mcp: SUPABASE_PUBLISHABLE_KEY ou SUPABASE_ANON_KEY");
  return createClient(url, chave, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Resposta = { content: { type: "text"; text: string }[]; isError?: boolean; structuredContent?: unknown };

// Faz qualquer falha voltar como mensagem legivel em vez de "tool execution failed".
export function comErroVisivel<A, R extends Resposta>(fn: (input: A, ctx: ToolContext) => Promise<R> | R) {
  return async (input: A, ctx: ToolContext) => {
    try {
      return await fn(input, ctx);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: "text" as const, text: `Falha na consulta: ${msg}` }], isError: true };
    }
  };
}
