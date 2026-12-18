-- Overpricing: forma de aplicar o preco no VR por loja.
--   lote    (padrao): produtos vao para a fila da Administracao de Preco em Lote e alguem efetiva.
--   vespera: o Hub grava o preco do dia seguinte na noite anterior e o proprio VR troca o preco de
--            venda na virada do dia (rotina de encerramento), sem ninguem efetivar lote.
ALTER TABLE public.overpricing_config
  ADD COLUMN IF NOT EXISTS modo_aplicacao text NOT NULL DEFAULT 'lote',
  ADD COLUMN IF NOT EXISTS hora_vespera integer NOT NULL DEFAULT 20;

ALTER TABLE public.overpricing_config DROP CONSTRAINT IF EXISTS overpricing_config_modo_aplicacao_check;
ALTER TABLE public.overpricing_config ADD CONSTRAINT overpricing_config_modo_aplicacao_check CHECK (modo_aplicacao IN ('lote', 'vespera'));
ALTER TABLE public.overpricing_config DROP CONSTRAINT IF EXISTS overpricing_config_hora_vespera_check;
ALTER TABLE public.overpricing_config ADD CONSTRAINT overpricing_config_hora_vespera_check CHECK (hora_vespera BETWEEN 12 AND 23);

COMMENT ON COLUMN public.overpricing_config.modo_aplicacao IS 'lote = fila da Administracao de Preco em Lote (alguem efetiva); vespera = preco do dia seguinte, aplicado pelo VR na virada';
COMMENT ON COLUMN public.overpricing_config.hora_vespera IS 'Hora (Brasilia) em que o modo vespera grava o preco do dia seguinte no VR';
