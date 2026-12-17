-- =====================================================================================
-- OVERPRICING - reajuste temporario de precos programado no ERP (VR Master)
-- Migration aditiva. Nao apaga nada. Pode rodar de novo.
--
-- O Hub nao altera preco de venda. Ele envia produtos e precos para a fila da Administracao de Preco
-- em Lote do VR (administracaoprecolote), no usuario do VR escolhido por loja; o preco muda quando
-- alguem efetiva o lote na tela do VR Master, no inicio e no retorno da campanha.
--
-- Leitura: quem tem acesso a loja. Gravacao: somente as funcoes overpricing e
-- overpricing-executar (service role), que conferem permissao, regras e deixam auditoria.
-- =====================================================================================

-- 1. Configuracao por loja -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.overpricing_config (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  gravacao_habilitada boolean NOT NULL DEFAULT false,
  limite_reajuste_pct numeric(6,2) NOT NULL DEFAULT 15,
  margem_minima_pct numeric(6,2),
  margem_maxima_pct numeric(6,2),
  hora_programacao integer NOT NULL DEFAULT 6,
  vr_usuario_lote integer,
  vr_usuario_nome text,
  produtos_protegidos text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT overpricing_config_usuario_chk CHECK (vr_usuario_lote IS NULL OR vr_usuario_lote > 0),
  CONSTRAINT overpricing_config_limite_chk CHECK (limite_reajuste_pct > 0 AND limite_reajuste_pct <= 100),
  CONSTRAINT overpricing_config_hora_chk CHECK (hora_programacao BETWEEN 0 AND 23)
);
-- Para quem ja tinha aplicado a primeira versao desta migration.
ALTER TABLE public.overpricing_config
  ADD COLUMN IF NOT EXISTS vr_usuario_lote integer,
  ADD COLUMN IF NOT EXISTS vr_usuario_nome text;

ALTER TABLE public.overpricing_config ALTER COLUMN hora_programacao SET DEFAULT 6;
COMMENT ON COLUMN public.overpricing_config.gravacao_habilitada IS 'false = nenhuma campanha desta loja pode ser aprovada nem envia lote ao ERP. Ligar so depois do teste com 1 produto';
COMMENT ON COLUMN public.overpricing_config.hora_programacao IS 'Hora (Brasilia) a partir da qual o Hub envia o lote ao VR, no dia de inicio e no dia seguinte ao termino da campanha';
COMMENT ON COLUMN public.overpricing_config.vr_usuario_lote IS 'Codigo do usuario do VR (public.usuario.id no ERP da loja) cuja fila de Administracao de Preco em Lote recebe os produtos do Overpricing';
COMMENT ON COLUMN public.overpricing_config.produtos_protegidos IS 'Codigos de produto que nunca entram em campanha (estrategicos / sensiveis a preco)';

-- 2. Campanhas -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.overpricing_campanhas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  nome text NOT NULL,
  descricao text,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  status text NOT NULL DEFAULT 'rascunho',
  tipo_reajuste text NOT NULL DEFAULT 'percentual',
  regra_retorno text NOT NULL DEFAULT 'original',
  responsavel uuid,
  responsavel_nome text,
  aprovado_por uuid,
  aprovado_nome text,
  aprovado_em timestamptz,
  cancelado_por uuid,
  cancelado_em timestamptz,
  ultimo_erro text,
  falhas_seguidas integer NOT NULL DEFAULT 0,
  ultima_execucao timestamptz,
  executando_ate timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT overpricing_campanhas_datas_chk CHECK (data_fim >= data_inicio),
  CONSTRAINT overpricing_campanhas_status_chk CHECK (status IN (
    'rascunho','aguardando_aprovacao','programada','em_execucao','ativa','encerrando',
    'encerrada','cancelada','executada_parcialmente','erro_integracao','erro_retorno')),
  CONSTRAINT overpricing_campanhas_tipo_chk CHECK (tipo_reajuste IN ('percentual','valor_fixo','manual','margem','sugestao')),
  CONSTRAINT overpricing_campanhas_retorno_chk CHECK (regra_retorno IN ('original','atual','definido'))
);
COMMENT ON COLUMN public.overpricing_campanhas.regra_retorno IS 'original = volta ao preco lido no ERP antes de aplicar; atual = se o preco foi alterado fora da campanha, mantem o que estiver no ERP; definido = volta ao preco de retorno informado em cada item';
COMMENT ON COLUMN public.overpricing_campanhas.executando_ate IS 'Trava de execucao: enquanto estiver no futuro, outra execucao nao pega a campanha';
CREATE INDEX IF NOT EXISTS idx_overpricing_campanhas_loja ON public.overpricing_campanhas (store_id, data_inicio DESC);
CREATE INDEX IF NOT EXISTS idx_overpricing_campanhas_status ON public.overpricing_campanhas (status);

-- 3. Itens (produto x loja da campanha, cada um com o proprio status) --------------------
CREATE TABLE IF NOT EXISTS public.overpricing_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campanha_id uuid NOT NULL REFERENCES public.overpricing_campanhas(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  ean text,
  descricao text,
  m1 text, m2 text, m3 text,
  custo numeric(14,4),
  preco_original numeric(14,2) NOT NULL,
  preco_programado numeric(14,2) NOT NULL,
  preco_retorno_definido numeric(14,2),
  preco_erp_antes numeric(14,2),
  preco_retorno_aplicado numeric(14,2),
  preco_erp_ultimo numeric(14,2),
  status text NOT NULL DEFAULT 'pendente',
  observacao text,
  tentativas integer NOT NULL DEFAULT 0,
  programado_em timestamptz,
  confirmado_em timestamptz,
  retorno_programado_em timestamptz,
  encerrado_em timestamptz,
  conferido_em timestamptz,
  CONSTRAINT overpricing_itens_uk UNIQUE (campanha_id, codigo),
  CONSTRAINT overpricing_itens_precos_chk CHECK (preco_original > 0 AND preco_programado > 0),
  CONSTRAINT overpricing_itens_status_chk CHECK (status IN (
    'pendente','programado','ativo','divergente','conflito','retorno_programado',
    'encerrado','erro','erro_retorno','cancelado'))
);
COMMENT ON COLUMN public.overpricing_itens.preco_original IS 'Preco de venda mostrado na simulacao, quando a campanha foi montada';
COMMENT ON COLUMN public.overpricing_itens.preco_erp_antes IS 'Preco de venda lido no ERP no momento em que o Hub enviou o lote; e para ele que a regra "original" retorna';
COMMENT ON COLUMN public.overpricing_itens.status IS 'programado = lote enviado ao VR, aguardando efetivacao; retorno_programado = lote de retorno enviado, aguardando efetivacao';
CREATE INDEX IF NOT EXISTS idx_overpricing_itens_campanha ON public.overpricing_itens (campanha_id);
CREATE INDEX IF NOT EXISTS idx_overpricing_itens_loja_codigo ON public.overpricing_itens (store_id, codigo);

-- 4. Auditoria (so recebe linhas novas) --------------------------------------------------
CREATE TABLE IF NOT EXISTS public.overpricing_eventos (
  id bigserial PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  campanha_id uuid REFERENCES public.overpricing_campanhas(id) ON DELETE SET NULL,
  campanha_nome text,
  codigo text,
  tipo text NOT NULL,
  mensagem text,
  detalhe jsonb NOT NULL DEFAULT '{}'::jsonb,
  usuario uuid,
  usuario_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_overpricing_eventos_loja ON public.overpricing_eventos (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_overpricing_eventos_campanha ON public.overpricing_eventos (campanha_id, created_at DESC);

-- 5. Acesso -----------------------------------------------------------------------------
GRANT SELECT ON public.overpricing_config, public.overpricing_campanhas, public.overpricing_itens, public.overpricing_eventos TO authenticated;
GRANT ALL ON public.overpricing_config, public.overpricing_campanhas, public.overpricing_itens, public.overpricing_eventos TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.overpricing_eventos_id_seq TO service_role;

ALTER TABLE public.overpricing_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overpricing_campanhas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overpricing_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overpricing_eventos ENABLE ROW LEVEL SECURITY;

DO $pol$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['overpricing_config','overpricing_campanhas','overpricing_itens','overpricing_eventos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.tem_acesso_loja(store_id))', t || '_select', t);
    EXECUTE format('DROP POLICY IF EXISTS demo_production_isolation ON public.%I', t);
    EXECUTE format('CREATE POLICY demo_production_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT public.is_demo_account()) WITH CHECK (NOT public.is_demo_account())', t);
  END LOOP;
END
$pol$;
