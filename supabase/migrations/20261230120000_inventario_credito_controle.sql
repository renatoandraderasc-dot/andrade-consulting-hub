-- INVENTARIO DE 31/12 - controle mensal do aproveitamento do credito de CBS (12 parcelas), por loja.
-- Aditiva; pode rodar de novo. A tela funciona sem ela (guarda no navegador e avisa).
-- controle (jsonb): { mesApropriacao, creditoApropriado, dataInventario, meses: { "AAAA-MM": { utilizado, obs } } }
CREATE TABLE IF NOT EXISTS public.inventario_credito_controle (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  controle jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
COMMENT ON TABLE public.inventario_credito_controle IS 'Inventario de 31/12: credito de CBS escriturado no F150 e o uso de cada uma das 12 parcelas mensais, por loja';

GRANT SELECT, INSERT, UPDATE ON public.inventario_credito_controle TO authenticated;
GRANT ALL ON public.inventario_credito_controle TO service_role;
ALTER TABLE public.inventario_credito_controle ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inventario_credito_controle_select ON public.inventario_credito_controle;
CREATE POLICY inventario_credito_controle_select ON public.inventario_credito_controle FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS inventario_credito_controle_insert ON public.inventario_credito_controle;
CREATE POLICY inventario_credito_controle_insert ON public.inventario_credito_controle FOR INSERT TO authenticated WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS inventario_credito_controle_update ON public.inventario_credito_controle;
CREATE POLICY inventario_credito_controle_update ON public.inventario_credito_controle FOR UPDATE TO authenticated USING (public.tem_acesso_loja(store_id)) WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS demo_production_isolation ON public.inventario_credito_controle;
CREATE POLICY demo_production_isolation ON public.inventario_credito_controle AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
