CREATE OR REPLACE FUNCTION public.admin_dados_loja(p_store uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_relatorios jsonb;
  v_metas jsonb;
  v_mensal jsonb;
  v_compras jsonb;
  v_book jsonb;
  v_lanc jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;

  WITH bruto AS (
    SELECT r.relatorio,
           left(coalesce(r.params->>'inicio', r.params->>'data', ''), 10) AS ini,
           left(coalesce(r.params->>'fim', r.params->>'data', r.fim::text, ''), 10) AS fi,
           coalesce(r.linhas, 0) AS linhas,
           r.atualizado_em
      FROM public.relatorio_cache r
     WHERE r.store_id = p_store
  ), leitura AS (
    SELECT relatorio,
           CASE WHEN ini ~ '^\d{4}-\d{2}-\d{2}$' THEN ini END AS ini,
           CASE WHEN fi ~ '^\d{4}-\d{2}-\d{2}$' THEN fi END AS fi,
           max(linhas) AS linhas,
           max(atualizado_em) AS atualizado_em
      FROM bruto
     GROUP BY 1, 2, 3
  ), mes AS (
    SELECT relatorio,
           left(fi, 7) AS mes,
           count(*) FILTER (WHERE ini = fi) AS dias,
           count(*) FILTER (WHERE ini = fi AND linhas = 0) AS dias_vazios,
           count(*) FILTER (WHERE fi IS NOT NULL AND ini IS DISTINCT FROM fi) AS periodos,
           min(ini) FILTER (WHERE ini IS DISTINCT FROM fi) AS periodo_inicio,
           max(fi) FILTER (WHERE ini IS DISTINCT FROM fi) AS periodo_fim,
           sum(linhas) AS linhas,
           max(atualizado_em) AS atualizado_em
      FROM leitura
     GROUP BY 1, 2
  )
  SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.relatorio, m.mes), '[]'::jsonb) INTO v_relatorios FROM mes m;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.mes), '[]'::jsonb) INTO v_metas FROM (
    SELECT to_char(d.date, 'YYYY-MM') AS mes,
           count(DISTINCT d.date) FILTER (WHERE coalesce(d.meta_vendas, 0) > 0) AS dias_meta,
           count(DISTINCT d.date) FILTER (WHERE coalesce(d.realizado_vendas, 0) > 0) AS dias_realizado,
           count(DISTINCT d.department) AS departamentos
      FROM public.store_daily_metrics d
     WHERE d.store_id = p_store
     GROUP BY 1
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.mes), '[]'::jsonb) INTO v_mensal FROM (
    SELECT s.year::text || '-' || lpad(s.month::text, 2, '0') AS mes,
           s.faturamento, s.meta_faturamento, s.updated_at AS atualizado_em
      FROM public.store_metrics s
     WHERE s.store_id = p_store
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.mes), '[]'::jsonb) INTO v_compras FROM (
    SELECT c.ano::text || '-' || lpad(c.mes::text, 2, '0') AS mes,
           count(*) AS departamentos, max(c.atualizado_em) AS atualizado_em
      FROM public.compras_historico c
     WHERE c.store_id = p_store
     GROUP BY 1
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.mes), '[]'::jsonb) INTO v_book FROM (
    SELECT b.mes, count(*) AS departamentos, max(b.atualizado_em) AS atualizado_em
      FROM public.book_kpis_mensais b
     WHERE b.store_id = p_store
     GROUP BY 1
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.mes), '[]'::jsonb) INTO v_lanc FROM (
    SELECT l.competencia_ano::text || '-' || lpad(l.competencia_mes::text, 2, '0') AS mes,
           count(*) AS lancamentos, max(l.updated_at) AS atualizado_em
      FROM public.lancamentos l
     WHERE l.store_id = p_store
     GROUP BY 1
  ) x;

  RETURN jsonb_build_object(
    'relatorios', v_relatorios,
    'metas', v_metas,
    'mensal', v_mensal,
    'compras', v_compras,
    'book', v_book,
    'lancamentos', v_lanc
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_dados_loja(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dados_loja(uuid) TO authenticated, service_role;