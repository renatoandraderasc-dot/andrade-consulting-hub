ALTER TABLE public.recebimento_config
  ADD COLUMN IF NOT EXISTS xml_origem text NOT NULL DEFAULT 'erp' CHECK (xml_origem IN ('erp','upload')),
  ADD COLUMN IF NOT EXISTS usa_pedido boolean NOT NULL DEFAULT true;
ALTER TABLE public.recebimentos ADD COLUMN IF NOT EXISTS xml_nfe text;