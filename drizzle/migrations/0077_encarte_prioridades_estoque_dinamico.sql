ALTER TABLE public.encarte_config_loja
  ADD COLUMN IF NOT EXISTS prioridade_promocao_dias integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS estoque_dinamico_alto_dias integer NOT NULL DEFAULT 30;