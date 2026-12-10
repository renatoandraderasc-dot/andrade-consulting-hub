DO $fix$
DECLARE f text; old text;
BEGIN
 SELECT pg_get_functiondef('public.distribuir_metas(uuid,text,integer,integer,numeric,numeric,numeric,numeric)'::regprocedure) INTO f;
 old := f;
 f := replace(f, 'WHEN a.saz AND n.vendas > 0 AND an.vendas > 0 THEN', 'WHEN a.saz AND y.vendas = 0 THEN 0 WHEN a.saz AND n.vendas > 0 AND an.vendas > 0 THEN');
 IF f = old THEN RAISE EXCEPTION 'Peso sazonal não localizado'; END IF;
 EXECUTE f;
END;
$fix$;