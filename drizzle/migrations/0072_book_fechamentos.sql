CREATE TABLE public.book_fechamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mes text NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'aprovado', 'enviado')),
  insights jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(insights) = 'object'),
  plano_de_acao text NOT NULL DEFAULT '',
  gerado_em timestamptz,
  aprovado_por uuid,
  aprovado_em timestamptz,
  enviado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT book_fechamentos_unico UNIQUE (store_id, mes)
);
CREATE INDEX book_fechamentos_mes_idx ON public.book_fechamentos (mes);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.book_fechamentos TO authenticated;
GRANT ALL ON public.book_fechamentos TO service_role;
ALTER TABLE public.book_fechamentos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "book_fechamentos_admin_le" ON public.book_fechamentos
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_fechamentos_loja_le_publicado" ON public.book_fechamentos
  FOR SELECT TO authenticated
  USING (status IN ('aprovado', 'enviado') AND public.tem_acesso_loja(store_id));
CREATE POLICY "book_fechamentos_admin_insere" ON public.book_fechamentos
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_fechamentos_admin_altera" ON public.book_fechamentos
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_fechamentos_admin_apaga" ON public.book_fechamentos
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "demo_production_isolation" ON public.book_fechamentos
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

-- Carimba quem aprovou e quando; voltar a rascunho limpa a aprovação.
CREATE OR REPLACE FUNCTION public.book_fechamento_carimbo()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE anterior text := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status ELSE NULL END;
BEGIN
  NEW.atualizado_em := now();
  IF NEW.status = 'rascunho' THEN
    NEW.aprovado_por := NULL; NEW.aprovado_em := NULL; NEW.enviado_em := NULL;
  ELSIF NEW.status = 'aprovado' AND anterior IS DISTINCT FROM 'aprovado' THEN
    IF anterior IS DISTINCT FROM 'enviado' THEN
      NEW.aprovado_por := COALESCE(auth.uid(), NEW.aprovado_por);
      NEW.aprovado_em := now();
    END IF;
    NEW.enviado_em := NULL;
  ELSIF NEW.status = 'enviado' AND anterior IS DISTINCT FROM 'enviado' THEN
    NEW.enviado_em := COALESCE(NEW.enviado_em, now());
    NEW.aprovado_em := COALESCE(NEW.aprovado_em, now());
    NEW.aprovado_por := COALESCE(NEW.aprovado_por, auth.uid());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER book_fechamentos_carimbo BEFORE INSERT OR UPDATE ON public.book_fechamentos
  FOR EACH ROW EXECUTE FUNCTION public.book_fechamento_carimbo();

COMMENT ON TABLE public.book_insights IS 'DEPRECATED: replaced by book_fechamentos (insights jsonb + plano_de_acao)';