WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT i.dtreferencia::date AS data,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS categoria,
       ROUND(SUM(i.vlmovimento)::numeric, 2) AS vendas,
       ROUND(SUM(COALESCE(i.vlcusto, 0))::numeric, 2) AS custo_com_imposto,
       ROUND(SUM(i.vlmovimento - COALESCE(i.vlcusto, 0))::numeric, 2) AS lucro,
       ROUND(SUM(i.qtitem)::numeric, 3) AS volume,
       COUNT(DISTINCT i.idproduto) AS mix
FROM ishop.docitem i
CROSS JOIN pin
LEFT JOIN ishop.produto p ON p.idproduto = i.idproduto
LEFT JOIN ishop.grupo   g ON g.idgrupo   = p.idgrupo
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'V'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1, 2
ORDER BY 1, 2
