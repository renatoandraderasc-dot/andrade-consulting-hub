ALTER TABLE public.encarte_gerado ADD COLUMN IF NOT EXISTS promocao_programada_em timestamptz;
ALTER TABLE public.encarte_gerado ADD COLUMN IF NOT EXISTS promocao_programada_por uuid;
ALTER TABLE public.encarte_gerado ADD COLUMN IF NOT EXISTS promocao_itens integer;
COMMENT ON COLUMN public.encarte_gerado.promocao_programada_em IS 'Quando os precos de oferta deste encarte foram enviados ao sistema da loja (VR)';