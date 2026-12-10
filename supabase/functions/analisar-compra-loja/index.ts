// analisar-compra-loja — análise da I.A. sobre a sugestão de compra da Cotação da loja.
// A quantidade sugerida já vem calculada pelo aplicativo (regras de cobertura, lead time e
// segurança). A I.A. só aponta exageros, produtos em alta ou em queda e explica cada ajuste;
// nada é gravado aqui e o comprador decide se aplica.
// Body: { store_id, parametros, base, itens[] } — exige usuário ativo com acesso à loja.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { GatewayError, PaymentRequiredError, RateLimitError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.2.1";
import type {} from "../_shared/ai-gateway/models.d.ts";

const numero = z.number().finite();
const Body = z.object({
  store_id: z.string().uuid(),
  base: z.enum(["dinamico", "sistema"]),
  parametros: z.object({ cobertura_dias: numero.min(0).max(365), lead_time_dias: numero.min(0).max(180), seguranca_dias: numero.min(0).max(180) }),
  itens: z.array(z.object({
    codigo: z.string().min(1).max(40),
    descricao: z.string().max(200),
    categoria: z.string().max(120),
    venda_dia: numero.min(0),
    tendencia_pct: numero.nullable(),
    estoque: numero.nullable(),
    cobertura_dias: numero.nullable(),
    sugestao: numero.min(0),
    caixa: numero.nullable(),
    dias_desde_ultima_compra: numero.nullable(),
  })).min(1).max(120),
});
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const INSTRUCOES = `Você é comprador experiente de supermercado e revisa uma sugestão de compra já calculada.
Escreva em português do Brasil, direto, sem saudações.

A sugestão de cada produto foi calculada assim: venda por dia × (lead time + cobertura + estoque de segurança) − estoque.
Você recebe os parâmetros e, por produto: venda por dia, tendência (% dos últimos 7 dias contra os dias anteriores), estoque, cobertura atual em dias, quantidade sugerida, unidades por caixa e dias desde a última compra.

Para CADA produto devolva uma análise:
- situacao "exagero": a quantidade parece alta demais (ex.: venda em queda forte, cobertura atual já alta, produto de giro muito baixo).
- situacao "em_queda": a venda caiu de forma relevante; reduza a quantidade.
- situacao "em_alta": a venda subiu de forma relevante; aumente a quantidade.
- situacao "conferir": os dados parecem incoerentes (ex.: estoque zerado com venda alta e compra recente); mantenha a quantidade e diga o que conferir.
- situacao "ok": a sugestão está coerente; mantenha a quantidade.

Regras:
- quantidade_sugerida é em unidades; quando houver unidades por caixa, use múltiplo da caixa.
- Em "ok" e "conferir", quantidade_sugerida deve ser igual à sugestão recebida.
- Use somente os números recebidos; não invente preço, fornecedor, validade nem sazonalidade.
- explicacao: uma frase curta dizendo o motivo, citando os números que justificam.
- resumo: até três frases sobre o conjunto.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization") || "";
    const uc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await uc.auth.getUser();
    if (!u.user) return json({ error: "Não autenticado" }, 401);

    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return json({ error: p.error.flatten().fieldErrors }, 400);
    const { store_id, parametros, base, itens } = p.data;

    // As duas conferências rodam como o próprio usuário.
    const [ativo, acesso] = await Promise.all([uc.rpc("usuario_ativo"), uc.rpc("tem_acesso_loja", { _store_id: store_id })]);
    if (ativo.error || acesso.error || ativo.data !== true || acesso.data !== true) return json({ error: "Sem permissão para esta loja" }, 403);

    const codigos = [...new Set(itens.map((i) => i.codigo))];
    const linhas = itens.map((i) => JSON.stringify(i)).join("\n");
    const stream = await streamResponse({
      model: "openai/gpt-6.1-sol",
      instructions: INSTRUCOES,
      input: [{
        role: "user",
        content: `Parâmetros: cobertura ${parametros.cobertura_dias} dias, lead time ${parametros.lead_time_dias} dias, estoque de segurança ${parametros.seguranca_dias} dias. Estoque usado no cálculo: ${base === "dinamico" ? "estoque dinâmico (última compra menos vendas desde ela)" : "estoque do sistema"}.\n\nProdutos (um por linha, em JSON):\n${linhas}`,
      }],
      reasoning: { effort: "low" },
      text: {
        format: {
          type: "json_schema", name: "analise_compra", strict: true,
          schema: {
            type: "object", additionalProperties: false, required: ["analises", "resumo"],
            properties: {
              analises: {
                type: "array",
                items: {
                  type: "object", additionalProperties: false, required: ["codigo", "situacao", "quantidade_sugerida", "explicacao"],
                  properties: {
                    codigo: { type: "string", enum: codigos },
                    situacao: { type: "string", enum: ["ok", "exagero", "em_alta", "em_queda", "conferir"] },
                    quantidade_sugerida: { type: "number" },
                    explicacao: { type: "string" },
                  },
                },
              },
              resumo: { type: "string" },
            },
          },
        },
      },
    });
    let saida = "";
    for await (const ev of stream) if (ev.type === "response.output_text.delta") saida += ev.delta;

    let resposta: { analises: { codigo: string; situacao: string; quantidade_sugerida: number; explicacao: string }[]; resumo: string };
    try { resposta = JSON.parse(saida); } catch { return json({ error: "A I.A. não devolveu uma análise válida. Tente de novo." }, 502); }

    const porCodigo = new Map(itens.map((i) => [i.codigo, i]));
    const vistos = new Set<string>();
    const analises = [];
    for (const a of resposta.analises ?? []) {
      const item = porCodigo.get(a.codigo);
      if (!item || vistos.has(a.codigo)) continue;
      vistos.add(a.codigo);
      const mantem = a.situacao === "ok" || a.situacao === "conferir";
      let quantidade = mantem || !Number.isFinite(a.quantidade_sugerida) ? item.sugestao : Math.max(0, a.quantidade_sugerida);
      // Caixa fechada, como na sugestão das regras.
      if (item.caixa && item.caixa > 1) quantidade = Math.ceil(quantidade / item.caixa) * item.caixa; else quantidade = Math.ceil(quantidade);
      analises.push({ codigo: a.codigo, situacao: a.situacao, quantidade, explicacao: String(a.explicacao ?? "").slice(0, 400) });
    }
    return json({ analises, resumo: String(resposta.resumo ?? "").slice(0, 800) });
  } catch (e) {
    if (e instanceof PaymentRequiredError) return json({ error: "Créditos de I.A. esgotados. Adicione créditos para analisar a compra." }, 402);
    if (e instanceof RateLimitError) return json({ error: "Muitas análises ao mesmo tempo. Aguarde um pouco e tente de novo." }, 429);
    if (e instanceof GatewayError) {
      console.error("analisar-compra-loja IA", e.code, e.httpStatus, JSON.stringify(e.ids ?? {}));
      return json({ error: "A I.A. não respondeu. Tente de novo." }, 502);
    }
    console.error("analisar-compra-loja", e);
    return json({ error: "Erro inesperado ao analisar a compra." }, 500);
  }
});
