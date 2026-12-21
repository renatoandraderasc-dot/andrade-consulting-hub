-- pricing_tributario_piscofins (VR Master / PostgreSQL) - SOMENTE LEITURA - OPCIONAL
-- Tabela de situacoes de PIS/Cofins do VR, para o Hub traduzir o codigo gravado no produto
-- (monofasico, aliquota zero, tributado...). Se a tabela nao existir, a tela usa so o NCM.
SELECT to_jsonb(t) AS linha FROM public.tipopiscofins t
