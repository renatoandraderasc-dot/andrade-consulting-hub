WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT d.dtreferencia::date AS dia,
       EXTRACT(HOUR FROM COALESCE(d.hrreferencia, d.dtemissao::time))::int AS hora,
       ROUND(SUM(d.vltotal)::numeric, 2) AS total_vendido,
       COUNT(*) AS cupons
FROM ishop.documen d
CROSS JOIN pin
WHERE d.dtreferencia >= pin.inicio
  AND d.dtreferencia <  pin.fim + 1
  AND d.tpoperacao = 'V'
  AND COALESCE(d.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR d.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1, 2
ORDER BY 1, 2
