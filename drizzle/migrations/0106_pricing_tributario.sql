-- PRICING TRIBUTARIO - configuracao por loja (regime tributario e aliquotas usadas na simulacao).
-- Aditiva; pode rodar de novo. A tela funciona sem ela (usa o padrao e guarda no navegador).
CREATE TABLE IF NOT EXISTS public.pricing_tributario_config (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
COMMENT ON TABLE public.pricing_tributario_config IS 'Pricing Tributario: regime da loja (Simples, Presumido, Real), aliquotas e premissas da simulacao da reforma';

GRANT SELECT, INSERT, UPDATE ON public.pricing_tributario_config TO authenticated;
GRANT ALL ON public.pricing_tributario_config TO service_role;
ALTER TABLE public.pricing_tributario_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pricing_tributario_config_select ON public.pricing_tributario_config;
CREATE POLICY pricing_tributario_config_select ON public.pricing_tributario_config FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS pricing_tributario_config_insert ON public.pricing_tributario_config;
CREATE POLICY pricing_tributario_config_insert ON public.pricing_tributario_config FOR INSERT TO authenticated WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS pricing_tributario_config_update ON public.pricing_tributario_config;
CREATE POLICY pricing_tributario_config_update ON public.pricing_tributario_config FOR UPDATE TO authenticated USING (public.tem_acesso_loja(store_id)) WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS demo_production_isolation ON public.pricing_tributario_config;
CREATE POLICY demo_production_isolation ON public.pricing_tributario_config AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
