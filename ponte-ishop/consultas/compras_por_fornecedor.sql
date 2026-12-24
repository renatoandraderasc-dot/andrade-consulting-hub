WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT COALESCE(NULLIF(TRIM(f.nmpessoa), ''), '(sem fornecedor)') AS fornecedor,
       ROUND(SUM(i.vlmovimento)::numeric, 2) AS total_compra,
       COUNT(DISTINCT i.iddocumento) AS notas,
       COUNT(*) AS itens
FROM ishop.docitem i
CROSS JOIN pin
LEFT JOIN ishop.pessoas f ON f.idpessoa = i.idpessoa
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'C'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1
ORDER BY 2 DESC
