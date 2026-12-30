// Posição de estoque guardada por loja e data (Inventário de 31/12). O Hub só mantém a última leitura
// de estoque_atual de cada loja; aqui a leitura do dia do inventário é compactada para ser guardada.
// Regras puras, sem acesso à loja. Vale para qualquer sistema cuja ponte responda estoque_atual.
import { pick } from "@/lib/pick";
import { mercadologicoNivel1 } from "@/lib/mercadologico";

// Mesmos nomes de ALIAS_ESTOQUE (vrReport.ts), repetidos aqui para este arquivo não depender do acesso à loja.
const ALIAS_ESTOQUE = ["estoque", "saldo_estoque", "qtd_estoque", "estoque_atual", "estoque_sistema", "estoque_dinamico", "saldo_atual", "sldatual"];

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const numero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const texto = (v: unknown) => String(v ?? "").trim();

export interface ItemPosicao {
  codigo: string;
  ean: string;
  descricao: string;
  departamento: string;
  estoque: number;
  /** custo unitário como a loja devolveu; null quando a consulta não traz custo */
  custo: number | null;
  /** estoque × custo, só para saldo positivo com custo */
  valor: number;
}
export interface ResumoPosicao { itens: number; positivos: number; negativos: number; semCusto: number; valor: number }

/**
 * Lê as linhas de estoque_atual e fica só com os produtos com saldo diferente de zero.
 * Quando a resposta traz mais de uma loja e a loja do Hub tem código, fica só com a loja dela.
 */
export function montarPosicao(dados: unknown[], codigoLoja?: string | null): ItemPosicao[] {
  const lojaDe = (l: unknown) => texto(pick(l, "id_loja", "loja", "cod_loja", "codigo_loja")).replace(/^0+(?=\d)/, "");
  const alvo = texto(codigoLoja).replace(/^0+(?=\d)/, "");
  const lojas = new Set((dados ?? []).map(lojaDe).filter(Boolean));
  const filtrar = lojas.size > 1 && !!alvo && alvo !== "0" && lojas.has(alvo);
  const saida: ItemPosicao[] = [];
  for (const l of dados ?? []) {
    if (!l || typeof l !== "object") continue;
    if (filtrar && lojaDe(l) !== alvo) continue;
    const codigo = texto(pick(l, "codigo", "cod_produto", "id_produto", "produto_id"));
    const estoque = numero(pick(l, ...ALIAS_ESTOQUE));
    if (!codigo || estoque === null || estoque === 0) continue;
    const custoLido = numero(pick(l, "custo", "custo_medio", "custo_com_imposto", "custocomimposto", "custo_unitario", "custo_medio_com_imposto", "preco_custo"));
    const custo = custoLido !== null && custoLido > 0 ? custoLido : null;
    saida.push({
      codigo, ean: texto(pick(l, "codigo_barras", "ean", "barras")), descricao: texto(pick(l, "descricao", "descricaocompleta", "produto")),
      departamento: mercadologicoNivel1(l) || "", estoque: Number(estoque.toFixed(3)), custo,
      valor: estoque > 0 && custo !== null ? r2(estoque * custo) : 0,
    });
  }
  return saida;
}

export function resumirPosicao(itens: ItemPosicao[]): ResumoPosicao {
  const r: ResumoPosicao = { itens: itens.length, positivos: 0, negativos: 0, semCusto: 0, valor: 0 };
  for (const i of itens) {
    if (i.estoque > 0) r.positivos += 1; else r.negativos += 1;
    if (i.estoque > 0 && i.custo === null) r.semCusto += 1;
    r.valor += i.valor;
  }
  r.valor = r2(r.valor);
  return r;
}

/** Forma guardada no banco: uma lista por item, na ordem de COLUNAS_POSICAO. */
export const COLUNAS_POSICAO = ["codigo", "ean", "descricao", "departamento", "estoque", "custo", "valor"] as const;
export const compactarPosicao = (itens: ItemPosicao[]): unknown[][] => itens.map((i) => COLUNAS_POSICAO.map((c) => i[c]));
export function expandirPosicao(bruto: unknown): ItemPosicao[] {
  if (!Array.isArray(bruto)) return [];
  const saida: ItemPosicao[] = [];
  for (const l of bruto) {
    if (!Array.isArray(l)) continue;
    const estoque = numero(l[4]);
    if (!texto(l[0]) || estoque === null) continue;
    saida.push({ codigo: texto(l[0]), ean: texto(l[1]), descricao: texto(l[2]), departamento: texto(l[3]), estoque, custo: numero(l[5]), valor: numero(l[6]) ?? 0 });
  }
  return saida;
}

export function lerResumoPosicao(bruto: unknown): ResumoPosicao {
  const o = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const n = (k: string) => numero(o[k]) ?? 0;
  return { itens: n("itens"), positivos: n("positivos"), negativos: n("negativos"), semCusto: n("semCusto"), valor: n("valor") };
}

/** Aba do Excel de uma loja. */
export function linhasPosicao(itens: ItemPosicao[]) {
  return itens.map((i) => ({
    "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "Departamento": i.departamento,
    "Estoque": i.estoque, "Custo unitário": i.custo ?? "", "Valor": i.valor,
  }));
}

/** Nome de aba do Excel: até 31 caracteres, sem os que o Excel recusa e sem repetir. */
export function nomeAba(nome: string, usados: Set<string>): string {
  const base = (nome.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim() || "Loja").slice(0, 31);
  let saida = base;
  for (let k = 2; usados.has(saida.toLowerCase()); k++) { const suf = ` ${k}`; saida = base.slice(0, 31 - suf.length) + suf; }
  usados.add(saida.toLowerCase());
  return saida;
}
