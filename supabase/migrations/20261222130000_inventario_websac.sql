-- INVENTARIO DE 31/12 e BLOCO H para lojas WebSac (Nascimento).
-- Consultas somente leitura, publicadas em websac_relatorios. Pode rodar de novo.
-- As quatro consultas de apoio sao opcionais: se a tabela nao existir no WebSac, a tela usa o NCM e a unidade UN.

DELETE FROM public.websac_relatorios WHERE nome IN ('inventario_abertura','pricing_tributario_piscofins','pricing_tributario_ncm','inventario_abertura_unidades','inventario_abertura_unidades_base');

INSERT INTO public.websac_relatorios (nome, descricao, sql, atualizado_em) VALUES
('inventario_abertura',
 'Inventario de 31/12: posicao de estoque com custo, cadastro fiscal e ultima nota de compra (Bloco H e credito de CBS)',
 $$SELECT pe.codestabelec AS id_loja,
       p.codproduto AS codigo,
       (SELECT CAST(ean.codean AS text) FROM public.produtoean ean
         WHERE ean.codproduto = p.codproduto
         ORDER BY LENGTH(CAST(ean.codean AS text)) DESC LIMIT 1) AS codigo_barras,
       (CASE WHEN length(COALESCE(p.descricaofiscal,'')) > length(COALESCE(p.descricao,'')) THEN p.descricaofiscal ELSE p.descricao END) AS descricao,
       COALESCE(d.nome, 'SEM DEPARTAMENTO') AS m1_departamento,
       g.descricao AS m2_grupo,
       ROUND(pe.sldatual, 3) AS estoque_atual,
       CAST(NULL AS numeric) AS estoque_na_data,
       ROUND(pe.customedrep, 6) AS custo_com_imposto,
       CAST(NULL AS numeric) AS custo_sem_imposto,
       ROUND(pe.customedrep, 6) AS custo_medio_com_imposto,
       ROUND(pe.precovrj, 2) AS preco_atual,
       u.idnotafiscal AS ultima_nota,
       u.dtentrega AS ultima_entrada,
       u.fornecedor AS ultimo_fornecedor,
       u.custo AS ultimo_custo,
       (SELECT json_object_agg(e.key, e.value)
          FROM json_each(row_to_json(p)) AS e
         WHERE e.key ~ '(ncm|cest|pis|cofins|cst|tribut|natureza|cbs|ibs|classtrib|classfisc|embal|unid|ipi)') AS fiscal
  FROM public.produtoestab pe
  JOIN public.produto p ON p.codproduto = pe.codproduto
  LEFT JOIN public.departamento d ON d.coddepto = p.coddepto
  LEFT JOIN public.grupoprod g ON g.coddepto = p.coddepto AND g.codgrupo = p.codgrupo
  LEFT JOIN (SELECT DISTINCT ON (i.codproduto)
                    i.codproduto, n.idnotafiscal, n.dtentrega, fo.nome AS fornecedor,
                    ROUND(i.totalliquido / NULLIF(i.quantidade * COALESCE(NULLIF(i.qtdeunidade, 0), 1), 0), 4) AS custo
               FROM public.itnotafiscal i
               JOIN public.notafiscal n ON n.idnotafiscal = i.idnotafiscal
               LEFT JOIN public.fornecedor fo ON fo.codfornec = n.codparceiro
              WHERE i.codestabelec = {{loja}}
                AND n.operacao = 'CP'
                AND COALESCE(i.composicao, 'N') <> 'F'
                AND n.dtentrega <= {{data}}
                AND n.dtentrega >= CAST({{data}} AS date) - 730
              ORDER BY i.codproduto, n.dtentrega DESC, n.idnotafiscal DESC) u ON u.codproduto = p.codproduto
 WHERE pe.codestabelec = {{loja}}
   AND COALESCE(pe.sldatual, 0) <> 0
 ORDER BY p.codproduto$$,
 now()),
('pricing_tributario_piscofins',
 'Tabela de situacoes de PIS/Cofins do cadastro (apoio do Pricing Tributario e do Inventario)',
 $$SELECT row_to_json(t) AS linha FROM public.piscofins t$$,
 now()),
('pricing_tributario_ncm',
 'Tabela de NCM do cadastro (apoio do Pricing Tributario e do Inventario)',
 $$SELECT row_to_json(t) AS linha FROM public.ncm t$$,
 now()),
('inventario_abertura_unidades',
 'Embalagens do cadastro (apoio do Bloco H: unidade de cada produto)',
 $$SELECT row_to_json(t) AS linha FROM public.embalagem t$$,
 now()),
('inventario_abertura_unidades_base',
 'Unidades de medida do cadastro (apoio do Bloco H: sigla da unidade)',
 $$SELECT row_to_json(t) AS linha FROM public.unidade t$$,
 now());
