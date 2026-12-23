CREATE OR REPLACE FUNCTION public.admin_ajustar_dado_cliente(p_store uuid,p_tipo text,p_id text,p_indice integer,p_campo text,p_valor numeric,p_token text,p_confirmacao text,p_liberar boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_nome text; v_row jsonb; v_dados jsonb; v_token text; v_anterior jsonb; v_ajustes jsonb; v_valor jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') OR public.is_demo_account() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE='42501'; END IF;
 SELECT name INTO v_nome FROM stores WHERE id=p_store;
 IF v_nome IS NULL OR p_confirmacao IS DISTINCT FROM v_nome OR p_token IS NULL THEN RAISE EXCEPTION 'Confirme o nome completo do cliente'; END IF;
 IF EXISTS(SELECT 1 FROM store_sync_jobs WHERE store_id=p_store AND status IN ('pending','running')) THEN RAISE EXCEPTION 'Aguarde a carga deste cliente terminar'; END IF;
 IF p_liberar IS NULL OR (NOT p_liberar AND (p_valor IS NULL OR abs(p_valor)>1000000000000 OR p_valor::text IN ('NaN','Infinity','-Infinity'))) THEN RAISE EXCEPTION 'Valor inválido'; END IF;
 IF p_tipo='relatorio' THEN
  SELECT to_jsonb(r) INTO v_row FROM relatorio_cache r WHERE id=p_id::bigint AND store_id=p_store FOR UPDATE;
  v_dados:=v_row->'dados'; v_token:=md5(v_dados::text);
 ELSE
  IF p_tipo='diario' THEN SELECT to_jsonb(d) INTO v_row FROM store_daily_metrics d WHERE id=p_id::uuid AND store_id=p_store FOR UPDATE;
  ELSIF p_tipo='mensal' THEN SELECT to_jsonb(d) INTO v_row FROM store_metrics d WHERE id=p_id::uuid AND store_id=p_store FOR UPDATE;
  ELSE RAISE EXCEPTION 'Tipo inválido'; END IF;
  v_token:=md5(v_row::text);
 END IF;
 IF v_row IS NULL OR p_token IS DISTINCT FROM v_token THEN RAISE EXCEPTION 'O dado mudou. Consulte novamente antes de salvar'; END IF;
 PERFORM set_config('app.ajuste_cliente','sim',true);
 IF p_tipo='relatorio' THEN
  IF p_liberar THEN UPDATE relatorio_cache SET ajuste_manual=false WHERE id=p_id::bigint AND store_id=p_store; RETURN; END IF;
  IF p_indice IS NULL OR p_indice<0 OR jsonb_typeof(v_dados)<>'array' OR p_indice>=jsonb_array_length(v_dados) OR p_campo IS NULL OR length(p_campo)>100 THEN RAISE EXCEPTION 'Linha ou campo inválido'; END IF;
  v_anterior:=v_dados->p_indice->p_campo;
  IF v_anterior IS NULL OR NOT (jsonb_typeof(v_anterior)='number' OR (jsonb_typeof(v_anterior)='string' AND (v_anterior#>>'{}') ~ '^-?[0-9]+([.][0-9]+)?$')) OR lower(p_campo) ~ '(codigo|cod_|^cod$|ean|gtin|^id$|_id$|referencia|ncm|cfop|cst|cest|aliquota|data|loja|secao|departamento)' THEN RAISE EXCEPTION 'Só valores numéricos de indicadores podem ser ajustados; identidades e cadastro fiscal não podem'; END IF;
  v_valor:=CASE WHEN jsonb_typeof(v_anterior)='string' THEN to_jsonb(p_valor::text) ELSE to_jsonb(p_valor) END;
  UPDATE relatorio_cache SET dados=jsonb_set(v_dados,ARRAY[p_indice::text,p_campo],v_valor,false),ajuste_manual=true,atualizado_em=now() WHERE id=p_id::bigint AND store_id=p_store;
 ELSE
  IF p_tipo='diario' AND NOT (p_campo=ANY(ARRAY['meta_vendas','realizado_vendas','meta_lucro','realizado_lucro','meta_margem_pct','realizado_margem_pct','meta_volume','realizado_volume','meta_mix','realizado_mix'])) THEN RAISE EXCEPTION 'Indicador inválido'; END IF;
  IF p_tipo='mensal' AND NOT (p_campo=ANY(ARRAY['faturamento','margem','meta_faturamento','clientes','ticket_medio'])) THEN RAISE EXCEPTION 'Indicador inválido'; END IF;
  IF p_campo IS NULL THEN RAISE EXCEPTION 'Escolha o indicador'; END IF;
  IF NOT p_liberar AND p_campo='clientes' AND (p_valor<0 OR p_valor<>trunc(p_valor) OR p_valor>2147483647) THEN RAISE EXCEPTION 'Clientes deve ser um inteiro não negativo'; END IF;
  v_ajustes:=v_row->'ajustes_manuais';
  IF p_liberar THEN v_ajustes:=v_ajustes-p_campo; ELSE v_ajustes:=v_ajustes||jsonb_build_object(p_campo,p_valor); END IF;
  IF p_tipo='diario' THEN
    IF NOT p_liberar THEN UPDATE public.store_daily_metrics SET meta_vendas=CASE WHEN p_campo='meta_vendas' THEN p_valor ELSE meta_vendas END,realizado_vendas=CASE WHEN p_campo='realizado_vendas' THEN p_valor ELSE realizado_vendas END,meta_lucro=CASE WHEN p_campo='meta_lucro' THEN p_valor ELSE meta_lucro END,realizado_lucro=CASE WHEN p_campo='realizado_lucro' THEN p_valor ELSE realizado_lucro END,meta_margem_pct=CASE WHEN p_campo='meta_margem_pct' THEN p_valor ELSE meta_margem_pct END,realizado_margem_pct=CASE WHEN p_campo='realizado_margem_pct' THEN p_valor ELSE realizado_margem_pct END,meta_volume=CASE WHEN p_campo='meta_volume' THEN p_valor ELSE meta_volume END,realizado_volume=CASE WHEN p_campo='realizado_volume' THEN p_valor ELSE realizado_volume END,meta_mix=CASE WHEN p_campo='meta_mix' THEN p_valor ELSE meta_mix END,realizado_mix=CASE WHEN p_campo='realizado_mix' THEN p_valor ELSE realizado_mix END WHERE id=p_id::uuid AND store_id=p_store; END IF;
    UPDATE store_daily_metrics SET ajustes_manuais=v_ajustes WHERE id=p_id::uuid AND store_id=p_store;
  ELSE
    IF NOT p_liberar THEN UPDATE public.store_metrics SET faturamento=CASE WHEN p_campo='faturamento' THEN p_valor ELSE faturamento END,margem=CASE WHEN p_campo='margem' THEN p_valor ELSE margem END,meta_faturamento=CASE WHEN p_campo='meta_faturamento' THEN p_valor ELSE meta_faturamento END,ticket_medio=CASE WHEN p_campo='ticket_medio' THEN p_valor ELSE ticket_medio END,clientes=CASE WHEN p_campo='clientes' THEN p_valor::integer ELSE clientes END WHERE id=p_id::uuid AND store_id=p_store; END IF;
    UPDATE store_metrics SET ajustes_manuais=v_ajustes,updated_at=now() WHERE id=p_id::uuid AND store_id=p_store;
  END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_ajustar_dado_cliente(uuid,text,text,integer,text,numeric,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_ajustar_dado_cliente(uuid,text,text,integer,text,numeric,text,text,boolean) TO authenticated;
