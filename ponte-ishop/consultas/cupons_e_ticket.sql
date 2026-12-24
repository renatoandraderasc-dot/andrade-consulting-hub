WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT i.dtreferencia::date AS data,
       COUNT(DISTINCT i.iddocumento) AS cupons,
       COUNT(DISTINCT i.iddocumento) AS clientes,
       ROUND(SUM(i.vlmovimento)::numeric, 2) AS vendas,
       ROUND((SUM(i.vlmovimento) / NULLIF(COUNT(DISTINCT i.iddocumento), 0))::numeric, 2) AS ticket_medio
FROM ishop.docitem i
CROSS JOIN pin
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'V'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1
ORDER BY 1
