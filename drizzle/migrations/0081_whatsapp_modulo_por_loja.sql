CREATE OR REPLACE FUNCTION public.whatsapp_tem_modulo()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      public.usuario_ativo()
      AND EXISTS (SELECT 1 FROM public.user_module_access m
                   WHERE m.user_id = auth.uid() AND m.module = 'admin_whatsapp' AND m.allowed)
    )
$$;

CREATE OR REPLACE FUNCTION public.whatsapp_pode_gerir(_store_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role)
    OR (
      _store_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.user_module_access m
                   WHERE m.user_id = auth.uid() AND m.module = 'admin_whatsapp' AND m.allowed)
      AND EXISTS (SELECT 1 FROM public.user_store_access a
                   WHERE a.user_id = auth.uid() AND a.store_id = _store_id AND a.approved)
    )
$$;

REVOKE EXECUTE ON FUNCTION public.whatsapp_tem_modulo() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.whatsapp_pode_gerir(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_tem_modulo() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.whatsapp_pode_gerir(uuid) TO authenticated, service_role;

CREATE POLICY "modulo_por_loja" ON public.whatsapp_contatos FOR ALL TO authenticated
  USING (public.whatsapp_pode_gerir(store_id)) WITH CHECK (public.whatsapp_pode_gerir(store_id));

CREATE POLICY "modulo_por_loja" ON public.whatsapp_produtos_diarios FOR ALL TO authenticated
  USING (public.whatsapp_pode_gerir(store_id)) WITH CHECK (public.whatsapp_pode_gerir(store_id));

CREATE POLICY "modulo_leitura" ON public.whatsapp_print_config FOR SELECT TO authenticated
  USING (public.whatsapp_tem_modulo());

CREATE POLICY "modulo_proprias" ON public.whatsapp_campanhas FOR ALL TO authenticated
  USING (created_by = auth.uid() AND public.whatsapp_tem_modulo())
  WITH CHECK (created_by = auth.uid() AND public.whatsapp_tem_modulo());

CREATE POLICY "modulo_proprias_leitura" ON public.whatsapp_envios FOR SELECT TO authenticated
  USING (public.whatsapp_tem_modulo() AND EXISTS (
    SELECT 1 FROM public.whatsapp_campanhas c WHERE c.id = campanha_id AND c.created_by = auth.uid()));

CREATE POLICY "modulo_proprias_inclusao" ON public.whatsapp_envios FOR INSERT TO authenticated
  WITH CHECK (public.whatsapp_tem_modulo()
    AND EXISTS (SELECT 1 FROM public.whatsapp_campanhas c WHERE c.id = campanha_id AND c.created_by = auth.uid())
    AND EXISTS (SELECT 1 FROM public.whatsapp_contatos t WHERE t.id = contato_id AND public.whatsapp_pode_gerir(t.store_id)));

CREATE POLICY "modulo_proprias_alteracao" ON public.whatsapp_envios FOR UPDATE TO authenticated
  USING (public.whatsapp_tem_modulo() AND EXISTS (
    SELECT 1 FROM public.whatsapp_campanhas c WHERE c.id = campanha_id AND c.created_by = auth.uid()))
  WITH CHECK (public.whatsapp_tem_modulo()
    AND EXISTS (SELECT 1 FROM public.whatsapp_campanhas c WHERE c.id = campanha_id AND c.created_by = auth.uid())
    AND EXISTS (SELECT 1 FROM public.whatsapp_contatos t WHERE t.id = contato_id AND public.whatsapp_pode_gerir(t.store_id)));

CREATE POLICY "modulo_por_loja_leitura" ON public.whatsapp_status_envios FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.whatsapp_contatos t WHERE t.id = contato_id AND public.whatsapp_pode_gerir(t.store_id)));

CREATE POLICY "whatsapp_midia_modulo_envio" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'whatsapp-midia' AND public.whatsapp_tem_modulo() AND NOT public.is_demo_account());

CREATE POLICY "whatsapp_midia_modulo_leitura" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'whatsapp-midia' AND owner_id = (auth.uid())::text AND public.whatsapp_tem_modulo() AND NOT public.is_demo_account());

CREATE POLICY "whatsapp_midia_modulo_alteracao" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'whatsapp-midia' AND owner_id = (auth.uid())::text AND public.whatsapp_tem_modulo() AND NOT public.is_demo_account())
  WITH CHECK (bucket_id = 'whatsapp-midia' AND owner_id = (auth.uid())::text AND public.whatsapp_tem_modulo() AND NOT public.is_demo_account());