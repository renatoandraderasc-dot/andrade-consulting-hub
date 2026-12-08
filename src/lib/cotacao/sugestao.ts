// Parâmetros analíticos de compra e sugestão de quantidade para a aba Pedido da cotação.
// Os números do ERP chegam pelo relatório "compra_parametros" da ponte.

export interface ParametrosCompra {
  codigo: string;
  estoque: number;
  custoAtual: number | null;
  precoVenda: number | null;
  qtdComprada30d: number;
  valorComprado30d: number;
  entradas30d: number;
  qtdComprada90d: number;
  ultimaCompraData: string | null;
  ultimaCompraQtd: number | null;
  ultimoCusto: number | null;
  ultimoFornecedor: string | null;
  /** [mais antiga … mais recente] — quatro semanas fechadas, sem o dia de hoje. */
  vendaSemanas: [number, number, number, number];
  venda28d: number;
  diasComVenda28d: number;
  venda90d: number;
  ultimaVenda: string | null;
}

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const nOuNulo = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const data = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Linha do relatório da ponte → parâmetros. O código vira texto sem zeros à esquerda. */
export function lerParametros(linha: Record<string, unknown>): ParametrosCompra {
  return {
    codigo: String(linha.codigo ?? "").trim().replace(/^0+(?=\d)/, ""),
    estoque: n(linha.estoque), custoAtual: nOuNulo(linha.custo_atual), precoVenda: nOuNulo(linha.preco_venda),
    qtdComprada30d: n(linha.qtd_comprada_30d), valorComprado30d: n(linha.valor_comprado_30d), entradas30d: n(linha.entradas_30d), qtdComprada90d: n(linha.qtd_comprada_90d),
    ultimaCompraData: data(linha.ultima_compra_data), ultimaCompraQtd: nOuNulo(linha.ultima_compra_qtd), ultimoCusto: nOuNulo(linha.ultimo_custo),
    ultimoFornecedor: linha.ultimo_fornecedor ? String(linha.ultimo_fornecedor) : null,
    vendaSemanas: [n(linha.venda_sem4), n(linha.venda_sem3), n(linha.venda_sem2), n(linha.venda_sem1)],
    venda28d: n(linha.venda_28d), diasComVenda28d: n(linha.dias_com_venda_28d), venda90d: n(linha.venda_90d), ultimaVenda: data(linha.ultima_venda),
  };
}
export const chaveCodigo = (codigo: string) => String(codigo ?? "").trim().replace(/^0+(?=\d)/, "");

export interface Sugestao {
  vendaDia: number;                 // média diária das últimas 4 semanas
  vendaSemana: number;              // média semanal das últimas 4 semanas
  /** Última semana ÷ média das três anteriores − 1; null sem base de comparação. */
  tendencia: number | null;
  coberturaAtual: number | null;    // dias que o estoque atual cobre; null sem venda
  necessidade: number;              // venda/dia × dias de cobertura
  sugestao: number;                 // necessidade − estoque (nunca negativa), arredondada para cima
  motivo: "ok" | "sem_venda" | "estoque_cobre";
}

/** Sugestão = venda média por dia (28 dias) × dias de cobertura − estoque atual. Estoque negativo conta como zero. */
export function sugerirCompra(p: Pick<ParametrosCompra, "venda28d" | "vendaSemanas" | "estoque">, diasCobertura: number): Sugestao {
  const dias = Math.max(1, Math.floor(diasCobertura) || 1);
  const vendaDia = Math.max(0, p.venda28d) / 28;
  const estoque = Math.max(0, p.estoque);
  const [s4, s3, s2, s1] = p.vendaSemanas;
  const base = (s4 + s3 + s2) / 3;
  const necessidade = vendaDia * dias;
  const bruta = Math.max(0, necessidade - estoque);
  const sugestao = Math.ceil(Math.round(bruta * 1000) / 1000);
  return {
    vendaDia, vendaSemana: vendaDia * 7,
    tendencia: base > 0 ? s1 / base - 1 : null,
    coberturaAtual: vendaDia > 0 ? estoque / vendaDia : null,
    necessidade, sugestao,
    motivo: vendaDia <= 0 ? "sem_venda" : sugestao === 0 ? "estoque_cobre" : "ok",
  };
}

/** Dias que estoque atual + quantidade pedida cobrem; null sem venda. */
export function coberturaAposPedido(estoque: number, quantidade: number, vendaDia: number): number | null {
  return vendaDia > 0 ? (Math.max(0, estoque) + Math.max(0, quantidade)) / vendaDia : null;
}

/** Custo cotado contra o último custo de entrada: variação (0,05 = 5% mais caro); null sem histórico. */
export function variacaoCusto(custoCotado: number | null | undefined, ultimoCusto: number | null | undefined): number | null {
  return custoCotado && ultimoCusto && ultimoCusto > 0 ? custoCotado / ultimoCusto - 1 : null;
}

/** Margem sobre a venda comprando pelo custo cotado; null sem preço de venda. */
export function margemPrevista(custoCotado: number | null | undefined, precoVenda: number | null | undefined): number | null {
  return custoCotado && precoVenda && precoVenda > 0 ? (precoVenda - custoCotado) / precoVenda : null;
}
