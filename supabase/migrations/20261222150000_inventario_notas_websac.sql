-- INVENTARIO DE 31/12: notas de compra que cobrem o estoque, para lojas WebSac (Nascimento).
-- Consulta somente leitura, publicada em websac_relatorios. Pode rodar de novo.
DELETE FROM public.websac_relatorios WHERE nome IN ('inventario_notas');

INSERT INTO public.websac_relatorios (nome, descricao, sql, atualizado_em) VALUES
('inventario_notas',
 'Inventario de 31/12: notas de compra (numero, chave, fornecedor) que cobrem o estoque de cada produto, da mais recente para a mais antiga',
 $$SELECT x.codestabelec AS id_loja,
       x.codproduto AS codigo,
       x.ordem,
       x.idnotafiscal AS id_nota,
       COALESCE(row_to_json(n) ->> 'numnotafis', row_to_json(n) ->> 'numnotafiscal', row_to_json(n) ->> 'numeronota', CAST(n.idnotafiscal AS text)) AS numero_nota,
       row_to_json(n) ->> 'serie' AS serie,
       (SELECT c.value FROM json_each_text(row_to_json(n)) AS c
         WHERE c.key ~ 'chave' AND c.value ~ '^[0-9]{44}$' LIMIT 1) AS chave_nfe,
       x.dtentrega AS data_entrada,
       fo.nome AS fornecedor,
       fo.cpfcnpj AS cnpj_fornecedor,
       'CP' AS tipo_entrada,
       ROUND(x.quantidade, 3) AS quantidade,
       ROUND(x.valor / x.quantidade, 6) AS custo_unitario
  FROM (SELECT a.*,
               SUM(a.quantidade) OVER (PARTITION BY a.codproduto ORDER BY a.dtentrega DESC, a.idnotafiscal DESC) - a.quantidade AS antes,
               ROW_NUMBER() OVER (PARTITION BY a.codproduto ORDER BY a.dtentrega DESC, a.idnotafiscal DESC) AS ordem
          FROM (SELECT i.codestabelec, i.codproduto, n1.idnotafiscal, n1.dtentrega,
                       SUM(i.quantidade * COALESCE(NULLIF(i.qtdeunidade, 0), 1)) AS quantidade,
                       SUM(i.totalliquido) AS valor
                  FROM public.itnotafiscal i
                  JOIN public.notafiscal n1 ON n1.idnotafiscal = i.idnotafiscal
                 WHERE i.codestabelec = {{loja}}
                   AND n1.operacao = 'CP'
                   AND COALESCE(i.composicao, 'N') <> 'F'
                   AND n1.dtentrega <= {{data}}
                   AND n1.dtentrega >= CAST({{data}} AS date) - 730
                 GROUP BY i.codestabelec, i.codproduto, n1.idnotafiscal, n1.dtentrega
                HAVING SUM(i.quantidade * COALESCE(NULLIF(i.qtdeunidade, 0), 1)) > 0) a) x
  JOIN public.produtoestab pe ON pe.codestabelec = x.codestabelec AND pe.codproduto = x.codproduto
  JOIN public.notafiscal n ON n.idnotafiscal = x.idnotafiscal
  LEFT JOIN public.fornecedor fo ON fo.codfornec = n.codparceiro
 WHERE COALESCE(pe.sldatual, 0) > 0
   AND (x.antes < pe.sldatual OR x.ordem <= 3)
 ORDER BY x.codproduto, x.ordem$$,
 now());
