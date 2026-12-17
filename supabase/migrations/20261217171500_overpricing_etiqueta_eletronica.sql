-- OVERPRICING - marcacao por loja de etiqueta eletronica de gondola. Aditiva; pode rodar de novo.
ALTER TABLE public.overpricing_config
  ADD COLUMN IF NOT EXISTS etiqueta_eletronica boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.overpricing_config.etiqueta_eletronica IS 'true = a loja inteira tem etiqueta eletronica de gondola (o preco na prateleira acompanha o VR); false = etiqueta de papel, que precisa ser trocada no inicio e no retorno';
