// Cotação da loja: sugestão de compra por produto a partir de três parâmetros
// (cobertura, lead time e estoque de segurança, em dias de venda).
// Funções puras; as leituras da loja ficam em compraLojaDados.ts.
import { pick } from "@/lib/vrReport";
import { mercadologicoNivel1 } from "@/lib/mercadologico";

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
  const n = num(pick(linha, "qtd_por_embalagem", "qtd_embalagem", "qtd_embalagem_compra", "embalagem_compra", "fator_embalagem", "qtd_caixa", "unidades_embalagem"));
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

// ---------------------------------------------------------------------------
// Consulta na hora: tudo sai das entradas de notas e das vendas por dia lidas
// agora na loja, sem nenhuma leitura guardada.

const dataIso = (v: unknown) => { const t = String(v ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(Date.parse(t)) ? t : ""; };
const numOuNulo = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" || !Number.isFinite(num(v)) ? null : num(v));
const codigoDe = (l: unknown) => semZeros(pick(l, "codigo", "cod", "cod_produto", "id_produto", "produto_id"));
const eanDe = (l: unknown) => String(pick(l, "ean", "barras", "codigo_barras", "cod_barras", "gtin") ?? "").trim();

export interface CompraProduto {
  codigo: string; descricao: string; ean: string; departamento: string;
  /** Compras do período já sem as saídas por transferência. */
  qtdCompra: number; valorCompra: number;
  /** Data da entrada mais recente dentro do período. */
  ultimaCompra: string;
  /** Quantidade somada das notas dessa data. */
  ultimaCompraQtd: number;
  ultimoCusto: number | null; fornecedor: string; caixa: number | null;
  /** Estoque e preço informados pela própria consulta de entradas, quando vêm. */
  estoqueInformado: number | null; preco: number | null;
}

/** Entradas de notas do período → um resumo por produto, com a última compra. */
export function resumirCompras(compras: unknown[], saidas: { codigo: string; qtd: number; valor?: number }[] = []): Map<string, CompraProduto> {
  const mapa = new Map<string, CompraProduto>();
  for (const l of compras) {
    const cod = codigoDe(l);
    if (!cod) continue;
    const qtd = num(pick(l, "qtd_compra", "quantidade"));
    const valor = num(pick(l, "valor_compra", "valor_total"));
    const data = dataIso(pick(l, "data_entrada", "ultima_compra", "data_ultima_compra"));
    const c = mapa.get(cod) ?? { codigo: cod, descricao: "", ean: "", departamento: "", qtdCompra: 0, valorCompra: 0, ultimaCompra: "", ultimaCompraQtd: 0, ultimoCusto: null, fornecedor: "", caixa: null, estoqueInformado: null, preco: null };
    c.qtdCompra += qtd; c.valorCompra += valor;
    c.descricao ||= String(pick(l, "descricao", "produto") ?? "");
    c.ean ||= eanDe(l);
    c.departamento ||= mercadologicoNivel1(l);
    c.caixa ??= lerEmbalagem(l);
    c.estoqueInformado ??= numOuNulo(pick(l, "estoque_atual", "estoque"));
    c.preco ??= numOuNulo(pick(l, "preco_venda_atual", "preco_venda"));
    if (data && data >= c.ultimaCompra) {
      c.ultimaCompraQtd = data === c.ultimaCompra ? c.ultimaCompraQtd + qtd : qtd;
      c.ultimaCompra = data;
      c.ultimoCusto = numOuNulo(pick(l, "custo_unit", "custo_unitario", "custo")) ?? (qtd > 0 ? valor / qtd : c.ultimoCusto);
      c.fornecedor = String(pick(l, "fornecedor", "nome_fornecedor") ?? "") || c.fornecedor;
    }
    mapa.set(cod, c);
  }
  for (const s of saidas) {
    const c = mapa.get(semZeros(s.codigo));
    if (!c || !(s.qtd > 0)) continue;
    const tirar = Math.min(Math.abs(s.qtd), c.qtdCompra);
    const valor = s.valor && s.valor > 0 ? s.valor : c.qtdCompra > 0 ? (c.valorCompra / c.qtdCompra) * tirar : 0;
    c.qtdCompra -= tirar; c.valorCompra = Math.max(0, c.valorCompra - valor);
  }
  return mapa;
}

export interface LinhaCompra extends Omit<CompraProduto, "estoqueInformado"> {
  qtdVenda: number; valorVenda: number; vendaDia: number; tendencia: number | null;
  estoqueSistema: number | null;
  /** Compras do período − vendas da última entrada até ontem; null quando não houve compra no período. */
  estoqueDinamico: number | null;
}

/**
 * Uma linha por produto com compra ou venda no período. `diasVenda` traz só os dias do
 * período (a venda por dia divide pelo número de dias lidos); `estoque` é o estoque do
 * sistema lido agora, ou null quando a loja não respondeu a essa consulta.
 */
export function montarLinhasCompra(
  compras: Map<string, CompraProduto>, diasVenda: Map<string, unknown[]>, estoque: Map<string, number> | null, dinamico: Map<string, number>,
): LinhaCompra[] {
  const vendas = new Map<string, { qtd: number; valor: number; descricao: string; ean: string; departamento: string }>();
  for (const linhas of diasVenda.values()) {
    for (const l of linhas) {
      const cod = codigoDe(l);
      if (!cod) continue;
      const v = vendas.get(cod) ?? { qtd: 0, valor: 0, descricao: "", ean: "", departamento: "" };
      v.qtd += num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda"));
      v.valor += num(pick(l, "total_vendido", "valor_venda", "venda", "vendas", "valor"));
      v.descricao ||= String(pick(l, "descricao", "produto") ?? "");
      v.ean ||= eanDe(l);
      v.departamento ||= mercadologicoNivel1(l);
      vendas.set(cod, v);
    }
  }
  const n = diasVenda.size;
  const tendencia = tendenciaVendas(diasVenda);
  const linhas: LinhaCompra[] = [];
  for (const cod of new Set([...compras.keys(), ...vendas.keys()])) {
    const c = compras.get(cod), v = vendas.get(cod);
    linhas.push({
      codigo: cod, descricao: c?.descricao || v?.descricao || "", ean: c?.ean || v?.ean || "",
      departamento: c?.departamento || v?.departamento || "Sem departamento",
      qtdCompra: c?.qtdCompra ?? 0, valorCompra: c?.valorCompra ?? 0, ultimaCompra: c?.ultimaCompra ?? "", ultimaCompraQtd: c?.ultimaCompraQtd ?? 0,
      ultimoCusto: c?.ultimoCusto ?? null, fornecedor: c?.fornecedor ?? "", caixa: c?.caixa ?? null, preco: c?.preco ?? null,
      qtdVenda: v?.qtd ?? 0, valorVenda: v?.valor ?? 0, vendaDia: n ? Math.max(0, v?.qtd ?? 0) / n : 0, tendencia: tendencia.get(cod) ?? null,
      estoqueSistema: estoque ? estoque.get(cod) ?? c?.estoqueInformado ?? null : c?.estoqueInformado ?? null,
      estoqueDinamico: dinamico.get(cod) ?? null,
    });
  }
  return linhas;
}
