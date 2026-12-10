// Cotação da loja: sugestão de compra por produto a partir de três parâmetros
// (cobertura, lead time e estoque de segurança, em dias de venda).
// Funções puras; as leituras da loja ficam em compraLojaDados.ts.
import { pick } from "@/lib/vrReport";

export interface ParametrosLoja { coberturaDias: number; leadTimeDias: number; segurancaDias: number }
export const PARAMETROS_PADRAO: ParametrosLoja = { coberturaDias: 15, leadTimeDias: 3, segurancaDias: 2 };

const dias = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0));
/** Garante dias inteiros dentro dos limites aceitos pelo banco. */
export function normalizarParametros(p: Partial<ParametrosLoja>): ParametrosLoja {
  return { coberturaDias: dias(p.coberturaDias, 365), leadTimeDias: dias(p.leadTimeDias, 180), segurancaDias: dias(p.segurancaDias, 180) };
}

export interface Reposicao {
  vendaDia: number;
  /** Dias que o estoque considerado cobre; null sem venda. */
  coberturaAtual: number | null;
  /** Estoque em que o pedido precisa sair: venda/dia × (lead time + segurança). */
  pontoPedido: number;
  /** Estoque desejado ao pedir: venda/dia × (lead time + cobertura + segurança). */
  alvo: number;
  /** Unidades a comprar, já arredondadas para caixa fechada quando a embalagem é conhecida. */
  sugestao: number;
  caixas: number | null;
  motivo: "comprar" | "sem_venda" | "estoque_cobre";
}

/**
 * Sugestão = venda/dia × (lead time + cobertura + segurança) − estoque.
 * Estoque negativo ou desconhecido conta como zero; nunca sugere quantidade negativa.
 */
export function sugerirReposicao(vendaDia: number, estoque: number | null | undefined, p: ParametrosLoja, qtdCaixa?: number | null): Reposicao {
  const venda = Math.max(0, Number(vendaDia) || 0);
  const atual = Math.max(0, Number(estoque) || 0);
  const pontoPedido = venda * (p.leadTimeDias + p.segurancaDias);
  const alvo = venda * (p.leadTimeDias + p.coberturaDias + p.segurancaDias);
  const falta = Math.max(0, Math.round((alvo - atual) * 1000) / 1000);
  const caixa = qtdCaixa && qtdCaixa > 1 ? qtdCaixa : null;
  const caixas = caixa && falta > 0 ? Math.ceil(falta / caixa) : null;
  const sugestao = caixas !== null && caixa ? caixas * caixa : Math.ceil(falta);
  return {
    vendaDia: venda, coberturaAtual: venda > 0 ? atual / venda : null, pontoPedido, alvo, sugestao,
    caixas: caixa ? caixas ?? 0 : null,
    motivo: venda <= 0 ? "sem_venda" : sugestao === 0 ? "estoque_cobre" : "comprar",
  };
}

const semZeros = (v: unknown) => { const s = String(v ?? "").trim(); return s.replace(/^0+/, "") || s; };
const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

/** Venda média por dia de cada produto, a partir dos dias de venda guardados (só os dias lidos entram na média). */
export function vendaPorDia(diasLidos: Map<string, unknown[]>): { porCodigo: Map<string, number>; dias: number } {
  const total = new Map<string, number>();
  for (const linhas of diasLidos.values()) {
    for (const l of linhas) {
      const cod = semZeros(pick(l, "codigo", "cod", "cod_produto", "id_produto", "produto_id"));
      if (!cod) continue;
      total.set(cod, (total.get(cod) ?? 0) + num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda")));
    }
  }
  const n = diasLidos.size;
  const porCodigo = new Map<string, number>();
  if (n) for (const [cod, qtd] of total) porCodigo.set(cod, Math.max(0, qtd) / n);
  return { porCodigo, dias: n };
}

/** Unidades por caixa de compra, quando a loja informa; null quando não vem ou é 1. */
export function lerEmbalagem(linha: unknown): number | null {
  const n = num(pick(linha, "qtd_embalagem", "qtd_embalagem_compra", "embalagem_compra", "fator_embalagem", "qtd_caixa", "unidades_embalagem"));
  return n > 1 ? n : null;
}

/** Qual estoque a sugestão desconta; o usuário escolhe na tela. */
export type BaseEstoqueCalculo = "dinamico" | "sistema";
/** Estoque dinâmico quando escolhido e conhecido; senão o estoque do sistema. */
export function estoqueDoCalculo(base: BaseEstoqueCalculo, dinamico: number | null | undefined, sistema: number | null | undefined): number | null {
  if (base === "dinamico" && dinamico !== null && dinamico !== undefined) return dinamico;
  return sistema ?? null;
}

/**
 * Tendência de venda: média dos 7 dias lidos mais recentes ÷ média dos dias anteriores − 1.
 * Só existe com pelo menos 7 dias anteriores e venda neles.
 */
export function tendenciaVendas(diasLidos: Map<string, unknown[]>): Map<string, number> {
  const datas = [...diasLidos.keys()].sort();
  const recentes = new Set(datas.slice(-7));
  const anteriores = datas.length - recentes.size;
  const resultado = new Map<string, number>();
  if (recentes.size < 7 || anteriores < 7) return resultado;
  const soma = new Map<string, [number, number]>();
  for (const [dia, linhas] of diasLidos) {
    for (const l of linhas) {
      const cod = semZeros(pick(l, "codigo", "cod", "cod_produto", "id_produto", "produto_id"));
      if (!cod) continue;
      const par = soma.get(cod) ?? [0, 0];
      par[recentes.has(dia) ? 0 : 1] += num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda"));
      soma.set(cod, par);
    }
  }
  for (const [cod, [rec, ant]] of soma) if (ant > 0) resultado.set(cod, rec / 7 / (ant / anteriores) - 1);
  return resultado;
}

export interface ProdutoLoja { codigo: string; ean: string; descricao: string; categoria: string; estoque: number | null }
export interface SugestaoLoja extends ProdutoLoja { vendaDia: number; estoqueUsado: number; dinamico: boolean; reposicao: Reposicao }

/** Loja toda: todos os produtos com venda cujo estoque não cobre o alvo, do maior pedido em dias de venda para o menor. */
export function sugerirLojaToda(
  produtos: ProdutoLoja[], vendaDia: Map<string, number>, estoqueDinamico: Map<string, number>, p: ParametrosLoja,
  base: BaseEstoqueCalculo = "dinamico", embalagem: Map<string, number> = new Map(),
): SugestaoLoja[] {
  const lista: SugestaoLoja[] = [];
  const vistos = new Set<string>();
  for (const prod of produtos) {
    const cod = semZeros(prod.codigo);
    if (!cod || vistos.has(cod)) continue;
    vistos.add(cod);
    const venda = vendaDia.get(cod) ?? 0;
    if (venda <= 0) continue;
    const din = base === "dinamico" ? estoqueDinamico.get(cod) : undefined;
    const estoqueUsado = Math.max(0, estoqueDoCalculo(base, din, prod.estoque) ?? 0);
    const reposicao = sugerirReposicao(venda, estoqueUsado, p, embalagem.get(cod));
    if (reposicao.sugestao > 0) lista.push({ ...prod, codigo: cod, vendaDia: venda, estoqueUsado, dinamico: din !== undefined, reposicao });
  }
  return lista.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.descricao.localeCompare(b.descricao));
}
