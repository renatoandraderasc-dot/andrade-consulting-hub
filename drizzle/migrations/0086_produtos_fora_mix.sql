CREATE TABLE public.produtos_fora_mix (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 produto_chave text NOT NULL,
 codigo text NOT NULL DEFAULT '',
 ean text NOT NULL DEFAULT '',
 descricao text NOT NULL,
 categoria text NOT NULL DEFAULT '',
 user_id uuid NOT NULL,
 user_nome text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (store_id, produto_chave)
);
GRANT SELECT, INSERT, DELETE ON public.produtos_fora_mix TO authenticated;
GRANT ALL ON public.produtos_fora_mix TO service_role;
ALTER TABLE public.produtos_fora_mix ENABLE ROW LEVEL SECURITY;
CREATE POLICY fora_mix_leitura ON public.produtos_fora_mix FOR SELECT TO authenticated USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY fora_mix_marcar ON public.produtos_fora_mix FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY fora_mix_devolver ON public.produtos_fora_mix FOR DELETE TO authenticated USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY demo_production_isolation ON public.produtos_fora_mix AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());