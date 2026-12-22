-- inventario_abertura_unidades (VR Master / PostgreSQL) - SOMENTE LEITURA - OPCIONAL
-- Tabela de unidades (tipo de embalagem) do VR, para o Hub escrever a sigla da unidade no Bloco H.
-- Se a tabela nao existir, o arquivo sai com UN e a tela avisa.
SELECT to_jsonb(t) AS linha FROM public.tipoembalagem t
