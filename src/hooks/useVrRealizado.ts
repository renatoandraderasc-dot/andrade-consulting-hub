import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lucroDaLinha } from "@/lib/vrReport";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { mercadologicoNivel1, mercadologicoNivel2, abrirDepartamentoOutros } from "@/lib/mercadologico";
import { consultarVendasDiarias, type EtapasVendas, type ProgressoVendas, type VendasParciais } from "@/lib/vendasDiarias";
import { diasEntre, lerDiasSalvos } from "@/lib/hubDiario";

// ============================================================
// Leitura AO VIVO do realizado do VR (nada e gravado no banco).
// Consulta a edge function vr-proxy com o relatorio
// vendas_secao_periodo (vendas_secao_dia no DIRECTOR) e agrega por departamento
// usando o mapeamento de vr_secao_departamento.
// Secoes sem mapeamento somam apenas no total da loja (LOJA).
// O filtro por categoria (mercadologico nivel 1) e feito no front,
// sobre as mesmas linhas, sem nova chamada a API.
// Cache leve de 60s por (loja + periodo).
// ============================================================

export const LOJA = "LOJA";

export interface VrDia {
  date: string;
  day: number;
  vendas: number;
  lucro: number;
  volume: number;
  mix: number;
  margemPct: number;
}

export type VrRealizado = Record<string, VrDia[]>;

export interface VrLinha {
  date: string;
  secao: string;
  categoria: string;
  grupo: string;
  vendas: number;
  lucro: number;
  volume: number;
  mix: number;
}

interface RawResult {
  linhas: VrLinha[];
  // Positivacao: produtos distintos vendidos pela 1a vez no dia (mix continuo)
  mixLinhas: VrLinha[];
  mapa: Record<string, string>;
  /** true quando a loja não respondeu e o proxy devolveu a última leitura salva */
  deCache?: boolean;
  cacheEm?: string | null;
  /**
   * Totais oficiais do periodo (ranking_produtos/kpis_periodo). Alguns conectores montam o
   * relatorio por secao com join no cadastro mercadologico e perdem as vendas
   * de itens sem secao cadastrada. Usamos esses totais para reconciliar o
   * faturamento da loja com o numero oficial do ERP.
   */
  totais?: { vendas: number; lucro: number; volume: number } | null;
  /** vendas carregadas so ate um dia: a loja nao respondeu o dia seguinte */
  parcial?: VendasParciais | null;
}

interface CacheEntry {
  at: number;
  promise: Promise<RawResult>;
  /** leitura em etapas: o que ja chegou e quantos dias faltam */
  parcial?: RawResult;
  progresso?: ProgressoVendas | null;
  ouvintes: Set<() => void>;
  /** ainda consultando a loja: um novo Atualizar acompanha esta leitura em vez de abrir outra em paralelo */
  pendente: boolean;
}

function novaEntrada(storeId: string, inicio: string, fim: string, forcar: boolean): CacheEntry {
  const entrada: CacheEntry = { at: Date.now(), promise: null as unknown as Promise<RawResult>, ouvintes: new Set(), pendente: true };
  entrada.promise = loadRaw(storeId, inicio, fim, forcar, (parcial, progresso) => {
    entrada.parcial = parcial;
    entrada.progresso = progresso;
    entrada.ouvintes.forEach((f) => f());
  });
  entrada.promise.catch(() => null).finally(() => { entrada.pendente = false; });
  return entrada;
}

// Telas abertas no mesmo periodo: quando uma pede Atualizar, as outras acompanham a nova leitura.
const telas = new Map<string, Set<() => void>>();

const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().slice(0, 2).join("/");

// So a loja SEM conexao cadastrada vira tela vazia. "sem conexao VR (servidor
// respondeu 404)" e a ponte fora do ar e precisa aparecer como aviso, nao zero.
export const SEM_CADASTRO = /sem conexao( vr)? cadastrada/i;

const TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, CacheEntry>();

const norm = (s: string) =>
  (s || "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Fallback: quando nao existe mapeamento cadastrado para a loja,
// deduz o departamento pelo texto da secao/categoria.
export function inferirDepartamento(secao: string, categoria: string): string | null {
  const t = `${norm(categoria)} ${norm(secao)}`;
  if (/\bACOUGUE\b|CARNE|AVES|SUINO|BOVIN|FRIGORIFIC/.test(t)) return "AÇOUGUE";
  if (/HORTIFRUTI|HORTI|FLV|FRUTA|VERDURA|LEGUME/.test(t)) return "HORTIFRUTI";
  if (/PADARIA|PANIFIC|CONFEITAR/.test(t)) return "PADARIA";
  return null;
}

// Chave canonica de departamento: usada tanto no realizado (nome que vem do
// sistema da loja) quanto nas metas gravadas, para que os dois casem mesmo
// com acentos, caixa ou variacoes de nome (Mercearia Doce/Salgada/Seca...).
export function canonDept(s: string): string {
  const t = norm(s);
  if (!t) return "";
  if (t === LOJA || t === "GERAL" || t === "TOTAL") return LOJA;
  // Metas de subgrupo ("DEPTO / GRUPO") ficam separadas, sem agrupar no depto.
  if (t.includes("/")) return t;
  if (/^ACOUGUE|CARNE|AVES/.test(t)) return "ACOUGUE";
  if (/^HORTI|FLV/.test(t)) return "HORTIFRUTI";
  if (/^PADARIA|PANIFIC|CONFEITAR/.test(t)) return "PADARIA";
  if (/^MERCEARIA/.test(t)) return "MERCEARIA";
  if (/^BAZAR/.test(t)) return "BAZAR";
  if (/^PERECIVE/.test(t)) return "PERECIVEIS";
  if (/^BEBIDA/.test(t)) return "BEBIDAS";
  if (/^LIMPEZA/.test(t)) return "LIMPEZA";
  if (/^PERFUMARIA|HIGIENE/.test(t)) return "PERFUMARIA";
  if (/^ELETRO/.test(t)) return "ELETRO";
  if (/^FRIOS|LATICIN/.test(t)) return "FRIOS E LATICINIOS";
  return t;
}

// Os conectores retornam as colunas em caixa alta (ORACLE/VR) ou baixa (WebSac).
const pick = (o: any, ...keys: string[]) => {
  for (const k of keys) {
    if (o[k] !== undefined && o[k] !== null) return o[k];
    const up = k.toUpperCase();
    if (o[up] !== undefined && o[up] !== null) return o[up];
    const lo = k.toLowerCase();
    if (o[lo] !== undefined && o[lo] !== null) return o[lo];
  }
  return undefined;
};
const numOf = (v: unknown) => parseFloat(String(v ?? "")) || 0;

function linhasDeVendas(brutas: any[], inicio: string): VrLinha[] {
  const linhas: VrLinha[] = [];
  for (const l of brutas) {
    // DIRECTOR chega aqui com datas reais, inclusive nas pontes antigas.
    const date = String(pick(l, "data", "dia") ?? "").slice(0, 10) || inicio;
    linhas.push({
      date,
      secao: mercadologicoNivel1(l),
      // Pontes que so publicam "departamento" (padrao DIRECTOR) tambem
      // precisam alimentar o filtro de categoria do Dashboard.
      categoria: mercadologicoNivel1(l),
      grupo: mercadologicoNivel2(l),
      vendas: numOf(pick(l, "total_vendido", "venda", "vendas")),
      // Margem = (Venda - Custo com imposto) / Venda.
      lucro: lucroDaLinha(l, numOf(pick(l, "total_vendido", "venda", "vendas"))),
      volume: numOf(pick(l, "volume", "qtde", "quantidade")),
      mix: numOf(pick(l, "mix")),
    });
  }
  return linhas;
}

// Loja cujo periodo inteiro ja estourou o tempo neste navegador: vai direto um dia por vez.
const chaveEtapas = (storeId: string) => `vendas_em_etapas:${storeId}`;
function lembraEtapas(storeId: string): boolean {
  try { return localStorage.getItem(chaveEtapas(storeId)) === "1"; } catch { return false; }
}
function marcarEtapas(storeId: string) {
  try { localStorage.setItem(chaveEtapas(storeId), "1"); } catch { /* sem armazenamento local */ }
}
function hojeBrasil(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function loadRaw(
  storeId: string,
  inicio: string,
  fim: string,
  forcar = false,
  aoAvancar?: (parcial: RawResult, progresso: ProgressoVendas) => void,
): Promise<RawResult> {
  // store_vr_config is admin-only under RLS; store_sistema works for every user with store access.
  const { data: sistema, error: configError } = await supabase.rpc("store_sistema", { _store_id: storeId });
  if (configError) throw new Error(configError.message);
  const { data: mapas } = await supabase.from("vr_secao_departamento").select("secao_vr, department").eq("store_id", storeId);
  const mapa: Record<string, string> = {};
  for (const m of mapas ?? []) mapa[norm(m.secao_vr)] = m.department;

  const invocar = (relatorio: string, params: Record<string, unknown>, f = forcar) =>
    supabase.functions.invoke("vr-proxy", { body: { store_id: storeId, relatorio, params, forcar: f } });
  const extra = (relatorio: string, params: Record<string, unknown>) =>
    invocar(relatorio, params).catch(() => ({ data: null, error: null }));

  // DIRECTOR: lojas lentas nao respondem o periodo inteiro. As vendas vem um dia por vez,
  // em fila; dia ja guardado no Hub nao e pedido de novo. Atualizar renova so os 2 ultimos dias.
  let etapas: EtapasVendas | undefined;
  const hoje = hojeBrasil();
  const ultimoDia = fim < hoje ? fim : hoje;
  const renovar = new Set<string>();
  if (String(sistema ?? "").toUpperCase() === "DIRECTOR" && inicio < ultimoDia) {
    const dias = diasEntre(inicio, ultimoDia);
    if (forcar) for (const d of dias.slice(-2)) renovar.add(d);
    const salvos = await lerDiasSalvos(storeId, "vendas_secao_dia", dias).catch(() => new Map<string, any[]>());
    for (const d of renovar) salvos.delete(d);
    etapas = {
      primeiro: salvos.size > 0 || lembraEtapas(storeId),
      salvos,
      hoje,
      aoAvancar: (dados, progresso) => aoAvancar?.({ linhas: linhasDeVendas(dados, inicio), mixLinhas: [], mapa }, progresso),
      aoRecorrer: () => marcarEtapas(storeId),
    };
  }
  const pedirVendas = () => consultarVendasDiarias((sistema as string | null) ?? undefined, inicio, fim, (relatorio, params) => {
    const umDiaDaFila = inicio !== fim && !!params.inicio && params.inicio === params.fim;
    return invocar(relatorio, params, umDiaDaFila ? renovar.has(params.inicio) : forcar);
  }, etapas);
  // Positivacao de mix: produtos distintos vendidos pela primeira vez no dia.
  // Somados no mes dao a quantidade de produtos diferentes vendidos (mix continuo).
  const pedirMix = () => extra("mix_positivacao_periodo", { inicio, fim });
  // Totais oficiais do periodo, usados para reconciliar o faturamento da loja.
  const pedirKpi = () => extra("kpis_periodo", { inicio, fim });
  // O ranking por produto representa a venda real no Maninho. Diferente do
  // relatório por seção, ele também inclui itens sem seção mercadológica.
  const pedirRanking = () => extra("ranking_produtos", { inicio, fim, limite: 200000 });

  let vendas: { data: any; error: any }, posv: any, kpi: any, ranking: any;
  if (etapas?.primeiro) {
    // Em fila: consultas em paralelo derrubam a loja lenta.
    vendas = await pedirVendas();
    kpi = await pedirKpi();
    ranking = await pedirRanking();
    posv = await pedirMix();
  } else {
    [vendas, posv, kpi, ranking] = await Promise.all([pedirVendas(), pedirMix(), pedirKpi(), pedirRanking()]);
  }
  const { data: proxy, error } = vendas;

  if (error) {
    // Le o corpo do erro para diferenciar "loja sem VR" de falha real
    let corpo: any = null;
    try {
      corpo = await (error as any)?.context?.json?.();
    } catch {
      corpo = null;
    }
    const msg = String(corpo?.erro ?? "");
    if (SEM_CADASTRO.test(msg)) return { linhas: [], mixLinhas: [], mapa };
    throw new Error(msg || error.message);
  }
  if (!proxy || (proxy as any).erro) {
    const msg = String((proxy as any)?.erro ?? "");
    if (SEM_CADASTRO.test(msg)) return { linhas: [], mixLinhas: [], mapa };
    throw new Error(msg || "Sem resposta do sistema da loja");
  }

  const rankingDados: any[] = Array.isArray((ranking as any)?.data?.dados) ? (ranking as any).data.dados : [];
  const brutas: any[] = abrirDepartamentoOutros(
    Array.isArray((proxy as any).dados) ? (proxy as any).dados : [],
    rankingDados,
  );
  const linhas = linhasDeVendas(brutas, inicio);
  const parcial: VendasParciais | null = (proxy as any).parcial ?? null;

  const mixBrutas: any[] = Array.isArray((posv as any)?.data?.dados) ? (posv as any).data.dados : [];
  const mixLinhas: VrLinha[] = [];
  for (const l of mixBrutas) {
    // Alguns conectores retornam o mix agregado do periodo (sem data).
    const date = String(pick(l, "data", "dia") ?? "").slice(0, 10) || inicio;
    mixLinhas.push({
      date,
      secao: mercadologicoNivel1(l),
      categoria: mercadologicoNivel1(l),
      grupo: "",
      vendas: 0,
      lucro: 0,
      volume: 0,
      mix: numOf(pick(l, "mix")),
    });
  }


  // Total por produto: fonte mais completa no Maninho, pois inclui produtos
  // ainda sem seção mercadológica. É a mesma origem da venda por mercadológico.
  const rankingBrutas: any[] = Array.isArray((ranking as any)?.data?.dados)
    ? (ranking as any).data.dados
    : [];
  const rankingVendas = rankingBrutas.reduce(
    (s, l) => s + numOf(pick(l, "total_vendido", "venda", "vendas", "valor_venda")),
    0,
  );
  const rankingLucro = rankingBrutas.reduce((s, l) => {
    const vendas = numOf(pick(l, "total_vendido", "venda", "vendas", "valor_venda"));
    return s + lucroDaLinha(l, vendas, numOf(pick(l, "lucro")) || (vendas * numOf(pick(l, "margem_pct"))) / 100);
  }, 0);
  const rankingVolume = rankingBrutas.reduce(
    (s, l) => s + numOf(pick(l, "quantidade", "volume", "qtde", "qtd")),
    0,
  );

  // Totais do ERP (fallback quando a loja não publica ranking por produto).
  const kpiLinha: any = Array.isArray((kpi as any)?.data?.dados)
    ? (kpi as any).data.dados[0]
    : null;
  const totaisKpi = kpiLinha
    ? {
        vendas: numOf(pick(kpiLinha, "faturamento", "total_vendido", "vendas")),
        lucro: numOf(pick(kpiLinha, "lucro")),
        volume: numOf(pick(kpiLinha, "volume")),
      }
    : null;
  // Periodo carregado so ate um dia: os totais do periodo inteiro nao valem para ele.
  const totais = parcial ? null : rankingVendas > 0
    ? { vendas: rankingVendas, lucro: rankingLucro, volume: rankingVolume }
    : totaisKpi;

  const deCache = (proxy as any)?.origem === "cache" && !!(proxy as any)?.aviso;
  return { linhas, mixLinhas: parcial ? [] : mixLinhas, mapa, totais, deCache, cacheEm: (proxy as any)?.cache_em ?? null, parcial };
}

function agregar(
  raw: RawResult,
  categoria?: string | null,
  permitidos?: string[] | null,
): VrRealizado {
  // Usuario restrito a alguns departamentos: as linhas dos demais nem entram
  // na conta (nem no total da LOJA).
  const podeDep = (dep: string) => !permitidos || permitidos.includes(dep);
  const acc = new Map<string, { date: string; vendas: number; lucro: number; volume: number; mix: number }>();
  const add = (dep: string, date: string, vendas: number, lucro: number, volume: number, mix: number) => {
    const k = `${dep}|${date}`;
    const cur = acc.get(k) ?? { date, vendas: 0, lucro: 0, volume: 0, mix: 0 };
    cur.vendas += vendas;
    cur.lucro += lucro;
    cur.volume += volume;
    cur.mix += mix;
    acc.set(k, cur);
  };

  // Quando ha positivacao real, o mix das linhas de venda (distintos por dia)
  // e ignorado para nao contar o mesmo produto varias vezes no mes.
  const temPositivacao = raw.mixLinhas.length > 0;

  for (const l of raw.linhas) {
    if (categoria && l.categoria !== categoria) continue;
    const dep = canonDept(
      raw.mapa[norm(l.secao)] ?? inferirDepartamento(l.secao, l.categoria) ?? l.categoria ?? "",
    );
    if (!podeDep(dep)) continue;
    const mix = temPositivacao ? 0 : l.mix;
    add(LOJA, l.date, l.vendas, l.lucro, l.volume, mix);
    if (dep && dep !== LOJA) add(dep, l.date, l.vendas, l.lucro, l.volume, mix);
  }

  for (const l of raw.mixLinhas) {
    if (categoria && l.categoria !== categoria) continue;
    const dep = canonDept(
      raw.mapa[norm(l.secao)] ?? inferirDepartamento(l.secao, l.categoria) ?? l.categoria ?? "",
    );
    if (!podeDep(dep)) continue;
    add(LOJA, l.date, 0, 0, 0, l.mix);
    if (dep && dep !== LOJA) add(dep, l.date, 0, 0, 0, l.mix);
  }



  // ---- Reconciliacao com o faturamento oficial do ERP ----
  // O relatorio por secao de alguns conectores (Oracle) perde as vendas de
  // itens sem secao cadastrada, ficando abaixo do faturamento do dia. Quando o
  // total oficial (kpis_periodo) e maior, a diferenca entra na LOJA rateada
  // pelo peso de cada dia — o total do periodo passa a bater com o ERP.
  if (!categoria && !permitidos && raw.totais && raw.totais.vendas > 0) {
    const dias = [...acc.entries()].filter(([k]) => k.startsWith(`${LOJA}|`));
    const somaVendas = dias.reduce((s, [, v]) => s + v.vendas, 0);
    const difVendas = raw.totais.vendas - somaVendas;
    // tolera centavos de arredondamento; so completa o que falta
    if (somaVendas > 0 && difVendas > 0.01) {
      const somaLucro = dias.reduce((s, [, v]) => s + v.lucro, 0);
      const somaVolume = dias.reduce((s, [, v]) => s + v.volume, 0);
      const difLucro = Math.max(raw.totais.lucro - somaLucro, 0);
      const difVolume = Math.max(raw.totais.volume - somaVolume, 0);
      for (const [, v] of dias) {
        const peso = v.vendas / somaVendas;
        v.vendas += difVendas * peso;
        v.lucro += difLucro * peso;
        v.volume += difVolume * peso;
      }
    }
  }

  const out: VrRealizado = {};
  for (const [k, v] of acc) {
    const dep = k.split("|")[0];
    (out[dep] ||= []).push({
      date: v.date,
      day: Number(v.date.slice(8, 10)),
      vendas: v.vendas,
      lucro: v.lucro,
      volume: v.volume,
      mix: v.mix,
      margemPct: v.vendas > 0 ? (v.lucro / v.vendas) * 100 : 0,
    });
  }
  for (const dep of Object.keys(out)) out[dep].sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

export interface OpcoesVrRealizado {
  /**
   * A tela mostra as vendas conforme os dias chegam e avisa quando o periodo ficou
   * incompleto. Sem isto, um periodo incompleto e tratado como falha (nada e exibido).
   */
  aceitaParcial?: boolean;
}

export function useVrRealizado(
  storeId: string,
  inicio: string,
  fim: string,
  categoria?: string | null,
  opcoes?: OpcoesVrRealizado,
) {
  const aceitaParcial = !!opcoes?.aceitaParcial;
  const [raw, setRaw] = useState<RawResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [progresso, setProgresso] = useState<ProgressoVendas | null>(null);
  const reqRef = useRef(0);
  const acompanhar = useRef<(() => void) | null>(null);
  // Restricao de departamentos do usuario logado (null = ve tudo)
  const { permitidos } = useDepartamentosPermitidos();

  const run = useCallback(
    async (force: boolean) => {
      if (!storeId || !inicio || !fim) return "ignorado" as const;
      const key = `${storeId}|${inicio}|${fim}`;
      const cached = cache.get(key);
      const entry: CacheEntry = cached && (cached.pendente || (Date.now() - cached.at < TTL_MS && !force))
        ? cached
        : novaEntrada(storeId, inicio, fim, force);
      cache.set(key, entry);
      if (entry !== cached) telas.get(key)?.forEach((f) => { if (f !== acompanhar.current) f(); });

      const id = ++reqRef.current;
      setLoading(true);
      const ouvir = () => {
        if (id !== reqRef.current) return;
        setProgresso(entry.progresso ?? null);
        if (aceitaParcial && entry.parcial) {
          setRaw(entry.parcial);
          setOffline(false);
          setErrorMsg(null);
        }
      };
      entry.ouvintes.add(ouvir);
      ouvir();
      try {
        const result = await entry.promise;
        // Periodo incompleto nao fica na memoria: a proxima abertura continua de onde parou.
        if (result.parcial && cache.get(key) === entry) cache.delete(key);
        if (id !== reqRef.current) return "ignorado" as const;
        if (result.parcial && !aceitaParcial) {
          throw new Error(`A loja não respondeu as vendas do dia ${dataBr(result.parcial.falhou)}: ${result.parcial.erro}`);
        }
        setRaw(result);
        setOffline(false);
        setErrorMsg(null);
        const quando = result.deCache && result.cacheEm ? new Date(result.cacheEm) : new Date(entry.at);
        setUpdatedAt(isNaN(quando.getTime()) ? new Date(entry.at) : quando);
        return result.deCache ? ("cache" as const) : ("ok" as const);
      } catch (e) {
        if (cache.get(key) === entry) cache.delete(key);
        if (id !== reqRef.current) return "ignorado" as const;
        setRaw(null);
        setOffline(true);
        setErrorMsg(e instanceof Error ? e.message : String(e));
        return "erro" as const;
      } finally {
        entry.ouvintes.delete(ouvir);
        if (id === reqRef.current) {
          setLoading(false);
          setProgresso(null);
        }
      }
    },
    [storeId, inicio, fim, aceitaParcial],
  );

  useEffect(() => {
    run(false);
    if (!storeId || !inicio || !fim) return;
    const key = `${storeId}|${inicio}|${fim}`;
    const f = () => { run(false); };
    acompanhar.current = f;
    const grupo = telas.get(key) ?? new Set<() => void>();
    grupo.add(f);
    telas.set(key, grupo);
    return () => {
      grupo.delete(f);
      if (!grupo.size && telas.get(key) === grupo) telas.delete(key);
    };
  }, [run, storeId, inicio, fim]);

  const refresh = useCallback(() => run(true), [run]);

  const data = useMemo(
    () => (raw ? agregar(raw, categoria, permitidos) : null),
    [raw, categoria, permitidos],
  );

  // Categorias do proprio resultado, ordenadas por faturamento decrescente
  const categorias = useMemo(() => {
    if (!raw) return [] as { name: string; total: number }[];
    const m = new Map<string, number>();
    for (const l of raw.linhas) {
      if (!l.categoria) continue;
      if (permitidos) {
        const dep = canonDept(
          raw.mapa[norm(l.secao)] ?? inferirDepartamento(l.secao, l.categoria) ?? l.categoria ?? "",
        );
        if (!permitidos.includes(dep)) continue;
      }
      m.set(l.categoria, (m.get(l.categoria) ?? 0) + l.vendas);
    }
    return [...m.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [raw, permitidos]);

  /** true quando a loja nao respondeu e a tela mostra a ultima leitura salva */
  const deCache = !!raw?.deCache;

  /** vendas carregadas so ate um dia (a loja nao respondeu o seguinte); null quando completo */
  const incompleto = raw?.parcial ?? null;

  return { data, categorias, loading, offline, errorMsg, updatedAt, deCache, refresh, progresso, incompleto };
}

export function VrOfflineMessage(): string {
  return "Sem resposta do sistema da loja";
}
