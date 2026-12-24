WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
),
itens AS (
  SELECT i.iddocumento,
         i.cdempresa,
         i.dtreferencia::date AS data,
         SUM(CASE WHEN i.idproduto = 'P006DD6PDC' THEN 0 ELSE i.vlmovimento END) AS mercadoria,
         SUM(CASE WHEN i.idproduto = 'P006DD6PDC' THEN i.vlmovimento ELSE 0 END) AS taxa,
         SUM(CASE WHEN i.idproduto = 'P006DD6PDC' THEN 0 ELSE COALESCE(i.vlcusto, 0) END) AS custo,
         SUM(CASE WHEN i.idproduto = 'P006DD6PDC' THEN 0 ELSE i.qtitem END) AS quantidade
  FROM ishop.docitem i
  CROSS JOIN pin
  WHERE i.dtreferencia >= pin.inicio
    AND i.dtreferencia <  pin.fim + 1
    AND i.tpoperacao = 'V'
    AND COALESCE(i.stdocumentocancelado, '') <> '*'
    AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
  GROUP BY 1, 2, 3
)
SELECT t.data,
       t.cdempresa::int AS loja,
       CASE WHEN s.iddocumento IS NULL THEN 'BALCAO'
            ELSE 'DELIVERY ORIGEM ' || COALESCE(s.origem_pedido, 0)::text END AS canal,
       COUNT(*) AS pedidos,
       ROUND(SUM(t.mercadoria + t.taxa)::numeric, 2) AS valor_vendido,
       ROUND(SUM(t.mercadoria)::numeric, 2) AS venda_mercadoria,
       ROUND(SUM(t.taxa)::numeric, 2) AS taxa_entrega,
       ROUND(SUM(t.custo)::numeric, 2) AS custo_com_imposto,
       ROUND(SUM(t.mercadoria - t.custo)::numeric, 2) AS lucro,
       ROUND(SUM(t.quantidade)::numeric, 3) AS quantidade,
       ROUND(AVG(EXTRACT(EPOCH FROM (s.hrfechamento - s.hrabertura)) / 60)::numeric, 1) AS minutos_medio
FROM itens t
LEFT JOIN ishop.documento_spice s ON s.iddocumento = t.iddocumento
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3
