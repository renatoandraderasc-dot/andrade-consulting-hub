WITH pin AS (
  SELECT {{inicio}}::date AS inicio, {{fim}}::date AS fim, {{loja}}::int AS loja
),
tit AS (
  SELECT f.idfluxo, f.idempresa, f.idpessoa, f.idnatlanc,
         f.vltitulo, COALESCE(f.vlpago, 0) AS vlpago,
         f.dtemissao::date AS emissao, f.dtvencimento::date AS vencimento, f.dtbaixa::date AS baixa,
         to_jsonb(f) AS j
  FROM ishop.fluxo f
  CROSS JOIN pin
  WHERE f.tptitulo = 'P'
    AND f.dtexclusao IS NULL
    AND f.vltitulo < 1000000
    AND (pin.loja = 0 OR f.idempresa = LPAD(pin.loja::text, 3, '0'))
    AND ((f.dtbaixa IS NOT NULL AND f.dtbaixa >= pin.inicio AND f.dtbaixa < pin.fim + 1)
      OR (f.dtbaixa IS NULL AND f.dtvencimento >= pin.inicio AND f.dtvencimento < pin.fim + 1))
)
SELECT COALESCE(t.baixa, t.vencimento) AS data_pagamento,
       t.vencimento AS vencimento,
       t.emissao AS emissao,
       ('x' || SUBSTR(MD5(REGEXP_REPLACE(UPPER(COALESCE(NULLIF(TRIM(n.dsnatlanc), ''), 'FORNECEDOR')), '[^A-Z0-9]', '', 'g')), 1, 7))::bit(28)::int AS id_tipo,
       COALESCE(NULLIF(TRIM(n.dsnatlanc), ''), 'FORNECEDOR') AS tipo,
       COALESCE(NULLIF(TRIM(p.nmpessoa), ''), '(sem nome)') AS fornecedor,
       COALESCE(NULLIF(TRIM(t.j->>'nrdocumento'), ''), NULLIF(TRIM(t.j->>'nrtitulo'), ''),
                NULLIF(TRIM(t.j->>'nrnotafiscal'), ''), NULLIF(TRIM(t.j->>'nrduplicata'), ''),
                NULLIF(TRIM(t.j->>'dsdocumento'), ''), t.idfluxo) AS documento,
       t.idfluxo AS parcela,
       CONCAT_WS(' - ',
         COALESCE(NULLIF(TRIM(t.j->>'dshistorico'), ''), NULLIF(TRIM(t.j->>'dsobservacao'), ''),
                  NULLIF(TRIM(t.j->>'txobservacao'), ''), NULLIF(TRIM(t.j->>'dsfluxo'), '')),
         'Loja ' || t.idempresa,
         CASE WHEN t.baixa IS NULL THEN 'sem baixa no iShop, data pelo vencimento' END) AS observacao,
       ROUND(t.vltitulo::numeric, 2) AS valor,
       ROUND((CASE WHEN t.baixa IS NOT NULL AND t.vlpago > 0 THEN t.vlpago ELSE t.vltitulo END)::numeric, 2) AS valor_pago,
       CASE WHEN t.baixa IS NULL THEN 'ABERTO' ELSE 'PAGO' END AS situacao,
       CASE WHEN UPPER(TRIM(n.dsnatlanc)) LIKE 'TRANSFERENCIAS ENTRE FILIAIS%' THEN 'TRANSFERENCIA' ELSE 'ISHOP' END AS origem,
       'ISHOP-' || t.idfluxo AS ref
FROM tit t
LEFT JOIN ishop.natlanc n ON n.idnatlanc = t.idnatlanc
LEFT JOIN ishop.pessoas p ON p.idpessoa = t.idpessoa
ORDER BY 1, t.idfluxo
