-- INVENTARIO DE 31/12 - copia guardada da posicao de estoque de cada loja numa data.
-- O Hub so guarda a ultima leitura de estoque_atual de cada loja; esta tabela congela a leitura do
-- dia do inventario (31/12/2026 e 28/02/2027), para qualquer sistema que responda estoque_atual.
-- Aditiva; pode rodar de novo. Sem ela, a tela entrega as posicoes so em Excel e avisa.
-- itens (jsonb): lista de [codigo, ean, descricao, departamento, estoque, custo, valor].
CREATE TABLE IF NOT EXISTS public.inventario_posicao (
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  data date NOT NULL,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  resumo jsonb NOT NULL DEFAULT '{}'::jsonb,
  lido_em timestamptz NOT NULL DEFAULT now(),
  salvo_por uuid,
  PRIMARY KEY (store_id, data)
);
COMMENT ON TABLE public.inventario_posicao IS 'Inventario de 31/12: posicao de estoque por produto guardada no dia do inventario (leitura de estoque_atual da loja), uma linha por loja e data';

GRANT SELECT, INSERT, UPDATE ON public.inventario_posicao TO authenticated;
GRANT ALL ON public.inventario_posicao TO service_role;
ALTER TABLE public.inventario_posicao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inventario_posicao_select ON public.inventario_posicao;
CREATE POLICY inventario_posicao_select ON public.inventario_posicao FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS inventario_posicao_insert ON public.inventario_posicao;
CREATE POLICY inventario_posicao_insert ON public.inventario_posicao FOR INSERT TO authenticated WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS inventario_posicao_update ON public.inventario_posicao;
CREATE POLICY inventario_posicao_update ON public.inventario_posicao FOR UPDATE TO authenticated USING (public.tem_acesso_loja(store_id)) WITH CHECK (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS demo_production_isolation ON public.inventario_posicao;
CREATE POLICY demo_production_isolation ON public.inventario_posicao AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account());
