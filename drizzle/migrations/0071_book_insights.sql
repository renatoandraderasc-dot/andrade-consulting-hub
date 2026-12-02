CREATE TABLE public.book_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pagina text NOT NULL,
  texto text NOT NULL DEFAULT '',
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT book_insights_unico UNIQUE (store_id, mes, pagina)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.book_insights TO authenticated;
GRANT ALL ON public.book_insights TO service_role;
ALTER TABLE public.book_insights ENABLE ROW LEVEL SECURITY;
CREATE POLICY "book_insights_leitura_loja" ON public.book_insights
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
CREATE POLICY "book_insights_admin_insere" ON public.book_insights
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_insights_admin_altera" ON public.book_insights
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_insights_admin_apaga" ON public.book_insights
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "demo_production_isolation" ON public.book_insights
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

GRANT SELECT ON public.vr_secao_departamento TO authenticated;
CREATE POLICY "Store users view secao map" ON public.vr_secao_departamento
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));