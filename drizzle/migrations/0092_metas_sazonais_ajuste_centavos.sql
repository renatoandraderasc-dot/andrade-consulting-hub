DO $fix$
DECLARE f text; old text;
BEGIN
  SELECT pg_get_functiondef('public.distribuir_metas(uuid,text,integer,integer,numeric,numeric,numeric,numeric)'::regprocedure) INTO f;
  old := f;
  f := replace(f, 'SELECT MAX(data) INTO v_ultimo FROM tmp_calc;',
    'SELECT data INTO v_ultimo FROM tmp_calc ORDER BY (COALESCE(meta_vendas,0) > 0) DESC, data DESC LIMIT 1;');
  IF f = old THEN RAISE EXCEPTION 'Ajuste de distribuição não localizado'; END IF;
  EXECUTE f;

  SELECT pg_get_functiondef('public.redistribuir_metas(uuid,text,integer,integer)'::regprocedure) INTO f;
  old := f;
  f := replace(f,
    'AND date BETWEEN v_ini AND v_fim AND dia_ativo;',
    'AND date BETWEEN v_ini AND v_fim AND dia_ativo AND (NOT public.meta_dia_sazonal(date) OR COALESCE(meta_base_vendas,0) > 0);');
  IF f = old THEN RAISE EXCEPTION 'Ajuste de redistribuição não localizado'; END IF;
  EXECUTE f;
END;
$fix$;