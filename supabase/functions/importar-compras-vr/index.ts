// ============================================================
// importar-compras-vr
// Importa venda, CMV e compra por departamento/mes da API do VR
// para compras_historico. Usa o mesmo mapeamento secao->departamento.
// Body: { store_id, inicio: "AAAA-MM-DD", fim: "AAAA-MM-DD" }
// (o periodo e quebrado mes a mes automaticamente)
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { CONSULTA_TRANSFERENCIAS, descontarComprasPorDepartamento, lerSaidas, temCampoCompra } from "../_shared/transferencias.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function norm(s: string): string {
  return (s || "").toUpperCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

function pick(linha: Record<string, unknown>, ...campos: string[]): unknown {
  const entradas = Object.entries(linha);
  for (const campo of campos) {
    const encontrado = entradas.find(([chave, valor]) => chave.toLowerCase() === campo.toLowerCase() && valor != null);
    if (encontrado) return encontrado[1];
  }
  return undefined;
}

function numero(valor: unknown): number {
  const n = Number.parseFloat(String(valor ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function mercadologico1(linha: Record<string, unknown>): string {
  return String(pick(
    linha,
    "m1_departamento",
    "mercadologico1",
    "mercadologico_1",
    "merc1",
    "nivel1",
    "departamento",
    "secao",
    "desc_secao",
    "descricao_secao",
    "sec",
    "dept",
    "grupo_1",
  ) ?? "").trim().toUpperCase();
}

function mesesDoPeriodo(inicio: string, fim: string) {
  const out: { ano: number; mes: number; ini: string; fim: string }[] = [];
  const [ai, mi] = inicio.split("-").map(Number);
  const [af, mf] = fim.split("-").map(Number);
  let ano = ai, mes = mi;
  while (ano < af || (ano === af && mes <= mf)) {
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    out.push({
      ano, mes,
      ini: `${ano}-${String(mes).padStart(2, "0")}-01`,
      fim: `${ano}-${String(mes).padStart(2, "0")}-${ultimo}`,
    });
    mes++; if (mes > 12) { mes = 1; ano++; }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) =>
    new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const { store_id, inicio, fim } = await req.json();
    if (!store_id || !inicio || !fim) return json({ erro: "informe store_id, inicio e fim" }, 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const { data: cfg } = await supabase.from("store_vr_config")
      .select("api_url, api_key, sistema, codigo_loja").eq("store_id", store_id).single();
    if (!cfg) return json({ erro: "loja sem conexao cadastrada" }, 400);

    const { data: mapas } = await supabase.from("vr_secao_departamento")
      .select("secao_vr, department").eq("store_id", store_id);
    const mapa = new Map<string, string>();
    for (const m of mapas ?? []) mapa.set(norm(m.secao_vr), m.department);

    // busca compras x vendas no sistema da loja (VR ou WebSac).
    // Preferimos o relatorio por produto: ele traz o mercadologico 1 real,
    // entao o historico fica com os mesmos departamentos da tela.
    async function buscar(ini: string, fimM: string): Promise<Record<string, string>[]> {
      const produto = await consultarRelatorioLoja({
        supabaseUrl, serviceKey, storeId: store_id,
        relatorio: "compras_vendas_produto",
        params: { inicio: ini, fim: fimM },
        cfg,
        timeoutMs: 110000,
      });
      // Algumas pontes respondem a este nome com um relatório só de vendas (sem
      // coluna de compra); aceitar isso gravaria compra zero no histórico.
      if (produto.ok && Array.isArray(produto.dados) && produto.dados.length && temCampoCompra(produto.dados)) {
        return produto.dados as Record<string, string>[];
      }

      const r = await consultarRelatorioLoja({
        supabaseUrl, serviceKey, storeId: store_id,
        relatorio: "compras_vendas_periodo",
        params: { inicio: ini, fim: fimM },
        cfg,
        timeoutMs: 110000,
      });
      if (!r.ok) throw new Error(r.erro ?? "falha ao consultar o sistema da loja");
      return r.dados as Record<string, string>[];
    }

    const registros: Record<string, unknown>[] = [];
    const meses = mesesDoPeriodo(inicio, fim);

    for (const m of meses) {
      let linhas: Record<string, string>[] = [];
      try {
        linhas = await buscar(m.ini, m.fim);
      } catch (e) {
        return json({ erro: e instanceof Error ? e.message : String(e) }, 502);
      }

      // Saídas por transferência entre lojas não são compra desta loja.
      // Ponte sem a consulta: grava sem desconto. Consulta que já funcionou e falhou: não grava.
      const depDe = (l: unknown) => {
        const linha = l as Record<string, unknown>;
        return mercadologico1(linha) || mapa.get(norm(String(pick(linha, "secao") ?? ""))) || "SEM DEPARTAMENTO";
      };
      const transf = await consultarRelatorioLoja({
        supabaseUrl, serviceKey, storeId: store_id, relatorio: CONSULTA_TRANSFERENCIAS,
        params: { inicio: m.ini, fim: m.fim }, cfg, timeoutMs: 110000,
      });
      if (transf.ok && Array.isArray(transf.dados)) {
        linhas = descontarComprasPorDepartamento(linhas, lerSaidas(transf.dados, depDe), depDe);
      } else {
        const { count, error } = await supabase.from("relatorio_cache").select("id", { count: "exact", head: true })
          .eq("store_id", store_id).eq("relatorio", CONSULTA_TRANSFERENCIAS);
        if (error || (count ?? 0) > 0) return json({ erro: "falha ao ler as transferências entre lojas; histórico não alterado" }, 502);
      }

      const acc = new Map<string, { venda: number; cmv: number; compra: number }>();
      for (const l of linhas) {
        // Mercadologico 1: VR devolve apenas "secao" (que e o nivel 1);
        // WebSac/Oracle devolvem "nivel1"/"departamento".
        const secao = String(pick(l, "secao") ?? "");
        const dep = mercadologico1(l) || mapa.get(norm(secao)) || "SEM DEPARTAMENTO";

        const cur = acc.get(dep) ?? { venda: 0, cmv: 0, compra: 0 };
        cur.venda += numero(pick(l, "total_venda", "venda", "vendas", "total_vendido"));
        cur.cmv += numero(pick(l, "custo_com_imposto", "custo_c_imposto", "cmv", "custo"));
        cur.compra += numero(pick(l, "total_compra", "compra", "compras"));
        acc.set(dep, cur);
      }
      for (const [departamento, t] of acc) {
        registros.push({
          store_id, departamento, ano: m.ano, mes: m.mes,
          venda: Math.round(t.venda * 100) / 100,
          cmv: Math.round(t.cmv * 100) / 100,
          compra: Math.round(t.compra * 100) / 100,
          atualizado_em: new Date().toISOString(),
        });
      }
    }


    // O histórico é um retrato mensal. Remova o retrato anterior antes de
    // gravar o atual para não manter departamentos/valores de consultas antigas.
    let gravadas = 0;
    for (const m of meses) {
      const { error: deleteError } = await supabase.from("compras_historico")
        .delete()
        .eq("store_id", store_id)
        .eq("ano", m.ano)
        .eq("mes", m.mes);
      if (deleteError) return json({ erro: deleteError.message, gravadas }, 500);

      const registrosMes = registros.filter((r) => r.ano === m.ano && r.mes === m.mes);
      for (let i = 0; i < registrosMes.length; i += 500) {
        const lote = registrosMes.slice(i, i + 500);
        const { error } = await supabase.from("compras_historico").insert(lote);
        if (error) return json({ erro: error.message, gravadas }, 500);
        gravadas += lote.length;
      }
    }

    return json({ ok: true, meses: meses.length, gravadas });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
