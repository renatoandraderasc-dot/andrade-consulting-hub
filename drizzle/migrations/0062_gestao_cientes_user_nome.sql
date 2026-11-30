ALTER TABLE public.produtos_gestao_cientes
  ADD COLUMN IF NOT EXISTS user_nome text;

UPDATE public.produtos_gestao_cientes AS c
SET user_nome = p.full_name
FROM public.profiles AS p
WHERE p.user_id = c.user_id
  AND NULLIF(BTRIM(p.full_name), '') IS NOT NULL
  AND (c.user_nome IS NULL OR BTRIM(c.user_nome) = '');