import { pick } from "@/lib/vrReport";

interface RespostaVendas {
  data: any;
  error: any;
}

type Consultar = (relatorio: string, params: Record<string, string>) => Promise<RespostaVendas>;

export interface ProgressoVendas {
  feitos: number;
  total: number;
}

/** Período carregado só até um dia: a loja não respondeu o dia seguinte. */
export interface VendasParciais {
  ate: string | null;
  falhou: string;
  erro: string;
}

export interface EtapasVendas {
  /** true: vai direto um dia por vez, sem tentar o período inteiro antes */
  primeiro?: boolean;
  /** dias já guardados no Hub (não são pedidos de novo à loja) */
  salvos?: Map<string, any[]>;
  /** último dia a consultar (hoje); dias futuros não são pedidos */
  hoje?: string;
  aoAvancar?: (dados: any[], progresso: ProgressoVendas) => void;
  /** espera antes de pedir de novo um dia que falhou (a loja pode estar ocupada com outra consulta) */
  pausaMs?: number;
  /** chamado quando o período inteiro falhou e a leitura passou a ser por dia */
  aoRecorrer?: () => void;
}

const dataLinha = (linha: unknown) => String(pick(linha, "data", "dia") ?? "").slice(0, 10);
const falhou = (r: RespostaVendas) => !!(r.error || r.data?.erro);

function diasDe(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const dia = new Date(`${inicio}T00:00:00Z`);
  const ultimo = new Date(`${fim}T00:00:00Z`);
  while (dia <= ultimo && dias.length < 400) {
    dias.push(dia.toISOString().slice(0, 10));
    dia.setUTCDate(dia.getUTCDate() + 1);
  }
  return dias;
}

async function mensagemDe(r: RespostaVendas): Promise<string> {
  if (r.data?.erro) return String(r.data.erro);
  try {
    const corpo = await r.error?.context?.json?.();
    if (corpo?.erro) return String(corpo.erro);
  } catch {
    // corpo sem JSON: fica a mensagem do erro
  }
  return String(r.error?.message ?? "a loja não respondeu");
}

/**
 * Vendas por seção um dia por vez, em fila: o período inteiro estoura o tempo em lojas
 * lentas. Cada dia respondido fica guardado no Hub; se um dia falhar (após uma segunda
 * tentativa) a leitura para ali e devolve o trecho contínuo já carregado, marcado como parcial.
 */
export async function consultarVendasEmEtapas(
  inicio: string,
  fim: string,
  consultar: Consultar,
  etapas: EtapasVendas = {},
): Promise<RespostaVendas> {
  const limite = etapas.hoje && etapas.hoje < fim ? etapas.hoje : fim;
  const dias = diasDe(inicio, limite);
  const dados: any[] = [];
  let cacheEm: string | undefined;
  let ultimoOk: string | null = null;
  for (let i = 0; i < dias.length; i++) {
    const dia = dias[i];
    let linhas = etapas.salvos?.get(dia);
    if (!linhas) {
      let r = await consultar("vendas_secao_dia", { inicio: dia, fim: dia });
      if (falhou(r)) {
        const pausa = etapas.pausaMs ?? 4000;
        if (pausa > 0) await new Promise((ok) => setTimeout(ok, pausa));
        r = await consultar("vendas_secao_dia", { inicio: dia, fim: dia });
      }
      if (falhou(r)) {
        // Nada carregado: é uma falha comum, não um período parcial.
        if (!ultimoOk) return r;
        return { data: { dados, cache_em: cacheEm, parcial: { ate: ultimoOk, falhou: dia, erro: await mensagemDe(r) } as VendasParciais }, error: null };
      }
      linhas = Array.isArray(r.data?.dados) ? r.data.dados : [];
      if (r.data?.cache_em && (!cacheEm || r.data.cache_em > cacheEm)) cacheEm = r.data.cache_em;
    }
    for (const linha of linhas) dados.push(dataLinha(linha) ? linha : { ...linha, data: dia });
    ultimoOk = dia;
    etapas.aoAvancar?.(dados.slice(), { feitos: i + 1, total: dias.length });
  }
  return { data: { ok: true, relatorio: "vendas_secao_dia", dados, cache_em: cacheEm }, error: null };
}

/** DIRECTOR precisa da quebra diária; totais sem data nunca representam o primeiro dia. */
export async function consultarVendasDiarias(
  sistema: string | null | undefined,
  inicio: string,
  fim: string,
  consultar: Consultar,
  etapas?: EtapasVendas,
): Promise<RespostaVendas> {
  if (sistema?.toUpperCase() !== "DIRECTOR") {
    return consultar("vendas_secao_periodo", { inicio, fim });
  }

  const variosDias = inicio !== fim;
  if (etapas?.primeiro && variosDias) return consultarVendasEmEtapas(inicio, fim, consultar, etapas);

  const resposta = await consultar("vendas_secao_dia", { inicio, fim });
  if (falhou(resposta)) {
    // O período inteiro não respondeu (tempo limite): busca um dia por vez.
    if (!etapas || !variosDias) return resposta;
    const emEtapas = await consultarVendasEmEtapas(inicio, fim, consultar, etapas);
    if (!falhou(emEtapas)) etapas.aoRecorrer?.();
    return emEtapas;
  }
  const linhas = Array.isArray(resposta.data?.dados) ? resposta.data.dados : [];
  if (linhas.every((linha: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(dataLinha(linha)))) {
    return resposta;
  }

  // Pontes antigas aceitam apenas `data`: consultas sequenciais, sem disputar a fila.
  const dados: any[] = [];
  let aviso: string | undefined;
  let cacheEm: string | undefined;
  const dia = new Date(`${inicio}T00:00:00Z`);
  const ultimo = new Date(`${fim}T00:00:00Z`);
  while (dia <= ultimo) {
    const data = dia.toISOString().slice(0, 10);
    const diaria = await consultar("vendas_secao_dia", { data });
    if (diaria.error || diaria.data?.erro) return diaria;
    for (const linha of diaria.data?.dados ?? []) {
      dados.push({ ...linha, data });
    }
    if (diaria.data?.origem === "cache" && diaria.data?.aviso) {
      aviso = diaria.data.aviso;
      cacheEm = diaria.data.cache_em;
    }
    dia.setUTCDate(dia.getUTCDate() + 1);
  }
  return {
    data: { ...resposta.data, dados, ...(aviso ? { origem: "cache", aviso, cache_em: cacheEm } : {}) },
    error: null,
  };
}
