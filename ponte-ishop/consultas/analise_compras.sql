WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT i.dtreferencia::date AS data_entrada,
       i.iddocumento AS id_nota,
       TRIM(d.nrdocumento) AS numero_nota,
       TRIM(o.nmoperacao) AS tipo_entrada,
       COALESCE(NULLIF(TRIM(f.nmpessoa), ''), '(sem fornecedor)') AS fornecedor,
       TRIM(p.cdchamada) AS codigo,
       p.nmproduto AS descricao,
       e.ean AS ean,
       CASE WHEN p.idproduto = 'P006DD6PDC' THEN 'TAXA DE ENTREGA' ELSE COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO') END AS secao,
       ROUND(i.qtitem::numeric, 3) AS qtd_compra,
       ROUND((i.vlmovimento / NULLIF(i.qtitem, 0))::numeric, 4) AS custo_unit,
       ROUND(i.vlmovimento::numeric, 2) AS valor_compra
FROM ishop.docitem i
CROSS JOIN pin
JOIN ishop.produto p ON p.idproduto = i.idproduto
LEFT JOIN ishop.grupo g ON g.idgrupo = p.idgrupo
LEFT JOIN ishop.documen d ON d.iddocumento = i.iddocumento
LEFT JOIN ishop.operaca o ON o.idoperacao = i.idoperacao
LEFT JOIN ishop.pessoas f ON f.idpessoa = i.idpessoa
LEFT JOIN (
  SELECT DISTINCT ON (c.idproduto) c.idproduto, TRIM(c.dscodigo) AS ean
  FROM ishop.codigos c
  WHERE TRIM(c.dscodigo) ~ '^[0-9]{8,14}$'
  ORDER BY c.idproduto, LENGTH(TRIM(c.dscodigo)) DESC
) e ON e.idproduto = p.idproduto
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'C'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
ORDER BY 1, 3, 7
