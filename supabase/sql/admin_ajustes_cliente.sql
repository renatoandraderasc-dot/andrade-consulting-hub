ALTER TABLE public.relatorio_cache ADD COLUMN IF NOT EXISTS ajuste_manual boolean NOT NULL DEFAULT false;
ALTER TABLE public.store_daily_metrics ADD COLUMN IF NOT EXISTS ajustes_manuais jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_metrics ADD COLUMN IF NOT EXISTS ajustes_manuais jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.proteger_ajustes_cliente() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF current_setting('app.ajuste_cliente',true)='sim' AND public.has_role(auth.uid(),'admin') AND NOT public.is_demo_account() THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='relatorio_cache' THEN
   IF NEW.ajuste_manual IS DISTINCT FROM OLD.ajuste_manual THEN RAISE EXCEPTION 'Altere a proteção em Dados do cliente.'; END IF;
   IF OLD.ajuste_manual AND (NEW.dados IS DISTINCT FROM OLD.dados OR NEW.params IS DISTINCT FROM OLD.params OR NEW.params_chave IS DISTINCT FROM OLD.params_chave OR NEW.store_id IS DISTINCT FROM OLD.store_id OR NEW.relatorio IS DISTINCT FROM OLD.relatorio) THEN
     RAISE EXCEPTION 'Leitura com ajuste manual protegido. Libere a correção em Dados do cliente antes de ler de novo.';
   END IF;
 ELSE
   IF NEW.ajustes_manuais IS DISTINCT FROM OLD.ajustes_manuais THEN RAISE EXCEPTION 'Altere a proteção em Dados do cliente.'; END IF;
   IF OLD.ajustes_manuais <> '{}'::jsonb THEN NEW:=jsonb_populate_record(NEW,OLD.ajustes_manuais); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER proteger_ajustes_relatorio BEFORE UPDATE ON public.relatorio_cache FOR EACH ROW EXECUTE FUNCTION public.proteger_ajustes_cliente();
CREATE TRIGGER proteger_ajustes_diarios BEFORE UPDATE ON public.store_daily_metrics FOR EACH ROW EXECUTE FUNCTION public.proteger_ajustes_cliente();
CREATE TRIGGER proteger_ajustes_mensais BEFORE UPDATE ON public.store_metrics FOR EACH ROW EXECUTE FUNCTION public.proteger_ajustes_cliente();

CREATE OR REPLACE FUNCTION public.admin_dados_edicao(p_store uuid,p_tipo text,p_inicio date,p_fim date,p_relatorio text DEFAULT '',p_offset integer DEFAULT 0,p_leitura bigint DEFAULT NULL,p_busca text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_rows jsonb; v_total bigint; v_dados jsonb; v_token text; v_protegido boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') OR public.is_demo_account() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE='42501'; END IF;
 IF p_inicio IS NULL OR p_fim IS NULL OR p_inicio>p_fim OR p_fim>=p_inicio+interval '12 months' OR p_offset IS NULL OR p_offset<0 OR p_offset>1000000 OR length(p_busca)>100 THEN RAISE EXCEPTION 'Período ou página inválidos'; END IF;
 IF p_tipo='relatorio' AND p_leitura IS NULL THEN
  WITH base AS (SELECT id,params,linhas,atualizado_em,ajuste_manual FROM relatorio_cache WHERE store_id=p_store AND relatorio=p_relatorio AND fim BETWEEN p_inicio AND p_fim),
  pagina AS (SELECT * FROM base ORDER BY id DESC LIMIT 20 OFFSET p_offset)
  SELECT (SELECT count(*) FROM base),coalesce(jsonb_agg(to_jsonb(pagina)),'[]') INTO v_total,v_rows FROM pagina;
 ELSIF p_tipo='relatorio' THEN
  SELECT dados,md5(dados::text),ajuste_manual INTO v_dados,v_token,v_protegido FROM relatorio_cache WHERE id=p_leitura AND store_id=p_store AND relatorio=p_relatorio AND fim BETWEEN p_inicio AND p_fim;
  IF v_dados IS NULL THEN RAISE EXCEPTION 'Leitura não encontrada neste cliente e período'; END IF;
  IF jsonb_typeof(v_dados)<>'array' THEN RAISE EXCEPTION 'Formato do relatório não permite ajuste por linha'; END IF;
  WITH base AS (SELECT value AS valores,ordinality-1 AS indice FROM jsonb_array_elements(v_dados) WITH ORDINALITY WHERE jsonb_typeof(value)='object' AND (p_busca='' OR value::text ILIKE '%'||p_busca||'%')),
  pagina AS (SELECT p_leitura::text AS id,indice,valores,v_token AS token,v_protegido AS protegido FROM base ORDER BY indice LIMIT 20 OFFSET p_offset)
  SELECT (SELECT count(*) FROM base),coalesce(jsonb_agg(to_jsonb(pagina)),'[]') INTO v_total,v_rows FROM pagina;
 ELSIF p_tipo='diario' THEN
  WITH base AS (SELECT id::text,date::text AS rotulo,department AS detalhe,
   to_jsonb(d)-ARRAY['id','store_id','date','department','tipo_dia','created_at','dia_ativo','ajustes_manuais'] AS valores,
   md5(to_jsonb(d)::text) AS token, ajustes_manuais<>'{}'::jsonb AS protegido
   FROM store_daily_metrics d WHERE store_id=p_store AND date BETWEEN p_inicio AND p_fim AND (p_busca='' OR department ILIKE '%'||p_busca||'%')),
  pagina AS (SELECT * FROM base ORDER BY rotulo,detalhe,id LIMIT 20 OFFSET p_offset)
  SELECT (SELECT count(*) FROM base),coalesce(jsonb_agg(to_jsonb(pagina)),'[]') INTO v_total,v_rows FROM pagina;
 ELSIF p_tipo='mensal' THEN
  WITH base AS (SELECT id::text,year::text||'-'||lpad(month::text,2,'0') AS rotulo,
   jsonb_build_object('faturamento',faturamento,'margem',margem,'meta_faturamento',meta_faturamento,'clientes',clientes,'ticket_medio',ticket_medio) AS valores,
   md5(to_jsonb(d)::text) AS token,ajustes_manuais<>'{}'::jsonb AS protegido
   FROM store_metrics d WHERE store_id=p_store AND make_date(year,month,1) BETWEEN date_trunc('month',p_inicio)::date AND p_fim),
  pagina AS (SELECT * FROM base ORDER BY rotulo,id LIMIT 20 OFFSET p_offset)
  SELECT (SELECT count(*) FROM base),coalesce(jsonb_agg(to_jsonb(pagina)),'[]') INTO v_total,v_rows FROM pagina;
 ELSE RAISE EXCEPTION 'Tipo de dado inválido'; END IF;
 RETURN jsonb_build_object('rows',v_rows,'total',v_total);
END $$;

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
REVOKE ALL ON FUNCTION public.admin_dados_edicao(uuid,text,date,date,text,integer,bigint,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.admin_ajustar_dado_cliente(uuid,text,text,integer,text,numeric,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_dados_edicao(uuid,text,date,date,text,integer,bigint,text),public.admin_ajustar_dado_cliente(uuid,text,text,integer,text,numeric,text,text,boolean) TO authenticated;
