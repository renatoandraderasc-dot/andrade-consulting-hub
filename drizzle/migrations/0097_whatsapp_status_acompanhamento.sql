ALTER TABLE public.whatsapp_status_envios
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS dia date,
  ADD COLUMN IF NOT EXISTS tentativas integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamptz NOT NULL DEFAULT now();

UPDATE public.whatsapp_status_envios SET atualizado_em = created_at;

UPDATE public.whatsapp_status_envios
   SET dia = split_part(chave, ':', 2)::date
 WHERE tipo = 'diario' AND chave ~ '^diario:[0-9]{4}-[0-9]{2}-[0-9]{2}:';

UPDATE public.whatsapp_status_envios e
   SET store_id = c.store_id
  FROM public.whatsapp_contatos c
 WHERE c.id = e.contato_id AND e.store_id IS NULL;

CREATE INDEX IF NOT EXISTS whatsapp_status_envios_tipo_dia_idx ON public.whatsapp_status_envios (tipo, dia);
CREATE INDEX IF NOT EXISTS whatsapp_status_envios_store_idx ON public.whatsapp_status_envios (store_id);