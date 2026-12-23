CREATE OR REPLACE FUNCTION public.admin_apagar_leituras_cliente(p_store uuid, p_relatorio text, p_inicio date, p_fim date, p_token text DEFAULT NULL, p_confirmacao text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_nome text; v_ids bigint[]; v_token text; v_total bigint; v_linhas bigint; v_apagadas bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') OR public.is_demo_user(auth.uid()) THEN
  RAISE EXCEPTION 'Sem permissão' USING ERRCODE='42501';
 END IF;
 SELECT name INTO v_nome FROM public.stores WHERE id=p_store;
 IF v_nome IS NULL OR p_relatorio IS NULL OR length(trim(p_relatorio))=0 OR length(p_relatorio)>100 OR p_inicio IS NULL OR p_fim IS NULL OR p_inicio>p_fim OR p_fim>=p_inicio+interval '12 months' THEN
  RAISE EXCEPTION 'Escolha cliente, relatório e período de até 12 meses.' USING ERRCODE='22023';
 END IF;
 IF EXISTS (SELECT 1 FROM public.store_sync_jobs WHERE store_id=p_store AND status IN ('pending','running')) THEN
  RAISE EXCEPTION 'Aguarde a carga deste cliente terminar antes de apagar.';
 END IF;
 -- Lock only matching readings. Dates are validated as text to avoid unsafe casts of ERP parameters.
 WITH selecionadas AS (
 SELECT r.id, r.atualizado_em, r.linhas FROM public.relatorio_cache r
 WHERE r.store_id=p_store AND r.relatorio=p_relatorio
 AND coalesce(r.params->>'inicio',r.params->>'data','') ~ '^\d{4}-\d{2}-\d{2}$'
 AND coalesce(r.params->>'fim',r.params->>'data',r.fim::text,'') ~ '^\d{4}-\d{2}-\d{2}$'
 AND coalesce(r.params->>'inicio',r.params->>'data','')>=p_inicio::text
 AND coalesce(r.params->>'fim',r.params->>'data',r.fim::text,'')<=p_fim::text
 AND coalesce(r.params->>'inicio',r.params->>'data','')<=coalesce(r.params->>'fim',r.params->>'data',r.fim::text,'')
 ORDER BY r.id FOR UPDATE
 ) SELECT array_agg(id),count(*),coalesce(sum(linhas),0),md5(coalesce(string_agg(id::text||':'||atualizado_em::text,',' ORDER BY id),''))
 INTO v_ids,v_total,v_linhas,v_token FROM selecionadas;
 IF p_token IS NULL THEN
 RETURN jsonb_build_object('leituras',v_total,'linhas',v_linhas,'token',v_token);
 END IF;
 IF p_confirmacao IS DISTINCT FROM v_nome OR p_token IS DISTINCT FROM v_token OR v_total=0 THEN
 RAISE EXCEPTION 'A prévia mudou ou a confirmação está incorreta. Confira novamente antes de apagar.' USING ERRCODE='22023';
 END IF;
 DELETE FROM public.relatorio_cache WHERE store_id=p_store AND relatorio=p_relatorio AND id=ANY(v_ids);
 GET DIAGNOSTICS v_apagadas=ROW_COUNT;
 RETURN jsonb_build_object('leituras',v_apagadas,'linhas',v_linhas,'token',v_token);
END; $$;
REVOKE ALL ON FUNCTION public.admin_apagar_leituras_cliente(uuid,text,date,date,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_apagar_leituras_cliente(uuid,text,date,date,text,text) TO authenticated;