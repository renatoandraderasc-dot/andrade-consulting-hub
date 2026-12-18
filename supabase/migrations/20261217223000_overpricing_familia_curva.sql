-- OVERPRICING - familia e subcurva ABCD por produto, e percentual de reajuste por subcurva. Aditiva; pode rodar de novo.
ALTER TABLE public.overpricing_itens
  ADD COLUMN IF NOT EXISTS id_familia text,
  ADD COLUMN IF NOT EXISTS familia text,
  ADD COLUMN IF NOT EXISTS curva text;
COMMENT ON COLUMN public.overpricing_itens.id_familia IS 'Familia do produto no ERP (produto.id_familiaproduto). Produtos da mesma familia e mesmo preco atual tem o mesmo preco programado';
COMMENT ON COLUMN public.overpricing_itens.curva IS 'Subcurva ABCD do produto na loja quando a campanha foi montada: A1 a D4, ou SV (sem venda no periodo)';
CREATE INDEX IF NOT EXISTS idx_overpricing_itens_familia ON public.overpricing_itens (campanha_id, id_familia);

ALTER TABLE public.overpricing_config
  ADD COLUMN IF NOT EXISTS reajuste_curva jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.overpricing_config.reajuste_curva IS 'Percentual de reajuste padrao da loja por subcurva: {"A1": 0, ..., "D4": 10, "SV": 10}';

-- Novo tipo de reajuste: percentual por subcurva.
ALTER TABLE public.overpricing_campanhas DROP CONSTRAINT IF EXISTS overpricing_campanhas_tipo_chk;
ALTER TABLE public.overpricing_campanhas ADD CONSTRAINT overpricing_campanhas_tipo_chk
  CHECK (tipo_reajuste IN ('percentual','valor_fixo','manual','margem','sugestao','curva'));
