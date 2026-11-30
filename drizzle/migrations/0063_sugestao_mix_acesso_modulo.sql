CREATE OR REPLACE FUNCTION public.mix_pode_ver(_store_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(auth.uid(), 'admin'::app_role)
    OR (
      EXISTS (SELECT 1 FROM public.user_module_access m
               WHERE m.user_id = auth.uid() AND m.module = 'sugestao_mix' AND m.allowed)
      AND (_store_id IS NULL OR EXISTS (SELECT 1 FROM public.user_store_access a
               WHERE a.user_id = auth.uid() AND a.store_id = _store_id AND a.approved))
    )
$$;
GRANT EXECUTE ON FUNCTION public.mix_pode_ver(uuid) TO authenticated;

DO $do$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.mix_sugestoes(uuid,integer,integer)'::regprocedure) INTO d;
  d := replace(d, $r$IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Acesso restrito ao administrador'; END IF;$r$,
                  $r$IF NOT public.mix_pode_ver(p_store_id) THEN RAISE EXCEPTION 'Acesso restrito ao administrador'; END IF;$r$);
  IF position('mix_pode_ver' in d) = 0 THEN RAISE EXCEPTION 'trava não encontrada'; END IF;
  EXECUTE d;
END $do$;

CREATE OR REPLACE FUNCTION public.mix_base_resumo()
 RETURNS TABLE(store_id uuid, loja text, dias integer, eans integer, vendas numeric, atualizado_em timestamp with time zone)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT public.mix_pode_ver(NULL) THEN RAISE EXCEPTION 'Acesso restrito ao administrador'; END IF;
  RETURN QUERY
  SELECT b.store_id, s.name, max(b.dias)::int, count(*)::int, round(sum(b.vendas)), max(b.atualizado_em)
  FROM public.mix_base_12m b JOIN public.stores s ON s.id = b.store_id
  WHERE v_admin OR EXISTS (SELECT 1 FROM public.user_store_access a
                           WHERE a.user_id = auth.uid() AND a.store_id = b.store_id AND a.approved)
  GROUP BY b.store_id, s.name ORDER BY s.name;
END;
$function$;