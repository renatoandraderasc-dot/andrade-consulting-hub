// Leitura da Conferência de cadastro: o inventário principal vem direto da linha mais recente do
// Hub, sem refazer a busca por data, código da loja ou origem. Os apoios e as notas continuam
// usando as mesmas rotinas do Inventário de 31/12; nenhum cálculo é duplicado aqui.
import { supabase } from "@/integrations/supabase/client";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { lerApoio, type ApoioFiscal } from "@/lib/pricingTributario";
import { lerNotas, type NotasPorProduto } from "@/lib/inventarioAbertura";
import type { LeituraSalva } from "@/lib/inventarioFechamentoDados";

export interface RegistroInventarioHub {
  id?: number | string | null;
  params?: unknown;
  dados?: unknown;
  linhas?: number | null;
  atualizado_em?: string | null;
  origem?: string | null;
}

/** A referência do banco usa a mesma regra: linhas > 0, dados em lista e leitura mais recente. */
export function escolherLeituraInventario(registros: RegistroInventarioHub[]): RegistroInventarioHub | null {
  return [...registros]
    .filter((r) => Number(r.linhas) > 0 && Array.isArray(r.dados))
    .sort((a, b) => String(b.atualizado_em ?? "").localeCompare(String(a.atualizado_em ?? "")) || Number(b.id ?? 0) - Number(a.id ?? 0))[0] ?? null;
}

/** Abrir a aba sempre relê o Hub; o estado da lista de revisão não faz parte desta consulta. */
export const opcoesLeituraConferencia = {
  staleTime: 0,
  refetchOnMount: "always" as const,
  refetchOnWindowFocus: "always" as const,
};

export interface LeituraInventarioConferencia extends LeituraSalva { dia: string }

/**
 * Lê a última posição salva, qualquer que seja params.data ou origem. Não chama lerInventarioSalvo
 * para o relatório principal: essa rotina procura uma combinação exata de loja/data e pode
 * descartar uma leitura válida de outro formato de params. Apoios e notas são opcionais, como na
 * tela de inventário; uma falha do relatório principal continua sendo erro visível na tela.
 */
export async function lerInventarioMaisRecente(storeId: string): Promise<LeituraInventarioConferencia | null> {
  const { data, error } = await supabase.from("relatorio_cache")
    .select("id, params, dados, linhas, atualizado_em")
    .eq("store_id", storeId)
    .eq("relatorio", "inventario_abertura")
    .gt("linhas", 0)
    .order("atualizado_em", { ascending: false })
    .order("id", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const registros = (data ?? []) as unknown as RegistroInventarioHub[];
  const registro = escolherLeituraInventario(registros);
  if (!registro) {
    if (registros.length) throw new Error("A leitura mais recente do inventário não tem uma lista de produtos válida.");
    return null;
  }

  const params = registro.params && typeof registro.params === "object" && !Array.isArray(registro.params)
    ? registro.params as Record<string, unknown> : {};
  const dia = String(params.data ?? params.fim ?? "");
  const apoio: Partial<ApoioFiscal> = {};
  const modo = { apenasSalvos: true };
  const pc = await chamarRelatorio(storeId, "pricing_tributario_piscofins", {}, modo);
  if (!avisoRelatorio(pc) && pc.dados.length) apoio.pisCofins = lerApoio(pc.dados);
  const n = await chamarRelatorio(storeId, "pricing_tributario_ncm", {}, modo);
  if (!avisoRelatorio(n) && n.dados.length) apoio.ncm = lerApoio(n.dados);

  let notas: NotasPorProduto | null = null;
  if (dia) {
    const { data: c } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle();
    const parametros = { loja: (c as { codigo_loja?: string | null } | null)?.codigo_loja || 0, data: dia };
    const nt = await chamarRelatorio(storeId, "inventario_notas", parametros, modo);
    notas = avisoRelatorio(nt) ? null : lerNotas(nt.dados, apoio.pisCofins);
  }
  return { bruto: registro.dados as unknown[], apoio, notas, lidoEm: registro.atualizado_em ?? null, dia };
}
