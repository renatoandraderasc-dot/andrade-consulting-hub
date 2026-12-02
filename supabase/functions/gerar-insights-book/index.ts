// gerar-insights-book — pede à IA o rascunho de insights e do plano de ação do Book de uma loja.
// Recebe { store_id, mes?, substituir? }. Só administradores. Grava sempre como rascunho.
// Os números vêm de book.gen.js, o mesmo cálculo da tela /book (gerado por `bun run book:bundle`).
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { GatewayError, PaymentRequiredError, RateLimitError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";
// @ts-ignore pacote gerado, sem tipos
import { conferirResposta, lerFontesBook, lerProdutosBook, montarResumoBook, nomeMes, resumoEmTexto, ultimoMesFechado } from "./book.gen.js";

const Body = z.object({
  store_id: z.string().uuid(),
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  substituir: z.boolean().optional(),
});
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const INSTRUCOES = `Você é consultor de varejo supermercadista e escreve o fechamento mensal de uma loja para o dono dela.
Escreva em português do Brasil, em linguagem direta, sem jargão e sem saudações.

Você recebe o resumo com os números de cada página do book. Cada página começa com "### [id] título".

Para CADA página do resumo escreva um insight curto, com no máximo três frases, nesta ordem:
o que aconteceu; por quê; o que fazer.

Depois escreva um plano de ação com três a cinco ações para o mês seguinte, cada uma em uma frase, começando por um verbo e dizendo em que departamento ou indicador agir.

Regras sobre números (obrigatórias):
- Cite somente números que estão escritos no resumo, copiados exatamente como aparecem (mesmas casas, pontos e vírgulas).
- Não faça contas, não arredonde, não some, não estime e não crie metas, prazos ou percentuais novos.
- Não escreva nenhum outro algarismo: prazos e quantidades que não estão no resumo vão por extenso ou ficam de fora.
- O "por quê" só pode usar o que o resumo mostra. Se o resumo não explica a causa, diga o que precisa ser verificado na loja, sem inventar fato.
- Onde aparecer "sem histórico", diga que não há base de comparação; não trate como zero.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, serviceKey);

    const auth = req.headers.get("Authorization") || "";
    if (auth !== `Bearer ${serviceKey}`) {
      const uc = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
      const { data: u } = await uc.auth.getUser();
      if (!u.user) return json({ error: "Não autenticado" }, 401);
      const { data: adm } = await db.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      if (!adm) return json({ error: "Sem permissão" }, 403);
    }

    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return json({ error: p.error.flatten().fieldErrors }, 400);
    const { store_id: storeId, substituir } = p.data;
    const mes = p.data.mes ?? ultimoMesFechado();

    const { data: loja } = await db.from("stores").select("name").eq("id", storeId).maybeSingle();
    if (!loja) return json({ error: "Loja não encontrada" }, 404);

    // Nunca passa por cima de um book que já existe, a não ser que o administrador peça.
    const { data: existente, error: eEx } = await db.from("book_fechamentos").select("status").eq("store_id", storeId).eq("mes", mes).maybeSingle();
    if (eEx) throw new Error(eEx.message);
    if (existente && !substituir) {
      return json({ status: "mantido", motivo: existente.status === "rascunho" ? "Já existe um rascunho" : "Book já aprovado" });
    }

    const [fontes, produtos] = await Promise.all([lerFontesBook(db, storeId, mes), lerProdutosBook(db, storeId, mes)]);
    const paginas = montarResumoBook({ ...fontes, produtos }, mes) as { id: string; titulo: string; linhas: string[] }[];
    if (paginas.length === 0) return json({ status: "sem_dados", motivo: "Sem números salvos para este mês" });

    const stream = await streamResponse({
      model: "openai/gpt-6.1-sol",
      instructions: INSTRUCOES,
      input: [{ role: "user", content: `Loja: ${loja.name}\nMês do book: ${nomeMes(mes)}\n\n${resumoEmTexto(paginas)}` }],
      reasoning: { effort: "low" },
      text: {
        format: {
          type: "json_schema", name: "fechamento_book", strict: true,
          schema: {
            type: "object", additionalProperties: false, required: ["insights", "plano_de_acao"],
            properties: {
              insights: {
                type: "array",
                items: {
                  type: "object", additionalProperties: false, required: ["pagina", "texto"],
                  properties: { pagina: { type: "string", enum: paginas.map((x) => x.id) }, texto: { type: "string" } },
                },
              },
              plano_de_acao: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    });
    let saida = "";
    for await (const ev of stream) if (ev.type === "response.output_text.delta") saida += ev.delta;

    let resposta: { insights: { pagina: string; texto: string }[]; plano_de_acao: string[] };
    try { resposta = JSON.parse(saida); } catch { return json({ error: "A IA não devolveu um texto válido. Tente gerar de novo." }, 502); }
    const r = conferirResposta(resposta, paginas);
    if (Object.keys(r.insights).length === 0) {
      console.error("gerar-insights-book: tudo descartado", storeId, mes, r.descartados);
      return json({ error: "Os textos da IA citavam números fora do resumo e foram descartados. Tente gerar de novo." }, 502);
    }

    const { error } = await db.from("book_fechamentos").upsert({
      store_id: storeId, mes, status: "rascunho", insights: r.insights, plano_de_acao: r.plano,
      gerado_em: new Date().toISOString(),
    }, { onConflict: "store_id,mes" });
    if (error) throw new Error(error.message);
    if (r.descartados) console.warn("gerar-insights-book: textos descartados por número fora do resumo", storeId, mes, r.descartados);

    return json({ status: "gerado", paginas: Object.keys(r.insights).length, acoes: r.acoes, descartados: r.descartados });
  } catch (e) {
    if (e instanceof PaymentRequiredError) return json({ error: "Créditos de IA esgotados. Adicione créditos para gerar os books." }, 402);
    if (e instanceof RateLimitError) return json({ error: "Muitas gerações ao mesmo tempo. Aguarde um pouco e tente de novo." }, 429);
    if (e instanceof GatewayError) {
      console.error("gerar-insights-book IA", e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
      return json({ error: "A IA não respondeu. Tente gerar de novo." }, 502);
    }
    console.error("gerar-insights-book", e);
    return json({ error: e instanceof Error ? e.message : "Erro inesperado" }, 500);
  }
});
