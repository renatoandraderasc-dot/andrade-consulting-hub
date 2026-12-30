// Leitura na loja e gravação da posição de estoque guardada (tabela inventario_posicao).
import { supabase } from "@/integrations/supabase/client";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import type { LojaSimples } from "@/lib/lojasPermitidas";
import { compactarPosicao, expandirPosicao, lerResumoPosicao, montarPosicao, resumirPosicao, type ItemPosicao, type ResumoPosicao } from "@/lib/inventarioPosicao";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabela = () => (supabase as any).from("inventario_posicao");

export interface LojaPosicao extends LojaSimples { codigoLoja: string | null }

/**
 * Lojas que têm sistema próprio para ler: ficam fora as lojas-grupo (somam as lojas membro, o que
 * duplicaria o estoque) e as que estão com a conexão desativada.
 */
export async function lojasParaPosicao(lojas: LojaSimples[]): Promise<LojaPosicao[]> {
  const grupos = new Set<string>();
  const config = new Map<string, { codigo_loja: string | null; enabled: boolean | null }>();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any).from("store_group_members").select("group_store_id");
    for (const l of (Array.isArray(data) ? data : []) as { group_store_id: string }[]) grupos.add(l.group_store_id);
  } catch { /* sem grupos */ }
  try {
    const { data } = await supabase.from("store_vr_config").select("store_id, codigo_loja, enabled");
    for (const l of (Array.isArray(data) ? data : []) as { store_id: string; codigo_loja: string | null; enabled: boolean | null }[]) config.set(l.store_id, l);
  } catch { /* sem configuração */ }
  return lojas
    .filter((l) => !grupos.has(l.id) && (config.size === 0 || (config.has(l.id) && config.get(l.id)!.enabled !== false)))
    .map((l) => ({ ...l, codigoLoja: config.get(l.id)?.codigo_loja ?? null }));
}

export interface PosicaoGuardada { lidoEm: string; resumo: ResumoPosicao }

/** O que já está guardado para a data, por loja (sem os itens). `semTabela` = a tabela não foi publicada. */
export async function posicoesGuardadas(data: string): Promise<{ porLoja: Map<string, PosicaoGuardada>; semTabela: boolean }> {
  const porLoja = new Map<string, PosicaoGuardada>();
  try {
    const { data: linhas, error } = await tabela().select("store_id, lido_em, resumo").eq("data", data);
    if (error) return { porLoja, semTabela: true };
    for (const l of (Array.isArray(linhas) ? linhas : []) as { store_id: string; lido_em: string; resumo: unknown }[]) porLoja.set(l.store_id, { lidoEm: l.lido_em, resumo: lerResumoPosicao(l.resumo) });
    return { porLoja, semTabela: false };
  } catch { return { porLoja, semTabela: true }; }
}

/** Lê o estoque de agora no sistema da loja. */
export async function lerPosicaoDaLoja(loja: LojaPosicao): Promise<{ itens: ItemPosicao[]; lidoEm: string } | { erro: string }> {
  const r = await chamarRelatorio(loja.id, "estoque_atual", {}, { forcar: true }).catch((e) => ({ dados: [] as unknown[], indisponivel: false, offline: false, erro: e instanceof Error ? e.message : String(e), atualizadoEm: null, doCache: false }));
  const aviso = avisoRelatorio(r);
  if (aviso) return { erro: r.offline ? "a loja não respondeu" : aviso };
  // Leitura que veio do que estava salvo não serve: a posição tem que ser a de agora.
  if (r.doCache) return { erro: "a loja não respondeu agora (só havia a leitura antiga salva)" };
  const itens = montarPosicao(r.dados, loja.codigoLoja);
  if (!itens.length) return { erro: "a loja não devolveu nenhum produto com estoque" };
  return { itens, lidoEm: new Date().toISOString() };
}

/** Guarda a posição. Sem `substituir`, uma posição já guardada da mesma data não é trocada. */
export async function guardarPosicao(storeId: string, data: string, itens: ItemPosicao[], lidoEm: string, userId: string | null | undefined, substituir: boolean): Promise<{ ok: true } | { ok: false; erro: string }> {
  const linha = { store_id: storeId, data, itens: compactarPosicao(itens), resumo: resumirPosicao(itens), lido_em: lidoEm, salvo_por: userId ?? null };
  try {
    const { error } = substituir ? await tabela().upsert(linha, { onConflict: "store_id,data" }) : await tabela().insert(linha);
    return error ? { ok: false, erro: error.message ?? String(error) } : { ok: true };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}

/** Itens de uma posição já guardada (para o Excel). */
export async function carregarPosicaoGuardada(storeId: string, data: string): Promise<ItemPosicao[]> {
  try {
    const { data: linha } = await tabela().select("itens").eq("store_id", storeId).eq("data", data).maybeSingle();
    return expandirPosicao(linha?.itens);
  } catch { return []; }
}
