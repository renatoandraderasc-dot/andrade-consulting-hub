WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja, {{limite}}::int AS limite
)
SELECT TRIM(p.cdchamada) AS codigo,
       p.nmproduto AS produto,
       MAX(e.ean) AS ean,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       ROUND(SUM(i.vlmovimento)::numeric, 2) AS vendas,
       ROUND(SUM(COALESCE(i.vlcusto, 0))::numeric, 2) AS custo_com_imposto,
       ROUND(SUM(i.vlmovimento - COALESCE(i.vlcusto, 0))::numeric, 2) AS lucro,
       ROUND(SUM(i.qtitem)::numeric, 3) AS volume
FROM ishop.docitem i
CROSS JOIN pin
JOIN ishop.produto p ON p.idproduto = i.idproduto
LEFT JOIN ishop.grupo g ON g.idgrupo = p.idgrupo
LEFT JOIN (
  SELECT DISTINCT ON (c.idproduto) c.idproduto, TRIM(c.dscodigo) AS ean
  FROM ishop.codigos c
  WHERE TRIM(c.dscodigo) ~ '^[0-9]{8,14}$'
  ORDER BY c.idproduto, LENGTH(TRIM(c.dscodigo)) DESC
) e ON e.idproduto = p.idproduto
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'V'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY p.idproduto, p.cdchamada, p.nmproduto, g.nmgrupo
ORDER BY 5 DESC
LIMIT (SELECT limite FROM pin)
