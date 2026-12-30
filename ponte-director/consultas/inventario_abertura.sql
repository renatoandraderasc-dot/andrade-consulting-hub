-- inventario_abertura | Director (SQL Server) - Supermercado Santa Izabel
-- SOMENTE LEITURA. Tela Inventario de 31/12 do Hub: posicao de estoque por produto com custo, NCM,
-- cadastro de PIS/Cofins e a ultima nota de compra (Bloco H e credito presumido de CBS do estoque).
-- params: loja (0 = todas), data (data do inventario)
-- colunas: id_loja, codigo, codigo_barras, descricao, mercadologico1, mercadologico2, estoque_atual,
--          estoque_na_data, custo_com_imposto, custo_sem_imposto, custo_medio_com_imposto, preco_atual,
--          ultima_nota, ultima_entrada, ultimo_fornecedor, ultimo_custo, fiscal (texto JSON)
-- estoque_atual = saldo de agora em TBresumo_estoque (soma dos tipos de estoque da unidade do item).
-- estoque_na_data vem vazio: a posicao por data do Director ainda nao foi conferida, entao a tela
-- usa o saldo de agora e avisa. Rodar no proprio dia do inventario, depois do fechamento.
-- fiscal: NCM (classificacao fiscal do item; sem ela, o NCM da ultima nota), CST de PIS/Cofins de
-- saida e de entrada do cadastro, CEST e unidade.
-- A ponte troca cada {{nome}} por um parametro: NAO usar DECLARE para eles.
WITH arvore AS (
  SELECT DFid_departamento_item       AS id,
         DFid_departamento_item_pai   AS pai,
         DFid_nivel_departamento_item AS nivel,
         LTRIM(RTRIM(DFdescricao))    AS descricao
  FROM dbo.TBdepartamento_item
),
subir AS (
  SELECT a.id AS folha, a.id, a.pai, a.nivel, a.descricao
  FROM arvore a
  UNION ALL
  SELECT s.folha, p.id, p.pai, p.nivel, p.descricao
  FROM subir s
  JOIN arvore p ON p.id = s.pai
  WHERE s.nivel > 1
),
mapa AS (
  SELECT folha,
         MAX(CASE WHEN nivel = 1 THEN descricao END) AS n1,
         MAX(CASE WHEN nivel = 2 THEN descricao END) AS n2
  FROM subir
  GROUP BY folha
),
ean AS (
  SELECT x.cod_item, x.codigo_barra
  FROM (
    SELECT u.DFcod_item_estoque AS cod_item,
           LTRIM(RTRIM(cb.DFcodigo_barra)) AS codigo_barra,
           ROW_NUMBER() OVER (
             PARTITION BY u.DFcod_item_estoque
             ORDER BY CASE LEN(LTRIM(RTRIM(cb.DFcodigo_barra)))
                        WHEN 13 THEN 0 WHEN 12 THEN 1 WHEN 8 THEN 2 WHEN 14 THEN 3 ELSE 4 END,
                      cb.DFid_codigo_barra) AS rn
    FROM dbo.TBcodigo_barra cb
    JOIN dbo.TBunidade_item_estoque u ON u.DFid_unidade_item_estoque = cb.DFid_unidade_item_estoque
    WHERE cb.DFcodigo_barra IS NOT NULL
      AND LTRIM(RTRIM(cb.DFcodigo_barra)) <> ''
  ) x
  WHERE x.rn = 1
),
giro AS (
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
ult AS (
  SELECT x.cod_empresa, x.cod_item, x.id_nota, x.data_entrada, x.quantidade, x.valor, x.ncm
  FROM (
    SELECT c.*, ROW_NUMBER() OVER (PARTITION BY c.cod_empresa, c.cod_item ORDER BY c.data_entrada DESC, c.id_nota DESC) AS rn
    FROM compras c
  ) x
  WHERE x.rn = 1
),
preco AS (
  SELECT x.id_unidade, x.cod_empresa, x.preco_venda, x.custo_c_icms, x.custo_real, x.custo_medio
  FROM (
    SELECT p.DFid_unidade_item_estoque AS id_unidade, p.DFcod_empresa AS cod_empresa,
           p.DFpreco_venda AS preco_venda, p.DFcusto_real_c_icms AS custo_c_icms,
           p.DFcusto_real AS custo_real, p.DFcusto_medio AS custo_medio,
           ROW_NUMBER() OVER (PARTITION BY p.DFid_unidade_item_estoque, p.DFcod_empresa ORDER BY p.DFid_unidade_item_estoque_preco DESC) AS rn
    FROM dbo.TBunidade_item_estoque_preco p
  ) x
  WHERE x.rn = 1
)
SELECT es.cod_empresa                                         AS id_loja,
       i.DFcod_item_estoque                                   AS codigo,
       e.codigo_barra                                         AS codigo_barras,
       LTRIM(RTRIM(i.DFdescricao))                            AS descricao,
       ISNULL(m.n1, 'SEM DEPARTAMENTO')                       AS mercadologico1,
       m.n2                                                   AS mercadologico2,
       CAST(es.quantidade AS decimal(18,3))                   AS estoque_atual,
       CAST(NULL AS decimal(18,3))                            AS estoque_na_data,
       CAST(NULLIF(COALESCE(NULLIF(p.custo_c_icms, 0), p.custo_medio), 0) AS decimal(18,4)) AS custo_com_imposto,
       CAST(NULLIF(p.custo_real, 0) AS decimal(18,4))         AS custo_sem_imposto,
       CAST(NULLIF(p.custo_medio, 0) AS decimal(18,4))        AS custo_medio_com_imposto,
       CAST(p.preco_venda AS decimal(18,2))                   AS preco_atual,
       nfe.DFnumero                                           AS ultima_nota,
       CONVERT(char(10), ul.data_entrada, 23)                 AS ultima_entrada,
       LTRIM(RTRIM(f.DFnome))                                 AS ultimo_fornecedor,
       CAST(ul.valor / NULLIF(ul.quantidade, 0) AS decimal(18,4)) AS ultimo_custo,
       CONCAT('{',
         CASE WHEN COALESCE(CASE WHEN av.DFcod_classificacao_fiscal BETWEEN 1000000 AND 99999999 THEN RIGHT(CONCAT('00000000', av.DFcod_classificacao_fiscal), 8) END, CASE WHEN ul.ncm BETWEEN 1000000 AND 99999999 THEN RIGHT(CONCAT('00000000', ul.ncm), 8) END) IS NOT NULL THEN CONCAT('"ncm":"', COALESCE(CASE WHEN av.DFcod_classificacao_fiscal BETWEEN 1000000 AND 99999999 THEN RIGHT(CONCAT('00000000', av.DFcod_classificacao_fiscal), 8) END, CASE WHEN ul.ncm BETWEEN 1000000 AND 99999999 THEN RIGHT(CONCAT('00000000', ul.ncm), 8) END), '",') ELSE '' END,
         CASE WHEN av.DFcod_cst_pis IS NOT NULL THEN CONCAT('"cst_pis":"', av.DFcod_cst_pis, '",') ELSE '' END,
         CASE WHEN av.DFcod_cst_cofins IS NOT NULL THEN CONCAT('"cst_cofins":"', av.DFcod_cst_cofins, '",') ELSE '' END,
         CASE WHEN av.DFcod_cst_pis_entrada IS NOT NULL THEN CONCAT('"cst_pis_entrada":"', av.DFcod_cst_pis_entrada, '",') ELSE '' END,
         CASE WHEN av.DFcod_cest IS NOT NULL THEN CONCAT('"cest":"', av.DFcod_cest, '",') ELSE '' END,
         CASE WHEN REPLACE(REPLACE(LTRIM(RTRIM(COALESCE(NULLIF(un.DFsigla_unidade_edi, ''), un.DFdescricao))), '"', ''), '\', '') IS NOT NULL THEN CONCAT('"unidade":"', REPLACE(REPLACE(LTRIM(RTRIM(COALESCE(NULLIF(un.DFsigla_unidade_edi, ''), un.DFdescricao))), '"', ''), '\', ''), '",') ELSE '' END,
         '"erp":"director"}')                                 AS fiscal
FROM estq es
JOIN dbo.TBitem_estoque i ON i.DFcod_item_estoque = es.cod_item
LEFT JOIN dbo.TBitem_estoque_atacado_varejo av ON av.DFcod_item_estoque_atacado_varejo = i.DFcod_item_estoque
LEFT JOIN dbo.TBunidade un ON un.DFcod_unidade = es.cod_unidade
LEFT JOIN mapa m          ON m.folha = i.DFid_departamento_item
LEFT JOIN ean e           ON e.cod_item = i.DFcod_item_estoque
LEFT JOIN preco p         ON p.id_unidade = es.id_unidade AND p.cod_empresa = es.cod_empresa
LEFT JOIN ult ul          ON ul.cod_item = es.cod_item AND ul.cod_empresa = es.cod_empresa
LEFT JOIN dbo.TBnota_fiscal_entrada nfe ON nfe.DFid_nota_fiscal_entrada = ul.id_nota
LEFT JOIN dbo.TBfornecedor f ON f.DFcod_fornecedor = nfe.DFcod_fornecedor_emitente
WHERE es.quantidade <> 0
ORDER BY i.DFcod_item_estoque
