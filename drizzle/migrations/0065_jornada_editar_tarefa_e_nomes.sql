CREATE OR REPLACE FUNCTION public.jornada_editar_tarefa_pessoal(p_template uuid, p_titulo text, p_descricao text, p_rota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.is_demo_account() THEN RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501'; END IF;
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'nao autenticado'; END IF;
  IF coalesce(trim(p_titulo),'') = '' THEN RAISE EXCEPTION 'titulo obrigatorio'; END IF;
  IF p_rota IS NOT NULL AND p_rota <> '' AND p_rota !~ '^/[A-Za-z0-9/_-]*$' THEN RAISE EXCEPTION 'rota invalida'; END IF;
  UPDATE jornada_templates
     SET titulo = trim(p_titulo), descricao = nullif(trim(coalesce(p_descricao,'')),''),
         rota_hub = nullif(trim(coalesce(p_rota,'')),''), updated_at = now()
   WHERE id = p_template
     AND (criado_por = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  IF NOT FOUND THEN RAISE EXCEPTION 'sem permissao para editar esta tarefa' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.jornada_nomes_usuarios(p_store uuid, p_ids uuid[])
RETURNS TABLE(user_id uuid, nome text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.user_id, coalesce(nullif(p.full_name,''), 'Usuário')
    FROM profiles p
   WHERE p.user_id = ANY(p_ids)
     AND auth.uid() IS NOT NULL
     AND NOT public.is_demo_account()
     AND public.jornada_tem_acesso_loja(p_store)
     AND (p.user_id = auth.uid() OR public.has_role(auth.uid(),'admin')
          OR EXISTS (SELECT 1 FROM jornada_execucoes e WHERE e.store_id = p_store AND e.responsavel = p.user_id))
$$;
REVOKE ALL ON FUNCTION public.jornada_nomes_usuarios(uuid,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jornada_nomes_usuarios(uuid,uuid[]) TO authenticated;