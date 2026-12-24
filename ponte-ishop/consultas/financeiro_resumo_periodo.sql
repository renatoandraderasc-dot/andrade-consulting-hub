WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
),
it AS (
  SELECT i.tpoperacao AS tp,
         i.idproduto,
         i.vlmovimento AS v,
         COALESCE(i.vlcusto, 0) AS c
  FROM ishop.docitem i
  CROSS JOIN pin
  WHERE i.dtreferencia >= pin.inicio
    AND i.dtreferencia <  pin.fim + 1
    AND i.tpoperacao IN ('V', 'C')
    AND COALESCE(i.stdocumentocancelado, '') <> '*'
    AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
),
tit AS (
  SELECT f.tptitulo, f.tppessoa, f.vltitulo, COALESCE(f.vlpago, 0) AS vlpago,
         f.dtemissao::date AS emissao, f.dtvencimento::date AS vencimento, f.dtbaixa,
         NULLIF(TRIM(n.dsnatlanc), '') AS nat
  FROM ishop.fluxo f
  CROSS JOIN pin
  LEFT JOIN ishop.natlanc n ON n.idnatlanc = f.idnatlanc
  WHERE f.dtexclusao IS NULL
    AND f.vltitulo < 1000000
    AND (pin.loja = 0 OR f.idempresa = LPAD(pin.loja::text, 3, '0'))
),
est AS (
  SELECT DISTINCT ON (s.cdempresa, s.iddetalhe) s.vlestoque
  FROM ishop.estoque s
  CROSS JOIN pin
  WHERE s.cdempresa <> '900'
    AND s.dtreferencia < pin.fim + 1
    AND (pin.loja = 0 OR s.cdempresa = LPAD(pin.loja::text, 3, '0'))
  ORDER BY s.cdempresa, s.iddetalhe, s.dtreferencia DESC
),
rec AS (
  SELECT CASE
           WHEN t.nmtprecebimento ILIKE 'PIX%' THEN 'Pix'
           WHEN t.nmtprecebimento ILIKE '%CR_DITO%' THEN 'Cartao de credito'
           WHEN t.nmtprecebimento ILIKE '%D_BITO%' THEN 'Cartao de debito'
           WHEN UPPER(TRIM(t.nmtprecebimento)) IN ('DINHEIRO', 'TROCO') THEN 'Dinheiro'
           WHEN (TRIM(t.nmtprecebimento) ILIKE 'ZBONIFICA_AO' OR TRIM(t.nmtprecebimento) IN ('SUBSIDIO', 'GIFTCARD')) THEN 'Pago por terceiros'
           WHEN TRIM(t.nmtprecebimento) = 'CARTEIRA DIGITAL' THEN 'Carteira digital'
           WHEN TRIM(t.nmtprecebimento) ILIKE 'CREDI_RIO' THEN 'Crediario'
           ELSE 'Outras formas'
         END AS grupo,
         CASE WHEN COALESCE(m.sttroco, '') = '*' THEN -m.vlmovimentocaixa ELSE m.vlmovimentocaixa END AS v
  FROM ishop.movcaix m
  JOIN ishop.documen d ON d.iddocumento = m.iddocumento
  CROSS JOIN pin
  LEFT JOIN ishop.tprec t ON t.idtprecebimento = m.idtprecebimento
  WHERE d.dtreferencia >= pin.inicio
    AND d.dtreferencia <  pin.fim + 1
    AND d.tpoperacao = 'V'
    AND COALESCE(d.stdocumentocancelado, '') <> '*'
    AND COALESCE(m.stdocumentocancelado, '') <> '*'
    AND m.vlmovimentocaixa < 1000000
    AND (pin.loja = 0 OR d.cdempresa = LPAD(pin.loja::text, 3, '0'))
)
SELECT bloco, ordem, item, ROUND(valor::numeric, 2) AS valor
FROM (
  SELECT 'RESULTADO' AS bloco, 1 AS ordem, 'Venda de mercadoria' AS item,
         COALESCE(SUM(v) FILTER (WHERE tp = 'V' AND idproduto <> 'P006DD6PDC'), 0) AS valor FROM it
  UNION ALL
  SELECT 'RESULTADO', 2, 'Taxa de entrega',
         COALESCE(SUM(v) FILTER (WHERE tp = 'V' AND idproduto = 'P006DD6PDC'), 0) FROM it
  UNION ALL
  SELECT 'RESULTADO', 3, 'Custo da mercadoria vendida',
         COALESCE(SUM(c) FILTER (WHERE tp = 'V' AND idproduto <> 'P006DD6PDC'), 0) FROM it
  UNION ALL
  SELECT 'RESULTADO', 4, 'Perda em vendas abaixo do custo',
         COALESCE(SUM(c - v) FILTER (WHERE tp = 'V' AND idproduto <> 'P006DD6PDC' AND c > v), 0) FROM it
  UNION ALL
  SELECT 'COMPRAS', 1, 'Compras de mercadoria',
         COALESCE(SUM(v) FILTER (WHERE tp = 'C'), 0) FROM it
  UNION ALL
  SELECT 'DESPESAS', 1, tit.nat, SUM(tit.vltitulo)
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P'
    AND tit.nat IS NOT NULL
    AND tit.nat NOT IN ('FORNECEDOR', 'TRANSFERENCIAS ENTRE FILIAIS')
    AND tit.nat NOT ILIKE 'ANTECIPA_AO DE FORNECEDOR'
    AND tit.vencimento >= pin.inicio AND tit.vencimento <= pin.fim
  GROUP BY tit.nat
  UNION ALL
  SELECT 'PAGAR', 1, 'Titulos emitidos no periodo', COALESCE(SUM(tit.vltitulo), 0)
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P' AND tit.emissao >= pin.inicio AND tit.emissao <= pin.fim
  UNION ALL
  SELECT 'PAGAR', 2, 'Prazo medio de pagamento (dias)',
         COALESCE(SUM(tit.vltitulo * (tit.vencimento - tit.emissao)) / NULLIF(SUM(tit.vltitulo), 0), 0)
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P' AND tit.emissao >= pin.inicio AND tit.emissao <= pin.fim
    AND (tit.nat IS NULL OR tit.nat = 'FORNECEDOR')
    AND tit.vencimento - tit.emissao BETWEEN 0 AND 180
  UNION ALL
  SELECT 'PAGAR', 3, 'A vencer nos 30 dias seguintes', COALESCE(SUM(tit.vltitulo), 0)
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P' AND tit.dtbaixa IS NULL
    AND tit.vencimento > pin.fim AND tit.vencimento <= pin.fim + 30
  UNION ALL
  SELECT 'RECEBER', 1, 'Crediario em aberto', COALESCE(SUM(tit.vltitulo - tit.vlpago), 0)
  FROM tit WHERE tit.tptitulo = 'R' AND tit.tppessoa = 'C' AND tit.dtbaixa IS NULL
  UNION ALL
  SELECT 'RECEBER', 2, 'Crediario vencido', COALESCE(SUM(tit.vltitulo - tit.vlpago), 0)
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'R' AND tit.tppessoa = 'C' AND tit.dtbaixa IS NULL AND tit.vencimento < pin.fim
  UNION ALL
  SELECT 'ESTOQUE', 1, 'Estoque a custo medio', COALESCE(SUM(vlestoque), 0) FROM est
  UNION ALL
  SELECT 'RECEBIMENTOS', 1, rec.grupo, SUM(rec.v) FROM rec GROUP BY rec.grupo
) r
ORDER BY CASE bloco WHEN 'RESULTADO' THEN 1 WHEN 'COMPRAS' THEN 2 WHEN 'DESPESAS' THEN 3 WHEN 'PAGAR' THEN 4
                    WHEN 'RECEBER' THEN 5 WHEN 'ESTOQUE' THEN 6 ELSE 7 END, ordem, valor DESC
