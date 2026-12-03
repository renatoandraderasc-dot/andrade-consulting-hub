CREATE OR REPLACE FUNCTION public.encarte_pode_editar(_store_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND NOT public.is_demo_account()
    AND (
      public.has_role(auth.uid(), 'admin'::app_role)
      OR (
        EXISTS (SELECT 1 FROM public.user_store_access a
                 WHERE a.user_id = auth.uid() AND a.store_id = _store_id AND a.approved)
        AND (
          public.has_role(auth.uid(), 'supervisor'::app_role)
          OR EXISTS (SELECT 1 FROM public.user_module_access m
                      WHERE m.user_id = auth.uid() AND m.module = 'encarte_sugestao' AND m.allowed)
          -- sem nenhuma linha de modulo = sem restricao, igual a regra que abre a tela
          OR NOT EXISTS (SELECT 1 FROM public.user_module_access m WHERE m.user_id = auth.uid())
        )
      )
    )
$function$;

REVOKE EXECUTE ON FUNCTION public.encarte_pode_editar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encarte_pode_editar(uuid) TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.encarte_gerado, public.encarte_item TO authenticated;
GRANT ALL ON public.encarte_gerado, public.encarte_item TO service_role;

DROP POLICY IF EXISTS "Usuarios do modulo gerenciam encartes" ON public.encarte_gerado;
CREATE POLICY "Usuarios do modulo gerenciam encartes"
ON public.encarte_gerado FOR ALL TO authenticated
USING (public.encarte_pode_editar(store_id))
WITH CHECK (public.encarte_pode_editar(store_id));

DROP POLICY IF EXISTS "Usuarios do modulo gerenciam itens de encarte" ON public.encarte_item;
CREATE POLICY "Usuarios do modulo gerenciam itens de encarte"
ON public.encarte_item FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.encarte_gerado g
                WHERE g.id = encarte_item.encarte_id AND public.encarte_pode_editar(g.store_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.encarte_gerado g
                WHERE g.id = encarte_item.encarte_id AND public.encarte_pode_editar(g.store_id)));