WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       ROUND(COALESCE(SUM(i.vlmovimento) FILTER (WHERE i.tpoperacao = 'V'), 0)::numeric, 2) AS total_venda,
       ROUND(COALESCE(SUM(COALESCE(i.vlcusto, 0)) FILTER (WHERE i.tpoperacao = 'V'), 0)::numeric, 2) AS custo_com_imposto,
       ROUND(COALESCE(SUM(i.vlmovimento) FILTER (WHERE i.tpoperacao = 'C'), 0)::numeric, 2) AS total_compra
FROM ishop.docitem i
CROSS JOIN pin
LEFT JOIN ishop.produto p ON p.idproduto = i.idproduto
LEFT JOIN ishop.grupo   g ON g.idgrupo   = p.idgrupo
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao IN ('V', 'C')
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1
ORDER BY 1
