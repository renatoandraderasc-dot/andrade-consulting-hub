ALTER TABLE public.escala_funcionarios
  ADD COLUMN IF NOT EXISTS folgas_preferidas smallint[] NOT NULL DEFAULT '{}';
ALTER TABLE public.escala_funcionarios
  ADD CONSTRAINT escala_funcionarios_folgas_preferidas_check
  CHECK (folgas_preferidas <@ ARRAY[0,1,2,3,4,5,6]::smallint[]);