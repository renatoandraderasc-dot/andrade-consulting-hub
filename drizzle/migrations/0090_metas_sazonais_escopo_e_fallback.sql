CREATE OR REPLACE FUNCTION public.meta_dia_sazonal(p_data date)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT EXTRACT(MONTH FROM p_data)::int = 12 AND EXTRACT(DAY FROM p_data)::int IN (24,31); $$;

DO $fix$
DECLARE f text; old text;
BEGIN
  SELECT pg_get_functiondef('public.distribuir_metas(uuid,text,integer,integer,numeric,numeric,numeric,numeric)'::regprocedure) INTO f;
  old := f;
  f := replace(f,
    'WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0  -- loja fechada no ano anterior',
    'ELSE an.vendas');
  -- The fallback branch above replaces the existing ELSE too; replace the complete pair.
  f := replace(f, E'ELSE an.vendas\n                 ELSE a.w_vendas', 'ELSE an.vendas');
  f := replace(f, 'ELSE a.w_vendas' || E'\n           END AS w_vendas_novo',
    'ELSE CASE WHEN a.saz THEN an.vendas ELSE a.w_vendas END' || E'\n           END AS w_vendas_novo');
  IF f = old THEN RAISE EXCEPTION 'Distribuição: trecho esperado não encontrado'; END IF;
  EXECUTE f;

  SELECT pg_get_functiondef('public.gerar_metas(uuid,text,integer,integer,text)'::regprocedure) INTO f;
  old := f;
  f := replace(f, 'CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.vendas_base',
                   'CASE WHEN NOT public.meta_dia_sazonal(a.data) THEN a.vendas_base');
  f := replace(f, E'WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0  -- loja fechada no ano anterior\n                ELSE a.vendas_base',
                   'ELSE (SELECT COALESCE(AVG(vendas_base),0) FROM alvo0 WHERE NOT public.meta_dia_sazonal(data))');
  f := replace(f, 'CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.volume_base',
                   'CASE WHEN NOT public.meta_dia_sazonal(a.data) THEN a.volume_base');
  f := replace(f, E'WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0\n                ELSE a.volume_base',
                   'ELSE (SELECT COALESCE(AVG(volume_base),0) FROM alvo0 WHERE NOT public.meta_dia_sazonal(data))');
  f := replace(f, 'CASE WHEN NOT (public.meta_dia_sazonal(a.data) AND t.tem) THEN a.mix_base',
                   'CASE WHEN NOT public.meta_dia_sazonal(a.data) THEN a.mix_base');
  f := replace(f, E'WHEN EXTRACT(DAY FROM a.data)::int IN (25, 1) THEN 0\n                ELSE a.mix_base',
                   'ELSE (SELECT COALESCE(AVG(mix_base),0) FROM alvo0 WHERE NOT public.meta_dia_sazonal(data))');
  IF f = old THEN RAISE EXCEPTION 'Geração: trecho esperado não encontrado'; END IF;
  EXECUTE f;
END;
$fix$;