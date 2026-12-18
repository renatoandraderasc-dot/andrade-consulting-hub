import { supabase } from "@/integrations/supabase/client";
import { pick } from "@/lib/pick";
import { registrarAtualizacao } from "@/lib/ultimaAtualizacao";
import { montarDoHub, RELATORIOS_DIARIOS, diasEntre, agregarDias } from "@/lib/hubDiario";

// ============================================================
// Utilitario compartilhado para consultar relatorios ao vivo
// pela edge function vr-proxy (roteia VR / WEBSAC / ORACLE).
//
// Os conectores respondem colunas em caixa alta (ORACLE/VR) ou
// baixa (WebSac) e nem toda loja publica todos os relatorios.
// Aqui isso e tratado de forma uniforme: em vez de estourar erro
// na tela, devolvemos sinalizadores para a UI mostrar um aviso.
// ============================================================

export interface RelatorioResultado {
  dados: any[];
  /** relatorio nao existe/nao e suportado pelo conector da loja */
  indisponivel: boolean;
  /** loja sem conexao com o sistema (tunel fora do ar) */
  offline: boolean;
  /** falha real, para exibir ao usuario */
  erro: string | null;
  /** quando os dados exibidos foram lidos do sistema da loja */
  atualizadoEm?: string | null;
  /** true quando vieram da ultima leitura guardada */
  doCache?: boolean;
  /** aviso parcial (ex.: alguns lotes de datas falharam) */
  aviso?: string;
}

const INDISPONIVEL = /relatorio nao encontrado|nao encontrado|nao existe|nao cadastrado|parametro ausente|parametros obrigatorios|404|ORA-\d+|illegal variable|invalid identifier|not supported/i;
const OFFLINE = /tls handshake|handshake eof|tunnel instavel|sem conexao|connection refused|failed to fetch|timeout|ngrok|tunnel|econnrefused/i;

// The store answered, but its own database cancelled the query for taking too
// long. The bridge is online, so this must not be reported as a lost connection.
const CONSULTA_LENTA = /statement timeout|canceling statement/i;

/** Classifica a mensagem de falha devolvida pela loja. */
export function classificarFalha(msg: string): "lenta" | "indisponivel" | "offline" | "erro" {
  if (CONSULTA_LENTA.test(msg)) return "lenta";
  if (INDISPONIVEL.test(msg)) return "indisponivel";
  if (OFFLINE.test(msg)) return "offline";
  return "erro";
}

export { pick };

/** Nomes equivalentes usados pelos conectores para EAN e estoque. */
export const ALIAS_EAN = [
  "codigo_barras", "ean", "barcode", "barras", "cod_barras", "gtin", "código de barras",
] as const;

export const ALIAS_ESTOQUE = [
  "estoque", "saldo_estoque", "qtd_estoque", "estoque_atual",
  "estoque_sistema", "estoque_dinamico", "saldo_atual", "sldatual",
] as const;

export const num = (v: unknown) => {
  const n = parseFloat(String(v ?? "").replace(/\s/g, ""));
  return isNaN(n) ? 0 : n;
};

export const txt = (v: unknown, fallback = "") => {
  const s = String(v ?? "").trim();
  return s || fallback;
};

/** Consulta um relatorio sem lancar excecao. */
// Session memory: returning to a screen reuses results already read in this tab
// instead of re-reading the Hub/ERP. Forced refreshes bypass and replace it.
const MEMORIA_TTL_MS = 30 * 60 * 1000;
const memoria = new Map<string, { at: number; r: RelatorioResultado }>();

export function limparMemoriaRelatorios() { memoria.clear(); }

export async function chamarRelatorio(
  storeId: string,
  relatorio: string,
  params: Record<string, unknown> = {},
  opts: { forcar?: boolean; apenasSalvos?: boolean } = {},
): Promise<RelatorioResultado> {
  const chave = `${storeId}|${relatorio}|${JSON.stringify(params)}`;
  if (!opts.forcar) {
    const m = memoria.get(chave);
    if (m && Date.now() - m.at < MEMORIA_TTL_MS) return { ...m.r, dados: [...m.r.dados] };
  }
  const r = await chamarRelatorioBase(storeId, relatorio, params, opts);
  if (!r.erro && !r.offline && !r.indisponivel) memoria.set(chave, { at: Date.now(), r: { ...r, dados: [...r.dados] } });
  return r;
}

async function chamarRelatorioBase(
  storeId: string,
  relatorio: string,
  params: Record<string, unknown> = {},
  opts: { forcar?: boolean; apenasSalvos?: boolean } = {},
): Promise<RelatorioResultado> {
  const vazio = { dados: [] as any[], indisponivel: false, offline: false, erro: null as string | null };
  if (!storeId) return vazio;

  if (!opts.forcar) {
    const hub = await montarDoHub(storeId, relatorio, params).catch(() => null);
    if (hub) {
      if (await usaCustoReposicao(storeId)) {
        for (const l of hub.dados) l.__custoReposicao = true;
      }
      registrarAtualizacao(hub.atualizadoEm, true);
      return { dados: hub.dados, indisponivel: false, offline: false, erro: null, atualizadoEm: hub.atualizadoEm, doCache: true };
    }
  }

  if (opts.apenasSalvos) return { ...vazio, erro: "Este período ainda não está salvo no Hub." };

  // One HTTP request per day avoids the gateway's request-time limit even
  // when filling a month for the first time. Completed days stay in the Hub.
  const inicio = typeof params.inicio === "string" ? params.inicio : "";
  const fim = typeof params.fim === "string" ? params.fim : "";
  if ((RELATORIOS_DIARIOS as readonly string[]).includes(relatorio) && /^\d{4}-\d{2}-\d{2}$/.test(inicio) && /^\d{4}-\d{2}-\d{2}$/.test(fim) && inicio < fim) {
    const resultados: RelatorioResultado[] = [];
    for (const dia of diasEntre(inicio, fim)) {
      const r = await chamarRelatorio(storeId, relatorio, { ...params, inicio: dia, fim: dia }, opts);
      if (r.erro || r.offline || r.indisponivel || r.aviso) return { ...r, dados: [] };
      resultados.push(r);
    }
    const dados = resultados.map(r => r.dados);
    return { ...vazio, dados: relatorio === "analise_compras" ? dados.flat() : agregarDias(dados),
      doCache: resultados.every(r => r.doCache), atualizadoEm: resultados.map(r => r.atualizadoEm).filter(Boolean).sort().pop() ?? null };
  }

  let data: any = null;
  let msg = "";
  // Ponte ocupada (fila da loja cheia): espera e tenta de novo, ate 3 vezes.
  for (const espera of [0, 10000, 20000, 30000]) {
    if (espera) await new Promise((ok) => setTimeout(ok, espera));
    const resp = await supabase.functions.invoke("vr-proxy", {
      body: { store_id: storeId, relatorio, params, ...(opts.forcar ? { forcar: true } : {}) },
    });
    data = resp.data;
    msg = "";
    if (resp.error) {
      let corpo: any = null;
      try {
        corpo = await (resp.error as any)?.context?.json?.();
      } catch {
        corpo = null;
      }
      msg = String(corpo?.erro ?? resp.error.message ?? "");
    } else if ((data as any)?.erro) {
      msg = String((data as any).erro);
    }
    if (!/ponte ocupada/i.test(msg)) break;
  }

  if (msg) {
    const tipo = classificarFalha(msg);
    if (tipo === "indisponivel") return { ...vazio, indisponivel: true };
    if (tipo === "offline") return { ...vazio, offline: true };
    return { ...vazio, erro: msg };
  }

  const d = (data as any)?.dados ?? data;
  const dados = Array.isArray(d) ? d : Array.isArray(d?.dados) ? d.dados : [];
  const atualizadoEm = (data as any)?.cache_em ?? null;
  const doCache = (data as any)?.origem === "cache";
  registrarAtualizacao(atualizadoEm, doCache);
  if (await usaCustoReposicao(storeId)) {
    for (const l of dados) if (l && typeof l === "object") (l as any).__custoReposicao = true;
  }
  return { dados, indisponivel: false, offline: false, erro: null, atualizadoEm, doCache };
}

// ============================================================
// Lojas que calculam a margem pelo CUSTO DE REPOSICAO.
// (Sm Maninho pediu esse criterio; as demais seguem custo com imposto.)
// ============================================================

const LOJAS_CUSTO_REPOSICAO = /maninho/i;
const prefCusto = new Map<string, Promise<boolean>>();

export async function usaCustoReposicao(storeId: string): Promise<boolean> {
  if (!storeId) return false;
  let p = prefCusto.get(storeId);
  if (!p) {
    p = (async () => {
      const { data } = await supabase.from("stores").select("name").eq("id", storeId).maybeSingle();
      return LOJAS_CUSTO_REPOSICAO.test(String((data as any)?.name ?? ""));
    })();

    prefCusto.set(storeId, p);
  }
  return p;
}


/** Texto padrao de aviso para a UI. */
export function avisoRelatorio(r: { indisponivel: boolean; offline: boolean; erro: string | null }): string | null {
  if (r.indisponivel) return "Este relatório ainda não está disponível no sistema desta loja.";
  if (r.offline) return "Sem conexão com o sistema da loja.";
  if (r.erro && /timed out|time-?out|aborted/i.test(r.erro)) {
    return "O sistema da loja demorou demais para responder a esta consulta. Tente um período menor ou tente de novo em alguns minutos.";
  }
  return r.erro;
}

// ============================================================
// Custo com imposto.
// A margem e sempre (Venda - Custo com imposto) / Venda, usando o
// custo com imposto que o proprio sistema da loja devolve.
// ============================================================

const CHAVES_CUSTO = [
  "custo_com_imposto",
  "custo_c_imposto",
  "custo_com_impostos",
  "custo_imposto",
  "cmv_com_imposto",
  "custo_liquido",
  "custo_total",
  "custo_medio",
  "custo",
  "cmv",
];

/** Chaves de custo de reposicao (lojas que usam esse criterio de margem). */
const CHAVES_CUSTO_REPOSICAO_TOTAL = [
  "custo_reposicao_total",
  "total_custo_reposicao",
  "valor_custo_reposicao",
  "cmv_reposicao",
];
const CHAVES_CUSTO_REPOSICAO_UNIT = [
  "custo_reposicao",
  "custo_reposicao_com_imposto",
  "custo_rep",
  "custo_ultima_compra",
  "preco_reposicao",
];

/** Custo de reposicao da linha, ja convertido para valor total quando vier unitario. */
function custoReposicao(l: any): number | null {
  const total = pick(l, ...CHAVES_CUSTO_REPOSICAO_TOTAL);
  if (total !== undefined && total !== null && String(total).trim() !== "") {
    const n = num(total);
    if (n > 0) return n;
  }
  const unit = pick(l, ...CHAVES_CUSTO_REPOSICAO_UNIT);
  if (unit === undefined || unit === null || String(unit).trim() === "") return null;
  const u = num(unit);
  if (u <= 0) return null;
  const qtd = num(pick(l, "volume", "quantidade", "qtde", "qtd"));
  return qtd > 0 ? u * qtd : u;
}

/** Custo usado na margem (reposicao nas lojas configuradas, senao custo com imposto). */
export function custoComImposto(l: any): number | null {
  if (l?.__custoReposicao) {
    const rep = custoReposicao(l);
    if (rep !== null) return rep;
  }
  const v = pick(l, ...CHAVES_CUSTO);
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = num(v);
  return n > 0 ? n : null;
}


/** Lucro = Venda - Custo com imposto (usa o lucro do conector so quando nao ha custo). */
export function lucroDaLinha(l: any, vendas: number, lucroFallback?: number): number {
  const custo = custoComImposto(l);
  if (custo !== null) return vendas - custo;
  return lucroFallback ?? num(pick(l, "lucro"));
}


// ============================================================
// Pontes lentas (store_vr_config.max_dias_consulta definido):
// as telas pedem um mes por vez, sem paralelo.
// ============================================================
const limiteLoja = new Map<string, Promise<number>>();
export function maxDiasConsulta(storeId: string): Promise<number> {
  if (!storeId) return Promise.resolve(0);
  let p = limiteLoja.get(storeId);
  if (!p) {
    p = (async () => {
      // Ate 2 tentativas: logo apos o login a sessao pode ainda nao estar pronta.
      for (let t = 0; t < 2; t++) {
        const { data, error } = await supabase.rpc("loja_max_dias_consulta" as any, { p_store: storeId });
        if (!error && data != null) return Number(data) || 0;
        if (!error) return 0; // loja sem limite
        await new Promise((r) => setTimeout(r, 800));
      }
      throw new Error("limite indisponivel");
    })();
    limiteLoja.set(storeId, p);
    // Falha nao fica guardada: a proxima chamada consulta de novo.
    p.catch(() => limiteLoja.delete(storeId));
  }
  return p.catch(() => 0);
}

/** Erro de protecao da ponte: periodo longo, ponte ocupada ou tempo esgotado. */
export const ERRO_PROTECAO_PONTE = /tls handshake|tunnel instavel|periodo longo|ponte ocupada|ocupada|tempo esgotado|\b50[34]\b/i;

// ============================================================
// Consulta fatiada por datas: relatorios pesados (ex.: analise_compras)
// passam do limite de 100s do tunel quando o periodo e longo. Pedimos
// um lote de poucos dias por vez, em sequencia (pontes lentas travam
// com consultas paralelas), e juntamos o resultado. Cada lote fica no
// cache do servidor, entao dias ja buscados voltam instantaneos.
// ============================================================
export async function chamarRelatorioFatiado(
  storeId: string,
  relatorio: string,
  params: Record<string, unknown> & { inicio: string; fim: string },
  opts: { diasPorLote?: number; forcar?: boolean; onProgresso?: (feitos: number, total: number) => void } = {},
): Promise<RelatorioResultado> {
  const dias = (RELATORIOS_DIARIOS as readonly string[]).includes(relatorio) ? 1 : Math.max(1, opts.diasPorLote ?? 2);
  const lotes: Array<[string, string]> = [];
  const d = new Date(`${params.inicio}T12:00:00`);
  const fim = new Date(`${params.fim}T12:00:00`);
  const f = (x: Date) => x.toISOString().slice(0, 10);
  while (d <= fim) {
    const ini = new Date(d);
    d.setDate(d.getDate() + dias - 1);
    const ate = d > fim ? fim : new Date(d);
    lotes.push([f(ini), f(ate)]);
    d.setDate(d.getDate() + 1);
  }
  const dados: any[] = [];
  const erros: string[] = [];
  let primeiro: RelatorioResultado | null = null;
  for (let i = 0; i < lotes.length; i++) {
    opts.onProgresso?.(i, lotes.length);
    const [ini, ate] = lotes[i];
    const r = await chamarRelatorio(storeId, relatorio, { ...params, inicio: ini, fim: ate }, { forcar: opts.forcar });
    if (!primeiro) primeiro = r;
    if (r.indisponivel) return r;
    const aviso = avisoRelatorio(r);
    if (aviso) erros.push(`${ini.split("-").reverse().join("/")}–${ate.split("-").reverse().join("/")}`);
    else dados.push(...(r.dados || []));
  }
  opts.onProgresso?.(lotes.length, lotes.length);
  if (erros.length && !dados.length) return primeiro ?? { dados: [], indisponivel: false, offline: true, erro: null } as RelatorioResultado;
  return {
    ...(primeiro as RelatorioResultado),
    dados,
    indisponivel: false,
    offline: false,
    erro: null,
    aviso: erros.length ? `Alguns dias não responderam a tempo (${erros.join(", ")}). Clique em Atualizar para tentar de novo.` : undefined,
  } as RelatorioResultado;
}
