// Regras puras do resumo diário de WhatsApp (testáveis sem banco).
/** Número vindo do sistema da loja: aceita número, "1234.56" e o formato brasileiro "1.234,56". */
export const num = (v: unknown) => {
  if (typeof v === "string") {
    const t = v.trim().replace(/[R$\s%]/g, "");
    v = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
type Linha = Record<string, unknown>;
/** Cada sistema de loja nomeia as colunas de um jeito (maiúsculas, plural, prefixos); os nomes aceitos ficam aqui. */
export const NOMES = {
  codigo: ["codigo", "cod", "id_produto", "codproduto", "cod_produto", "codigo_produto", "idproduto", "produto_id", "cd_produto", "plu"],
  produto: ["produto", "descricao", "nome", "desc_produto", "descricao_produto", "nome_produto", "ds_produto"],
  venda: ["vendas", "venda", "total_venda", "total_vendas", "valor_venda", "valor_vendas", "total_vendido", "valor_vendido", "vl_venda", "vlr_venda", "valor"],
  compra: ["compra", "compras", "total_compra", "total_compras", "valor_compra", "valor_compras", "vl_compra", "vlr_compra"],
  lucro: ["lucro", "lucro_bruto", "valor_lucro", "vl_lucro"],
  cmv: ["cmv", "custo_total", "total_custo", "custo_com_imposto"],
  margem: ["margem", "margem_pct", "margem_percentual", "perc_margem"],
  nota: ["numero_nota", "numero_nf", "nota", "nf"],
  custoUnit: ["custo_unit", "custo_unitario", "custo_unidade"],
} as const;
const chave = (k: string) => k.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s.-]+/g, "_");
/** Linha com os nomes das colunas padronizados (minúsculas, sem acento, com _). */
export function minusculas(r: unknown): Linha {
  const o: Linha = {};
  if (!r || typeof r !== "object") return o;
  for (const [k, v] of Object.entries(r as Linha)) { const c = chave(k); if (!(c in o) || o[c] == null) o[c] = v; }
  return o;
}
/** Linhas salvas no Hub: aceita lista direta ou objeto com a lista dentro (dados/rows/linhas). */
export function linhas(dados: unknown): Linha[] {
  let d = dados;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch { return []; } }
  if (d && !Array.isArray(d) && typeof d === "object") {
    const o = d as Linha;
    d = o.dados ?? o.rows ?? o.linhas ?? o.data ?? o.resultado ?? [];
  }
  return Array.isArray(d) ? d.filter((x) => x && typeof x === "object").map(minusculas) : [];
}
/** Primeiro valor preenchido entre os nomes aceitos (linha já padronizada ou não). */
export function ler(r: Linha, nomes: readonly string[]): unknown {
  for (const n of nomes) { const v = r[n]; if (v != null && v !== "") return v; }
  const m = minusculas(r);
  for (const n of nomes) { const v = m[n]; if (v != null && v !== "") return v; }
  return undefined;
}
/** Soma de uma coluna de valor (venda ou compra) nas linhas de um relatório. */
export const somar = (ls: Linha[], nomes: readonly string[]) => ls.reduce((t, l) => t + num(ler(l, nomes)), 0);
/** Produto vendido no dia, lido de qualquer formato de ranking; margem como fração (0,1 = 10%). */
export function produtoDe(r: Linha) {
  const vendas = num(ler(r, NOMES.venda));
  const lu = ler(r, NOMES.lucro), cm = ler(r, NOMES.cmv), mg = ler(r, NOMES.margem);
  const lucro = lu != null ? num(lu) : cm != null ? vendas - num(cm) : mg != null ? vendas * (Math.abs(num(mg)) > 1 ? num(mg) / 100 : num(mg)) : 0;
  const temMargem = lu != null || cm != null || mg != null;
  return { codigo: num(ler(r, NOMES.codigo)), produto: String(ler(r, NOMES.produto) ?? "").trim(), vendas, lucro, margem: vendas > 0 && temMargem ? lucro / vendas : 0 };
}
/** Quantas linhas do ranking foram reconhecidas (código e venda); 0 com linhas presentes indica formato novo. */
export const reconhecidas = (ranking: Linha[]) => ranking.filter((r) => { const p = produtoDe(r); return p.codigo && p.vendas > 0; }).length;
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pct = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;
/** Margem (fracao) sempre com 2 casas apos a virgula. */
export const pctMargem = (v: number) => `${(v * 100).toFixed(2).replace(".", ",")}%`;

/** Códigos que a loja tirou do mix: ficam fora das listas de produtos do resumo. */
export const codigosForaMix = (registros: { codigo: string | null }[]) => new Set(registros.map((r) => num(r.codigo)).filter((c) => c > 0));

/** Produtos vendidos com prejuízo (margem abaixo de 0%), maiores perdas primeiro. */
export function margemNegativa(ranking: Record<string, unknown>[]) {
  return ranking
    .map(produtoDe)
    .filter((r) => r.vendas > 0 && r.margem < 0)
    .sort((a, b) => a.lucro - b.lucro);
}

/** Produtos de venda diária que não aparecem nas vendas do dia. */
export function naoVendidos(lista: { codigo: number; descricao: string | null }[], ranking: Record<string, unknown>[]) {
  const vendidos = new Set(ranking.map(produtoDe).filter((r) => r.vendas > 0).map((r) => r.codigo));
  return lista.filter((p) => !vendidos.has(p.codigo));
}

/** Itens da nota com custo unitário acima da última compra (tolerância de 0,5%). */
export function custoMaior(itens: { codproduto: number | null; descricao: string; custo: number }[], ultimo: Map<number, number>) {
  return itens
    .filter((i) => i.codproduto && ultimo.get(i.codproduto)! > 0 && i.custo > ultimo.get(i.codproduto)! * 1.005)
    .map((i) => ({ ...i, anterior: ultimo.get(i.codproduto!)!, alta: i.custo / ultimo.get(i.codproduto!)! - 1 }));
}

/** Só código, nome e venda de quem vendeu no dia: o que a escolha dos produtos de venda diária precisa guardar. */
export const vendidosDoDia = (ranking: Linha[]): Linha[] =>
  ranking.map(produtoDe).filter((p) => p.codigo && p.vendas > 0).map((p) => ({ codigo: p.codigo, produto: p.produto, vendas: p.vendas }));

/** Produtos com venda em pelo menos `minimo` (ex.: 85%) dos dias analisados. */
export function produtosFrequentes(dias: Record<string, unknown>[][], minimo = 0.85) {
  const cont = new Map<number, { codigo: number; descricao: string; dias: number }>();
  for (const d of dias) {
    const vistos = new Set<number>();
    for (const r of d) {
      const p = produtoDe(r), c = p.codigo;
      if (!c || p.vendas <= 0 || vistos.has(c)) continue;
      vistos.add(c);
      const x = cont.get(c) ?? { codigo: c, descricao: p.produto, dias: 0 };
      x.dias++; cont.set(c, x);
    }
  }
  const total = dias.length;
  if (!total) return [];
  return [...cont.values()].filter((x) => x.dias / total >= minimo).map((x) => ({ ...x, pct: x.dias / total })).sort((a, b) => b.dias - a.dias || a.codigo - b.codigo);
}

/** Venda de um dia no resumo: a consultada na loja na hora; sem ela, a soma das vendas por produto consultadas;
 *  a venda salva nas metas só vale para loja sem conexão, que não tem o que consultar. */
export const vendaDoDia = (v: { consultada: number; porProduto: number; salva: number; semLigacao: boolean }) =>
  v.consultada > 0 ? v.consultada : v.porProduto > 0 ? v.porProduto : v.semLigacao ? v.salva : 0;
