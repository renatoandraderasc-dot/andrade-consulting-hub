ALTER TABLE public.historico_aplicacao_preco
  ADD COLUMN IF NOT EXISTS preco_pesquisa numeric,
  ADD COLUMN IF NOT EXISTS pesquisa_origem text,
  ADD COLUMN IF NOT EXISTS preco_sugerido numeric,
  ADD COLUMN IF NOT EXISTS modo text NOT NULL DEFAULT 'erp',
  ADD COLUMN IF NOT EXISTS vigencia date;

ALTER TABLE public.historico_aplicacao_preco
  ADD CONSTRAINT historico_aplicacao_preco_modo_chk CHECK (modo IN ('erp', 'proximo_dia'));

CREATE INDEX IF NOT EXISTS historico_aplicacao_preco_store_data_idx
  ON public.historico_aplicacao_preco (store_id, applied_at DESC);