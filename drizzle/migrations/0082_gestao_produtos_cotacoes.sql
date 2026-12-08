CREATE TABLE public.produtos_gestao_cotacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 mes date NOT NULL CHECK (extract(day FROM mes) = 1),
 data_envio date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
 produto_chave text NOT NULL CHECK (length(trim(produto_chave)) > 0),
 codigo text NOT NULL DEFAULT '',
 ean text NOT NULL DEFAULT '',
 descricao text NOT NULL,
 categoria text NOT NULL DEFAULT '',
 tipo text NOT NULL CHECK (tipo IN ('sem_giro', 'em_queda')),
 estoque numeric,
 media_vol numeric,
 user_id uuid NOT NULL DEFAULT auth.uid(),
 user_nome text,
 vr_senha integer,
 vr_data date,
 vr_enviado_em timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (store_id, mes, produto_chave)
);
CREATE INDEX produtos_gestao_cotacoes_loja_data ON public.produtos_gestao_cotacoes (store_id, data_envio);
GRANT SELECT, INSERT, DELETE ON public.produtos_gestao_cotacoes TO authenticated;
GRANT ALL ON public.produtos_gestao_cotacoes TO service_role;
ALTER TABLE public.produtos_gestao_cotacoes ENABLE ROW LEVEL SECURITY;
COMMENT ON COLUMN public.produtos_gestao_cotacoes.vr_senha IS 'Senha usada na fila do coletor da Pre-Cotacao do VR Master; preenchida somente pela funcao enviar-cotacao-vr.';
CREATE POLICY cotacoes_leitura ON public.produtos_gestao_cotacoes FOR SELECT TO authenticated USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY cotacoes_enviar ON public.produtos_gestao_cotacoes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY cotacoes_desfazer ON public.produtos_gestao_cotacoes FOR DELETE TO authenticated USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY demo_production_isolation ON public.produtos_gestao_cotacoes AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());