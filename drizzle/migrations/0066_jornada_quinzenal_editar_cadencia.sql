ALTER TYPE public.jornada_cadencia ADD VALUE IF NOT EXISTS 'quinzenal';

CREATE OR REPLACE FUNCTION public.jornada_editar_tarefa_pessoal(p_template uuid, p_titulo text, p_descricao text, p_rota text, p_cadencia text, p_periodo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_old text;
BEGIN
  IF public.is_demo_account() THEN RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501'; END IF;
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'nao autenticado'; END IF;
  IF coalesce(trim(p_titulo),'') = '' THEN RAISE EXCEPTION 'titulo obrigatorio'; END IF;
  IF p_cadencia NOT IN ('diaria','semanal','quinzenal','mensal') THEN RAISE EXCEPTION 'cadencia invalida'; END IF;
  IF p_rota IS NOT NULL AND p_rota <> '' AND p_rota !~ '^/[A-Za-z0-9/_-]*$' THEN RAISE EXCEPTION 'rota invalida'; END IF;
  SELECT cadencia::text INTO v_old FROM jornada_templates
   WHERE id = p_template AND (criado_por = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  IF NOT FOUND THEN RAISE EXCEPTION 'sem permissao para editar esta tarefa' USING ERRCODE = '42501'; END IF;
  UPDATE jornada_templates
     SET titulo = trim(p_titulo), descricao = nullif(trim(coalesce(p_descricao,'')),''),
         rota_hub = nullif(trim(coalesce(p_rota,'')),''), cadencia = p_cadencia::jornada_cadencia, updated_at = now()
   WHERE id = p_template;
  -- Ao trocar a repetição, a execução em aberto passa para o período atual da nova repetição.
  IF v_old <> p_cadencia AND coalesce(p_periodo,'') <> '' THEN
    UPDATE jornada_execucoes e SET periodo_ref = p_periodo
     WHERE e.template_id = p_template AND NOT e.avulsa AND e.status <> 'concluida'
       AND e.id = (SELECT x.id FROM jornada_execucoes x WHERE x.template_id = p_template AND x.store_id = e.store_id AND NOT x.avulsa AND x.status <> 'concluida' ORDER BY x.created_at DESC LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM jornada_execucoes y WHERE y.template_id = p_template AND y.store_id = e.store_id AND y.periodo_ref = p_periodo);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid,text,text,text,text,text) TO authenticated;