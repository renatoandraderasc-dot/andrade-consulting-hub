import { chamarRelatorio, chamarRelatorioFatiado, avisoRelatorio, maxDiasConsulta, pick, num } from "@/lib/vrReport";
import { normalizarCodigo } from "@/lib/catalogoProdutos";

export type TipoMovimento = "ambos" | "vendas" | "compras";
export interface FiltroMovimento { inicio: string; fim: string; tipo: TipoMovimento }

const ALIAS_CODIGO = ["codigo", "cod_produto", "id_produto", "produto_id", "cod"] as const;
const LIMITE = 200000;

/** Códigos com venda (quantidade ou valor) nas linhas do ranking de produtos. */
export function codigosComVenda(linhas: unknown[]): Set<string> {
  const s = new Set<string>();
  for (const l of linhas || []) {
    const k = normalizarCodigo(pick(l, ...ALIAS_CODIGO));
    const qtd = num(pick(l, "volume", "quantidade", "qtd", "qtd_vendida"));
    const valor = num(pick(l, "vendas", "total_vendido", "valor_venda", "total_venda", "total"));
    if (k && (qtd > 0 || valor > 0)) s.add(k);
  }
  return s;
}

/** Códigos com compra (quantidade ou valor) nas linhas de compras do período. */
export function codigosComCompra(linhas: unknown[]): Set<string> {
  const s = new Set<string>();
  for (const l of linhas || []) {
    const k = normalizarCodigo(pick(l, ...ALIAS_CODIGO));
    const qtd = num(pick(l, "qtd_compra", "qtd_comprada", "quantidade_compra"));
    const valor = num(pick(l, "valor_compra", "valor_comprado", "total_compra"));
    if (k && (qtd > 0 || valor > 0)) s.add(k);
  }
  return s;
}

/**
 * Produtos com compra e/ou venda no intervalo. Uma leitura que falha nunca vira
 * "sem movimento": a função devolve o erro e a tela não mostra lista parcial.
 */
export async function carregarCodigosComMovimento(
  storeId: string, f: FiltroMovimento,
): Promise<{ codigos: Set<string>; erro: string | null }> {
  const codigos = new Set<string>();
  if (f.tipo !== "compras") {
    const params = { inicio: f.inicio, fim: f.fim, limite: LIMITE };
    const limiteDias = await maxDiasConsulta(storeId);
    const r = limiteDias > 0
      ? await chamarRelatorioFatiado(storeId, "ranking_produtos", params, { diasPorLote: limiteDias })
      : await chamarRelatorio(storeId, "ranking_produtos", params);
    const aviso = avisoRelatorio(r) || (r as any).aviso;
    if (aviso) return { codigos, erro: `Vendas do período: ${aviso}` };
    if (r.dados.length >= LIMITE) return { codigos, erro: "As vendas do período vieram incompletas. Use um intervalo menor." };
    codigosComVenda(r.dados).forEach((c) => codigos.add(c));
  }
  if (f.tipo !== "vendas") {
    const r = await chamarRelatorio(storeId, "estoque_dinamico", { inicio: f.inicio, fim: f.fim });
    const aviso = avisoRelatorio(r) || (r as any).aviso;
    if (aviso) return { codigos, erro: `Compras do período: ${aviso}` };
    codigosComCompra(r.dados).forEach((c) => codigos.add(c));
  }
  return { codigos, erro: null };
}
