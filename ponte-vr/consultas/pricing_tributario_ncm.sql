-- pricing_tributario_ncm (VR Master / PostgreSQL) - SOMENTE LEITURA - OPCIONAL
-- Tabela de NCM do VR, usada so quando o produto guarda id_ncm em vez do codigo.
SELECT to_jsonb(n) AS linha FROM public.ncm n
