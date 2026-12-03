ALTER TABLE public.book_kpis_mensais
  ADD COLUMN IF NOT EXISTS itens_ativos integer,
  ADD COLUMN IF NOT EXISTS itens_sem_estoque integer;

CREATE TABLE public.book_carga_historica (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'ok', 'erro')),
  mensagem text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, mes)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.book_carga_historica TO authenticated;
GRANT ALL ON public.book_carga_historica TO service_role;

ALTER TABLE public.book_carga_historica ENABLE ROW LEVEL SECURITY;

CREATE POLICY book_carga_admin_le ON public.book_carga_historica
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY book_carga_admin_insere ON public.book_carga_historica
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY book_carga_admin_altera ON public.book_carga_historica
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY book_carga_admin_apaga ON public.book_carga_historica
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY demo_production_isolation ON public.book_carga_historica
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());