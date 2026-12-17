-- OVERPRICING - forma de aplicar o preco no ERP, por loja. Aditiva; pode rodar de novo.
--   lote   = o Hub envia os precos para a Administracao de Preco em Lote do VR e alguem efetiva (padrao)
--   direto = o Hub altera o preco de venda no VR sozinho, no inicio e no retorno da campanha
ALTER TABLE public.overpricing_config
  ADD COLUMN IF NOT EXISTS modo_aplicacao text NOT NULL DEFAULT 'lote';
DO $chk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'overpricing_config_modo_chk') THEN
    ALTER TABLE public.overpricing_config
      ADD CONSTRAINT overpricing_config_modo_chk CHECK (modo_aplicacao IN ('lote', 'direto'));
  END IF;
END
$chk$;
COMMENT ON COLUMN public.overpricing_config.modo_aplicacao IS 'lote = envia para a fila da Administracao de Preco em Lote do VR (alguem efetiva); direto = o Hub altera o preco de venda no VR pela consulta overpricing_preco_aplicar, sem efetivacao manual';
