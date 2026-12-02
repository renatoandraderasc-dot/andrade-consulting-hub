/** Leitura e gravação do Book com a sessão do usuário. O que cada um enxerga é decidido pelas regras de acesso do banco. */
import { supabase } from "@/integrations/supabase/client";
import { lerFontesBook, lerProdutosBook, type FontesBook } from "@/lib/bookLeitura";

const db = supabase as any;

export type DadosBook = FontesBook;
export const carregarBook = (storeId: string, mes: string) => lerFontesBook(db, storeId, mes);
export const carregarProdutosBook = (storeId: string, mes: string) => lerProdutosBook(db, storeId, mes);

export type StatusBook = "rascunho" | "aprovado" | "enviado";
export const STATUS_BOOK: Record<StatusBook, string> = { rascunho: "Rascunho", aprovado: "Aprovado", enviado: "Enviado" };

export interface Fechamento {
  status: StatusBook;
  insights: Record<string, string>;
  plano_de_acao: string;
  gerado_em: string | null;
  aprovado_em: string | null;
  enviado_em: string | null;
  atualizado_em: string;
}
const CAMPOS = "status, insights, plano_de_acao, gerado_em, aprovado_em, enviado_em, atualizado_em";

/** Fechamento do mês. Para o usuário da loja o banco só devolve o que já foi aprovado ou enviado. */
export async function carregarFechamento(storeId: string, mes: string): Promise<Fechamento | null> {
  const { data, error } = await db.from("book_fechamentos").select(CAMPOS).eq("store_id", storeId).eq("mes", mes).maybeSingle();
  if (error) throw error;
  return data;
}

/** Grava os textos do administrador como rascunho ou já aprovado. Textos vazios não são guardados. */
export async function salvarFechamento(
  storeId: string, mes: string, status: "rascunho" | "aprovado", insights: Record<string, string>, plano: string,
): Promise<Fechamento> {
  const limpos = Object.fromEntries(Object.entries(insights).filter(([, t]) => t.trim()));
  const { data, error } = await db.from("book_fechamentos")
    .upsert({ store_id: storeId, mes, status, insights: limpos, plano_de_acao: plano }, { onConflict: "store_id,mes" })
    .select(CAMPOS).single();
  if (error) throw error;
  return data;
}

/** Registra que o book aprovado foi entregue à loja; o banco grava a data do envio. */
export async function marcarEnviado(storeId: string, mes: string): Promise<Fechamento> {
  const { data, error } = await db.from("book_fechamentos").update({ status: "enviado" })
    .eq("store_id", storeId).eq("mes", mes).eq("status", "aprovado").select(CAMPOS).single();
  if (error) throw error;
  return data;
}

export interface ResultadoGeracao {
  status: "gerado" | "mantido" | "sem_dados" | "erro";
  motivo?: string;
  paginas?: number;
  descartados?: number;
}

/** Pede à IA o rascunho de uma loja. Sem `substituir`, um book que já existe é mantido como está. */
export async function gerarInsights(storeId: string, mes: string, substituir = false): Promise<ResultadoGeracao> {
  const { data, error } = await supabase.functions.invoke("gerar-insights-book", { body: { store_id: storeId, mes, substituir } });
  if (error) {
    let motivo = error.message;
    try { motivo = (await (error as any).context?.json())?.error || motivo; } catch { /* resposta sem corpo */ }
    return { status: "erro", motivo: typeof motivo === "string" ? motivo : "Falha ao gerar" };
  }
  return data as ResultadoGeracao;
}
