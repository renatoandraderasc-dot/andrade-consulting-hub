import { pick } from "@/lib/pick";

// ============================================================
// Saude financeira: resultado, capital de giro e ponto de equilibrio
// a partir do relatorio financeiro_resumo_periodo da ponte (linhas
// bloco / item / valor). Funcoes puras.
//
// O sistema da loja nao registra todas as despesas nem os prazos de
// recebimento, entao a tela deixa essas premissas editaveis e mostra
// o resultado como parcial.
// ============================================================

export interface ItemValor { item: string; valor: number }

export interface ResumoFinanceiro {
  vendaMercadoria: number;
  taxaEntrega: number;
  cmv: number;
  perdaAbaixoCusto: number;
  compras: number;
  despesas: ItemValor[];
  titulosEmitidos: number;
  prazoPagamento: number;
  pagarProximos30: number;
  crediarioAberto: number;
  crediarioVencido: number;
  estoque: number;
  recebimentos: ItemValor[];
}

export interface Premissas {
  /** dias para receber cada forma de recebimento */
  diasCredito: number;
  diasDebito: number;
  diasTerceiros: number;
  diasCarteira: number;
  /** despesa mensal que nao esta lancada no sistema (folha, impostos, pro-labore) */
  despesaExtraMensal: number;
}

export const PREMISSAS_PADRAO: Premissas = {
  diasCredito: 30, diasDebito: 1, diasTerceiros: 30, diasCarteira: 2, despesaExtraMensal: 0,
};

export interface Indicadores {
  dias: number;
  receita: number;
  lucroBruto: number;
  /** % sobre a venda de mercadoria; null sem venda */
  margem: number | null;
  despesasLancadas: number;
  despesasTotais: number;
  resultado: number;
  recebiveis: number;
  fornecedores: number;
  /** estoque + recebiveis - fornecedores */
  ncg: number;
  pme: number | null;
  pmr: number | null;
  pmp: number;
  ciclo: number | null;
  vendaMensal: number;
  despesaMensal: number;
  /** venda de mercadoria por mes que zera o resultado; null quando a margem nao e positiva */
  pontoEquilibrio: number | null;
  /** % da venda atual acima do ponto de equilibrio; negativo quando a venda nao cobre */
  margemSeguranca: number | null;
}

const numero = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? "").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const ROTULOS: Record<string, string> = {
  "cartao de credito": "Cartão de crédito",
  "cartao de debito": "Cartão de débito",
  crediario: "Crediário",
};
/** Nome como a tela mostra: a ponte manda sem acento. */
export const rotuloItem = (item: string) => ROTULOS[norm(item)] ?? item;

export function lerResumo(linhas: unknown[]): ResumoFinanceiro {
  const r: ResumoFinanceiro = {
    vendaMercadoria: 0, taxaEntrega: 0, cmv: 0, perdaAbaixoCusto: 0, compras: 0, despesas: [],
    titulosEmitidos: 0, prazoPagamento: 0, pagarProximos30: 0, crediarioAberto: 0, crediarioVencido: 0,
    estoque: 0, recebimentos: [],
  };
  const somar = (lista: ItemValor[], item: string, valor: number) => {
    const achado = lista.find((x) => x.item === item);
    if (achado) achado.valor += valor; else lista.push({ item, valor });
  };
  for (const l of linhas ?? []) {
    const bloco = norm(pick(l, "bloco"));
    const item = String(pick(l, "item") ?? "").trim();
    const chave = norm(item);
    const valor = numero(pick(l, "valor"));
    if (bloco === "resultado") {
      if (chave.startsWith("venda de mercadoria")) r.vendaMercadoria += valor;
      else if (chave.startsWith("taxa de entrega")) r.taxaEntrega += valor;
      else if (chave.startsWith("custo da mercadoria")) r.cmv += valor;
      else if (chave.startsWith("perda")) r.perdaAbaixoCusto += valor;
    } else if (bloco === "compras") r.compras += valor;
    else if (bloco === "despesas") somar(r.despesas, item || "Sem natureza", valor);
    else if (bloco === "pagar") {
      if (chave.startsWith("titulos emitidos")) r.titulosEmitidos += valor;
      else if (chave.startsWith("prazo medio")) r.prazoPagamento = valor;
      else if (chave.startsWith("a vencer")) r.pagarProximos30 += valor;
    } else if (bloco === "receber") {
      if (chave.endsWith("vencido")) r.crediarioVencido += valor;
      else if (chave.endsWith("em aberto")) r.crediarioAberto += valor;
    } else if (bloco === "estoque") r.estoque += valor;
    else if (bloco === "recebimentos") somar(r.recebimentos, rotuloItem(item) || "Outras formas", valor);
  }
  r.despesas.sort((a, b) => b.valor - a.valor);
  r.recebimentos.sort((a, b) => b.valor - a.valor);
  return r;
}

/** Dias corridos do periodo, contando o primeiro e o ultimo. */
export function diasDoPeriodo(inicio: string, fim: string): number {
  const a = new Date(`${inicio}T12:00:00`).getTime();
  const b = new Date(`${fim}T12:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

const diasDaForma = (forma: string, p: Premissas): number => {
  const f = norm(forma);
  if (f.includes("credito")) return p.diasCredito;
  if (f.includes("debito")) return p.diasDebito;
  if (f.includes("terceiros")) return p.diasTerceiros;
  if (f.includes("carteira")) return p.diasCarteira;
  return 0; // dinheiro, Pix e o que ja entra no dia; o crediario entra pelo saldo em aberto
};

export function calcularIndicadores(r: ResumoFinanceiro, dias: number, p: Premissas): Indicadores {
  const d = Math.max(1, dias);
  const mes = 30 / d;
  const receita = r.vendaMercadoria + r.taxaEntrega;
  const lucroBruto = r.vendaMercadoria - r.cmv;
  const margem = r.vendaMercadoria > 0 ? (lucroBruto / r.vendaMercadoria) * 100 : null;
  const despesasLancadas = r.despesas.reduce((s, x) => s + x.valor, 0);
  const despesasTotais = despesasLancadas + p.despesaExtraMensal / mes;
  const resultado = lucroBruto + r.taxaEntrega - despesasTotais;

  const recebido = r.recebimentos.reduce((s, x) => s + x.valor, 0);
  const recebiveisFormas = r.recebimentos.reduce((s, x) => s + (x.valor / d) * diasDaForma(x.item, p), 0);
  const recebiveis = recebiveisFormas + r.crediarioAberto;
  const fornecedores = (r.compras / d) * r.prazoPagamento;
  const pme = r.cmv > 0 ? r.estoque / (r.cmv / d) : null;
  const pmr = recebido > 0 ? recebiveis / (recebido / d) : null;
  const ciclo = pme !== null && pmr !== null ? pme + pmr - r.prazoPagamento : null;

  const vendaMensal = r.vendaMercadoria * mes;
  const despesaMensal = despesasTotais * mes;
  const taxaMensal = r.taxaEntrega * mes;
  const pontoEquilibrio = margem !== null && margem > 0 ? Math.max(0, despesaMensal - taxaMensal) / (margem / 100) : null;
  const margemSeguranca = pontoEquilibrio !== null && vendaMensal > 0 ? ((vendaMensal - pontoEquilibrio) / vendaMensal) * 100 : null;

  return {
    dias: d, receita, lucroBruto, margem, despesasLancadas, despesasTotais, resultado,
    recebiveis, fornecedores, ncg: r.estoque + recebiveis - fornecedores, pme, pmr, pmp: r.prazoPagamento, ciclo,
    vendaMensal, despesaMensal, pontoEquilibrio, margemSeguranca,
  };
}
