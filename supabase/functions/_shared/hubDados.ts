// Shared by the browser and edge functions; no runtime dependencies.
export type LinhaHub = Record<string, unknown>;
export const RELATORIOS_DIARIOS = ["ranking_produtos", "compras_vendas_periodo", "analise_compras", "vendas_promo_dia"] as const;
/** Daily reports only some bridges publish: a store that never answered one is asked for D-1 only. */
export const DIARIOS_OPCIONAIS: readonly string[] = ["vendas_promo_dia"];
export const diario = (relatorio: string) => (RELATORIOS_DIARIOS as readonly string[]).includes(relatorio);

/** Bridges whose ranking SQL binds :limite answer an empty list without it. */
export const LIMITE_PRODUTOS = 200000;
/** Parameters sent to the store; the saved key keeps the caller's own parameters. */
export function paramsParaLoja(relatorio: string, params: Record<string, unknown>): Record<string, unknown> {
  const l = params.limite;
  return relatorio === "ranking_produtos" && (l === undefined || l === null || l === "") ? { ...params, limite: LIMITE_PRODUTOS } : params;
}

const VENDA = /^(vendas?|total_vendido|total_venda|valor_venda|faturamento|arrecadacao)$/i;
const valor = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v !== "string") return 0;
  const t = v.trim().replace(/[R$\s]/g, "");
  const n = Number(/,\d{1,4}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : 0;
};
/** True when a sales summary (KPIs or sections) of the day shows revenue. */
export function houveVenda(linhas: LinhaHub[]): boolean {
  return linhas.some(l => !!l && typeof l === "object" && Object.entries(l).some(([k, v]) => VENDA.test(k) && valor(v) > 0));
}
/** A day with revenue and no product is a failed read, never "nothing sold". */
export const precisaConferirVenda = (relatorio: string, params: Record<string, unknown>, linhas: number) =>
  relatorio === "ranking_produtos" && linhas === 0 && typeof params.inicio === "string" && params.inicio === params.fim;

/**
 * Some stores copy the day's sales to the queried database days later, so a day read too early
 * answers "nothing sold" in every report. An empty sales day saved up to this many days after the
 * day is not a final reading: it is asked again instead of being reused.
 */
export const DIAS_VAZIO_PROVISORIO = 7;
const VENDAS_POR_DIA: readonly string[] = ["ranking_produtos", "vendas_secao_dia"];
export function diaVazioProvisorio(relatorio: string, params: unknown, linhas: number | null | undefined, atualizadoEm: string | null | undefined): boolean {
  if (!VENDAS_POR_DIA.includes(relatorio) || linhas !== 0 || !params || typeof params !== "object") return false;
  const p = params as Record<string, unknown>;
  const dia = String(p.inicio ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia !== String(p.fim ?? "")) return false;
  const lido = Date.parse(String(atualizadoEm ?? ""));
  if (!Number.isFinite(lido)) return true;
  const gravado = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(lido));
  return (Date.parse(`${gravado}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86400000 <= DIAS_VAZIO_PROVISORIO;
}

export function diasEntre(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${inicio}T12:00:00Z`);
  const f = new Date(`${fim}T12:00:00Z`);
  while (d <= f && dias.length < 400) {
    dias.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}

// Product and store identifiers under every bridge alias (DIRECTOR answers `cod`); summing one
// across days turns the code into another number and the product stops matching other months.
const IDENT = /^(cod|codigo|plu|gtin|barcode|barras|ean|id|loja|filial|cod_.*|codigo_.*|cod(produto|prod|barras|estabelec)|id_.*|.*_id|ean_.*)$/i;
const NAO_SOMA = /(_pct|percent|preco|mix|margem|estoque|saldo|custo_medio|custo_unit)/i;
const DATA = /^(data|dia|mes|ano|inicio|fim|data_.*|dt_.*|ultima_.*)$/i;
const numero = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^-?\d+(\.\d+)?$/.test(v.trim())) return null;
  return Number(v);
};

/** Movement reports add amounts, not identifiers, prices, stock or percentages. */
export function agregarDias(dias: LinhaHub[][]): LinhaHub[] {
  const mapa = new Map<string, LinhaHub>();
  for (const linhas of dias) for (const l of linhas) {
    if (!l || typeof l !== "object") continue;
    const ident = Object.entries(l).filter(([k, v]) => !DATA.test(k) && (IDENT.test(k) || numero(v) === null));
    const chave = JSON.stringify(ident.sort(([a], [b]) => a.localeCompare(b)));
    const acc = mapa.get(chave);
    if (!acc) { mapa.set(chave, { ...l }); continue; }
    for (const [k, v] of Object.entries(l)) {
      const n = numero(v);
      if (n !== null && !IDENT.test(k) && !NAO_SOMA.test(k) && !DATA.test(k)) acc[k] = (numero(acc[k]) ?? 0) + n;
    }
  }
  const out = [...mapa.values()];
  for (const l of out) {
    const entrada = Object.entries(l);
    const venda = entrada.find(([k]) => /^(vendas|total_venda|total_vendido|valor_venda|faturamento)$/i.test(k));
    const lucro = entrada.find(([k]) => /^lucro$/i.test(k));
    const v = numero(venda?.[1]);
    const p = numero(lucro?.[1]);
    if (v && p !== null) for (const k of Object.keys(l)) if (/^margem_pct$/i.test(k)) l[k] = Math.round(p / v * 10000) / 100;
  }
  return out;
}

/** Purchase entries are individual invoices; they must not be merged. */
export const juntarDias = (relatorio: string, dias: LinhaHub[][]): LinhaHub[] =>
  relatorio === "analise_compras" ? dias.flat() : agregarDias(dias);

export function chaveDia(params: Record<string, unknown>): string {
  return JSON.stringify(Object.fromEntries(Object.keys(params).sort()
    .filter(k => params[k] !== undefined && params[k] !== null && params[k] !== "" && k !== "chave")
    .map(k => [k, String(params[k])])));
}

export interface LeituraSalva { params: unknown; fim?: unknown; atualizado_em: string; linhas?: number | null }

/**
 * Loja fora do ar: escolhe a leitura salva mais recente do MESMO periodo em
 * aberto. No modo D-1 o fim gravado e sempre "ontem" e muda todo dia, entao a
 * chave exata do pedido (ex.: mes inteiro) nunca existe. So vale para periodos
 * que chegam ate ontem/hoje; um periodo ja fechado nunca recebe leitura parcial.
 */
export function escolherLeituraAnterior<T extends LeituraSalva>(registros: T[], params: Record<string, unknown>, ontem: string): T | null {
  const iso = (v: unknown) => { const s = String(v ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
  const inicio = iso(params.inicio), fim = iso(params.fim);
  if (!inicio || !fim || fim < ontem) return null;
  const semFim = (p: Record<string, unknown>) => chaveDia(Object.fromEntries(Object.entries(p).filter(([k]) => k !== "fim")));
  const alvo = semFim(params);
  let melhor: T | null = null, melhorFim = "";
  for (const r of registros) {
    if (!r.params || typeof r.params !== "object" || Array.isArray(r.params)) continue;
    const p = r.params as Record<string, unknown>;
    const f = iso(p.fim);
    if (!f || f < inicio || f > fim || f > ontem || semFim(p) !== alvo) continue;
    if (r.linhas !== undefined && r.linhas !== null && r.linhas <= 0) continue;
    if (!melhor || f > melhorFim || (f === melhorFim && r.atualizado_em > melhor.atualizado_em)) { melhor = r; melhorFim = f; }
  }
  return melhor;
}

export interface TarefaSync { relatorio: string; params: Record<string, unknown> }
export function planejarSincronizacao(d1: string, existentes: TarefaSync[], soExistentes = false, backfill?: { inicio: string; fim: string }): TarefaSync[] {
  const tarefas = new Map<string, TarefaSync>();
  const add = (relatorio: string, params: Record<string, unknown>) => tarefas.set(`${relatorio}|${chaveDia(params)}`, { relatorio, params });
  const inicioMes = `${d1.slice(0, 7)}-01`;
  const anterior = new Date(`${inicioMes}T12:00:00Z`); anterior.setUTCDate(0);
  const fimAnterior = anterior.toISOString().slice(0, 10);
  const inicioAnterior = `${fimAnterior.slice(0, 7)}-01`;
  const ja = new Set(existentes.map(t => `${t.relatorio}|${chaveDia(t.params)}`));
  const temSalvo = new Set(existentes.map(t => t.relatorio));
  const adicionarDias = (inicio: string, fim: string, renovarD1: boolean) => {
    for (const d of diasEntre(inicio, fim)) for (const r of RELATORIOS_DIARIOS) {
      // Without a saved day the bridge probably lacks the report: one attempt (D-1), not one per day.
      if (DIARIOS_OPCIONAIS.includes(r) && d !== d1 && !temSalvo.has(r)) continue;
      const p = { inicio: d, fim: d };
      if ((renovarD1 && d === d1) || !ja.has(`${r}|${chaveDia(p)}`)) add(r, p);
    }
  };
  if (backfill) { adicionarDias(backfill.inicio, backfill.fim < d1 ? backfill.fim : d1, false); return [...tarefas.values()]; }
  // Yesterday first; historical days are reused permanently.
  adicionarDias(d1, d1, true);
  for (const t of existentes) {
    if (diario(t.relatorio) || t.relatorio === "estoque_dinamico") continue;
    const fim = String(t.params.fim ?? t.params.data ?? "");
    if (fim && fim < inicioAnterior) continue;
    if (!fim) add(t.relatorio, t.params);
    else if (t.relatorio === "dre_periodo" && String(t.params.inicio).slice(0, 7) === fimAnterior.slice(0, 7)) add(t.relatorio, t.params);
    else add(t.relatorio, { ...t.params, ...(t.params.data ? { data: d1 } : { inicio: inicioMes, fim: d1 }) });
  }
  if (!soExistentes) {
    for (const r of ["kpis_periodo", "kpis_pic_periodo", "vendas_secao_periodo", "cupons_e_ticket", "dre_periodo", "receber_periodo", "pagamentos_periodo", "contas_a_pagar", "compras_por_fornecedor"]) add(r, { inicio: inicioMes, fim: d1 });
    for (const r of ["produtos", "produtos_precos", "estoque_atual", "produtos_ativos_12m"]) add(r, {});
    add("dre_periodo", { inicio: inicioAnterior, fim: fimAnterior });
    adicionarDias(inicioMes, d1, false);
  }
  return [...tarefas.values()];
}

/** The store's database gave up this read only because another query was running: safe to repeat. */
export function bloqueioPassageiro(erro: unknown): boolean {
  return /deadlock/i.test(String(erro ?? ""));
}

// ---------- Historical load requested from "Dados do cliente" ----------
export type GrupoHistorico = "vendas" | "produtos" | "compras" | "mensal";
export const GRUPOS_HISTORICO: readonly GrupoHistorico[] = ["vendas", "produtos", "compras", "mensal"];
export interface PedidoHistorico {
  inicio: string; fim: string; grupos: readonly GrupoHistorico[];
  /** true: read again what is already saved (the screen asks for confirmation first) */
  renovar?: boolean;
  sistema?: string | null;
}

/** Calendar months touched by the interval, each one whole and cut at `ate`. */
export function mesesDoIntervalo(inicio: string, fim: string, ate: string = fim): { inicio: string; fim: string }[] {
  const meses: { inicio: string; fim: string }[] = [];
  const limite = fim < ate ? fim : ate;
  let [ano, mes] = inicio.slice(0, 7).split("-").map(Number);
  while (meses.length < 60) {
    const chave = `${ano}-${String(mes).padStart(2, "0")}`;
    if (`${chave}-01` > limite) break;
    const ultimo = `${chave}-${String(new Date(Date.UTC(ano, mes, 0)).getUTCDate()).padStart(2, "0")}`;
    meses.push({ inicio: `${chave}-01`, fim: ultimo < ate ? ultimo : ate });
    if (++mes > 12) { mes = 1; ano++; }
  }
  return meses;
}

/**
 * Queue of a historical load: sales first, newest day first, so goals can use the data
 * while the rest is still loading. Saved readings are never asked again unless `renovar`.
 * DIRECTOR answers period sales without the day, so its sales are read one day at a time.
 */
export function planejarHistorico(d1: string, existentes: TarefaSync[], pedido: PedidoHistorico): TarefaSync[] {
  const fim = pedido.fim < d1 ? pedido.fim : d1;
  if (pedido.inicio > fim) return [];
  // A day saved with the full product limit (the key the screens write) is the same complete reading.
  const semLimite = (p: Record<string, unknown>) => Number(p.limite) >= LIMITE_PRODUTOS ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== "limite")) : p;
  const ja = new Set(existentes.map(t => `${t.relatorio}|${chaveDia(semLimite(t.params))}`));
  const tarefas = new Map<string, TarefaSync>();
  const add = (relatorio: string, params: Record<string, unknown>) => {
    const chave = `${relatorio}|${chaveDia(params)}`;
    if (pedido.renovar || !ja.has(chave)) tarefas.set(chave, { relatorio, params });
  };
  const dias = diasEntre(pedido.inicio, fim).reverse();
  const meses = mesesDoIntervalo(pedido.inicio, fim, d1).reverse();
  const director = String(pedido.sistema ?? "").toUpperCase() === "DIRECTOR";
  const porDia = (relatorio: string) => { for (const d of dias) add(relatorio, { inicio: d, fim: d }); };
  const porMes = (relatorio: string) => { for (const m of meses) add(relatorio, m); };
  for (const grupo of GRUPOS_HISTORICO) {
    if (!pedido.grupos.includes(grupo)) continue;
    if (grupo === "vendas") { if (director) porDia("vendas_secao_dia"); else porMes("vendas_secao_periodo"); }
    if (grupo === "produtos") porDia("ranking_produtos");
    if (grupo === "compras") { porDia("compras_vendas_periodo"); porDia("analise_compras"); }
    if (grupo === "mensal") { porMes("kpis_periodo"); porMes("vendas_secao_periodo"); }
  }
  return [...tarefas.values()];
}
