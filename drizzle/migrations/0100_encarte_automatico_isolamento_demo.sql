-- As tabelas novas do encarte seguem a mesma barreira das demais tabelas de producao:
-- a conta de demonstracao nao le nem grava nelas.
CREATE POLICY demo_production_isolation ON public.encarte_promo_evento
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.encarte_categoria_obrigatoria
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.encarte_regra_produto
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.encarte_agenda_loja
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

CREATE INDEX IF NOT EXISTS idx_encarte_regra_produto_loja ON public.encarte_regra_produto (store_id);
CREATE INDEX IF NOT EXISTS idx_encarte_categoria_obrigatoria_loja ON public.encarte_categoria_obrigatoria (store_id);