import { pick } from "@/lib/pick";

// ============================================================
// Resultados por canal de atendimento (balcao x delivery).
// Funcoes puras: recebem as linhas de resultados_canal_periodo e
// recebimentos_canal_periodo da ponte e devolvem o que a tela mostra.
// A taxa de entrega fica fora da margem: ela entra sem custo e
// inflaria a margem de mercadoria.
// ============================================================

export interface CanalResultado {
  canal: string;
  pedidos: number;
  /** mercadoria + taxa de entrega */
  valorVendido: number;
  mercadoria: number;
  taxaEntrega: number;
  custo: number;
  lucro: number;
  quantidade: number;
  /** % sobre a venda de mercadoria; null sem venda */
  margem: number | null;
  ticket: number | null;
  /** % do valor vendido total; null sem venda */
  participacao: number | null;
  /** minutos da abertura ao fechamento do pedido; null quando o canal nao registra */
  minutos: number | null;
}

export interface RecebimentoForma {
  forma: string;
  total: number;
  porCanal: Record<string, number>;
}

const numero = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? "").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const texto = (v: unknown, vazio: string) => {
  const t = String(v ?? "").trim();
  return t || vazio;
};

/** Nome do canal como a tela mostra: "BALCAO" -> "Balcão", "DELIVERY ORIGEM 8" -> "Delivery (origem 8)". */
export function rotuloCanal(canal: string): string {
  const c = canal.trim().toUpperCase();
  if (c === "BALCAO" || c === "BALCÃO") return "Balcão";
  const m = c.match(/^DELIVERY ORIGEM\s+(\S+)$/);
  if (m) return `Delivery (origem ${m[1]})`;
  return canal.trim() || "Sem canal";
}

/** Balcão primeiro; os demais por valor vendido, do maior para o menor. */
const ordem = (a: { canal: string; valorVendido: number }, b: { canal: string; valorVendido: number }) => {
  const ba = a.canal.toUpperCase().startsWith("BALC") ? 0 : 1;
  const bb = b.canal.toUpperCase().startsWith("BALC") ? 0 : 1;
  return ba - bb || b.valorVendido - a.valorVendido || a.canal.localeCompare(b.canal, "pt-BR");
};

export function agregarCanais(linhas: unknown[]): { canais: CanalResultado[]; total: CanalResultado } {
  const mapa = new Map<string, CanalResultado & { minutosPeso: number; minutosSoma: number }>();
  for (const l of linhas ?? []) {
    const canal = texto(pick(l, "canal"), "Sem canal");
    let c = mapa.get(canal);
    if (!c) {
      c = {
        canal, pedidos: 0, valorVendido: 0, mercadoria: 0, taxaEntrega: 0, custo: 0, lucro: 0, quantidade: 0,
        margem: null, ticket: null, participacao: null, minutos: null, minutosPeso: 0, minutosSoma: 0,
      };
      mapa.set(canal, c);
    }
    const pedidos = numero(pick(l, "pedidos", "cupons"));
    const mercadoria = numero(pick(l, "venda_mercadoria", "mercadoria"));
    const taxa = numero(pick(l, "taxa_entrega"));
    const custo = numero(pick(l, "custo_com_imposto", "custo"));
    c.pedidos += pedidos;
    c.mercadoria += mercadoria;
    c.taxaEntrega += taxa;
    c.custo += custo;
    c.quantidade += numero(pick(l, "quantidade", "volume"));
    const min = pick(l, "minutos_medio");
    if (min !== undefined && min !== null && String(min).trim() !== "" && pedidos > 0) {
      c.minutosSoma += numero(min) * pedidos;
      c.minutosPeso += pedidos;
    }
  }
  const fechar = (c: CanalResultado & { minutosPeso: number; minutosSoma: number }, totalVendido: number): CanalResultado => {
    const valorVendido = c.mercadoria + c.taxaEntrega;
    const lucro = c.mercadoria - c.custo;
    return {
      canal: c.canal, pedidos: c.pedidos, valorVendido, mercadoria: c.mercadoria, taxaEntrega: c.taxaEntrega,
      custo: c.custo, lucro, quantidade: c.quantidade,
      margem: c.mercadoria > 0 ? (lucro / c.mercadoria) * 100 : null,
      ticket: c.pedidos > 0 ? valorVendido / c.pedidos : null,
      participacao: totalVendido > 0 ? (valorVendido / totalVendido) * 100 : null,
      minutos: c.minutosPeso > 0 ? c.minutosSoma / c.minutosPeso : null,
    };
  };
  const brutos = [...mapa.values()];
  const totalVendido = brutos.reduce((s, c) => s + c.mercadoria + c.taxaEntrega, 0);
  const canais = brutos.map((c) => fechar(c, totalVendido)).sort(ordem);
  const soma = brutos.reduce(
    (t, c) => ({
      ...t, pedidos: t.pedidos + c.pedidos, mercadoria: t.mercadoria + c.mercadoria, taxaEntrega: t.taxaEntrega + c.taxaEntrega,
      custo: t.custo + c.custo, quantidade: t.quantidade + c.quantidade,
      minutosSoma: t.minutosSoma + c.minutosSoma, minutosPeso: t.minutosPeso + c.minutosPeso,
    }),
    {
      canal: "Total", pedidos: 0, valorVendido: 0, mercadoria: 0, taxaEntrega: 0, custo: 0, lucro: 0, quantidade: 0,
      margem: null, ticket: null, participacao: null, minutos: null, minutosPeso: 0, minutosSoma: 0,
    } as CanalResultado & { minutosPeso: number; minutosSoma: number },
  );
  return { canais, total: fechar(soma, totalVendido) };
}

/** Recebimentos por forma, com uma coluna por canal; formas pelo total, do maior para o menor. */
export function agregarRecebimentos(linhas: unknown[]): { formas: RecebimentoForma[]; canais: string[]; total: number; porCanal: Record<string, number> } {
  const mapa = new Map<string, RecebimentoForma>();
  const porCanal: Record<string, number> = {};
  let total = 0;
  for (const l of linhas ?? []) {
    const forma = texto(pick(l, "forma", "forma_recebimento"), "Sem forma");
    const canal = texto(pick(l, "canal"), "Sem canal");
    const valor = numero(pick(l, "valor", "valor_recebido"));
    let f = mapa.get(forma);
    if (!f) { f = { forma, total: 0, porCanal: {} }; mapa.set(forma, f); }
    f.total += valor;
    f.porCanal[canal] = (f.porCanal[canal] ?? 0) + valor;
    porCanal[canal] = (porCanal[canal] ?? 0) + valor;
    total += valor;
  }
  const canais = Object.keys(porCanal)
    .map((canal) => ({ canal, valorVendido: porCanal[canal] }))
    .sort(ordem)
    .map((c) => c.canal);
  const formas = [...mapa.values()].sort((a, b) => b.total - a.total || a.forma.localeCompare(b.forma, "pt-BR"));
  return { formas, canais, total, porCanal };
}
