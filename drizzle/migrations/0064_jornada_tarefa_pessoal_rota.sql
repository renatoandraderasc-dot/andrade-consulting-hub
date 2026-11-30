CREATE OR REPLACE FUNCTION public.jornada_definir_rota_pessoal(p_template uuid, p_rota text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.is_demo_account() THEN RAISE EXCEPTION 'Acesso restrito ao ambiente de demonstração.' USING ERRCODE = '42501'; END IF;
  IF p_rota IS NOT NULL AND p_rota !~ '^/[A-Za-z0-9/_-]*$' THEN RAISE EXCEPTION 'rota invalida'; END IF;
  UPDATE jornada_templates SET rota_hub = nullif(p_rota,'')
   WHERE id = p_template AND criado_por = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'tarefa nao encontrada'; END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.jornada_definir_rota_pessoal(uuid, text) TO authenticated;