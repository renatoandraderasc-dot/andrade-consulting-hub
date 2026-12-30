-- _diag_inventario | Director (SQL Server) - Supermercado Santa Izabel
-- SOMENTE LEITURA. Conferencia das premissas das consultas do inventario (rodar uma vez depois de
-- instalar). Uma linha por verificacao: verificacao, chave, valor.
-- params: loja (0 = todas)
-- A ponte troca cada {{nome}} por um parametro: NAO usar DECLARE para eles.
WITH saldo AS (
  SELECT r.DFid_unidade_item_estoque AS id_unidade, r.DFid_tipo_estoque AS id_tipo, SUM(r.DFquantidade_Atual) AS quantidade
  FROM dbo.TBresumo_estoque r
  WHERE ({{loja}} = 0 OR r.DFcod_empresa = {{loja}})
  GROUP BY r.DFid_unidade_item_estoque, r.DFid_tipo_estoque
),
ultimo_hist AS (
  SELECT x.id_unidade, x.id_tipo, x.quantidade
  FROM (
    SELECT h.DFid_unidade_item_estoque AS id_unidade, h.DFid_tipo_estoque AS id_tipo, h.Dfquantidade_Atual AS quantidade,
           ROW_NUMBER() OVER (PARTITION BY h.DFid_unidade_item_estoque, h.DFid_tipo_estoque
                              ORDER BY h.DFdata_alteracao DESC, h.DFid_historico_estoque DESC) AS rn
    FROM dbo.TBhistorico_estoque h
    WHERE ({{loja}} = 0 OR h.DFcod_empresa = {{loja}})
  ) x
  WHERE x.rn = 1
)
SELECT 'tipo_estoque' AS verificacao,
       CONCAT(t.DFid_tipo_estoque, ' ', LTRIM(RTRIM(t.DFdescricao)), CASE WHEN t.DFestoque_troca = 1 THEN ' (troca)' ELSE '' END) AS chave,
       CONCAT(COUNT(CASE WHEN s.quantidade <> 0 THEN 1 END), ' unidades com saldo, soma ', CAST(ISNULL(SUM(s.quantidade), 0) AS decimal(18,3))) AS valor
FROM dbo.TBtipo_estoque t
LEFT JOIN saldo s ON s.id_tipo = t.DFid_tipo_estoque
GROUP BY t.DFid_tipo_estoque, t.DFdescricao, t.DFestoque_troca
UNION ALL
SELECT 'itens_com_saldo_em_mais_de_uma_unidade', 'itens', CAST(COUNT(*) AS varchar(20))
FROM (
  SELECT u.DFcod_item_estoque
  FROM saldo s
  JOIN dbo.TBunidade_item_estoque u ON u.DFid_unidade_item_estoque = s.id_unidade
  WHERE s.quantidade <> 0
  GROUP BY u.DFcod_item_estoque
  HAVING COUNT(DISTINCT s.id_unidade) > 1
) x
UNION ALL
SELECT 'unidade_e_fator',
       CONCAT(un.DFcod_unidade, ' ', LTRIM(RTRIM(un.DFdescricao)), ' / sigla ', ISNULL(un.DFsigla_unidade_edi, '')),
       CONCAT(COUNT(*), ' unidades de item, fator de ', CAST(MIN(u.DFfator_conversao) AS decimal(18,3)), ' a ', CAST(MAX(u.DFfator_conversao) AS decimal(18,3)))
FROM dbo.TBunidade_item_estoque u
JOIN dbo.TBunidade un ON un.DFcod_unidade = u.DFcod_unidade
GROUP BY un.DFcod_unidade, un.DFdescricao, un.DFsigla_unidade_edi
UNION ALL
SELECT 'classificacao_fiscal_do_item',
       CASE WHEN av.DFcod_item_estoque_atacado_varejo IS NULL THEN 'item sem linha no cadastro atacado/varejo'
            WHEN av.DFcod_classificacao_fiscal IS NULL THEN 'sem classificacao fiscal'
            WHEN av.DFcod_classificacao_fiscal BETWEEN 1000000 AND 99999999 THEN 'codigo com 7 ou 8 digitos (NCM)'
            ELSE 'codigo fora do formato de NCM' END,
       CONCAT(COUNT(*), ' itens, de ', MIN(av.DFcod_classificacao_fiscal), ' a ', MAX(av.DFcod_classificacao_fiscal))
FROM dbo.TBitem_estoque i
LEFT JOIN dbo.TBitem_estoque_atacado_varejo av ON av.DFcod_item_estoque_atacado_varejo = i.DFcod_item_estoque
GROUP BY CASE WHEN av.DFcod_item_estoque_atacado_varejo IS NULL THEN 'item sem linha no cadastro atacado/varejo'
              WHEN av.DFcod_classificacao_fiscal IS NULL THEN 'sem classificacao fiscal'
              WHEN av.DFcod_classificacao_fiscal BETWEEN 1000000 AND 99999999 THEN 'codigo com 7 ou 8 digitos (NCM)'
              ELSE 'codigo fora do formato de NCM' END
UNION ALL
SELECT 'cst_pis_saida_do_cadastro',
       CONCAT(ISNULL(CAST(av.DFcod_cst_pis AS varchar(10)), 'vazio'), ' ', ISNULL(LTRIM(RTRIM(c.DFdescricao)), '')),
       CONCAT(COUNT(*), ' itens')
FROM dbo.TBitem_estoque_atacado_varejo av
LEFT JOIN dbo.TBcst_pis_cofins c ON c.DFcod_cst = av.DFcod_cst_pis
GROUP BY av.DFcod_cst_pis, c.DFdescricao
UNION ALL
SELECT 'historico_x_saldo_de_agora',
       CASE WHEN h.id_unidade IS NULL THEN 'saldo sem historico'
            WHEN ABS(h.quantidade - s.quantidade) < 0.0005 THEN 'ultimo historico igual ao saldo'
            ELSE 'ultimo historico diferente do saldo' END,
       CONCAT(COUNT(*), ' linhas')
FROM saldo s
LEFT JOIN ultimo_hist h ON h.id_unidade = s.id_unidade AND h.id_tipo = s.id_tipo
GROUP BY CASE WHEN h.id_unidade IS NULL THEN 'saldo sem historico'
              WHEN ABS(h.quantidade - s.quantidade) < 0.0005 THEN 'ultimo historico igual ao saldo'
              ELSE 'ultimo historico diferente do saldo' END
