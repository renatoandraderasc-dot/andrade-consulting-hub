-- Lancamentos do iShop (Alterdata) na Controladoria. Primeiro cliente: Galpao da Cerveja.
--
-- 1. A importacao horaria passa a enviar o codigo da loja para pontes ALTERDATA,
--    porque as consultas do iShop filtram por loja (0 = todas). Os demais sistemas
--    continuam chamando a ponte exatamente como antes.
-- 2. De-para das naturezas de lancamento do iShop para as contas da Controladoria.
--    O codigo do tipo e o mesmo calculado pela consulta pagamentos_periodo da ponte:
--    os 7 primeiros digitos do md5 do nome da natureza, so com letras e numeros.
-- 3. Liga as conexoes ALTERDATA, que estavam desligadas.

CREATE OR REPLACE FUNCTION public.importar_lancamentos_vr(p_store_id uuid, p_inicio date, p_fim date, p_user_id uuid DEFAULT NULL)
RETURNS TABLE(linhas integer, gravados integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_cfg public.store_vr_config%ROWTYPE; v_url text; v_resp extensions.http_response;
  v_json jsonb; v_user uuid; v_lin integer := 0; v_grav integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'acesso negado';
  END IF;

  SELECT * INTO v_cfg FROM public.store_vr_config WHERE store_id = p_store_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'loja sem conexao VR cadastrada'; END IF;

  v_user := COALESCE(p_user_id, auth.uid(),
                     (SELECT user_id FROM public.user_roles WHERE role = 'admin' LIMIT 1));
  IF v_user IS NULL THEN RAISE EXCEPTION 'sem usuario para atribuir os lancamentos'; END IF;

  v_url := rtrim(v_cfg.api_url, '/') || '/relatorios/pagamentos_periodo?inicio='
        || p_inicio || '&fim=' || p_fim || '&chave=' || extensions.urlencode(v_cfg.api_key);
  -- iShop (Alterdata): as consultas filtram por loja, entao o codigo da loja vai junto.
  IF upper(COALESCE(v_cfg.sistema, 'VR')) = 'ALTERDATA' AND NULLIF(trim(v_cfg.codigo_loja::text), '') IS NOT NULL THEN
    v_url := v_url || '&loja=' || extensions.urlencode(trim(v_cfg.codigo_loja::text));
  END IF;

  SELECT * INTO v_resp FROM extensions.http((
    'GET', v_url,
    ARRAY[extensions.http_header('ngrok-skip-browser-warning','true')],
    NULL, NULL)::extensions.http_request);

  IF v_resp.status <> 200 THEN
    RAISE EXCEPTION 'API VR % : %', v_resp.status, left(v_resp.content, 200);
  END IF;

  v_json := v_resp.content::jsonb;
  SELECT jsonb_array_length(v_json) INTO v_lin;

  WITH linhas AS (SELECT l FROM jsonb_array_elements(v_json) AS l),
  prep AS (
    SELECT (l->>'data_pagamento')::date AS data,
           COALESCE((l->>'valor_pago')::numeric, 0) AS valor,
           NULLIF(l->>'id_tipo','')::int AS id_tipo,
           l->>'fornecedor' AS fornecedor, l->>'documento' AS documento,
           l->>'observacao' AS observacao,
           NULLIF(l->>'ref','') AS ref_api,
           md5(concat_ws('|',
                 COALESCE(l->>'data_pagamento',''), COALESCE(l->>'documento',''),
                 COALESCE(l->>'fornecedor',''), COALESCE(l->>'valor_pago',''),
                 COALESCE(l->>'id_tipo',''))) AS chave
    FROM linhas WHERE COALESCE(l->>'origem','') <> 'TRANSFERENCIA'
  ), comref AS (
    SELECT p.*,
           COALESCE(p.ref_api,
                    p.chave || '-' || row_number() OVER (PARTITION BY p.chave)) AS ref
    FROM prep p
  ), dedup AS (
    SELECT DISTINCT ON (ref) * FROM comref WHERE ref IS NOT NULL
  ), classif AS (
    SELECT p.*,
      COALESCE((SELECT m.tipo FROM public.vr_lancamento_map m
                 WHERE m.id_tipo = p.id_tipo AND m.store_id = p_store_id LIMIT 1),
               (SELECT m.tipo FROM public.vr_lancamento_map m
                 WHERE m.id_tipo = p.id_tipo AND m.store_id IS NULL LIMIT 1)) AS tipo,
      COALESCE((SELECT m.subtipo FROM public.vr_lancamento_map m
                 WHERE m.id_tipo = p.id_tipo AND m.store_id = p_store_id LIMIT 1),
               (SELECT m.subtipo FROM public.vr_lancamento_map m
                 WHERE m.id_tipo = p.id_tipo AND m.store_id IS NULL LIMIT 1)) AS subtipo
    FROM dedup p
  ), ins AS (
    INSERT INTO public.lancamentos
      (store_id, user_id, data, competencia_mes, competencia_ano, tipo, subtipo,
       descricao, valor, observacao, status, origem, origem_ref)
    SELECT p_store_id, v_user, c.data,
           EXTRACT(MONTH FROM c.data)::int, EXTRACT(YEAR FROM c.data)::int,
           COALESCE(c.tipo, 'Despesas'), COALESCE(c.subtipo, 'OUTROS'),
           left(concat_ws(' · ', NULLIF(c.fornecedor,''),
                CASE WHEN c.documento IS NOT NULL THEN 'Doc ' || c.documento END,
                NULLIF(c.observacao,'')), 300),
           round(c.valor, 2),
           CASE WHEN c.tipo IS NULL THEN 'NAO CLASSIFICADO — tipo VR ' || COALESCE(c.id_tipo::text,'-') END,
           'ativo', 'VR', c.ref
    FROM classif c
    ON CONFLICT (store_id, origem, origem_ref) WHERE origem_ref IS NOT NULL
    DO UPDATE SET
      data = EXCLUDED.data, competencia_mes = EXCLUDED.competencia_mes,
      competencia_ano = EXCLUDED.competencia_ano, tipo = EXCLUDED.tipo,
      subtipo = EXCLUDED.subtipo, descricao = EXCLUDED.descricao,
      valor = EXCLUDED.valor, observacao = EXCLUDED.observacao, updated_at = now()
    RETURNING 1
  )
  SELECT count(*)::int INTO v_grav FROM ins;

  RETURN QUERY SELECT v_lin, v_grav;
END; $function$;

INSERT INTO public.vr_lancamento_map (store_id, id_tipo, tipo, subtipo, descricao_vr)
SELECT c.store_id,
       ('x' || substr(md5(regexp_replace(upper(v.nome), '[^A-Z0-9]', '', 'g')), 1, 7))::bit(28)::int,
       v.tipo, v.subtipo, v.nome
FROM public.store_vr_config c
CROSS JOIN (VALUES
    ('FORNECEDOR', 'Compra do Mês', 'COMPRA DO MÊS'),
    ('ALUGUEL', 'Despesas', 'ALUGUEL COM TERCEIROS (PREDIAL)'),
    ('FREELANCER - HORAS FUNCIONARIOS', 'Despesas', 'DIARISTA'),
    ('SERVIÇOS JURIDICOS', 'Despesas', 'ADVOCACIA'),
    ('SERVIÇOS DE ENTREGA', 'Despesas', 'FRETEIROS / ENTREGAS / BUSCAS MERCADORIAS'),
    ('CONTABILIDADE', 'Despesas', 'CONTABILIDADE'),
    ('ACORDO COM BANCOS', 'Despesas', 'OUTROS'),
    ('SISTEMA ALTERDATA', 'Despesas', 'TI'),
    ('IMPOSTOS - ICMS', 'Impostos', 'ICMS'),
    ('TAXAS E TARIFAS OPERADORA DE CARTAO', 'Despesas', 'TARIFAS/MANUTENÇÃO DE CONTA'),
    ('SERVICOS DE CONSULTORIA', 'Despesas', 'CONSULTORIA - MENSALIDADE'),
    ('SEGUROS', 'Despesas', 'OUTROS'),
    ('ENERGIA ELETRICA', 'Despesas', 'ENERGIA ELÉTRICA'),
    ('MATERIAL DE HIGIENE E LIMPEZA', 'Despesas', 'OUTROS'),
    ('MANUTENCAO DE MAQUINAS E EQUIPAMENTOS', 'Despesas', 'OUTRAS DESPESAS (ADMINISTRATIVA)'),
    ('TELEFONIA E INTERNET', 'Despesas', 'INTERNET'),
    ('DESPESAS COM ASSINTURAS', 'Despesas', 'OUTROS'),
    ('AGUA E ESGOTO', 'Despesas', 'ÁGUA E ESGOTO'),
    ('NEGOCIAÇÃO DE EMPRESTIMOS ANTIGOS', 'Despesas', 'EMPRÉSTIMOS'),
    ('DESPESAS PESSOAIS', 'Despesas', 'OUTROS'),
    ('MARKETING', 'Despesas', 'PUBLICIDADE'),
    ('IMPOSTOS', 'Impostos', 'OUTROS IMPOSTOS (S/ VENDA)'),
    ('IMPOSTOS - PIS E COFINS', 'Impostos', 'PIS'),
    ('IMPOSTOS - IRPJ', 'Impostos', '8 | IRPJ + CSLL'),
    ('DESPESAS VARIAVEIS', 'Despesas', 'OUTROS'),
    ('DESPESAS COM VEICULOS', 'Despesas', 'OUTROS'),
    ('AMARANTE GESTAO DE BENS', 'Despesas', 'OUTROS'),
    ('DESPESAS BANCARIAS', 'Despesas', 'TARIFAS/MANUTENÇÃO DE CONTA'),
    ('COMBUSTIVEL', 'Despesas', 'COMBUSTÍVEIS E LUBRIFICANTES'),
    ('DEVOLUCAO DE VENDAS DE MERCADORIAS', 'Despesas', 'OUTROS'),
    ('DESCONTO MERCADORIA', 'Despesas', 'OUTROS')

) AS v(nome, tipo, subtipo)
WHERE upper(c.sistema) = 'ALTERDATA'
ON CONFLICT (store_id, id_tipo) WHERE store_id IS NOT NULL DO NOTHING;

UPDATE public.store_vr_config
   SET enabled = true
 WHERE upper(sistema) = 'ALTERDATA'
   AND enabled = false;
