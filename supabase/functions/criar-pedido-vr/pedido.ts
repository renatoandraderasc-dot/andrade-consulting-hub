// Regras puras da gravacao do pedido aprovado no Hub como Pedido de Compra do VR Master.
// Separadas do index.ts para serem testadas sem chamar a ponte.

export interface ItemPedido { codigo: string; descricao: string; quantidade: number; preco: number }

const inteiro = (v: unknown): number | null => {
  const t = String(v ?? "").trim();
  if (!/^\d{1,9}$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
};
/** Codigo do Hub (produto, fornecedor, comprador, usuario) -> inteiro do VR; invalido = null. */
export const codigoVr = inteiro;

/** Marca gravada na observacao do pedido no VR; o mesmo pedido do Hub sempre gera a mesma. */
export const refPedido = (pedidoId: string) => `HUB-${pedidoId.replace(/-/g, "").slice(0, 16).toUpperCase()}`;

export const dataValida = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
export const hojeSaoPaulo = (agora = new Date()) => agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/**
 * Monta o parametro "itens" (produto:quantidade:custo,...). Devolve tambem o que nao pode ir:
 * produto sem codigo numerico, quantidade/custo invalido ou produto repetido.
 * Quantidade com ate 3 casas e custo com ate 4, como nas colunas do VR.
 */
export function montarItens(itens: ItemPedido[]) {
  const partes: string[] = [];
  const recusados: string[] = [];
  const vistos = new Set<number>();
  let total = 0;
  for (const i of itens) {
    const cod = codigoVr(i.codigo);
    const qtd = Math.round(Number(i.quantidade) * 1000) / 1000;
    const custo = Math.round(Number(i.preco) * 10000) / 10000;
    if (cod === null || !(qtd > 0) || !(custo > 0) || vistos.has(cod)) { recusados.push(`${i.codigo || "sem código"} ${i.descricao}`.trim()); continue; }
    vistos.add(cod);
    partes.push(`${cod}:${qtd}:${custo}`);
    total += Math.round(qtd * custo * 100) / 100;
  }
  return { texto: partes.join(","), quantidade: partes.length, recusados, total: Math.round(total * 100) / 100 };
}

export interface RespostaPonte { idPedido: number | null; jaExistia: boolean; itensGravados: number; fornecedorExiste: boolean; recusados: string[]; total: number }

/** A ponte devolve uma linha; qualquer coisa fora desse formato nao conta como pedido criado. */
export function lerResposta(dados: Record<string, unknown>[]): RespostaPonte | null {
  const l = dados?.[0];
  if (!l || !("id_pedido" in l) || !("fornecedor_existe" in l)) return null;
  const bool = (v: unknown) => v === true || v === "t" || v === "true" || v === 1;
  const id = Number(l.id_pedido);
  return {
    idPedido: Number.isInteger(id) && id > 0 ? id : null, jaExistia: bool(l.ja_existia), itensGravados: Number(l.itens_gravados ?? 0) || 0,
    fornecedorExiste: bool(l.fornecedor_existe), total: Number(l.total ?? 0) || 0,
    recusados: String(l.recusados ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  };
}
