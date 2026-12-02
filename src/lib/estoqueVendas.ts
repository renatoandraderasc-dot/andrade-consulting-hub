import { num, pick, type RelatorioResultado } from "@/lib/vrReport";

export interface EstoqueVendaLinha {
  codigo: string; ultimaCompra: string; qtdCompra: number; valorCompra: number;
  qtdVenda: number; valorVenda: number; progresso: number; estoqueDinamico: number;
}
const codigo = (l: unknown) => String(pick(l, "codigo", "cod", "cod_produto", "id_produto") ?? "");
const dataValida = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "";
};

/** A análise de entradas é a fonte de compras em unidades e datas reais, nunca primeira_compra. */
export function aplicarComprasFiltradas<T extends EstoqueVendaLinha>(linhas: T[], compras: unknown[]): T[] {
  const mapa = new Map<string, { qtd: number; valor: number; data: string }>();
  for (const l of compras) {
    const cod = codigo(l);
    if (!cod) continue;
    const cur = mapa.get(cod) ?? { qtd: 0, valor: 0, data: "" };
    cur.qtd += num(pick(l, "qtd_compra", "quantidade"));
    cur.valor += num(pick(l, "valor_compra", "valor_total"));
    const data = dataValida(pick(l, "data_entrada", "ultima_compra", "data_ultima_compra"));
    if (data > cur.data) cur.data = data;
    mapa.set(cod, cur);
  }
  return linhas.flatMap(l => {
    const c = mapa.get(l.codigo);
    if (!c) return [];
    return [{ ...l, qtdCompra: c.qtd, valorCompra: c.valor, ultimaCompra: c.data || l.ultimaCompra }];
  });
}

type Consultar = (relatorio: string, params: Record<string, unknown>) => Promise<RelatorioResultado>;
const conferir = (r: RelatorioResultado) => {
  if (r.offline || r.indisponivel || r.erro || r.aviso) throw new Error(r.erro || "Vendas desde a última entrada indisponíveis. Mantivemos os dados anteriores.");
};

/**
 * Vendas sempre recalculadas: da última entrada DENTRO do período filtrado de compras
 * (data vinda de aplicarComprasFiltradas) até D-1. Entradas posteriores ao filtro não
 * mudam o início, pois o estoque dinâmico mede o que resta das compras do período.
 */
export async function complementarVendasEstoque<T extends EstoqueVendaLinha>(
  linhas: T[], _inicioCompras: string, _fimCompras: string, d1: string, consultar: Consultar,
): Promise<T[]> {
  if (!linhas.length) return linhas;
  const grupos = new Map<string, Set<string>>();
  const semVendaAinda = new Set<string>();
  for (const l of linhas) {
    const data = dataValida(l.ultimaCompra);
    if (!data) throw new Error(`Última entrada não disponível para o produto ${l.codigo}. Mantivemos os dados anteriores.`);
    // Entrada de hoje: ainda não há dia fechado de venda depois dela.
    if (data > d1) { semVendaAinda.add(l.codigo); continue; }
    const codigos = grupos.get(data) ?? new Set<string>();
    codigos.add(l.codigo); grupos.set(data, codigos);
  }
  const vendas = new Map<string, { qtd: number; valor: number }>();
  for (const cod of semVendaAinda) vendas.set(cod, { qtd: 0, valor: 0 });
  // Uma consulta por data de entrada, em sequência (pontes lentas caem com consultas paralelas).
  for (const [inicio, codigos] of [...grupos].sort(([a], [b]) => a.localeCompare(b))) {
    const r = await consultar("ranking_produtos", { inicio, fim: d1, limite: 200000 });
    conferir(r);
    // Uma resposta possivelmente truncada não comprova ausência de vendas.
    if (r.dados.length >= 200000) throw new Error("Relatório de vendas incompleto. Mantivemos os dados anteriores.");
    for (const cod of codigos) vendas.set(cod, { qtd: 0, valor: 0 });
    for (const l of r.dados) {
      const cod = codigo(l);
      if (!codigos.has(cod)) continue;
      const v = vendas.get(cod)!;
      v.qtd += num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda"));
      v.valor += num(pick(l, "total_vendido", "valor_venda", "venda", "vendas", "valor"));
    }
  }
  return linhas.map(l => {
    const v = vendas.get(l.codigo);
    if (!v) return l;
    return { ...l, ultimaCompra: dataValida(l.ultimaCompra), qtdVenda: v.qtd, valorVenda: v.valor,
      progresso: l.qtdCompra > 0 ? v.qtd / l.qtdCompra * 100 : 0,
      estoqueDinamico: l.qtdCompra - v.qtd };
  });
}
