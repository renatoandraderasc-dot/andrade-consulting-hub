import { supabase } from "@/integrations/supabase/client";
import { chamarRelatorio } from "@/lib/vrReport";
import { mercadologicoNivel1 } from "@/lib/mercadologico";
import { CONSULTA_TRANSFERENCIAS, lerSaidas, type SaidaTransferencia } from "../../supabase/functions/_shared/transferencias";
export * from "../../supabase/functions/_shared/transferencias";

export const NOTA_SEM_TRANSFERENCIAS = "Transferências entre lojas ainda não descontadas: o sistema desta loja não tem a consulta de saídas.";
export const NOTA_COM_TRANSFERENCIAS = "Compras já descontadas das transferências de saída entre lojas.";
export const notaTransferencias = (disponivel: boolean) => disponivel ? NOTA_COM_TRANSFERENCIAS : NOTA_SEM_TRANSFERENCIAS;

// Lojas cuja ponte não tem a consulta: não repete a chamada a cada tela.
const SEM_CONSULTA_TTL_MS = 30 * 60 * 1000;
const semConsulta = new Map<string, number>();
export function limparMemoriaTransferencias() { semConsulta.clear(); }

export interface LeituraTransferencias { disponivel: boolean; saidas: SaidaTransferencia[] }

/**
 * Saídas por transferência do período. Loja que nunca devolveu essa consulta fica
 * "indisponível" (compras sem desconto, com aviso na tela). Loja que já devolveu e
 * agora falha lança erro: mostrar compras sem o desconto seria um total errado.
 */
export async function lerTransferencias(
  storeId: string, inicio: string, fim: string, opts: { forcar?: boolean } = {},
): Promise<LeituraTransferencias> {
  const vazio = { disponivel: false, saidas: [] as SaidaTransferencia[] };
  if (!storeId) return vazio;
  const marcado = semConsulta.get(storeId);
  if (marcado && Date.now() - marcado < SEM_CONSULTA_TTL_MS) return vazio;
  const r = await chamarRelatorio(storeId, CONSULTA_TRANSFERENCIAS, { inicio, fim }, opts)
    .catch(() => ({ dados: [] as unknown[], indisponivel: false, offline: true, erro: null as string | null }));
  if (!r.indisponivel && !r.offline && !r.erro) return { disponivel: true, saidas: lerSaidas(r.dados, mercadologicoNivel1) };
  if (!r.indisponivel) {
    // As pontes respondem de formas diferentes a uma consulta inexistente; o Hub diz se ela já funcionou.
    const { count, error } = await supabase.from("relatorio_cache").select("id", { count: "exact", head: true })
      .eq("store_id", storeId).eq("relatorio", CONSULTA_TRANSFERENCIAS);
    if (error || (count ?? 0) > 0) throw new Error("Não foi possível ler as transferências entre lojas. Tente novamente.");
  }
  semConsulta.set(storeId, Date.now());
  return vazio;
}
