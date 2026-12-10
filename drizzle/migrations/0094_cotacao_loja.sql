CREATE TABLE public.cotacao_loja_parametros (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  cobertura_dias integer NOT NULL DEFAULT 15 CHECK (cobertura_dias BETWEEN 0 AND 365),
  lead_time_dias integer NOT NULL DEFAULT 3 CHECK (lead_time_dias BETWEEN 0 AND 180),
  seguranca_dias integer NOT NULL DEFAULT 2 CHECK (seguranca_dias BETWEEN 0 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cotacao_loja_parametros TO authenticated;
GRANT ALL ON public.cotacao_loja_parametros TO service_role;
ALTER TABLE public.cotacao_loja_parametros ENABLE ROW LEVEL SECURITY;
CREATE POLICY cotacao_loja_parametros_loja ON public.cotacao_loja_parametros FOR ALL TO authenticated
  USING ((select public.usuario_ativo()) AND public.tem_acesso_loja(store_id))
  WITH CHECK ((select public.usuario_ativo()) AND public.tem_acesso_loja(store_id));
CREATE POLICY demo_production_isolation ON public.cotacao_loja_parametros AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (select public.is_demo_account())) WITH CHECK (NOT (select public.is_demo_account()));

CREATE TABLE public.cotacao_loja_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  ean text NOT NULL DEFAULT '',
  descricao text NOT NULL DEFAULT '',
  categoria text NOT NULL DEFAULT '',
  quantidade numeric NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  sugestao numeric,
  created_by uuid,
  created_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, codigo)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cotacao_loja_itens TO authenticated;
GRANT ALL ON public.cotacao_loja_itens TO service_role;
ALTER TABLE public.cotacao_loja_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY cotacao_loja_itens_loja ON public.cotacao_loja_itens FOR ALL TO authenticated
  USING ((select public.usuario_ativo()) AND public.tem_acesso_loja(store_id))
  WITH CHECK ((select public.usuario_ativo()) AND public.tem_acesso_loja(store_id));
CREATE POLICY demo_production_isolation ON public.cotacao_loja_itens AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (select public.is_demo_account())) WITH CHECK (NOT (select public.is_demo_account()));