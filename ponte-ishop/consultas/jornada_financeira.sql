WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
),
agg AS (
  SELECT i.tpoperacao AS tp,
         DATE_TRUNC('month', i.dtreferencia)::date AS mes,
         i.cdempresa,
         i.idproduto,
         SUM(i.vlmovimento) AS v,
         SUM(COALESCE(i.vlcusto, 0)) AS c,
         SUM(CASE WHEN COALESCE(i.vlcusto, 0) > i.vlmovimento THEN COALESCE(i.vlcusto, 0) - i.vlmovimento ELSE 0 END) AS perda,
         COUNT(*) FILTER (WHERE COALESCE(i.vlcusto, 0) > i.vlmovimento) AS nperda
  FROM ishop.docitem i
  CROSS JOIN pin
  WHERE i.dtreferencia >= pin.inicio
    AND i.dtreferencia <  pin.fim + 1
    AND i.tpoperacao IN ('V', 'C')
    AND COALESCE(i.stdocumentocancelado, '') <> '*'
    AND (pin.loja = 0 OR i.cdempresa = LPAD(pin.loja::text, 3, '0'))
  GROUP BY 1, 2, 3, 4
),
cup AS (
  SELECT DATE_TRUNC('month', d.dtreferencia)::date AS mes, COUNT(*) AS n
  FROM ishop.documen d
  CROSS JOIN pin
  WHERE d.dtreferencia >= pin.inicio
    AND d.dtreferencia <  pin.fim + 1
    AND d.tpoperacao = 'V'
    AND COALESCE(d.stdocumentocancelado, '') <> '*'
    AND (pin.loja = 0 OR d.cdempresa = LPAD(pin.loja::text, 3, '0'))
  GROUP BY 1
),
tit AS (
  SELECT f.tptitulo, f.tppessoa, f.vltitulo, COALESCE(f.vlpago, 0) AS vlpago,
         f.dtemissao::date AS emissao, f.dtvencimento::date AS vencimento, f.dtbaixa,
         NULLIF(TRIM(n.dsnatlanc), '') AS nat,
         COALESCE(NULLIF(TRIM(p.nmpessoa), ''), '(sem nome)') AS pessoa
  FROM ishop.fluxo f
  CROSS JOIN pin
  LEFT JOIN ishop.natlanc n ON n.idnatlanc = f.idnatlanc
  LEFT JOIN ishop.pessoas p ON p.idpessoa = f.idpessoa
  WHERE f.dtexclusao IS NULL
    AND f.vltitulo < 1000000
    AND (pin.loja = 0 OR f.idempresa = LPAD(pin.loja::text, 3, '0'))
),
desp AS (
  SELECT tit.nat, DATE_TRUNC('month', tit.vencimento)::date AS mes, tit.vltitulo
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P'
    AND tit.nat IS NOT NULL
    AND tit.nat NOT IN ('FORNECEDOR', 'TRANSFERENCIAS ENTRE FILIAIS')
    AND tit.nat NOT ILIKE 'ANTECIPA_AO DE FORNECEDOR'
    AND tit.vencimento >= pin.inicio AND tit.vencimento <= pin.fim
),
est AS (
  SELECT DISTINCT ON (s.cdempresa, s.iddetalhe) s.vlestoque, s.qtestoque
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
SELECT bloco, chave, rotulo,
       ROUND(v1::numeric, 2) AS v1, ROUND(v2::numeric, 2) AS v2,
       ROUND(v3::numeric, 2) AS v3, ROUND(v4::numeric, 2) AS v4
FROM (
  SELECT 'MES' AS bloco, TO_CHAR(a.mes, 'YYYY-MM') AS chave, NULL::text AS rotulo,
         SUM(a.v) FILTER (WHERE a.idproduto <> 'P006DD6PDC') AS v1,
         SUM(a.c) FILTER (WHERE a.idproduto <> 'P006DD6PDC') AS v2,
         COALESCE(SUM(a.v) FILTER (WHERE a.idproduto = 'P006DD6PDC'), 0) AS v3,
         MAX(c.n)::numeric AS v4
  FROM agg a LEFT JOIN cup c ON c.mes = a.mes
  WHERE a.tp = 'V'
  GROUP BY a.mes
  UNION ALL
  SELECT 'COMPRA_MES', TO_CHAR(a.mes, 'YYYY-MM'), NULL, SUM(a.v), NULL, NULL, NULL
  FROM agg a WHERE a.tp = 'C' GROUP BY a.mes
  UNION ALL
  SELECT 'PERDA_MES', TO_CHAR(a.mes, 'YYYY-MM'), NULL, SUM(a.perda), NULL, NULL, SUM(a.nperda)
  FROM agg a WHERE a.tp = 'V' AND a.idproduto <> 'P006DD6PDC' GROUP BY a.mes
  UNION ALL
  SELECT 'LOJA', a.cdempresa, NULL, SUM(a.v), SUM(a.c), NULL, NULL
  FROM agg a WHERE a.tp = 'V' AND a.idproduto <> 'P006DD6PDC' GROUP BY a.cdempresa
  UNION ALL
  SELECT 'DEPTO', NULL, COALESCE(NULLIF(TRIM(g.nmgrupo), ''), 'SEM GRUPO'), SUM(a.v), SUM(a.c), SUM(a.perda), NULL
  FROM agg a
  LEFT JOIN ishop.produto p ON p.idproduto = a.idproduto
  LEFT JOIN ishop.grupo g ON g.idgrupo = p.idgrupo
  WHERE a.tp = 'V' AND a.idproduto <> 'P006DD6PDC'
  GROUP BY 3
  UNION ALL
  SELECT 'CREDOR', NULL, x.pessoa, x.v, NULL, NULL, x.n
  FROM (
    SELECT tit.pessoa, SUM(tit.vltitulo) AS v, COUNT(*)::numeric AS n
    FROM tit CROSS JOIN pin
    WHERE tit.tptitulo = 'P' AND tit.emissao >= pin.inicio AND tit.emissao <= pin.fim
    GROUP BY tit.pessoa
    ORDER BY 2 DESC
    LIMIT 15
  ) x
  UNION ALL
  SELECT 'CREDOR_TOTAL', NULL, NULL, COALESCE(SUM(tit.vltitulo), 0), NULL, NULL, COUNT(*)::numeric
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P' AND tit.emissao >= pin.inicio AND tit.emissao <= pin.fim
  UNION ALL
  SELECT 'DESPESA', NULL, d.nat, SUM(d.vltitulo), NULL, NULL, COUNT(DISTINCT d.mes)::numeric
  FROM desp d GROUP BY d.nat
  UNION ALL
  SELECT 'DESPESA_MES', TO_CHAR(d.mes, 'YYYY-MM'), NULL, SUM(d.vltitulo), NULL, NULL, COUNT(DISTINCT d.nat)::numeric
  FROM desp d GROUP BY d.mes
  UNION ALL
  SELECT 'PAGAR_MES', TO_CHAR(DATE_TRUNC('month', tit.emissao), 'YYYY-MM'), NULL,
         SUM(tit.vltitulo),
         SUM(tit.vltitulo * (tit.vencimento - tit.emissao)) FILTER (WHERE (tit.nat IS NULL OR tit.nat = 'FORNECEDOR') AND tit.vencimento - tit.emissao BETWEEN 0 AND 180)
           / NULLIF(SUM(tit.vltitulo) FILTER (WHERE (tit.nat IS NULL OR tit.nat = 'FORNECEDOR') AND tit.vencimento - tit.emissao BETWEEN 0 AND 180), 0),
         COUNT(*)::numeric,
         COUNT(tit.dtbaixa)::numeric
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'P' AND tit.emissao >= pin.inicio AND tit.emissao <= pin.fim
  GROUP BY 2
  UNION ALL
  SELECT 'CREDIARIO', TO_CHAR(tit.vencimento, 'YYYY'), NULL, SUM(tit.vltitulo - tit.vlpago),
         SUM(tit.vltitulo - tit.vlpago) FILTER (WHERE tit.vencimento < pin.fim), NULL, COUNT(*)::numeric
  FROM tit CROSS JOIN pin
  WHERE tit.tptitulo = 'R' AND tit.tppessoa = 'C' AND tit.dtbaixa IS NULL
  GROUP BY 2
  UNION ALL
  SELECT 'ESTOQUE', NULL, NULL, COALESCE(SUM(vlestoque), 0), NULL, COUNT(*)::numeric, (COUNT(*) FILTER (WHERE qtestoque < 0))::numeric
  FROM est
  UNION ALL
  SELECT 'RECEB', NULL, rec.grupo, SUM(rec.v), NULL, NULL, NULL
  FROM rec GROUP BY rec.grupo
) r
ORDER BY bloco, chave NULLS LAST, v1 DESC NULLS LAST
