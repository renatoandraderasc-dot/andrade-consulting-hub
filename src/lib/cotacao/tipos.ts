import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// As tabelas da Cotação são lidas por este cliente sem os tipos gerados, para o
// módulo não depender da ordem em que a migration e o código chegam ao projeto.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cotacaoDb = supabase as unknown as SupabaseClient<any, "public", any>;

export interface Fornecedor { id: string; store_id: string; nome: string; contato: string; telefone: string; email: string; senha: string; ativo: boolean; created_at: string; codigo_erp?: string }
export interface Cotacao { id: string; store_id: string; titulo: string; observacao: string; prazo: string | null; status: "aberta" | "encerrada"; created_nome: string | null; created_at: string; encerrada_em: string | null }
export interface ItemCotacao { id: string; cotacao_id: string; ordem: number; codigo: string; ean: string; descricao: string; categoria: string; quantidade: number; unidade: string }
export interface Convite { id: string; cotacao_id: string; fornecedor_id: string; token: string; primeiro_acesso_em: string | null; respondido_em: string | null; bloqueado_ate: string | null; fornecedor?: Fornecedor }
export interface Preco { convite_id: string; item_id: string; preco: number; observacao: string; updated_at: string }
export interface ItemNovo { codigo: string; ean: string; descricao: string; categoria: string; quantidade: number; unidade: string }
export interface PedidoItem { id: string; pedido_id: string; item_id: string; quantidade: number; preco: number; sugestao: number | null; parametros: Record<string, unknown> }
export interface Pedido { id: string; cotacao_id: string; convite_id: string; dias_cobertura: number | null; total: number; aprovado_nome: string | null; aprovado_em: string; erp_pedido: string | null; erp_enviado_em: string | null; erp_erro: string | null; itens: PedidoItem[] }
