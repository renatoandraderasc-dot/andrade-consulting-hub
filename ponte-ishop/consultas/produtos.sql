SELECT TRIM(p.cdchamada) AS codigo,
       p.nmproduto AS descricao,
       e.ean AS ean,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS grupo,
       COALESCE(TRIM(m.descricao), '') AS subgrupo
FROM ishop.produto p
LEFT JOIN ishop.grupo g ON g.idgrupo = p.idgrupo
LEFT JOIN ishop.marca m ON m.idmarca = p.idmarca
LEFT JOIN (
  SELECT DISTINCT ON (c.idproduto) c.idproduto, TRIM(c.dscodigo) AS ean
  FROM ishop.codigos c
  WHERE TRIM(c.dscodigo) ~ '^[0-9]{8,14}$'
  ORDER BY c.idproduto, LENGTH(TRIM(c.dscodigo)) DESC
) e ON e.idproduto = p.idproduto
ORDER BY 2
