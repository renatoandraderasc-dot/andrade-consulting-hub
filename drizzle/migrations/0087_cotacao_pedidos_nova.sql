-- Efetivacao do pedido da Cotacao de Fornecedores: o comprador define quantidade e
-- fornecedor por produto, aprova, e o Hub guarda um pedido por fornecedor.

-- Codigo do fornecedor no ERP (no VR Master = id do fornecedor), usado ao gravar o pedido no ERP.
ALTER TABLE public.cotacao_fornecedores ADD COLUMN IF NOT EXISTS codigo_erp text NOT NULL DEFAULT '';

CREATE TABLE public.cotacao_pedidos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cotacao_id uuid NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
 convite_id uuid NOT NULL REFERENCES public.cotacao_convites(id),
 dias_cobertura integer,
 total numeric(14,2) NOT NULL DEFAULT 0,
 aprovado_por uuid NOT NULL DEFAULT auth.uid(),
 aprovado_nome text,
 aprovado_em timestamptz NOT NULL DEFAULT now(),
 erp_pedido text,
 erp_enviado_em timestamptz,
 erp_erro text,
 UNIQUE (cotacao_id, convite_id)
);

CREATE TABLE public.cotacao_pedido_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 pedido_id uuid NOT NULL REFERENCES public.cotacao_pedidos(id) ON DELETE CASCADE,
 cotacao_id uuid NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
 item_id uuid NOT NULL REFERENCES public.cotacao_itens(id),
 quantidade numeric NOT NULL CHECK (quantidade > 0),
 preco numeric(14,4) NOT NULL CHECK (preco > 0),
 sugestao numeric,
 parametros jsonb NOT NULL DEFAULT '{}'::jsonb,
 UNIQUE (cotacao_id, item_id)
);
CREATE INDEX cotacao_pedido_itens_pedido ON public.cotacao_pedido_itens (pedido_id);

-- O comprador so le; quem grava sao as funcoes abaixo (preco sempre vem do que o fornecedor salvou).
GRANT SELECT ON public.cotacao_pedidos, public.cotacao_pedido_itens TO authenticated;
GRANT ALL ON public.cotacao_pedidos, public.cotacao_pedido_itens TO service_role;
ALTER TABLE public.cotacao_pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacao_pedido_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY cotacao_pedidos_leitura ON public.cotacao_pedidos FOR SELECT TO authenticated USING (public.cotacao_tem_acesso(cotacao_id));
CREATE POLICY cotacao_pedido_itens_leitura ON public.cotacao_pedido_itens FOR SELECT TO authenticated USING (public.cotacao_tem_acesso(cotacao_id));
CREATE POLICY demo_production_isolation ON public.cotacao_pedidos AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
CREATE POLICY demo_production_isolation ON public.cotacao_pedido_itens AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());

-- p_itens: [{ "item_id": uuid, "convite_id": uuid, "quantidade": numero, "sugestao": numero|null, "parametros": {...} }]
-- Aprova (ou reaprova) o pedido: um pedido por fornecedor, preco = o que o fornecedor salvou.
-- Tudo ou nada. Encerra a cotacao. Recusa se algum pedido ja foi gravado no ERP.
CREATE OR REPLACE FUNCTION public.cotacao_aprovar_pedido(p_cotacao_id uuid, p_dias_cobertura integer, p_aprovado_nome text, p_itens jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sem_preco integer; v_pedidos integer; v_itens integer; v_total numeric;
BEGIN
  IF public.is_demo_account() OR NOT public.cotacao_tem_acesso(p_cotacao_id) THEN
    RAISE EXCEPTION 'Sem acesso a esta cotação.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Lista de itens inválida.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cotacao_pedidos WHERE cotacao_id = p_cotacao_id AND erp_pedido IS NOT NULL) THEN
    RAISE EXCEPTION 'Este pedido já foi gravado no ERP e não pode mais ser alterado pelo Hub.' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE _ped_entrada ON COMMIT DROP AS
  SELECT DISTINCT ON (i.id) i.id AS item_id, v.id AS convite_id,
         (e->>'quantidade')::numeric AS quantidade,
         nullif(e->>'sugestao', '')::numeric AS sugestao,
         coalesce(e->'parametros', '{}'::jsonb) AS parametros,
         p.preco
    FROM jsonb_array_elements(p_itens) AS e
    JOIN public.cotacao_itens i ON i.id::text = e->>'item_id' AND i.cotacao_id = p_cotacao_id
    JOIN public.cotacao_convites v ON v.id::text = e->>'convite_id' AND v.cotacao_id = p_cotacao_id
    LEFT JOIN public.cotacao_precos p ON p.convite_id = v.id AND p.item_id = i.id
   WHERE (e->>'quantidade') ~ '^[0-9]{1,9}(\.[0-9]{1,4})?$' AND (e->>'quantidade')::numeric > 0;

  SELECT count(*) FILTER (WHERE preco IS NULL), count(*) INTO v_sem_preco, v_itens FROM _ped_entrada;
  IF v_itens = 0 THEN
    RAISE EXCEPTION 'Informe a quantidade de pelo menos um produto.' USING ERRCODE = '22023';
  END IF;
  IF v_sem_preco > 0 THEN
    RAISE EXCEPTION 'Há % produto(s) atribuído(s) a fornecedor que não informou preço.', v_sem_preco USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.cotacao_pedidos WHERE cotacao_id = p_cotacao_id;
  INSERT INTO public.cotacao_pedidos (cotacao_id, convite_id, dias_cobertura, total, aprovado_nome)
  SELECT p_cotacao_id, convite_id, p_dias_cobertura, round(sum(quantidade * preco), 2), p_aprovado_nome
    FROM _ped_entrada GROUP BY convite_id;
  INSERT INTO public.cotacao_pedido_itens (pedido_id, cotacao_id, item_id, quantidade, preco, sugestao, parametros)
  SELECT pd.id, p_cotacao_id, e.item_id, e.quantidade, e.preco, e.sugestao, e.parametros
    FROM _ped_entrada e JOIN public.cotacao_pedidos pd ON pd.cotacao_id = p_cotacao_id AND pd.convite_id = e.convite_id;
  DROP TABLE _ped_entrada;

  UPDATE public.cotacoes SET status = 'encerrada', encerrada_em = coalesce(encerrada_em, now()) WHERE id = p_cotacao_id;
  SELECT count(*), coalesce(sum(total), 0) INTO v_pedidos, v_total FROM public.cotacao_pedidos WHERE cotacao_id = p_cotacao_id;
  RETURN jsonb_build_object('ok', true, 'pedidos', v_pedidos, 'itens', v_itens, 'total', v_total);
END;
$$;

CREATE OR REPLACE FUNCTION public.cotacao_desfazer_aprovacao(p_cotacao_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_demo_account() OR NOT public.cotacao_tem_acesso(p_cotacao_id) THEN
    RAISE EXCEPTION 'Sem acesso a esta cotação.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cotacao_pedidos WHERE cotacao_id = p_cotacao_id AND erp_pedido IS NOT NULL) THEN
    RAISE EXCEPTION 'Este pedido já foi gravado no ERP e não pode mais ser desfeito pelo Hub.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.cotacao_pedidos WHERE cotacao_id = p_cotacao_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cotacao_aprovar_pedido(uuid, integer, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cotacao_desfazer_aprovacao(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cotacao_aprovar_pedido(uuid, integer, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cotacao_desfazer_aprovacao(uuid) TO authenticated;
