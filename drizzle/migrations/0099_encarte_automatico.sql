-- =====================================================================================
-- ENCARTE AUTOMATICO - migration aditiva (rodar DEPOIS da 01-migration-historico-promo.sql)
-- Nao apaga nada. Pode rodar de novo.
--   1) Nao repetir: rigido, por familia (marca + tipo) e olhando os encartes ja montados
--      para datas futuras
--   2) Capa so com produto de giro alto
--   3) Regras de produto por texto: nunca entra / so na semana / so no fim de semana,
--      valendo para o encarte todo ou so para a capa ou o verso
--   4) Agenda: o Hub gera o rascunho sozinho, alguns dias antes
-- Com os valores padrao, nenhuma loja muda de comportamento.
-- =====================================================================================

-- 1 e 2. Configuracao da loja ----------------------------------------------------------
ALTER TABLE public.encarte_config_loja
  ADD COLUMN IF NOT EXISTS nao_repetir_rigido boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS nao_repetir_criterio text NOT NULL DEFAULT 'codigo',
  ADD COLUMN IF NOT EXISTS nao_repetir_futuros boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS capa_giro_top_pct integer,
  ADD COLUMN IF NOT EXISTS gerar_automatico boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gerar_dias_antes integer NOT NULL DEFAULT 2;

DO $chk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_nao_repetir_criterio_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_nao_repetir_criterio_chk
      CHECK (nao_repetir_criterio IN ('codigo','marca_tipo'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_capa_giro_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_capa_giro_chk
      CHECK (capa_giro_top_pct IS NULL OR capa_giro_top_pct BETWEEN 1 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'encarte_config_loja_gerar_dias_chk') THEN
    ALTER TABLE public.encarte_config_loja ADD CONSTRAINT encarte_config_loja_gerar_dias_chk
      CHECK (gerar_dias_antes BETWEEN 0 AND 14);
  END IF;
END
$chk$;

COMMENT ON COLUMN public.encarte_config_loja.nao_repetir_rigido IS 'true = a janela de nao repetir nunca e relaxada; sem opcao, a posicao fica pendente';
COMMENT ON COLUMN public.encarte_config_loja.nao_repetir_criterio IS 'codigo = bloqueia o mesmo codigo; marca_tipo = bloqueia tambem a mesma marca e tipo (outra fragrancia ou sabor)';
COMMENT ON COLUMN public.encarte_config_loja.nao_repetir_futuros IS 'true = tambem nao repete o que ja esta em encarte montado para depois deste';
COMMENT ON COLUMN public.encarte_config_loja.capa_giro_top_pct IS 'Capa so aceita produto entre os X% de maior venda do departamento da posicao. Nulo = sem corte';
COMMENT ON COLUMN public.encarte_config_loja.gerar_automatico IS 'true = o Hub gera o rascunho do encarte sozinho pela agenda da loja';
COMMENT ON COLUMN public.encarte_config_loja.gerar_dias_antes IS 'Quantos dias antes do inicio o rascunho e gerado';

-- 3. Regras de produto por texto -------------------------------------------------------
-- store_id NULL = vale para todas as lojas.
-- acao:  nunca            = o produto nao entra
--        so_semana        = so entra em encarte de segunda a sexta (fica fora do fim de semana)
--        so_fim_de_semana = so entra em encarte que pega sabado ou domingo
-- face:  NULL = encarte todo; 'capa' ou 'verso' = a regra so vale para aquela face
-- departamento: NULL = qualquer; preenchido = so produtos daquele departamento
CREATE TABLE IF NOT EXISTS public.encarte_regra_produto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
  nome text NOT NULL,
  acao text NOT NULL DEFAULT 'nunca',
  face text,
  departamento text,
  termos text[] NOT NULL,
  exceto text[] NOT NULL DEFAULT '{}',
  ativo boolean NOT NULL DEFAULT true,
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT encarte_regra_produto_acao_chk CHECK (acao IN ('nunca','so_semana','so_fim_de_semana')),
  CONSTRAINT encarte_regra_produto_face_chk CHECK (face IS NULL OR face IN ('capa','verso')),
  CONSTRAINT encarte_regra_produto_termos_chk CHECK (cardinality(termos) >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_encarte_regra_produto
  ON public.encarte_regra_produto (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.encarte_regra_produto TO authenticated;
GRANT ALL ON public.encarte_regra_produto TO service_role;
ALTER TABLE public.encarte_regra_produto ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "regra_produto_select" ON public.encarte_regra_produto;
CREATE POLICY "regra_produto_select" ON public.encarte_regra_produto
  FOR SELECT TO authenticated
  USING (store_id IS NULL OR public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS "regra_produto_write" ON public.encarte_regra_produto;
CREATE POLICY "regra_produto_write" ON public.encarte_regra_produto
  FOR ALL TO authenticated
  USING (CASE WHEN store_id IS NULL THEN public.has_role(auth.uid(), 'admin'::app_role)
              ELSE public.encarte_pode_editar(store_id) END)
  WITH CHECK (CASE WHEN store_id IS NULL THEN public.has_role(auth.uid(), 'admin'::app_role)
                   ELSE public.encarte_pode_editar(store_id) END);

-- 4. Agenda de geracao automatica ------------------------------------------------------
-- Uma linha por encarte recorrente da loja: qual modelo usar e em que dias da semana ele vale.
-- dia_semana_inicio / dia_semana_fim: 0 = domingo ... 6 = sabado (sexta a domingo = 5 e 0).
CREATE TABLE IF NOT EXISTS public.encarte_agenda_loja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  nome text NOT NULL,
  modelo_id uuid NOT NULL,
  calendario_id uuid,
  dia_semana_inicio integer NOT NULL,
  dia_semana_fim integer NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  ultima_geracao date,
  ultimo_erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT encarte_agenda_loja_dias_chk CHECK (dia_semana_inicio BETWEEN 0 AND 6 AND dia_semana_fim BETWEEN 0 AND 6),
  CONSTRAINT encarte_agenda_loja_uk UNIQUE (store_id, nome)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.encarte_agenda_loja TO authenticated;
GRANT ALL ON public.encarte_agenda_loja TO service_role;
ALTER TABLE public.encarte_agenda_loja ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agenda_loja_select" ON public.encarte_agenda_loja;
CREATE POLICY "agenda_loja_select" ON public.encarte_agenda_loja
  FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id));
DROP POLICY IF EXISTS "agenda_loja_write" ON public.encarte_agenda_loja;
CREATE POLICY "agenda_loja_write" ON public.encarte_agenda_loja
  FOR ALL TO authenticated
  USING (public.encarte_pode_editar(store_id))
  WITH CHECK (public.encarte_pode_editar(store_id));

-- Marca no encarte que ele nasceu da agenda (a tela avisa "gerado automaticamente")
ALTER TABLE public.encarte_gerado
  ADD COLUMN IF NOT EXISTS gerado_automatico boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agenda_id uuid;
