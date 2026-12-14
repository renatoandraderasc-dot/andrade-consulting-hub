// Shared by the browser and edge functions; no runtime dependencies.
// Saídas por transferência entre lojas: mercadoria que entrou como compra e foi
// enviada a outra loja não é compra desta loja, então sai dos totais de compra.
export const CONSULTA_TRANSFERENCIAS = "transferencias_saida";
export type LinhaTransf = Record<string, unknown>;

function ler(linha: unknown, ...campos: string[]): unknown {
  if (!linha || typeof linha !== "object") return undefined;
  const entradas = Object.entries(linha as LinhaTransf);
  for (const campo of campos) {
    const achado = entradas.find(([k, v]) => k.toLowerCase() === campo && v !== null && v !== undefined && String(v).trim() !== "");
    if (achado) return achado[1];
  }
  return undefined;
}
function numero(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v ?? "").trim();
  const n = Number.parseFloat(/,\d*$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : 0;
}
const semZeros = (v: unknown) => { const s = String(v ?? "").trim(); return s.replace(/^0+/, "") || s; };
const CAMPOS_COMPRA = ["total_compra", "compra", "compras"];
const CAMPOS_CODIGO = ["codigo", "cod", "cod_produto", "id_produto", "codigo_reduzido"];

/** true quando alguma linha traz coluna de compra; relatório só de vendas não serve de fonte de compras. */
export function temCampoCompra(linhas: unknown[]): boolean {
  return linhas.some(l => !!l && typeof l === "object" &&
    Object.entries(l as LinhaTransf).some(([k, v]) => CAMPOS_COMPRA.includes(k.toLowerCase()) && v !== null && v !== undefined));
}

export interface SaidaTransferencia {
  codigo: string; departamento: string; qtd: number; valor: number; data: string;
  descricao: string; ean: string; grupo: string; destino: string;
}

/** Normaliza as linhas da consulta; quantidades e valores sempre positivos. */
export function lerSaidas(linhas: unknown[], departamentoDe: (linha: unknown) => string): SaidaTransferencia[] {
  return linhas.filter(l => l && typeof l === "object").map(l => ({
    codigo: semZeros(ler(l, ...CAMPOS_CODIGO)),
    departamento: departamentoDe(l),
    qtd: Math.abs(numero(ler(l, "qtd_saida", "qtd_transferida", "qtd_transferencia", "quantidade", "qtd"))),
    valor: Math.abs(numero(ler(l, "valor_saida", "valor_transferido", "valor_transferencia", "valor_total", "valor"))),
    data: String(ler(l, "data_saida", "data_transferencia", "data") ?? "").slice(0, 10),
    descricao: String(ler(l, "descricao", "produto") ?? ""),
    ean: String(ler(l, "ean", "barras", "codigo_barras") ?? ""),
    grupo: String(ler(l, "grupo") ?? ""),
    destino: String(ler(l, "loja_destino", "destino") ?? ""),
  }));
}

/** Reduz o campo de compra das linhas até esgotar o valor; a compra nunca fica negativa. */
function abater<T extends LinhaTransf>(linhas: T[], porChave: Map<string, number>, chaveDe: (linha: T) => string): T[] {
  const resto = new Map(porChave);
  return linhas.map(l => {
    const chave = chaveDe(l), falta = resto.get(chave) ?? 0;
    if (!chave || falta <= 0) return l;
    const campo = Object.keys(l).find(k => CAMPOS_COMPRA.includes(k.toLowerCase()) && l[k] !== null && l[k] !== undefined);
    if (!campo) return l;
    const atual = numero(l[campo]), tirar = Math.min(falta, Math.max(0, atual));
    if (tirar <= 0) return l;
    resto.set(chave, falta - tirar);
    return { ...l, [campo]: Math.round((atual - tirar) * 100) / 100 };
  });
}

/** Compras x Vendas por departamento: desconta o valor transferido do departamento. */
export function descontarComprasPorDepartamento<T extends LinhaTransf>(
  linhas: T[], saidas: SaidaTransferencia[], departamentoDe: (linha: T) => string,
): T[] {
  const porDep = new Map<string, number>();
  for (const s of saidas) if (s.departamento && s.valor > 0) porDep.set(s.departamento, (porDep.get(s.departamento) ?? 0) + s.valor);
  return porDep.size ? abater(linhas, porDep, departamentoDe) : linhas;
}

/** Abertura por produto: desconta o valor transferido de cada produto. */
export function descontarComprasPorProduto<T extends LinhaTransf>(linhas: T[], saidas: SaidaTransferencia[]): T[] {
  const porCod = new Map<string, number>();
  for (const s of saidas) if (s.codigo && s.valor > 0) porCod.set(s.codigo, (porCod.get(s.codigo) ?? 0) + s.valor);
  return porCod.size ? abater(linhas, porCod, l => semZeros(ler(l, ...CAMPOS_CODIGO))) : linhas;
}

/** Análise de Compras lista nota a nota: cada saída entra como linha negativa, sem alterar as notas. */
export function linhasDeTransferencia(saidas: SaidaTransferencia[]): LinhaTransf[] {
  return saidas.filter(s => s.qtd > 0 || s.valor > 0).map(s => ({
    data_entrada: s.data, tipo_entrada: "TRANSFERÊNCIA DE SAÍDA",
    fornecedor: s.destino ? `Transferência para ${s.destino}` : "Transferência entre lojas",
    codigo: s.codigo, descricao: s.descricao, ean: s.ean, secao: s.departamento, grupo: s.grupo,
    qtd_compra: -s.qtd, custo_unit: s.qtd > 0 ? Math.round(s.valor / s.qtd * 10000) / 10000 : 0, valor_compra: -s.valor,
  }));
}
