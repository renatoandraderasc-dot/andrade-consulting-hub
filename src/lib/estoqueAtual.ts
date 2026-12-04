import { ALIAS_ESTOQUE, chamarRelatorio, pick } from "@/lib/vrReport";
import { carregarBaseCatalogo, normalizarCodigo } from "@/lib/catalogoProdutos";

export interface EstoqueAtual {
  /** estoque por código do produto, sem zeros à esquerda */
  mapa: Map<string, number>;
  /** quando o estoque foi lido no sistema da loja; null quando não se sabe */
  lidoEm: string | null;
  /** true quando a loja respondeu nesta consulta */
  aoVivo: boolean;
}

/** Monta o estoque por código a partir das linhas do relatório de estoque da loja. */
export function mapearEstoque(linhas: unknown[]): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const l of linhas || []) {
    const cod = normalizarCodigo(pick(l, "codigo", "cod_produto", "id_produto", "produto_id"));
    const bruto = pick(l, ...ALIAS_ESTOQUE);
    if (!cod || bruto === null || bruto === undefined || bruto === "") continue;
    const n = typeof bruto === "number" ? bruto : parseFloat(String(bruto).replace(",", "."));
    if (!Number.isFinite(n) || mapa.has(cod)) continue;
    mapa.set(cod, n);
  }
  return mapa;
}

/**
 * Estoque atual por produto. Consulta a loja na hora, porque o cadastro salvo
 * no Hub só muda quando alguém sincroniza e pode estar semanas atrasado.
 * Se a loja não responder, devolve a última leitura salva com a data dela.
 */
export async function carregarEstoqueAtual(storeId: string): Promise<EstoqueAtual> {
  const vivo = await chamarRelatorio(storeId, "estoque_atual", {}, { forcar: true }).catch(() => null);
  if (vivo && !vivo.erro && !vivo.offline && !vivo.indisponivel) {
    const mapa = mapearEstoque(vivo.dados);
    if (mapa.size) return { mapa, lidoEm: vivo.atualizadoEm ?? new Date().toISOString(), aoVivo: !vivo.doCache };
  }
  const salvo = await chamarRelatorio(storeId, "estoque_atual", {}, { apenasSalvos: true }).catch(() => null);
  if (salvo && !salvo.erro) {
    const mapa = mapearEstoque(salvo.dados);
    if (mapa.size) return { mapa, lidoEm: salvo.atualizadoEm ?? null, aoVivo: false };
  }
  const mapa = new Map<string, number>();
  for (const p of await carregarBaseCatalogo(storeId).catch(() => [])) {
    const cod = normalizarCodigo(p.codigo);
    if (cod && p.estoque !== null && p.estoque !== undefined && !mapa.has(cod)) mapa.set(cod, p.estoque);
  }
  return { mapa, lidoEm: null, aoVivo: false };
}
