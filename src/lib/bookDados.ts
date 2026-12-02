/** Leitura do Book no banco. O que cada usuário enxerga é decidido pelas regras de acesso por loja do banco. */
import { supabase } from "@/integrations/supabase/client";
import { limitesMes, somarMeses } from "@/lib/carteira";
import { chaveDepto, mesesDoBook, type FontesMes, type MetaPic, type ProdutoMes } from "@/lib/book";

const db = supabase as any;

/** Lê todas as páginas: a API devolve no máximo 1000 linhas por vez. */
async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

const lista = (dados: unknown): Record<string, unknown>[] => {
  if (Array.isArray(dados)) return dados;
  const d = dados as Record<string, unknown> | null;
  const interna = d && (d.dados ?? d.rows ?? d.linhas);
  return Array.isArray(interna) ? interna : [];
};

export interface DadosBook {
  fontes: Record<string, FontesMes>;
  metasPic: MetaPic[];
  mapaSecoes: Record<string, string>;
  insights: Record<string, string>;
}

export async function carregarBook(storeId: string, mes: string): Promise<DadosBook> {
  const meses = mesesDoBook(mes);
  const lim = meses.map(limitesMes);
  const { ano } = limitesMes(mes);
  const atual = limitesMes(mes);

  const [cache, historico, book, metas, mapa, insights] = await Promise.all([
    // mês cheio salvo no Hub: só linhas que começam no dia 1 e terminam no último dia
    db.from("relatorio_cache")
      .select("relatorio, fim, linhas, dados, atualizado_em")
      .eq("store_id", storeId)
      .in("relatorio", ["kpis_periodo", "vendas_secao_periodo", "compras_vendas_periodo"])
      .in("fim", lim.map((l) => l.fim))
      .filter("params->>inicio", "in", `(${lim.map((l) => l.inicio).join(",")})`)
      .order("atualizado_em", { ascending: false }),
    todas<any>((de, ate) =>
      db.from("compras_historico").select("departamento, ano, mes, venda, cmv, compra")
        .eq("store_id", storeId).in("ano", [ano - 1, ano]).order("id").range(de, ate)),
    todas<any>((de, ate) =>
      db.from("book_kpis_mensais").select("mes, departamento, cupons, mix_itens, volume, ruptura_pct, compras")
        .eq("store_id", storeId).in("mes", meses).order("id").range(de, ate)),
    todas<any>((de, ate) =>
      db.from("store_daily_metrics").select("department, meta_vendas, realizado_vendas")
        .eq("store_id", storeId).gte("date", atual.inicio).lte("date", atual.fim).order("id").range(de, ate)),
    db.from("vr_secao_departamento").select("secao_vr, department").eq("store_id", storeId),
    db.from("book_insights").select("pagina, texto").eq("store_id", storeId).eq("mes", mes),
  ]);
  if (cache.error) throw cache.error;
  if (insights.error) throw insights.error;

  const fontes: Record<string, FontesMes> = {};
  const de = (m: string) => (fontes[m] ||= {});

  // entre cópias do mesmo relatório e mês, vale a mais completa; em empate, a mais recente (já vem primeiro)
  const melhor = new Map<string, any>();
  for (const r of cache.data || []) {
    const k = `${r.relatorio}|${r.fim}`;
    const atualMelhor = melhor.get(k);
    if (!atualMelhor || (r.linhas || 0) > (atualMelhor.linhas || 0)) melhor.set(k, r);
  }
  for (const r of melhor.values()) {
    const f = de(String(r.fim).slice(0, 7));
    if (r.relatorio === "kpis_periodo") f.kpis = r.dados;
    else if (r.relatorio === "vendas_secao_periodo") f.secoes = lista(r.dados);
    else f.comprasVendas = lista(r.dados);
  }
  for (const h of historico) {
    const m = `${h.ano}-${String(h.mes).padStart(2, "0")}`;
    if (meses.includes(m)) (de(m).historico ||= []).push(h);
  }
  for (const b of book) (de(b.mes).book ||= []).push(b);

  const mapaSecoes: Record<string, string> = {};
  for (const m of mapa.data || []) mapaSecoes[chaveDepto(m.secao_vr)] = m.department;

  return {
    fontes,
    metasPic: metas,
    mapaSecoes,
    insights: Object.fromEntries((insights.data || []).map((i: any) => [i.pagina, i.texto])),
  };
}

/** Venda por produto do mês e do mês anterior (só existe depois da sincronização do book). */
export async function carregarProdutosBook(storeId: string, mes: string) {
  const ler = (m: string) => todas<ProdutoMes>((de, ate) =>
    db.from("book_produtos_mensais")
      .select("codigo, ean, descricao, departamento, valor, quantidade, estoque_fim_mes")
      .eq("store_id", storeId).eq("mes", m).order("id").range(de, ate));
  const [atual, anterior] = await Promise.all([ler(mes), ler(somarMeses(mes, -1))]);
  return { atual, anterior };
}

export async function salvarInsight(storeId: string, mes: string, pagina: string, texto: string, userId?: string) {
  const { error } = await db.from("book_insights").upsert(
    { store_id: storeId, mes, pagina, texto, atualizado_por: userId ?? null, atualizado_em: new Date().toISOString() },
    { onConflict: "store_id,mes,pagina" },
  );
  if (error) throw error;
}
