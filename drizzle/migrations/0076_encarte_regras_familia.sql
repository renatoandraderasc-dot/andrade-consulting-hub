ALTER TABLE public.encarte_config_loja
  ADD COLUMN IF NOT EXISTS familia_escopo text NOT NULL DEFAULT 'encarte',
  ADD COLUMN IF NOT EXISTS familia_sem_opcao text NOT NULL DEFAULT 'pendente';
ALTER TABLE public.encarte_config_loja
  ADD CONSTRAINT encarte_config_loja_familia_escopo_chk CHECK (familia_escopo IN ('encarte','face','desligado')),
  ADD CONSTRAINT encarte_config_loja_familia_sem_opcao_chk CHECK (familia_sem_opcao IN ('pendente','repetir'));
COMMENT ON COLUMN public.encarte_config_loja.familia_escopo IS 'Onde a sugestao nao repete familia: encarte inteiro, mesma face ou desligado';
COMMENT ON COLUMN public.encarte_config_loja.familia_sem_opcao IS 'Sem familia diferente disponivel: deixar pendente ou repetir com alerta';