// Dynamic stock for the leaflet suggestion: quantity of the last entry minus what was sold
// since that entry. Pure helpers; the data comes from the store report and the Hub.
type Row = Record<string, unknown>;

export interface EntradaProduto { data: string; qtd: number }
export interface EstoqueDinamico {
  entrada_data: string;
  entrada_qtd: number;
  venda_desde_entrada: number;
  estoque_dinamico: number;
  /** last day of sales that was counted (AAAA-MM-DD) */
  vendas_ate: string | null;
}

const numero = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = String(v).trim();
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return isFinite(n) ? n : 0;
};
const campo = (r: Row, ...chaves: string[]): unknown => {
  for (const k of chaves) {
    const v = r[k] ?? r[k.toUpperCase()];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
};

export const semZeros = (c: string) => c.trim().replace(/^0+/, "") || c.trim();
export const dataIso = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "";
};
const codigoDe = (r: Row) => semZeros(String(campo(r, "codigo", "cod", "cod_produto", "id_produto", "codigo_interno") ?? ""));

/** Latest entry of each product: every invoice of that same day is added up. */
export function ultimasEntradas(compras: Row[]): Map<string, EntradaProduto> {
  const mapa = new Map<string, EntradaProduto>();
  for (const l of compras) {
    const cod = codigoDe(l);
    const data = dataIso(campo(l, "data_entrada", "ultima_compra", "data_ultima_compra"));
    const qtd = numero(campo(l, "qtd_compra", "quantidade", "qtd_entrada"));
    if (!cod || !data || !(qtd > 0)) continue;
    const atual = mapa.get(cod);
    if (!atual || data > atual.data) mapa.set(cod, { data, qtd });
    else if (data === atual.data) atual.qtd += qtd;
  }
  return mapa;
}

/**
 * A saved entry is only used when it is really the last one: it must match the date the
 * store system reports, or, without that date, the saved entries must reach recent days.
 */
export function entradaConfiavel(
  salva: EntradaProduto | undefined, dataSistema: string, ultimoDiaSalvo: string, hoje: string,
): EntradaProduto | null {
  if (!salva) return null;
  if (dataSistema) return salva.data === dataSistema ? salva : null;
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 3);
  return ultimoDiaSalvo >= limite.toISOString().slice(0, 10) ? salva : null;
}

/** Adds one saved sales day to the running total of each product, from its entry day on. */
export function somarVendasDoDia(
  vendido: Map<string, number>, dia: string, linhas: Row[], entradas: Map<string, EntradaProduto>,
): void {
  for (const l of linhas) {
    const cod = codigoDe(l);
    const entrada = entradas.get(cod);
    if (!entrada || dia < entrada.data) continue;
    vendido.set(cod, (vendido.get(cod) ?? 0) +
      numero(campo(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda")));
  }
}

/** Without sales saved back to the entry day the result would be overstated, so it is unknown. */
export function calcularEstoqueDinamico(
  entrada: EntradaProduto | null, vendido: number, primeiroDiaVendas: string, ultimoDiaVendas: string,
): EstoqueDinamico | null {
  if (!entrada || !(entrada.qtd > 0)) return null;
  if (!primeiroDiaVendas || primeiroDiaVendas > entrada.data) {
    // an entry newer than the last saved sales day has nothing sold yet
    if (!(ultimoDiaVendas && entrada.data > ultimoDiaVendas)) return null;
  }
  const venda = Math.round(vendido * 1000) / 1000;
  return {
    entrada_data: entrada.data,
    entrada_qtd: entrada.qtd,
    venda_desde_entrada: venda,
    estoque_dinamico: Math.round((entrada.qtd - venda) * 1000) / 1000,
    vendas_ate: ultimoDiaVendas || null,
  };
}

export type Prioridade = "promocao_recente" | "estoque_dinamico_alto";

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/**
 * Products that go ahead of the others: in promotion within `promoDias`, or with dynamic
 * stock covering more than `estoqueAltoDias` days of the product's own daily sales.
 */
export function prioridadesDoProduto(
  p: { ultimaOferta: string | null; estoqueDinamico: number | null; vendaDia: number },
  hoje: string, cfg: { promoDias: number; estoqueAltoDias: number },
): Prioridade[] {
  const lista: Prioridade[] = [];
  const oferta = dataIso(p.ultimaOferta);
  if (cfg.promoDias > 0 && oferta) {
    const dias = diasEntre(oferta, hoje);
    // a promotion still running (end date ahead) also counts
    if (dias <= cfg.promoDias) lista.push("promocao_recente");
  }
  if (cfg.estoqueAltoDias > 0 && p.estoqueDinamico != null && p.estoqueDinamico > 0) {
    const cobertura = p.vendaDia > 0 ? p.estoqueDinamico / p.vendaDia : Infinity;
    if (cobertura >= cfg.estoqueAltoDias) lista.push("estoque_dinamico_alto");
  }
  return lista;
}

/** Priority products first (more reasons first), then the score. */
export const compararPrioridade = (
  a: { prioridades: Prioridade[]; score: number }, b: { prioridades: Prioridade[]; score: number },
) => b.prioridades.length - a.prioridades.length || b.score - a.score;
