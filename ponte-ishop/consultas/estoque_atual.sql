WITH pin AS (
  SELECT {{loja}}::int AS loja
),
ultimo AS (
  SELECT DISTINCT ON (s.cdempresa, s.iddetalhe)
         s.cdempresa, s.iddetalhe, s.dtreferencia, s.qtestoque, s.vlcustomedio, s.vlestoque
  FROM ishop.estoque s
  CROSS JOIN pin
  WHERE s.cdempresa <> '900'
    AND (pin.loja = 0 OR s.cdempresa = LPAD(pin.loja::text, 3, '0'))
  ORDER BY s.cdempresa, s.iddetalhe, s.dtreferencia DESC
)
SELECT u.cdempresa::int AS loja,
       TRIM(p.cdchamada) AS codigo,
       p.nmproduto AS descricao,
       e.ean AS ean,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       ROUND(COALESCE(u.qtestoque, 0)::numeric, 3) AS estoque,
       ROUND(COALESCE(u.vlcustomedio, 0)::numeric, 4) AS custo_medio,
       ROUND(COALESCE(u.vlestoque, 0)::numeric, 2) AS valor_estoque,
       ROUND(COALESCE(pr.vlpreco, 0)::numeric, 2) AS preco_venda,
       u.dtreferencia::date AS ultimo_movimento
FROM ultimo u
JOIN ishop.detalhe dt ON dt.iddetalhe = u.iddetalhe
JOIN ishop.produto p ON p.idproduto = dt.idproduto
LEFT JOIN ishop.grupo g ON g.idgrupo = p.idgrupo
LEFT JOIN ishop.empdet pr ON pr.iddetalhe = u.iddetalhe AND pr.idempresa = u.cdempresa
LEFT JOIN (
  SELECT DISTINCT ON (c.idproduto) c.idproduto, TRIM(c.dscodigo) AS ean
  FROM ishop.codigos c
  WHERE TRIM(c.dscodigo) ~ '^[0-9]{8,14}$'
  ORDER BY c.idproduto, LENGTH(TRIM(c.dscodigo)) DESC
) e ON e.idproduto = p.idproduto
ORDER BY 1, 5, 3
