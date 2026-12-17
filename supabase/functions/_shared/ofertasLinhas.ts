// Pure mapping of the bridge report `ofertas_periodo` to encarte_promo_evento rows.
type Row = Record<string, unknown>;
const dataIso = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "";
};
const numero = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v ?? "").trim();
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : 0;
};
const campo = (r: Row, ...chaves: string[]): unknown => {
  for (const k of chaves) for (const c of [k, k.toUpperCase()]) {
    if (r[c] !== undefined && r[c] !== null && r[c] !== "") return r[c];
  }
  return null;
};

/** Report rows -> rows to save; a row without code, valid period or price is dropped, one per key. */
export function linhasDeOferta(dados: Row[], storeId: string): Row[] {
  const porChave = new Map<string, Row>();
  for (const l of dados) {
    const codigo = String(campo(l, "codigo", "cod", "id_produto", "cod_produto") ?? "").trim();
    const inicio = dataIso(campo(l, "data_inicio", "inicio"));
    const fim = dataIso(campo(l, "data_fim", "fim", "data_termino"));
    const preco = numero(campo(l, "preco_oferta", "preco"));
    if (!codigo || !inicio || !fim || fim < inicio || !(preco > 0)) continue;
    porChave.set(`${codigo}|${inicio}`, {
      store_id: storeId, codigo, data_inicio: inicio, data_fim: fim, preco_oferta: preco, origem: "erp",
    });
  }
  return [...porChave.values()];
}
