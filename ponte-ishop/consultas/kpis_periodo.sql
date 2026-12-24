WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
)
SELECT ROUND(COALESCE(SUM(i.vlmovimento), 0)::numeric, 2) AS faturamento,
       ROUND(COALESCE(SUM(COALESCE(i.vlcusto, 0)), 0)::numeric, 2) AS custo_com_imposto,
       ROUND(COALESCE(SUM(i.vlmovimento - COALESCE(i.vlcusto, 0)), 0)::numeric, 2) AS lucro,
       ROUND(COALESCE(SUM(i.qtitem), 0)::numeric, 3) AS volume,
       COUNT(DISTINCT i.iddocumento) AS cupons,
       ROUND((COALESCE(SUM(i.vlmovimento), 0) / NULLIF(COUNT(DISTINCT i.iddocumento), 0))::numeric, 2) AS ticket_medio,
       COUNT(DISTINCT i.idproduto) AS mix
FROM ishop.docitem i
CROSS JOIN pin
WHERE i.dtreferencia >= pin.inicio
  AND i.dtreferencia <  pin.fim + 1
  AND i.tpoperacao = 'V'
  AND COALESCE(i.stdocumentocancelado, '') <> '*'
  AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
