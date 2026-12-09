CREATE TABLE public.produtos_descricao_encarte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  descricao text NOT NULL,
  user_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, codigo)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.produtos_descricao_encarte TO authenticated;
GRANT ALL ON public.produtos_descricao_encarte TO service_role;

ALTER TABLE public.produtos_descricao_encarte ENABLE ROW LEVEL SECURITY;

CREATE POLICY "demo_production_isolation" ON public.produtos_descricao_encarte
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

CREATE POLICY "descricao_encarte_leitura" ON public.produtos_descricao_encarte
  FOR SELECT TO authenticated
  USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));

CREATE POLICY "descricao_encarte_incluir" ON public.produtos_descricao_encarte
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.usuario_ativo() AND public.tem_acesso_loja(store_id));

CREATE POLICY "descricao_encarte_alterar" ON public.produtos_descricao_encarte
  FOR UPDATE TO authenticated
  USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id))
  WITH CHECK (user_id = auth.uid() AND public.usuario_ativo() AND public.tem_acesso_loja(store_id));

CREATE POLICY "descricao_encarte_remover" ON public.produtos_descricao_encarte
  FOR DELETE TO authenticated
  USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));