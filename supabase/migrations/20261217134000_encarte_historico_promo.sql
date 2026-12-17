-- =====================================================================================
-- Encarte: historico de promocoes, resposta de venda e regras novas da sugestao
-- Rodar 1x no banco do Hub (chat do Lovable). Idempotente: pode rodar de novo.
-- =====================================================================================

-- 1. Peso novo na nota do produto ------------------------------------------------------
ALTER TABLE public.encarte_regra_faixa
  ADD COLUMN IF NOT EXISTS peso_promo numeric NOT NULL DEFAULT 0.15;
COMMENT ON COLUMN public.encarte_regra_faixa.peso_promo IS
  'Peso da resposta a promocao (venda por dia em oferta / venda por dia normal). A sugestao divide cada peso pela soma dos cinco.';

-- 2. Regras por loja -------------------------------------------------------------------
ALTER TABLE public.encarte_config_loja
  ADD COLUMN IF NOT EXISTS promo_janela_dias integer NOT NULL DEFAULT 180,
  ADD COLUMN IF NOT EXISTS estoque_dinamico_modo text NOT NULL DEFAULT 'prioridade',
  ADD COLUMN IF NOT EXISTS estoque_dinamico_janela_dias integer NOT NULL DEFAULT 28,
  ADD COLUMN IF NOT EXISTS preco_modo text NOT NULL DEFAULT 'calculado',
  ADD COLUMN IF NOT EXISTS familia_criterio text NOT NULL DEFAULT 'tipo',
  ADD COLUMN IF NOT EXISTS usa_preco_clube boolean NOT NULL DEFAULT false;

DO $chk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_estoque_modo_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_estoque_modo_chk
      CHECK (estoque_dinamico_modo IN ('prioridade','filtro'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_preco_modo_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_preco_modo_chk
      CHECK (preco_modo IN ('calculado','ultimo_praticado'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_familia_criterio_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_familia_criterio_chk
      CHECK (familia_criterio IN ('tipo','marca_tipo'));
  END IF;
END
$chk$;

COMMENT ON COLUMN public.encarte_config_loja.promo_janela_dias IS 'Dias de historico de promocao considerados na sugestao';
COMMENT ON COLUMN public.encarte_config_loja.estoque_dinamico_modo IS 'prioridade = so ordena; filtro = so entra produto com entradas - vendas > 0 na janela';
COMMENT ON COLUMN public.encarte_config_loja.estoque_dinamico_janela_dias IS 'Janela do estoque dinamico no modo filtro (4 semanas = 28)';
COMMENT ON COLUMN public.encarte_config_loja.preco_modo IS 'calculado = margem e concorrente; ultimo_praticado = repete o ultimo preco de promocao do produto';
COMMENT ON COLUMN public.encarte_config_loja.familia_criterio IS 'tipo = nao repete o tipo de produto; marca_tipo = pode repetir o tipo se a marca for outra';
COMMENT ON COLUMN public.encarte_config_loja.usa_preco_clube IS 'Loja com dois precos promocionais (oferta e clube/Connect)';

-- 3. Preco clube no item do encarte ------------------------------------------------------
ALTER TABLE public.encarte_item
  ADD COLUMN IF NOT EXISTS preco_clube numeric,
  ADD COLUMN IF NOT EXISTS margem_clube numeric;

-- coluna nova entra no FIM da view (CREATE OR REPLACE nao deixa mudar a ordem das antigas)
CREATE OR REPLACE VIEW public.encarte_historico_itens
WITH (security_invoker = true) AS
SELECT g.store_id, g.id AS encarte_id, g.data_inicio, g.data_fim, g.status,
       i.codigo, i.ean, i.descricao, i.preco_oferta, i.preco_clube
FROM public.encarte_item i
JOIN public.encarte_gerado g ON g.id = i.encarte_id;
GRANT SELECT ON public.encarte_historico_itens TO authenticated;
GRANT SELECT ON public.encarte_historico_itens TO service_role;

-- 4. Promocoes que nao nasceram no Hub -------------------------------------------------
-- Encartes antigos importados de planilha e, quando o ERP tiver tabela de ofertas, as ofertas
-- cadastradas la. Os encartes aprovados no Hub continuam vindo de encarte_historico_itens.
CREATE TABLE IF NOT EXISTS public.encarte_promo_evento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  descricao text,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  preco_oferta numeric,
  preco_clube numeric,
  origem text NOT NULL DEFAULT 'importado',
  nome_encarte text,
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT encarte_promo_evento_origem_chk CHECK (origem IN ('importado','erp')),
  CONSTRAINT encarte_promo_evento_periodo_chk CHECK (data_fim >= data_inicio),
  CONSTRAINT encarte_promo_evento_uk UNIQUE (store_id, codigo, data_inicio, origem)
);
CREATE INDEX IF NOT EXISTS idx_encarte_promo_evento_loja_fim ON public.encarte_promo_evento(store_id, data_fim);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.encarte_promo_evento TO authenticated;
GRANT ALL ON public.encarte_promo_evento TO service_role;
ALTER TABLE public.encarte_promo_evento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "promo_evento_select" ON public.encarte_promo_evento;
CREATE POLICY "promo_evento_select" ON public.encarte_promo_evento
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS "promo_evento_write" ON public.encarte_promo_evento;
CREATE POLICY "promo_evento_write" ON public.encarte_promo_evento
  FOR ALL TO authenticated
  USING (public.encarte_pode_editar(store_id))
  WITH CHECK (public.encarte_pode_editar(store_id));

-- 5. Categorias obrigatorias do encarte ------------------------------------------------
-- store_id NULL = vale para todas as lojas. A regra so e cobrada quando o modelo do encarte
-- tem ao menos uma posicao do departamento informado.
CREATE TABLE IF NOT EXISTS public.encarte_categoria_obrigatoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
  nome text NOT NULL,
  departamento text NOT NULL,
  termos text[] NOT NULL,
  exceto text[] NOT NULL DEFAULT '{}',
  quantidade integer NOT NULL DEFAULT 1,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT encarte_categoria_obrigatoria_qtd_chk CHECK (quantidade >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_encarte_categoria_obrigatoria
  ON public.encarte_categoria_obrigatoria (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.encarte_categoria_obrigatoria TO authenticated;
GRANT ALL ON public.encarte_categoria_obrigatoria TO service_role;
ALTER TABLE public.encarte_categoria_obrigatoria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categoria_obrigatoria_select" ON public.encarte_categoria_obrigatoria;
CREATE POLICY "categoria_obrigatoria_select" ON public.encarte_categoria_obrigatoria
  FOR SELECT TO authenticated
  USING (store_id IS NULL OR public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS "categoria_obrigatoria_write" ON public.encarte_categoria_obrigatoria;
CREATE POLICY "categoria_obrigatoria_write" ON public.encarte_categoria_obrigatoria
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.encarte_categoria_obrigatoria (store_id, nome, departamento, termos, exceto)
SELECT NULL, 'Sabão em pó', 'LIMPEZA',
       ARRAY['SABAO PO','LAVA ROUPAS PO'], ARRAY['LIQUIDO','LIQ','BARRA','PEDRA']
WHERE NOT EXISTS (
  SELECT 1 FROM public.encarte_categoria_obrigatoria WHERE store_id IS NULL AND lower(nome) = lower('Sabão em pó')
);
