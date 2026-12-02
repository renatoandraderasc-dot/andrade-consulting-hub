import type { Face, ItemEncarte } from "@/components/encarte-sugestao/types";
import type { LinhaManual } from "@/components/encarte-sugestao/manualTypes";

export const FAIXAS_ENCARTE = ["vermelho", "amarelo", "neutro"] as const;

const mesma = (i: ItemEncarte, face: Face, posicao: number) => i.face === face && i.posicao === posicao;

/** Deleting an item removes its whole row; the other rows keep their own position. */
export function removerLinha(itens: ItemEncarte[], face: Face, posicao: number): ItemEncarte[] {
  return itens.filter((i) => !mesma(i, face, posicao));
}

/** Empty row added by hand at the end of a face. */
export function novaLinha(itens: ItemEncarte[], face: Face): ItemEncarte {
  const ultima = itens.filter((i) => i.face === face).reduce((m, i) => Math.max(m, i.posicao), 0);
  return {
    face, posicao: ultima + 1, tipo_faixa: "neutro", departamento: null, categoria: null,
    codigo: null, descricao: null, ean: null, custo: null, pmz: null, venda_atual: null,
    margem_atual: null, preco_oferta: null, margem_oferta: null, origem: "manual",
    travado: false, ciente: false,
  };
}

/** Departments offered in the row selector: the ones already in the leaflet plus the standard list. */
export function departamentosDisponiveis(itens: ItemEncarte[], padrao: readonly string[]): string[] {
  const vistos = new Map<string, string>();
  for (const d of [...padrao, ...itens.map((i) => i.departamento ?? "")]) {
    const nome = d.trim();
    if (nome && !vistos.has(nome.toUpperCase())) vistos.set(nome.toUpperCase(), nome);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Puts a product typed by code into a row. The offer starts at the current price, so nothing
 * is discounted until the user sets the price; the department of an empty row comes from the product.
 */
export function produtoNaLinha(item: ItemEncarte, l: LinhaManual, cargaPct: number): ItemEncarte {
  const pmz = cargaPct > 0 ? l.custo / (1 - cargaPct / 100) : l.custo;
  const margem = (preco: number) => (preco > 0 ? ((preco - pmz) / preco) * 100 : null);
  const secao = l.secao.replace(/^[\dX]+\s*-\s*/i, "").trim();
  return {
    ...item,
    codigo: l.codigo, descricao: l.descricao, ean: l.ean || null,
    custo: l.custo, pmz, venda_atual: l.preco_venda,
    margem_atual: margem(l.preco_venda),
    preco_oferta: l.preco_venda > 0 ? l.preco_venda : null,
    margem_oferta: margem(l.preco_venda),
    estoque: l.estoque, volume_30d: l.qtd_4sem || null, score: null,
    departamento: item.departamento || secao || null,
    categoria: l.grupo || null,
    origem: "manual", alerta: null, ciente: false, nivel_relaxamento: 0, motivo_escolha: null,
    motivo: {
      ultima_oferta_preco: l.preco_ultima_oferta,
      ultima_oferta_fim: l.data_fim_ultima_oferta ? l.data_fim_ultima_oferta.slice(0, 10) : null,
      ultima_oferta_origem: l.preco_ultima_oferta != null || l.data_fim_ultima_oferta ? "sistema da loja" : null,
    },
  };
}

export interface RegraBloqueio { codigo: string | null; ean: string | null }
const semZeros = (v: unknown) => String(v ?? "").trim().replace(/^0+/, "");

/** A blocked product is matched by internal code or barcode, ignoring leading zeros. */
export function produtoBloqueado(
  bloqueios: RegraBloqueio[], produto: { codigo?: string | null; ean?: string | null },
): boolean {
  const cod = semZeros(produto.codigo);
  const ean = semZeros(produto.ean);
  return bloqueios.some((b) =>
    (!!cod && semZeros(b.codigo) === cod) || (!!ean && semZeros(b.ean) === ean));
}
