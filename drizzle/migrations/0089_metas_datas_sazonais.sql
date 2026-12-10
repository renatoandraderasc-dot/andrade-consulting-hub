CREATE OR REPLACE FUNCTION public.meta_dia_sazonal(p_data date)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT (EXTRACT(MONTH FROM p_data)::int = 12 AND EXTRACT(DAY FROM p_data)::int IN (24, 25, 31))
      OR (EXTRACT(MONTH FROM p_data)::int = 1  AND EXTRACT(DAY FROM p_data)::int = 1);
$function$;

CREATE OR REPLACE FUNCTION public.distribuir_metas(p_store_id uuid, p_department text, p_ano integer, p_mes integer, p_faturamento numeric, p_margem_pct numeric, p_volume numeric, p_mix numeric)
 RETURNS TABLE(dias_gerados integer, total_meta numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ini_alvo date := make_date(p_ano, p_mes, 1);
  v_fim_alvo date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_ini_ma   date := (make_date(p_ano, p_mes, 1) - interval '1 month')::date;
  v_fim_ma   date := (make_date(p_ano, p_mes, 1) - interval '1 day')::date;
  v_ini_aa   date := (make_date(p_ano, p_mes, 1) - interval '1 year')::date;
  v_fim_aa   date := (make_date(p_ano, p_mes, 1) - interval '1 year' + interval '1 month - 1 day')::date;
  v_dias int;
  v_ultimo date;
  v_k numeric;
BEGIN
  IF public.is_demo_account() THEN RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501'; END IF;
  IF NOT public.pode_gerenciar_loja(p_store_id) THEN
    RAISE EXCEPTION 'acesso negado';
  END IF;

  PERFORM public.gerar_calendario(p_store_id, v_ini_ma, v_fim_ma);
  PERFORM public.gerar_calendario(p_store_id, v_ini_aa, v_fim_aa);
  PERFORM public.gerar_calendario(p_store_id, v_ini_alvo, v_fim_alvo);

  DROP TABLE IF EXISTS tmp_calc;
  CREATE TEMP TABLE tmp_calc ON COMMIT DROP AS
  WITH base AS (
    -- datas sazonais ficam fora da media por dia da semana (nao contaminam os dias vizinhos)
    SELECT c.semana, c.dia_sem,
           NULLIF(m.realizado_vendas, 0) AS vendas,
           NULLIF(m.realizado_volume, 0) AS volume,
           NULLIF(m.realizado_mix, 0)    AS mix,
           NULLIF(m.realizado_lucro, 0)  AS lucro
    FROM public.vr_calendario c
    LEFT JOIN public.store_daily_metrics m
           ON m.store_id = p_store_id AND m.department = p_department AND m.date = c.data
    WHERE c.store_id = p_store_id
      AND (c.data BETWEEN v_ini_ma AND v_fim_ma OR c.data BETWEEN v_ini_aa AND v_fim_aa)
      AND NOT public.meta_dia_sazonal(c.data)
  ), por_slot AS (
    SELECT semana, dia_sem, AVG(vendas) AS vendas, AVG(volume) AS volume, AVG(mix) AS mix,
           CASE WHEN SUM(vendas) > 0 THEN SUM(lucro) / SUM(vendas) * 100 END AS marg
    FROM base GROUP BY semana, dia_sem
  ), por_dia AS (
    SELECT dia_sem, AVG(vendas) AS vendas, AVG(volume) AS volume, AVG(mix) AS mix,
           CASE WHEN SUM(vendas) > 0 THEN SUM(lucro) / SUM(vendas) * 100 END AS marg
    FROM base GROUP BY dia_sem
  ), aa AS (
    -- mesmo mes do ano anterior, dia a dia
    SELECT m.date AS data,
           NULLIF(m.realizado_vendas, 0) AS vendas,
           NULLIF(m.realizado_volume, 0) AS volume,
           NULLIF(m.realizado_mix, 0)    AS mix,
           NULLIF(m.realizado_lucro, 0)  AS lucro
    FROM public.store_daily_metrics m
    WHERE m.store_id = p_store_id AND m.department = p_department
      AND m.date BETWEEN v_ini_aa AND v_fim_aa
  ), aa_normal AS (
    SELECT AVG(vendas) AS vendas, AVG(volume) AS volume, AVG(mix) AS mix
    FROM aa WHERE NOT public.meta_dia_sazonal(data)
  ), alvo0 AS (
    SELECT c.data, public.meta_dia_sazonal(c.data) AS saz,
           COALESCE(s.vendas, d.vendas, 1) AS w_vendas,
           COALESCE(s.volume, d.volume, s.vendas, d.vendas, 1) AS w_volume,
           COALESCE(s.mix, d.mix, s.vendas, d.vendas, 1) AS w_mix,
           COALESCE(s.marg, d.marg, COALESCE(p_margem_pct, 0)) AS w_marg
    FROM public.vr_calendario c
    LEFT JOIN por_slot s ON s.semana = c.semana AND s.dia_sem = c.dia_sem
    LEFT JOIN por_dia  d ON d.dia_sem = c.dia_sem
    WHERE c.store_id = p_store_id AND c.data BETWEEN v_ini_alvo AND v_fim_alvo
  ), alvo_normal AS (
    SELECT AVG(w_vendas) AS vendas, AVG(w_volume) AS volume, AVG(w_mix) AS mix
    FROM alvo0 WHERE NOT saz
  ), alvo1 AS (
    -- data sazonal: peso = venda da mesma data no ano anterior, na escala dos dias normais do mes alvo
    SELECT a.*, y.vendas AS y_vendas, y.volume AS y_volume, y.mix AS y_mix, y.lucro AS y_lucro,
           n.volume AS n_volume, n.mix AS n_mix, an.volume AS an_volume, an.mix AS an_mix,
           CASE
             WHEN a.saz AND n.vendas > 0 AND an.vendas > 0 THEN
               CASE
                 WHEN y.vendas IS NOT NULL THEN y.vendas * an.vendas / n.vendas
                 WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0  -- loja fechada no ano anterior
                 ELSE a.w_vendas
               END
             ELSE a.w_vendas
           END AS w_vendas_novo
    FROM alvo0 a
    CROSS JOIN aa_normal n
    CROSS JOIN alvo_normal an
    LEFT JOIN aa y ON y.data = (a.data - interval '1 year')::date
  ), alvo AS (
    SELECT data,
           w_vendas_novo AS w_vendas,
           CASE WHEN saz AND y_volume IS NOT NULL AND n_volume > 0 AND an_volume > 0
                THEN y_volume * an_volume / n_volume
                ELSE w_volume * w_vendas_novo / NULLIF(w_vendas, 0) END AS w_volume,
           CASE WHEN saz AND y_mix IS NOT NULL AND n_mix > 0 AND an_mix > 0
                THEN y_mix * an_mix / n_mix
                ELSE w_mix * w_vendas_novo / NULLIF(w_vendas, 0) END AS w_mix,
           CASE WHEN saz AND y_vendas > 0 AND y_lucro IS NOT NULL
                THEN y_lucro / y_vendas * 100
                ELSE w_marg END AS w_marg
    FROM alvo1
  ), tot AS (
    SELECT SUM(w_vendas) sv, SUM(w_volume) sl, SUM(w_mix) sm FROM alvo
  )
  SELECT a.data,
         ROUND(COALESCE(p_faturamento,0) * a.w_vendas / NULLIF(t.sv,0), 2) AS meta_vendas,
         ROUND(COALESCE(p_volume,0)      * a.w_volume / NULLIF(t.sl,0), 3) AS meta_volume,
         ROUND(COALESCE(p_mix,0)         * a.w_mix    / NULLIF(t.sm,0), 0) AS meta_mix,
         GREATEST(a.w_marg, 0) AS w_marg
  FROM alvo a CROSS JOIN tot t;

  SELECT MAX(data) INTO v_ultimo FROM tmp_calc;
  IF v_ultimo IS NOT NULL THEN
    UPDATE tmp_calc c SET
      meta_vendas = COALESCE(c.meta_vendas,0)
        + (COALESCE(p_faturamento,0) - (SELECT COALESCE(SUM(COALESCE(meta_vendas,0)),0) FROM tmp_calc)),
      meta_volume = COALESCE(c.meta_volume,0)
        + (COALESCE(p_volume,0) - (SELECT COALESCE(SUM(COALESCE(meta_volume,0)),0) FROM tmp_calc)),
      meta_mix = COALESCE(c.meta_mix,0)
        + (COALESCE(p_mix,0) - (SELECT COALESCE(SUM(COALESCE(meta_mix,0)),0) FROM tmp_calc))
    WHERE c.data = v_ultimo;
  END IF;

  SELECT CASE
           WHEN SUM(COALESCE(meta_vendas,0) * COALESCE(w_marg,0)) > 0
           THEN COALESCE(p_faturamento,0) * COALESCE(p_margem_pct,0)
                / SUM(COALESCE(meta_vendas,0) * COALESCE(w_marg,0))
           ELSE 0 END
    INTO v_k
    FROM tmp_calc;

  IF COALESCE(v_k, 0) <= 0 THEN
    UPDATE tmp_calc SET w_marg = COALESCE(p_margem_pct, 0) WHERE data IS NOT NULL;
  ELSE
    UPDATE tmp_calc SET w_marg = ROUND(COALESCE(w_marg,0) * v_k, 4) WHERE data IS NOT NULL;
  END IF;

  WITH gravado AS (
    INSERT INTO public.store_daily_metrics
      (store_id, department, date, meta_vendas, meta_margem_pct, meta_lucro, meta_volume, meta_mix,
       meta_base_vendas, meta_base_margem_pct, meta_base_volume, meta_base_mix)
    SELECT p_store_id, p_department, data,
           COALESCE(meta_vendas,0), COALESCE(w_marg,0),
           ROUND(COALESCE(meta_vendas,0) * COALESCE(w_marg,0) / 100, 2),
           COALESCE(meta_volume,0), COALESCE(meta_mix,0),
           COALESCE(meta_vendas,0), COALESCE(w_marg,0),
           COALESCE(meta_volume,0), COALESCE(meta_mix,0)
    FROM tmp_calc
    ON CONFLICT (store_id, department, date) DO UPDATE SET
      meta_vendas          = EXCLUDED.meta_vendas,
      meta_margem_pct      = EXCLUDED.meta_margem_pct,
      meta_lucro           = EXCLUDED.meta_lucro,
      meta_volume          = EXCLUDED.meta_volume,
      meta_mix             = EXCLUDED.meta_mix,
      meta_base_vendas     = EXCLUDED.meta_base_vendas,
      meta_base_margem_pct = EXCLUDED.meta_base_margem_pct,
      meta_base_volume     = EXCLUDED.meta_base_volume,
      meta_base_mix        = EXCLUDED.meta_base_mix
    RETURNING 1
  )
  SELECT COUNT(*)::int INTO v_dias FROM gravado;

  DROP TABLE IF EXISTS tmp_calc;

  RETURN QUERY
  SELECT v_dias, r.total_meta
    FROM public.redistribuir_metas(p_store_id, p_department, p_ano, p_mes) r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.gerar_metas(p_store_id uuid, p_department text, p_ano integer, p_mes integer, p_base text DEFAULT 'ano_anterior'::text)
 RETURNS TABLE(dias_gerados integer, total_meta numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ini_alvo date := make_date(p_ano, p_mes, 1);
  v_fim_alvo date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_ini_base date;
  v_fim_base date;
  v_ini_aa   date := (make_date(p_ano, p_mes, 1) - interval '1 year')::date;
  v_fim_aa   date := (make_date(p_ano, p_mes, 1) - interval '1 year' + interval '1 month - 1 day')::date;
  v_dias int;
BEGIN
  IF public.is_demo_account() THEN RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501'; END IF;
  IF NOT public.pode_gerenciar_loja(p_store_id) THEN
    RAISE EXCEPTION 'acesso negado';
  END IF;
  IF p_base = 'mes_anterior' THEN
    v_ini_base := (v_ini_alvo - interval '1 month')::date;
  ELSE
    v_ini_base := (v_ini_alvo - interval '1 year')::date;
  END IF;
  v_fim_base := (v_ini_base + interval '1 month - 1 day')::date;
  PERFORM public.gerar_calendario(p_store_id, v_ini_base, v_fim_base);
  PERFORM public.gerar_calendario(p_store_id, v_ini_alvo, v_fim_alvo);

  WITH base AS (
    -- datas sazonais ficam fora da base por dia da semana (nao contaminam os dias vizinhos)
    SELECT c.data, c.semana, c.dia_sem,
           NULLIF(m.realizado_vendas, 0)     AS vendas,
           NULLIF(m.realizado_margem_pct, 0) AS margem,
           NULLIF(m.realizado_volume, 0)     AS volume,
           NULLIF(m.realizado_mix, 0)        AS mix
    FROM public.vr_calendario c
    LEFT JOIN public.store_daily_metrics m
           ON m.store_id = p_store_id AND m.department = p_department AND m.date = c.data
    WHERE c.store_id = p_store_id AND c.data BETWEEN v_ini_base AND v_fim_base
      AND NOT public.meta_dia_sazonal(c.data)
  ), media_dia AS (
    SELECT dia_sem, AVG(vendas) AS vendas, AVG(margem) AS margem,
           AVG(volume) AS volume, AVG(mix) AS mix
    FROM base GROUP BY dia_sem
  ), aa AS (
    -- mesmo mes do ano anterior, dia a dia
    SELECT m.date AS data,
           NULLIF(m.realizado_vendas, 0)     AS vendas,
           NULLIF(m.realizado_margem_pct, 0) AS margem,
           NULLIF(m.realizado_volume, 0)     AS volume,
           NULLIF(m.realizado_mix, 0)        AS mix
    FROM public.store_daily_metrics m
    WHERE m.store_id = p_store_id AND m.department = p_department
      AND m.date BETWEEN v_ini_aa AND v_fim_aa
  ), aa_tem AS (
    SELECT COALESCE(SUM(vendas), 0) > 0 AS tem FROM aa
  ), alvo0 AS (
    SELECT c.data, c.tipo, c.semana, c.dia_sem,
           COALESCE(b.vendas, md.vendas, 0) AS vendas_base,
           COALESCE(b.margem, md.margem, 0) AS margem_base,
           COALESCE(b.volume, md.volume, 0) AS volume_base,
           COALESCE(b.mix,    md.mix,    0) AS mix_base
    FROM public.vr_calendario c
    LEFT JOIN base b       ON b.semana = c.semana AND b.dia_sem = c.dia_sem
    LEFT JOIN media_dia md ON md.dia_sem = c.dia_sem
    WHERE c.store_id = p_store_id AND c.data BETWEEN v_ini_alvo AND v_fim_alvo
  ), alvo AS (
    -- data sazonal: usa a mesma data do ano anterior
    SELECT a.data, a.tipo, a.semana, a.dia_sem,
           CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.vendas_base
                WHEN y.vendas IS NOT NULL THEN y.vendas
                WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0  -- loja fechada no ano anterior
                ELSE a.vendas_base END AS vendas_base,
           CASE WHEN public.meta_dia_sazonal(a.data) AND t.tem AND y.vendas IS NOT NULL
                THEN COALESCE(y.margem, a.margem_base) ELSE a.margem_base END AS margem_base,
           CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.volume_base
                WHEN y.vendas IS NOT NULL THEN COALESCE(y.volume, a.volume_base)
                WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0
                ELSE a.volume_base END AS volume_base,
           CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.mix_base
                WHEN y.vendas IS NOT NULL THEN COALESCE(y.mix, a.mix_base)
                WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0
                ELSE a.mix_base END AS mix_base
    FROM alvo0 a
    CROSS JOIN aa_tem t
    LEFT JOIN aa y ON y.data = (a.data - interval '1 year')::date
  ), calc AS (
    SELECT a.data,
           ROUND(a.vendas_base / NULLIF(1 - COALESCE(t.tx_venda, tg.tx_venda, 0), 0), 2) AS meta_vendas,
           ROUND(a.margem_base + COALESCE(t.tx_margem, tg.tx_margem, 0) * 100, 2)        AS meta_margem_pct,
           ROUND(a.volume_base / NULLIF(1 - COALESCE(t.tx_volume, tg.tx_volume, 0), 0), 3) AS meta_volume,
           ROUND(a.mix_base / NULLIF(1 - COALESCE(t.tx_volume, tg.tx_volume, 0), 0), 0)    AS meta_mix
    FROM alvo a
    LEFT JOIN public.meta_taxas t
           ON t.store_id = p_store_id AND t.department = p_department AND t.tipo = a.tipo
    LEFT JOIN public.meta_taxas tg
           ON tg.store_id = p_store_id AND tg.department = p_department
          AND tg.tipo = regexp_replace(a.tipo, '^(SEG|TER|QUA|QUI|SEX|SAB|DOM) [0-9]+ ', '\1 ')
  ), gravado AS (
    INSERT INTO public.store_daily_metrics
      (store_id, department, date, meta_vendas, meta_margem_pct, meta_lucro, meta_volume, meta_mix,
       meta_base_vendas, meta_base_margem_pct, meta_base_volume, meta_base_mix)
    SELECT p_store_id, p_department, data,
           COALESCE(meta_vendas,0), COALESCE(meta_margem_pct,0),
           ROUND(COALESCE(meta_vendas,0) * COALESCE(meta_margem_pct,0) / 100, 2),
           COALESCE(meta_volume,0), COALESCE(meta_mix,0),
           COALESCE(meta_vendas,0), COALESCE(meta_margem_pct,0),
           COALESCE(meta_volume,0), COALESCE(meta_mix,0)
    FROM calc
    ON CONFLICT (store_id, department, date) DO UPDATE SET
      meta_vendas          = EXCLUDED.meta_vendas,
      meta_margem_pct      = EXCLUDED.meta_margem_pct,
      meta_lucro           = EXCLUDED.meta_lucro,
      meta_volume          = EXCLUDED.meta_volume,
      meta_mix             = EXCLUDED.meta_mix,
      meta_base_vendas     = EXCLUDED.meta_base_vendas,
      meta_base_margem_pct = EXCLUDED.meta_base_margem_pct,
      meta_base_volume     = EXCLUDED.meta_base_volume,
      meta_base_mix        = EXCLUDED.meta_base_mix
    RETURNING 1
  )
  SELECT COUNT(*)::int INTO v_dias FROM gravado;

  RETURN QUERY
  SELECT v_dias, r.total_meta
    FROM public.redistribuir_metas(p_store_id, p_department, p_ano, p_mes) r;
END; $function$;