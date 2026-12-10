DO $fix$
DECLARE f text; trecho text; novo text; i integer; j integer; assinatura text;
BEGIN
  FOREACH assinatura IN ARRAY ARRAY[
    'public.distribuir_metas(uuid,text,integer,integer,numeric,numeric,numeric,numeric)',
    'public.gerar_metas(uuid,text,integer,integer,text)'
  ] LOOP
    SELECT pg_get_functiondef(assinatura::regprocedure) INTO f;
    i := strpos(f, '), aa AS (');
    IF assinatura LIKE '%distribuir_metas%' THEN
      j := strpos(f, '), aa_normal AS (');
    ELSE
      j := strpos(f, '), aa_tem AS (');
    END IF;
    IF i = 0 OR j <= i THEN RAISE EXCEPTION 'Consulta sazonal não localizada: %', assinatura; END IF;
    trecho := substring(f FROM i FOR j-i);
    novo := replace(trecho, 'NULLIF(m.realizado_vendas, 0)', 'm.realizado_vendas');
    novo := replace(novo, 'NULLIF(m.realizado_volume, 0)', 'm.realizado_volume');
    novo := replace(novo, 'NULLIF(m.realizado_mix, 0)', 'm.realizado_mix');
    novo := replace(novo, 'NULLIF(m.realizado_lucro, 0)', 'm.realizado_lucro');
    IF novo = trecho THEN RAISE EXCEPTION 'Trecho esperado não localizado: %', assinatura; END IF;
    f := overlay(f PLACING novo FROM i FOR j-i);
    IF assinatura LIKE '%distribuir_metas%' THEN
      f := replace(f,
        'SELECT AVG(vendas) AS vendas, AVG(volume) AS volume, AVG(mix) AS mix',
        'SELECT AVG(NULLIF(vendas,0)) AS vendas, AVG(NULLIF(volume,0)) AS volume, AVG(NULLIF(mix,0)) AS mix');
    END IF;
    EXECUTE f;
  END LOOP;
END;
$fix$;