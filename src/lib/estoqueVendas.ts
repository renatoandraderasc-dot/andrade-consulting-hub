import { num, pick, type RelatorioResultado } from "@/lib/vrReport";

export interface EstoqueVendaLinha {
  codigo: string; ultimaCompra: string; qtdCompra: number; valorCompra: number;
  /** Primeira entrada dentro do período: é dela que as vendas são contadas. */
  primeiraCompra?: string;
  qtdVenda: number; valorVenda: number; progresso: number; estoqueDinamico: number;
  /** Saídas por transferência entre lojas no período, já descontadas de qtdCompra. */
  qtdTransferida?: number;
}
const codigo = (l: unknown) => String(pick(l, "codigo", "cod", "cod_produto", "id_produto") ?? "");
const dataValida = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "";
};

/**
 * REGRA ÚNICA DO ESTOQUE DINÂMICO: todas as compras do período menos as vendas desde a PRIMEIRA
 * entrada do período, até D-1. Contar só desde a última entrada deixava de abater o que foi
 * vendido entre uma entrada e outra.
 */
/** Data em que a contagem das vendas começa: a primeira entrada do período; sem ela, a última. */
export function dataInicioVendas(linha: unknown): string {
  return dataValida(pick(linha, "primeira_compra", "data_primeira_compra", "dt_primeira_compra", "primeira_entrada"))
    || dataValida(pick(linha, "ultima_compra", "data_ultima_compra", "dt_ultima_compra", "ultima_entrada"));
}
/** true quando a loja informa a primeira entrada do período na própria linha. */
export const temPrimeiraEntrada = (linha: unknown): boolean =>
  !!dataValida(pick(linha, "primeira_compra", "data_primeira_compra", "dt_primeira_compra", "primeira_entrada"));

/** A análise de entradas é a fonte de compras em unidades e datas reais, nunca o campo pronto da ponte. */
export function aplicarComprasFiltradas<T extends EstoqueVendaLinha>(linhas: T[], compras: unknown[]): T[] {
  const mapa = new Map<string, { qtd: number; valor: number; data: string; primeira: string }>();
  for (const l of compras) {
    const cod = codigo(l);
    if (!cod) continue;
    const cur = mapa.get(cod) ?? { qtd: 0, valor: 0, data: "", primeira: "" };
    cur.qtd += num(pick(l, "qtd_compra", "quantidade"));
    cur.valor += num(pick(l, "valor_compra", "valor_total"));
    const data = dataValida(pick(l, "data_entrada", "ultima_compra", "data_ultima_compra"));
    if (data > cur.data) cur.data = data;
    if (data && (!cur.primeira || data < cur.primeira)) cur.primeira = data;
    mapa.set(cod, cur);
  }
  return linhas.flatMap(l => {
    const c = mapa.get(l.codigo);
    if (!c) return [];
    return [{ ...l, qtdCompra: c.qtd, valorCompra: c.valor, ultimaCompra: c.data || l.ultimaCompra, primeiraCompra: c.primeira || l.primeiraCompra }];
  });
}

type Consultar = (relatorio: string, params: Record<string, unknown>) => Promise<RelatorioResultado>;
const conferir = (r: RelatorioResultado) => {
  if (r.offline || r.indisponivel || r.erro || r.aviso) throw new Error(r.erro || "Vendas desde a última entrada indisponíveis. Mantivemos os dados anteriores.");
};

/**
 * Vendas sempre recalculadas: da PRIMEIRA entrada DENTRO do período filtrado de compras
 * (data vinda de aplicarComprasFiltradas) até D-1. Entradas posteriores ao filtro não
 * mudam o início, pois o estoque dinâmico mede o que resta das compras do período.
 */
export async function complementarVendasEstoque<T extends EstoqueVendaLinha>(
  linhas: T[], _inicioCompras: string, _fimCompras: string, d1: string, consultar: Consultar,
): Promise<T[]> {
  if (!linhas.length) return linhas;
  const grupos = new Map<string, Set<string>>();
  const semVendaAinda = new Set<string>();
  for (const l of linhas) {
    const data = dataValida(l.primeiraCompra) || dataValida(l.ultimaCompra);
    if (!data) throw new Error(`Última entrada não disponível para o produto ${l.codigo}. Mantivemos os dados anteriores.`);
    // Entrada de hoje: ainda não há dia fechado de venda depois dela.
    if (data > d1) { semVendaAinda.add(l.codigo); continue; }
    const codigos = grupos.get(data) ?? new Set<string>();
    codigos.add(l.codigo); grupos.set(data, codigos);
  }
  const vendas = new Map<string, { qtd: number; valor: number }>();
  for (const cod of semVendaAinda) vendas.set(cod, { qtd: 0, valor: 0 });
  // Uma consulta por data de entrada, em sequência (pontes lentas caem com consultas paralelas).
  for (const [inicio, codigos] of [...grupos].sort(([a], [b]) => a.localeCompare(b))) {
    const r = await consultar("ranking_produtos", { inicio, fim: d1, limite: 200000 });
    conferir(r);
    // Uma resposta possivelmente truncada não comprova ausência de vendas.
    if (r.dados.length >= 200000) throw new Error("Relatório de vendas incompleto. Mantivemos os dados anteriores.");
    for (const cod of codigos) vendas.set(cod, { qtd: 0, valor: 0 });
    for (const l of r.dados) {
      const cod = codigo(l);
      if (!codigos.has(cod)) continue;
      const v = vendas.get(cod)!;
      v.qtd += num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda"));
      v.valor += num(pick(l, "total_vendido", "valor_venda", "venda", "vendas", "valor"));
    }
  }
  return linhas.map(l => {
    const v = vendas.get(l.codigo);
    if (!v) return l;
    return { ...l, ultimaCompra: dataValida(l.ultimaCompra), qtdVenda: v.qtd, valorVenda: v.valor,
      progresso: l.qtdCompra > 0 ? v.qtd / l.qtdCompra * 100 : 0,
      estoqueDinamico: l.qtdCompra - v.qtd };
  });
}

export interface EntradaProduto { codigo: string; data: string; qtd: unknown }
const semZeros = (v: unknown) => { const s = String(v ?? "").trim(); return s.replace(/^0+/, "") || s; };

/**
 * Estoque dinâmico a partir das vendas guardadas dia a dia: compra do período − vendas
 * da data de entrada informada (a primeira do período) até D-1. Produto sem data/quantidade de entrada, ou com algum dia de
 * venda ausente desde a entrada, fica fora do resultado (desconhecido, nunca zero).
 */
export async function estoquePorEntrada(
  entradas: EntradaProduto[], d1: string, lerDias: (dias: string[]) => Promise<Map<string, unknown[]>>,
): Promise<Map<string, number>> {
  const resultado = new Map<string, number>();
  const pendentes = new Map<string, { data: string; qtd: number }>();
  for (const e of entradas) {
    const cod = semZeros(e.codigo), data = dataValida(e.data);
    if (!cod || !data || e.qtd === undefined || e.qtd === null || String(e.qtd).trim() === "") continue;
    const qtd = num(e.qtd);
    // Entrada de hoje: ainda não há dia fechado de venda depois dela.
    if (data > d1) resultado.set(cod, qtd); else pendentes.set(cod, { data, qtd });
  }
  if (!pendentes.size) return resultado;
  const inicio = [...pendentes.values()].reduce((m, p) => p.data < m ? p.data : m, d1);
  const dias: string[] = [];
  for (const d = new Date(`${inicio}T12:00:00Z`); d.toISOString().slice(0, 10) <= d1 && dias.length < 400; d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  const salvos = await lerDias(dias);
  const ultimoAusente = dias.filter(d => !salvos.has(d)).pop() ?? "";
  // Vendas acumuladas do dia mais recente para o mais antigo.
  const acumulado = new Map<string, number>();
  const vendidoDesde = new Map<string, Map<string, number>>();
  const datas = new Set([...pendentes.values()].map(p => p.data));
  for (const dia of [...dias].reverse()) {
    for (const l of salvos.get(dia) ?? []) {
      const cod = semZeros(codigo(l));
      if (!pendentes.has(cod)) continue;
      acumulado.set(cod, (acumulado.get(cod) ?? 0) + num(pick(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda")));
    }
    if (datas.has(dia)) vendidoDesde.set(dia, new Map(acumulado));
  }
  for (const [cod, p] of pendentes) {
    // Um dia sem leitura depois da entrada não comprova ausência de vendas.
    if (ultimoAusente && ultimoAusente >= p.data) continue;
    resultado.set(cod, p.qtd - (vendidoDesde.get(p.data)?.get(cod) ?? 0));
  }
  return resultado;
}

/**
 * Saídas por transferência entre lojas reduzem a compra do período: a mercadoria
 * transferida não fica na loja para ser vendida. A compra nunca fica negativa.
 * Sem valor informado, o valor sai proporcional ao custo médio da compra.
 */
export function descontarTransferencias<T extends EstoqueVendaLinha>(linhas: T[], saidas: unknown[]): Array<T & { qtdTransferida?: number }> {
  const mapa = new Map<string, { qtd: number; valor: number; temValor: boolean }>();
  for (const l of saidas) {
    const cod = semZeros(codigo(l));
    if (!cod) continue;
    const cur = mapa.get(cod) ?? { qtd: 0, valor: 0, temValor: false };
    cur.qtd += Math.abs(num(pick(l, "qtd_saida", "qtd_transferida", "qtd_transferencia", "quantidade", "qtd")));
    const valor = pick(l, "valor_saida", "valor_transferido", "valor_transferencia", "valor_total", "valor");
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") { cur.valor += Math.abs(num(valor)); cur.temValor = true; }
    mapa.set(cod, cur);
  }
  return linhas.map(l => {
    const s = mapa.get(semZeros(l.codigo));
    if (!s || s.qtd <= 0) return l;
    const qtd = Math.min(s.qtd, l.qtdCompra);
    const valor = s.temValor ? s.valor : l.qtdCompra > 0 ? l.valorCompra / l.qtdCompra * qtd : 0;
    const qtdCompra = l.qtdCompra - qtd;
    return { ...l, qtdCompra, valorCompra: Math.max(0, l.valorCompra - valor), qtdTransferida: s.qtd,
      progresso: qtdCompra > 0 ? l.qtdVenda / qtdCompra * 100 : 0, estoqueDinamico: qtdCompra - l.qtdVenda };
  });
}
