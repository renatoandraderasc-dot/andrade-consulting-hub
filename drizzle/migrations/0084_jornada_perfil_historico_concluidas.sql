ALTER TABLE public.jornada_execucoes
  ADD COLUMN IF NOT EXISTS perfil_id uuid REFERENCES public.jornada_perfis(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS jornada_execucoes_perfil_id_idx ON public.jornada_execucoes (perfil_id);

CREATE OR REPLACE FUNCTION public.jornada_editar_tarefa_pessoal(
  p_template uuid,
  p_titulo text,
  p_descricao text,
  p_rota text,
  p_cadencia text,
  p_periodo text,
  p_perfil uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_old text;
  v_old_perfil uuid;
BEGIN
  IF public.is_demo_account() THEN
    RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'nao autenticado';
  END IF;
  IF coalesce(trim(p_titulo), '') = '' THEN
    RAISE EXCEPTION 'titulo obrigatorio';
  END IF;
  IF p_cadencia NOT IN ('diaria', 'semanal', 'quinzenal', 'mensal') THEN
    RAISE EXCEPTION 'cadencia invalida';
  END IF;
  IF p_rota IS NOT NULL AND p_rota <> '' AND p_rota !~ '^/[A-Za-z0-9/_-]*$' THEN
    RAISE EXCEPTION 'rota invalida';
  END IF;

  SELECT cadencia::text, perfil_id INTO v_old, v_old_perfil
    FROM jornada_templates
   WHERE id = p_template
     AND (criado_por = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sem permissao para editar esta tarefa' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM jornada_perfis p
     WHERE p.id = p_perfil
       AND p.ativo
       AND (
         p.store_id IS NULL
         OR (
           NOT EXISTS (
             SELECT 1 FROM jornada_execucoes e
              WHERE e.template_id = p_template AND e.store_id <> p.store_id
           )
           AND NOT EXISTS (
             SELECT 1 FROM jornada_template_loja tl
              WHERE tl.template_id = p_template AND tl.store_id <> p.store_id
           )
         )
       )
  ) THEN
    RAISE EXCEPTION 'perfil invalido para esta tarefa';
  END IF;

  -- Execuções concluídas permanecem no perfil em que foram feitas.
  IF v_old_perfil IS DISTINCT FROM p_perfil THEN
    UPDATE jornada_execucoes e
       SET perfil_id = v_old_perfil
     WHERE e.template_id = p_template
       AND e.status = 'concluida'
       AND e.perfil_id IS NULL;
  END IF;

  UPDATE jornada_templates
     SET titulo = trim(p_titulo),
         descricao = nullif(trim(coalesce(p_descricao, '')), ''),
         rota_hub = nullif(trim(coalesce(p_rota, '')), ''),
         cadencia = p_cadencia::jornada_cadencia,
         perfil_id = p_perfil,
         updated_at = now()
   WHERE id = p_template;

  IF v_old <> p_cadencia AND coalesce(p_periodo, '') <> '' THEN
    UPDATE jornada_execucoes e
       SET periodo_ref = p_periodo
     WHERE e.template_id = p_template
       AND NOT e.avulsa
       AND e.status <> 'concluida'
       AND e.id = (
         SELECT x.id FROM jornada_execucoes x
          WHERE x.template_id = p_template
            AND x.store_id = e.store_id
            AND NOT x.avulsa
            AND x.status <> 'concluida'
          ORDER BY x.created_at DESC
          LIMIT 1
       )
       AND NOT EXISTS (
         SELECT 1 FROM jornada_execucoes y
          WHERE y.template_id = p_template
            AND y.store_id = e.store_id
            AND y.periodo_ref = p_periodo
       );
  END IF;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid, text, text, text, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.jornada_editar_tarefa_pessoal(uuid, text, text, text, text, text, uuid) TO authenticated, service_role;