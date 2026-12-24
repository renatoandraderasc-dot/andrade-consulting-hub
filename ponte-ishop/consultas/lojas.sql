SELECT DISTINCT s.cdempresa::int AS id_loja,
       'Loja ' || s.cdempresa AS nome
FROM ishop.estoque s
WHERE s.dtreferencia >= CURRENT_DATE - 30
  AND s.cdempresa <> '900'
ORDER BY 1
