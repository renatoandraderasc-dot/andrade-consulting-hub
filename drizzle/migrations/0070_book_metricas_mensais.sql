CREATE TABLE public.book_kpis_mensais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  departamento text NOT NULL DEFAULT '',
  cupons integer,
  mix_itens integer,
  volume numeric,
  ruptura_pct numeric,
  compras numeric,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT book_kpis_mensais_unico UNIQUE (store_id, mes, departamento)
);
COMMENT ON COLUMN public.book_kpis_mensais.departamento IS 'Vazio = loja toda';
GRANT SELECT ON public.book_kpis_mensais TO authenticated;
GRANT ALL ON public.book_kpis_mensais TO service_role;
ALTER TABLE public.book_kpis_mensais ENABLE ROW LEVEL SECURITY;
CREATE POLICY "book_kpis_leitura_loja" ON public.book_kpis_mensais
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
CREATE POLICY "demo_production_isolation" ON public.book_kpis_mensais
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

CREATE TABLE public.book_produtos_mensais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  codigo text NOT NULL,
  ean text,
  descricao text,
  departamento text,
  quantidade numeric,
  valor numeric,
  estoque_fim_mes numeric,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT book_produtos_mensais_unico UNIQUE (store_id, mes, codigo)
);
GRANT SELECT ON public.book_produtos_mensais TO authenticated;
GRANT ALL ON public.book_produtos_mensais TO service_role;
ALTER TABLE public.book_produtos_mensais ENABLE ROW LEVEL SECURITY;
CREATE POLICY "book_produtos_leitura_loja" ON public.book_produtos_mensais
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
CREATE POLICY "demo_production_isolation" ON public.book_produtos_mensais
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

CREATE TABLE public.book_sync_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  relatorio text NOT NULL,
  status text NOT NULL,
  linhas integer NOT NULL DEFAULT 0,
  erro text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT book_sync_status_unico UNIQUE (store_id, mes, relatorio)
);
GRANT SELECT ON public.book_sync_status TO authenticated;
GRANT ALL ON public.book_sync_status TO service_role;
ALTER TABLE public.book_sync_status ENABLE ROW LEVEL SECURITY;
CREATE POLICY "book_sync_leitura_loja" ON public.book_sync_status
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
CREATE POLICY "demo_production_isolation" ON public.book_sync_status
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());