-- Cotacao de fornecedores: lista de fornecedores com senha propria, cotacoes com
-- itens, um link por fornecedor e precos gravados pelo fornecedor na pagina publica.

CREATE TABLE public.cotacao_fornecedores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 nome text NOT NULL CHECK (length(trim(nome)) > 0),
 contato text NOT NULL DEFAULT '',
 telefone text NOT NULL DEFAULT '',
 email text NOT NULL DEFAULT '',
 senha text NOT NULL CHECK (senha ~ '^[0-9]{6}$'),
 ativo boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (store_id, nome)
);

CREATE TABLE public.cotacoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 titulo text NOT NULL CHECK (length(trim(titulo)) > 0),
 observacao text NOT NULL DEFAULT '',
 prazo date,
 status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'encerrada')),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_nome text,
 created_at timestamptz NOT NULL DEFAULT now(),
 encerrada_em timestamptz
);
CREATE INDEX cotacoes_loja ON public.cotacoes (store_id, created_at DESC);

CREATE TABLE public.cotacao_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cotacao_id uuid NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
 ordem integer NOT NULL DEFAULT 0,
 codigo text NOT NULL DEFAULT '',
 ean text NOT NULL DEFAULT '',
 descricao text NOT NULL CHECK (length(trim(descricao)) > 0),
 categoria text NOT NULL DEFAULT '',
 quantidade numeric NOT NULL DEFAULT 1 CHECK (quantidade > 0),
 unidade text NOT NULL DEFAULT 'UN'
);
CREATE INDEX cotacao_itens_cotacao ON public.cotacao_itens (cotacao_id, ordem);

CREATE TABLE public.cotacao_convites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cotacao_id uuid NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
 fornecedor_id uuid NOT NULL REFERENCES public.cotacao_fornecedores(id) ON DELETE RESTRICT,
 token text NOT NULL UNIQUE DEFAULT (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
 tentativas integer NOT NULL DEFAULT 0,
 bloqueado_ate timestamptz,
 primeiro_acesso_em timestamptz,
 respondido_em timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (cotacao_id, fornecedor_id)
);

CREATE TABLE public.cotacao_precos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 convite_id uuid NOT NULL REFERENCES public.cotacao_convites(id) ON DELETE CASCADE,
 item_id uuid NOT NULL REFERENCES public.cotacao_itens(id) ON DELETE CASCADE,
 preco numeric(14,4) NOT NULL CHECK (preco > 0),
 observacao text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (convite_id, item_id)
);

-- Acesso do comprador: quem tem acesso a loja da cotacao.
CREATE OR REPLACE FUNCTION public.cotacao_tem_acesso(_cotacao_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_ativo() AND EXISTS (
    SELECT 1 FROM public.cotacoes c WHERE c.id = _cotacao_id AND public.tem_acesso_loja(c.store_id));
$$;
REVOKE EXECUTE ON FUNCTION public.cotacao_tem_acesso(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cotacao_tem_acesso(uuid) TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cotacao_fornecedores, public.cotacoes, public.cotacao_itens TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.cotacao_convites TO authenticated;
GRANT SELECT ON public.cotacao_precos TO authenticated;
GRANT ALL ON public.cotacao_fornecedores, public.cotacoes, public.cotacao_itens, public.cotacao_convites, public.cotacao_precos TO service_role;

ALTER TABLE public.cotacao_fornecedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacao_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacao_convites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacao_precos ENABLE ROW LEVEL SECURITY;

CREATE POLICY cotacao_fornecedores_loja ON public.cotacao_fornecedores FOR ALL TO authenticated
  USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id))
  WITH CHECK (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY cotacoes_loja ON public.cotacoes FOR ALL TO authenticated
  USING (public.usuario_ativo() AND public.tem_acesso_loja(store_id))
  WITH CHECK (public.usuario_ativo() AND public.tem_acesso_loja(store_id));
CREATE POLICY cotacao_itens_loja ON public.cotacao_itens FOR ALL TO authenticated
  USING (public.cotacao_tem_acesso(cotacao_id)) WITH CHECK (public.cotacao_tem_acesso(cotacao_id));
CREATE POLICY cotacao_convites_leitura ON public.cotacao_convites FOR SELECT TO authenticated
  USING (public.cotacao_tem_acesso(cotacao_id));
-- O fornecedor convidado precisa ser da mesma loja da cotacao.
CREATE POLICY cotacao_convites_incluir ON public.cotacao_convites FOR INSERT TO authenticated
  WITH CHECK (public.cotacao_tem_acesso(cotacao_id) AND EXISTS (
    SELECT 1 FROM public.cotacoes c JOIN public.cotacao_fornecedores f ON f.store_id = c.store_id
     WHERE c.id = cotacao_id AND f.id = fornecedor_id));
CREATE POLICY cotacao_convites_excluir ON public.cotacao_convites FOR DELETE TO authenticated
  USING (public.cotacao_tem_acesso(cotacao_id));
-- Precos: o comprador so le. Quem grava e o fornecedor, pela funcao publica com link + senha.
CREATE POLICY cotacao_precos_leitura ON public.cotacao_precos FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.cotacao_convites v WHERE v.id = convite_id AND public.cotacao_tem_acesso(v.cotacao_id)));

CREATE POLICY demo_production_isolation ON public.cotacao_fornecedores AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.cotacoes AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.cotacao_itens AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.cotacao_convites AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.cotacao_precos AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

-- Cria cotacao + itens + convites de uma vez (tudo ou nada). Roda com as permissoes
-- de quem chama, entao as politicas acima continuam valendo.
CREATE OR REPLACE FUNCTION public.cotacao_criar(
  p_store_id uuid, p_titulo text, p_prazo date, p_observacao text, p_criado_por text, p_itens jsonb, p_fornecedores uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'A cotação precisa de pelo menos um produto.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(array_length(p_fornecedores, 1), 0) = 0 THEN
    RAISE EXCEPTION 'A cotação precisa de pelo menos um fornecedor.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cotacoes (store_id, titulo, prazo, observacao, created_nome)
  VALUES (p_store_id, trim(p_titulo), p_prazo, coalesce(p_observacao, ''), p_criado_por)
  RETURNING id INTO v_id;
  INSERT INTO public.cotacao_itens (cotacao_id, ordem, codigo, ean, descricao, categoria, quantidade, unidade)
  SELECT v_id, i.ord::int, coalesce(i.item->>'codigo', ''), coalesce(i.item->>'ean', ''), trim(i.item->>'descricao'),
         coalesce(i.item->>'categoria', ''), coalesce(nullif(i.item->>'quantidade', '')::numeric, 1),
         coalesce(nullif(trim(i.item->>'unidade'), ''), 'UN')
  FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS i(item, ord);
  INSERT INTO public.cotacao_convites (cotacao_id, fornecedor_id)
  SELECT v_id, f FROM unnest(p_fornecedores) AS f GROUP BY f;
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cotacao_criar(uuid, text, date, text, text, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cotacao_criar(uuid, text, date, text, text, jsonb, uuid[]) TO authenticated;

-- ---------- Pagina publica do fornecedor (link + senha) ----------
-- Confere link e senha. Devolve o convite ou o motivo da recusa. 8 senhas erradas
-- seguidas travam o link por 15 minutos.
CREATE OR REPLACE FUNCTION public.cotacao_fornecedor_conferir(p_token text, p_senha text, OUT convite_id uuid, OUT erro text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record;
BEGIN
  SELECT c.id, c.tentativas, c.bloqueado_ate, f.senha, f.ativo
    INTO v
    FROM public.cotacao_convites c JOIN public.cotacao_fornecedores f ON f.id = c.fornecedor_id
   WHERE c.token = p_token
   FOR UPDATE OF c;
  IF NOT FOUND OR NOT v.ativo THEN erro := 'link_invalido'; RETURN; END IF;
  IF v.bloqueado_ate IS NOT NULL AND v.bloqueado_ate > now() THEN erro := 'bloqueado'; RETURN; END IF;
  IF p_senha IS NULL OR v.senha <> trim(p_senha) THEN
    IF v.tentativas + 1 >= 8 THEN
      UPDATE public.cotacao_convites SET tentativas = 0, bloqueado_ate = now() + interval '15 minutes' WHERE id = v.id;
      erro := 'bloqueado';
    ELSE
      UPDATE public.cotacao_convites SET tentativas = v.tentativas + 1 WHERE id = v.id;
      erro := 'senha_incorreta';
    END IF;
    RETURN;
  END IF;
  UPDATE public.cotacao_convites
     SET tentativas = 0, bloqueado_ate = NULL, primeiro_acesso_em = coalesce(primeiro_acesso_em, now())
   WHERE id = v.id;
  convite_id := v.id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cotacao_fornecedor_conferir(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cotacao_fornecedor_abrir(p_token text, p_senha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_convite uuid; v_erro text; v_saida jsonb;
BEGIN
  SELECT c.convite_id, c.erro INTO v_convite, v_erro FROM public.cotacao_fornecedor_conferir(p_token, p_senha) c;
  IF v_convite IS NULL THEN RETURN jsonb_build_object('erro', v_erro); END IF;
  SELECT jsonb_build_object(
      'loja', s.name, 'titulo', q.titulo, 'observacao', q.observacao, 'prazo', q.prazo,
      'aberta', (q.status = 'aberta' AND (q.prazo IS NULL OR q.prazo >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)),
      'fornecedor', f.nome, 'respondido_em', c.respondido_em,
      'itens', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', i.id, 'ean', i.ean, 'descricao', i.descricao, 'quantidade', i.quantidade, 'unidade', i.unidade,
                 'preco', p.preco, 'observacao', coalesce(p.observacao, '')) ORDER BY i.ordem, i.descricao)
          FROM public.cotacao_itens i
          LEFT JOIN public.cotacao_precos p ON p.item_id = i.id AND p.convite_id = c.id
         WHERE i.cotacao_id = q.id), '[]'::jsonb))
    INTO v_saida
    FROM public.cotacao_convites c
    JOIN public.cotacoes q ON q.id = c.cotacao_id
    JOIN public.stores s ON s.id = q.store_id
    JOIN public.cotacao_fornecedores f ON f.id = c.fornecedor_id
   WHERE c.id = v_convite;
  RETURN v_saida;
END;
$$;

-- p_precos: [{ "item_id": uuid, "preco": numero ou null, "observacao": texto }]
-- preco vazio/zero apaga o preco daquele item (fornecedor nao cota o produto).
CREATE OR REPLACE FUNCTION public.cotacao_fornecedor_salvar(p_token text, p_senha text, p_precos jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_convite uuid; v_erro text; v_cotacao uuid; v_aberta boolean; v_salvos integer;
BEGIN
  SELECT c.convite_id, c.erro INTO v_convite, v_erro FROM public.cotacao_fornecedor_conferir(p_token, p_senha) c;
  IF v_convite IS NULL THEN RETURN jsonb_build_object('erro', v_erro); END IF;
  SELECT q.id, (q.status = 'aberta' AND (q.prazo IS NULL OR q.prazo >= (now() AT TIME ZONE 'America/Sao_Paulo')::date))
    INTO v_cotacao, v_aberta
    FROM public.cotacao_convites c JOIN public.cotacoes q ON q.id = c.cotacao_id WHERE c.id = v_convite;
  IF NOT v_aberta THEN RETURN jsonb_build_object('erro', 'encerrada'); END IF;
  IF jsonb_typeof(p_precos) IS DISTINCT FROM 'array' OR jsonb_array_length(p_precos) > 5000 THEN
    RETURN jsonb_build_object('erro', 'dados_invalidos');
  END IF;

  CREATE TEMP TABLE _cot_entrada ON COMMIT DROP AS
  SELECT DISTINCT ON (i.id) i.id AS item_id,
         CASE WHEN (e->>'preco') ~ '^[0-9]{1,9}(\.[0-9]{1,4})?$' THEN (e->>'preco')::numeric END AS preco,
         left(coalesce(e->>'observacao', ''), 200) AS observacao
    FROM jsonb_array_elements(p_precos) AS e
    JOIN public.cotacao_itens i ON i.id::text = e->>'item_id' AND i.cotacao_id = v_cotacao;

  DELETE FROM public.cotacao_precos p USING _cot_entrada e
   WHERE p.convite_id = v_convite AND p.item_id = e.item_id AND (e.preco IS NULL OR e.preco <= 0);
  INSERT INTO public.cotacao_precos (convite_id, item_id, preco, observacao)
  SELECT v_convite, e.item_id, e.preco, e.observacao FROM _cot_entrada e WHERE e.preco > 0
  ON CONFLICT (convite_id, item_id) DO UPDATE SET preco = EXCLUDED.preco, observacao = EXCLUDED.observacao, updated_at = now();
  DROP TABLE _cot_entrada;

  SELECT count(*) INTO v_salvos FROM public.cotacao_precos WHERE convite_id = v_convite;
  UPDATE public.cotacao_convites SET respondido_em = CASE WHEN v_salvos > 0 THEN now() END WHERE id = v_convite;
  RETURN jsonb_build_object('ok', true, 'salvos', v_salvos);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cotacao_fornecedor_abrir(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cotacao_fornecedor_salvar(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cotacao_fornecedor_abrir(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cotacao_fornecedor_salvar(text, text, jsonb) TO anon, authenticated;