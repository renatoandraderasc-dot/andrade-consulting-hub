import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { HEADER_COLUMNS } from './recebimentoRules';
export type Receipt = Omit<Database['public']['Tables']['recebimentos']['Row'], 'xml_resumo' | 'codfornec' | 'idnfeestabelec' | 'entrada_iniciada_em' | 'liberado_por' | 'pedido_origem'>;
export type Criterio = Database['public']['Tables']['recebimento_criterios']['Row'];
export type ReceiptItem = Database['public']['Tables']['recebimento_itens']['Row'];
export type Count = Database['public']['Tables']['lista_cega_itens']['Row'];
export const brl = (v: unknown) => Number(v || 0).toLocaleString('pt-BR', {style:'currency',currency:'BRL'});
export const qtd = (v: unknown) => Number(v || 0).toLocaleString('pt-BR', {maximumFractionDigits:3});
export const dataBR = (v?: string | null) => v ? v.slice(0,10).split('-').reverse().join('/') : '—';
export const cnpjBR = (v?: string | null) => (v || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
export async function invokeReceipt(store_id: string, acao: string, body: Record<string, unknown> = {}, entrada = false) {
  const res = await supabase.functions.invoke(entrada ? 'websac-entrada' : 'recebimento', {body: {store_id, ...(entrada ? {} : {acao}), ...body}});
  if (res.error) {
    const ctx = res.error.context;
    if (ctx instanceof Response) { const payload = await ctx.json().catch(() => null); if (payload) return payload; }
    throw new Error(res.error.message);
  }
  return res.data;
}
export const chaveDoXml = (xml: string) => xml.match(/<infNFe[^>]*\bId="NFe(\d{44})"/)?.[1] ?? (xml.match(/<chNFe>\s*(\d{44})\s*<\/chNFe>/)?.[1] ?? '');
export async function readHeaders(store: string, id?: string) {
  let query = supabase.from('recebimentos').select(HEADER_COLUMNS).eq('store_id',store);
  if(id) query = query.eq('id',id);
  const {data,error} = await query.order('iniciado_em',{ascending:false});
  if(error) throw error;
  return (data || []) as unknown as Receipt[];
}

export async function criarPedidoERevalidar(store_id: string, recebimento_id: string, chave: string, onCreated: (pedido: { numpedido: number; itens: unknown; total: unknown }) => void) {
  const pedido = await invokeReceipt(store_id, 'criar_pedido', { recebimento_id });
  if (pedido?.erro) throw new Error(pedido.erro);
  if (!pedido?.ok || !pedido.numpedido) throw new Error('O WebSac não confirmou a criação do pedido.');
  onCreated(pedido);
  const validacao = await invokeReceipt(store_id, 'validar', { recebimento_id, chave });
  if (validacao?.erro) throw new Error(validacao.erro);
  return validacao;
}
