-- CONFERENCIA DE CADASTRO (Inventario de 31/12): NCM usado por outros cadastros do Hub para o mesmo
-- codigo de barras. So cria objetos novos; nao altera tabelas, politicas ou funcoes existentes.
-- Fonte: a leitura mais recente de relatorio_cache (relatorio = 'inventario_abertura') de cada loja.
-- Ninguem le as tabelas direto: o acesso e so pelas funcoes do fim deste arquivo.

-- Codigo de barras normalizado: so digitos, sem zeros a esquerda, 11 digitos completados para 12;
-- vale 8, 12 ou 13 digitos com digito verificador correto; codigos internos e de balanca ficam fora.
CREATE OR REPLACE FUNCTION public.ncm_ref_ean(p text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  d text := ltrim(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '0');
  n int; s int := 0; i int;
BEGIN
  IF length(d) = 11 THEN d := '0' || d; END IF;
  n := length(d);
  IF n NOT IN (8, 12, 13) THEN RETURN NULL; END IF;
  IF (n = 13 AND left(d, 1) = '2') OR (n = 8 AND left(d, 1) IN ('0', '2')) THEN RETURN NULL; END IF;
  FOR i IN 1..n - 1 LOOP
    s := s + substr(d, n - i, 1)::int * CASE WHEN i % 2 = 1 THEN 3 ELSE 1 END;
  END LOOP;
  IF (10 - s % 10) % 10 <> right(d, 1)::int THEN RETURN NULL; END IF;
  RETURN d;
END $$;

-- NCM de 8 digitos a partir de "fiscal" (objeto ou texto JSON). VR: ncm1 (4) + ncm2 (2) + ncm3 (2).
-- Demais: fiscal.ncm. Quem so tem idncm (codigo interno), NCM vazio, 00000000 ou malformado: NULL.
CREATE OR REPLACE FUNCTION public.ncm_ref_ncm(p jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  f jsonb := p; v text; a text; b text; c text;
BEGIN
  IF f IS NULL THEN RETURN NULL; END IF;
  IF jsonb_typeof(f) = 'string' THEN
    BEGIN f := (f #>> '{}')::jsonb; EXCEPTION WHEN others THEN RETURN NULL; END;
  END IF;
  IF jsonb_typeof(f) <> 'object' THEN RETURN NULL; END IF;
  IF btrim(coalesce(f->>'ncm1', '')) <> '' THEN
    a := regexp_replace(f->>'ncm1', '\D', '', 'g');
    b := regexp_replace(coalesce(f->>'ncm2', ''), '\D', '', 'g');
    c := regexp_replace(coalesce(f->>'ncm3', ''), '\D', '', 'g');
    IF a = '' OR length(a) > 4 OR length(b) > 2 OR length(c) > 2 THEN RETURN NULL; END IF;
    v := lpad(a, 4, '0') || lpad(b, 2, '0') || lpad(c, 2, '0');
  ELSE
    v := regexp_replace(coalesce(f->>'ncm', ''), '\D', '', 'g');
  END IF;
  IF length(v) <> 8 OR v = '00000000' THEN RETURN NULL; END IF;
  RETURN v;
END $$;

-- Apoio por loja: um codigo de barras por linha, com o codigo interno (para reconhecer lojas que
-- dividem o mesmo cadastro) e o cadastro a que a loja pertence. ncm NULL = loja sem NCM legivel.
CREATE TABLE IF NOT EXISTS public.ncm_referencia_loja (
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  ean text NOT NULL,
  ncm text,
  codigo text NOT NULL DEFAULT '',
  cadastro uuid NOT NULL,
  lido_em timestamptz,
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, ean)
);
CREATE INDEX IF NOT EXISTS ncm_referencia_loja_ean_idx ON public.ncm_referencia_loja (ean, store_id);
CREATE INDEX IF NOT EXISTS ncm_referencia_loja_cadastro_idx ON public.ncm_referencia_loja (cadastro, ean);
COMMENT ON TABLE public.ncm_referencia_loja IS 'Conferencia de cadastro: codigo de barras, NCM e codigo interno da leitura mais recente do inventario de cada loja. Sem leitura direta; uso interno das funcoes ncm_referencia_*';

-- Referencia: quantos cadastros distintos usam cada NCM para o codigo de barras.
CREATE TABLE IF NOT EXISTS public.ncm_referencia (
  ean text NOT NULL,
  ncm text NOT NULL,
  qtd integer NOT NULL,
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ean, ncm)
);
COMMENT ON TABLE public.ncm_referencia IS 'Conferencia de cadastro: quantidade de cadastros distintos do Hub que usam cada NCM para o codigo de barras. Sem leitura direta; consulta por ncm_referencia_consultar';

-- RLS ligado e nenhum acesso direto de usuarios (nem leitura).
REVOKE ALL ON public.ncm_referencia_loja, public.ncm_referencia FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ncm_referencia_loja, public.ncm_referencia TO service_role;
ALTER TABLE public.ncm_referencia_loja ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ncm_referencia ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS demo_production_isolation ON public.ncm_referencia_loja;
CREATE POLICY demo_production_isolation ON public.ncm_referencia_loja AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
DROP POLICY IF EXISTS demo_production_isolation ON public.ncm_referencia;
CREATE POLICY demo_production_isolation ON public.ncm_referencia AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

-- Monta a referencia. Uso interno: nenhum usuario executa direto (ver ncm_referencia_atualizar).
CREATE OR REPLACE FUNCTION public.ncm_referencia_recalcular() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_agora timestamptz := clock_timestamp();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ncm_referencia_recalcular'));

  -- 1) Leitura mais recente do inventario de cada loja, um codigo de barras valido por linha.
  INSERT INTO public.ncm_referencia_loja (store_id, ean, ncm, codigo, cadastro, lido_em, atualizada_em)
  SELECT DISTINCT ON (i.store_id, i.ean) i.store_id, i.ean, i.ncm, i.codigo, i.store_id, i.lido_em, v_agora
    FROM (
      SELECT u.store_id, u.atualizado_em AS lido_em,
             public.ncm_ref_ean(e->>'codigo_barras') AS ean,
             public.ncm_ref_ncm(e->'fiscal') AS ncm,
             btrim(coalesce(e->>'codigo', '')) AS codigo
        FROM (
          SELECT DISTINCT ON (c.store_id) c.store_id, c.dados, c.atualizado_em
            FROM public.relatorio_cache c
           WHERE c.relatorio = 'inventario_abertura' AND c.linhas > 0 AND jsonb_typeof(c.dados) = 'array'
           ORDER BY c.store_id, c.atualizado_em DESC, c.id DESC
        ) u
        CROSS JOIN LATERAL jsonb_array_elements(u.dados) e
       WHERE jsonb_typeof(e) = 'object'
    ) i
   WHERE i.ean IS NOT NULL
   ORDER BY i.store_id, i.ean, (i.ncm IS NULL), i.codigo
  ON CONFLICT (store_id, ean) DO UPDATE
     SET ncm = EXCLUDED.ncm, codigo = EXCLUDED.codigo, cadastro = EXCLUDED.cadastro,
         lido_em = EXCLUDED.lido_em, atualizada_em = EXCLUDED.atualizada_em;
  DELETE FROM public.ncm_referencia_loja l WHERE l.atualizada_em <> v_agora;

  -- 2) Lojas que dividem o mesmo cadastro: a maioria dos codigos de barras em comum tem o mesmo
  --    codigo interno. O cadastro e o menor id entre as lojas ligadas (direta ou indiretamente).
  WITH RECURSIVE pares AS MATERIALIZED (
    SELECT a.store_id AS sa, b.store_id AS sb
      FROM public.ncm_referencia_loja a
      JOIN public.ncm_referencia_loja b ON b.ean = a.ean AND b.store_id <> a.store_id
     GROUP BY a.store_id, b.store_id
    HAVING count(*) FILTER (WHERE a.codigo <> '' AND a.codigo = b.codigo) * 2 > count(*)
  ), alcanca (loja, outra) AS (
    SELECT DISTINCT l.store_id, l.store_id FROM public.ncm_referencia_loja l
    UNION
    SELECT a.loja, p.sb FROM alcanca a JOIN pares p ON p.sa = a.outra
  ), grupos AS (
    SELECT loja, min(outra::text)::uuid AS cadastro FROM alcanca GROUP BY loja
  )
  UPDATE public.ncm_referencia_loja l SET cadastro = g.cadastro
    FROM grupos g WHERE g.loja = l.store_id AND l.cadastro <> g.cadastro;

  -- 3) Quantos cadastros distintos usam cada NCM para o codigo de barras.
  INSERT INTO public.ncm_referencia (ean, ncm, qtd, atualizada_em)
  SELECT l.ean, l.ncm, count(DISTINCT l.cadastro)::int, v_agora
    FROM public.ncm_referencia_loja l WHERE l.ncm IS NOT NULL
   GROUP BY l.ean, l.ncm
  ON CONFLICT (ean, ncm) DO UPDATE SET qtd = EXCLUDED.qtd, atualizada_em = EXCLUDED.atualizada_em;
  DELETE FROM public.ncm_referencia r WHERE r.atualizada_em <> v_agora;

  RETURN jsonb_build_object(
    'atualizada_em', v_agora,
    'cadastros', (SELECT count(DISTINCT cadastro) FROM public.ncm_referencia_loja WHERE ncm IS NOT NULL),
    'codigos_de_barras', (SELECT count(DISTINCT ean) FROM public.ncm_referencia));
END $$;

-- Atualizacao da referencia: so administrador (nunca conta de demonstracao).
CREATE OR REPLACE FUNCTION public.ncm_referencia_atualizar() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET statement_timeout TO '120s' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') OR public.is_demo_account() THEN
    RAISE EXCEPTION 'Sem permissão para atualizar a referência de NCM' USING ERRCODE = '42501';
  END IF;
  RETURN public.ncm_referencia_recalcular();
END $$;

-- Consulta para UMA loja a que o usuario tem acesso. Devolve so codigo de barras, NCM e quantos
-- OUTROS cadastros usam aquele NCM: a propria loja e as que dividem o cadastro com ela nao contam.
-- Nunca devolve nome, id ou dado de outra loja.
CREATE OR REPLACE FUNCTION public.ncm_referencia_consultar(p_store_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cadastro uuid;
  v_ref jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_store_id IS NULL OR public.is_demo_account() OR NOT public.tem_acesso_loja(p_store_id) THEN
    RAISE EXCEPTION 'Sem permissão para consultar esta loja' USING ERRCODE = '42501';
  END IF;
  SELECT l.cadastro INTO v_cadastro FROM public.ncm_referencia_loja l WHERE l.store_id = p_store_id LIMIT 1;
  IF v_cadastro IS NOT NULL THEN
    SELECT jsonb_agg(jsonb_build_object('ean', x.ean, 'ncm', x.ncm, 'qtd', x.outros) ORDER BY x.ean, x.outros DESC, x.ncm)
      INTO v_ref
      FROM (
        SELECT r.ean, r.ncm,
               r.qtd - CASE WHEN EXISTS (SELECT 1 FROM public.ncm_referencia_loja m
                                          WHERE m.cadastro = v_cadastro AND m.ean = r.ean AND m.ncm = r.ncm) THEN 1 ELSE 0 END AS outros
          FROM public.ncm_referencia r
         WHERE r.ean IN (SELECT s.ean FROM public.ncm_referencia_loja s WHERE s.store_id = p_store_id)
      ) x
     WHERE x.outros > 0;
  END IF;
  RETURN jsonb_build_object(
    'atualizada_em', (SELECT max(r.atualizada_em) FROM public.ncm_referencia r),
    'loja_na_referencia', v_cadastro IS NOT NULL,
    'referencias', coalesce(v_ref, '[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION public.ncm_ref_ean(text), public.ncm_ref_ncm(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ncm_referencia_recalcular() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ncm_referencia_atualizar() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ncm_referencia_consultar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ncm_referencia_recalcular() TO service_role;
GRANT EXECUTE ON FUNCTION public.ncm_referencia_atualizar(), public.ncm_referencia_consultar(uuid) TO authenticated, service_role;

-- Primeira carga da referencia, com as leituras ja salvas.
SELECT public.ncm_referencia_recalcular();
