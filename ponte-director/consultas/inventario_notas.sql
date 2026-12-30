-- inventario_notas | Director (SQL Server) - Supermercado Santa Izabel
-- SOMENTE LEITURA. Tela Inventario de 31/12 do Hub: notas de compra que cobrem o estoque de cada
-- produto. Para cada produto com estoque, as notas de entrada da mais recente para a mais antiga ate a
-- soma das quantidades cobrir o estoque (e sempre as 3 ultimas). Busca nos 24 meses antes da data.
-- params: loja (0 = todas), data (data do inventario)
-- colunas: id_loja, codigo, ordem, id_nota, numero_nota, serie, chave_nfe, data_entrada, fornecedor,
--          cnpj_fornecedor, tipo_entrada, quantidade, custo_unitario, cst_entrada
-- Entram so compras de mercadoria: nota finalizada, nao cancelada, CFO 306 a 309 (bonificacao fica fora).
-- quantidade sai na unidade do estoque (qtde da nota x fator da unidade da nota / fator da unidade do
-- estoque); custo_unitario = valor total do item / essa quantidade. cst_entrada = CST de PIS do item.
-- A ponte troca cada {{nome}} por um parametro: NAO usar DECLARE para eles.
WITH giro AS (
  SELECT vd.DFid_unidade_item_estoque AS id_unidade,
         SUM(vd.DFquantidade_vendida) AS qtd
  FROM dbo.TBVenda_diaria vd
  WHERE vd.DFdata_venda >= DATEADD(month, -12, CAST(GETDATE() AS date))
    AND ({{loja}} = 0 OR vd.DFcod_empresa = {{loja}})
  GROUP BY vd.DFid_unidade_item_estoque
),
unid AS (
  SELECT x.cod_item, x.id_unidade
  FROM (
    SELECT u.DFcod_item_estoque AS cod_item,
           u.DFid_unidade_item_estoque AS id_unidade,
           ROW_NUMBER() OVER (
             PARTITION BY u.DFcod_item_estoque
             ORDER BY ISNULL(g.qtd, 0) DESC, u.DFid_unidade_item_estoque) AS rn
    FROM dbo.TBunidade_item_estoque u
    LEFT JOIN giro g ON g.id_unidade = u.DFid_unidade_item_estoque
  ) x
  WHERE x.rn = 1
),
saldo AS (
  SELECT r.DFid_unidade_item_estoque AS id_unidade,
         r.DFcod_empresa             AS cod_empresa,
         SUM(r.DFquantidade_Atual)   AS quantidade
  FROM dbo.TBresumo_estoque r
  WHERE ({{loja}} = 0 OR r.DFcod_empresa = {{loja}})
  GROUP BY r.DFid_unidade_item_estoque, r.DFcod_empresa
),
estq AS (
  SELECT x.cod_item, x.cod_empresa, x.id_unidade, x.cod_unidade, x.fator, x.quantidade
  FROM (
    SELECT u.DFcod_item_estoque                      AS cod_item,
           s.cod_empresa,
           u.DFid_unidade_item_estoque               AS id_unidade,
           u.DFcod_unidade                           AS cod_unidade,
           ISNULL(NULLIF(u.DFfator_conversao, 0), 1) AS fator,
           s.quantidade,
           ROW_NUMBER() OVER (
             PARTITION BY u.DFcod_item_estoque, s.cod_empresa
             ORDER BY CASE WHEN un.id_unidade = u.DFid_unidade_item_estoque THEN 0 ELSE 1 END,
                      u.DFid_unidade_item_estoque) AS rn
    FROM saldo s
    JOIN dbo.TBunidade_item_estoque u ON u.DFid_unidade_item_estoque = s.id_unidade
    LEFT JOIN unid un ON un.cod_item = u.DFcod_item_estoque
  ) x
  WHERE x.rn = 1
),
compras AS (
  SELECT nfe.DFcod_empresa_destinatario AS cod_empresa,
         u.DFcod_item_estoque           AS cod_item,
         nfe.DFid_nota_fiscal_entrada   AS id_nota,
         CAST(nfe.DFdata_entrada AS date) AS data_entrada,
         SUM(nie.DFqtde * ISNULL(NULLIF(u.DFfator_conversao, 0), 1) / es.fator) AS quantidade,
         SUM(nie.DFvalor_total)         AS valor,
         MAX(nie.DFcod_cst_pis)         AS cst_pis,
         MAX(nie.DFncm)                 AS ncm
  FROM dbo.TBnota_fiscal_entrada nfe
  JOIN dbo.TBitem_nota_fiscal_entrada nie ON nie.DFid_nota_fiscal_entrada = nfe.DFid_nota_fiscal_entrada
  JOIN dbo.TBunidade_item_estoque u       ON u.DFid_unidade_item_estoque = nie.DFid_unidade_item_estoque
  JOIN estq es ON es.cod_item = u.DFcod_item_estoque AND es.cod_empresa = nfe.DFcod_empresa_destinatario
  WHERE nfe.DFdata_entrada < DATEADD(day, 1, {{data}})
    AND nfe.DFdata_entrada >= DATEADD(day, -730, {{data}})
    AND ISNULL(nfe.DFcancelado, 0) = 0
    AND nfe.DFstatus = 'F'
    AND nie.DFid_codigo_cfo IN (306, 307, 308, 309)
    AND ({{loja}} = 0 OR nfe.DFcod_empresa_destinatario = {{loja}})
  GROUP BY nfe.DFcod_empresa_destinatario, u.DFcod_item_estoque, nfe.DFid_nota_fiscal_entrada, CAST(nfe.DFdata_entrada AS date)
  HAVING SUM(nie.DFqtde * ISNULL(NULLIF(u.DFfator_conversao, 0), 1) / es.fator) > 0
),
acum AS (
  SELECT c.*,
         SUM(c.quantidade) OVER (PARTITION BY c.cod_empresa, c.cod_item
                                 ORDER BY c.data_entrada DESC, c.id_nota DESC
                                 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) - c.quantidade AS antes,
         ROW_NUMBER() OVER (PARTITION BY c.cod_empresa, c.cod_item
                            ORDER BY c.data_entrada DESC, c.id_nota DESC) AS ordem
  FROM compras c
)
SELECT a.cod_empresa                                  AS id_loja,
       a.cod_item                                     AS codigo,
       a.ordem                                        AS ordem,
       a.id_nota                                      AS id_nota,
       nfe.DFnumero                                   AS numero_nota,
       LTRIM(RTRIM(nfe.DFserie))                      AS serie,
       LTRIM(RTRIM(nfe.DFchave_acesso_nfe))           AS chave_nfe,
       CONVERT(char(10), a.data_entrada, 23)          AS data_entrada,
       LTRIM(RTRIM(f.DFnome))                         AS fornecedor,
       LTRIM(RTRIM(f.DFcgc))                          AS cnpj_fornecedor,
       LTRIM(RTRIM(nfe.DFnatureza_operacao_nfe_sped)) AS tipo_entrada,
       CAST(a.quantidade AS decimal(18,3))            AS quantidade,
       CAST(a.valor / a.quantidade AS decimal(18,6))  AS custo_unitario,
       a.cst_pis                                      AS cst_entrada
FROM acum a
JOIN estq es ON es.cod_item = a.cod_item AND es.cod_empresa = a.cod_empresa
JOIN dbo.TBnota_fiscal_entrada nfe ON nfe.DFid_nota_fiscal_entrada = a.id_nota
LEFT JOIN dbo.TBfornecedor f ON f.DFcod_fornecedor = nfe.DFcod_fornecedor_emitente
WHERE es.quantidade > 0
  AND (a.antes < es.quantidade OR a.ordem <= 3)
ORDER BY a.cod_item, a.ordem
