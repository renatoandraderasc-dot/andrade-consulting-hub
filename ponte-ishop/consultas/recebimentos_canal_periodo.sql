WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT d.dtreferencia::date AS data,
       d.cdempresa::int AS loja,
       CASE WHEN s.iddocumento IS NULL THEN 'BALCAO'
            ELSE 'DELIVERY ORIGEM ' || COALESCE(s.origem_pedido, 0)::text END AS canal,
       COALESCE(NULLIF(TRIM(t.nmtprecebimento), ''), 'SEM FORMA') AS forma,
       COUNT(*) FILTER (WHERE COALESCE(m.sttroco, '') <> '*') AS lancamentos,
       ROUND(SUM(CASE WHEN COALESCE(m.sttroco, '') = '*' THEN -m.vlmovimentocaixa ELSE m.vlmovimentocaixa END)::numeric, 2) AS valor
FROM ishop.movcaix m
JOIN ishop.documen d ON d.iddocumento = m.iddocumento
CROSS JOIN pin
LEFT JOIN ishop.documento_spice s ON s.iddocumento = d.iddocumento
LEFT JOIN ishop.tprec t ON t.idtprecebimento = m.idtprecebimento
WHERE d.dtreferencia >= pin.inicio
  AND d.dtreferencia <  pin.fim + 1
  AND d.tpoperacao = 'V'
  AND COALESCE(d.stdocumentocancelado, '') <> '*'
  AND COALESCE(m.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR d.cdempresa = LPAD(pin.loja::text, 3, '0'))
GROUP BY 1, 2, 3, 4
ORDER BY 1, 2, 3, 6 DESC
