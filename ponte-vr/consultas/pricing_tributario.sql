-- pricing_tributario (VR Master / PostgreSQL) - SOMENTE LEITURA
-- Tela Pricing Tributario do Hub: produtos com venda no periodo, com preco, custo, familia,
-- mercadologico e o cadastro fiscal (NCM, PIS/Cofins, campos da reforma).
-- Parametros: loja (0 = todas), inicio e fim (periodo de venda).
-- Os campos fiscais saem em "fiscal" (do produto) e "fiscal_loja" (do produto na loja) exatamente
-- como estao gravados no VR; o Hub interpreta. Assim a consulta nao depende do nome das colunas.
WITH pin AS (
  SELECT {{loja}}::int AS loja, {{inicio}}::date AS inicio, {{fim}}::date AS fim
),
vend AS (
  SELECT v.id_loja, v.id_produto,
         SUM(v.quantidade) AS quantidade,
         SUM(v.valortotal) AS valor
  FROM public.venda v
  CROSS JOIN pin
  WHERE v.data BETWEEN pin.inicio AND pin.fim
    AND (v.id_loja = pin.loja OR pin.loja = 0)
  GROUP BY v.id_loja, v.id_produto
  HAVING SUM(v.quantidade) > 0
),
barras AS (
  SELECT DISTINCT ON (pa.id_produto) pa.id_produto, pa.codigobarras
  FROM public.produtoautomacao pa
  ORDER BY pa.id_produto, (length(pa.codigobarras::text) = 13) DESC, pa.codigobarras DESC
),
ofe AS (
  SELECT DISTINCT o.id_loja, o.id_produto
  FROM public.oferta o
  WHERE CURRENT_DATE BETWEEN o.datainicio AND o.datatermino
)
SELECT
  pc.id_loja,
  p.id                              AS codigo,
  b.codigobarras::text              AS codigo_barras,
  p.descricaocompleta               AS descricao,
  m1.descricao                      AS mercadologico1,
  m2.descricao                      AS mercadologico2,
  m3.descricao                      AS mercadologico3,
  p.id_familiaproduto               AS id_familia,
  to_jsonb(fam) ->> 'descricao'     AS familia,
  pc.precovenda                     AS preco_atual,
  pc.custocomimposto                AS custo_com_imposto,
  pc.custosemimposto                AS custo_sem_imposto,
  pc.estoque                        AS estoque_atual,
  vend.quantidade                   AS quantidade_periodo,
  vend.valor                        AS venda_periodo,
  (ofe.id_produto IS NOT NULL)      AS em_oferta_hoje,
  (SELECT jsonb_object_agg(e.key, e.value)
     FROM jsonb_each(to_jsonb(p)) AS e
    WHERE e.key ~ '(ncm|cest|pis|cofins|cst|tribut|natureza|cbs|ibs|reforma|classtrib|monofas|seletivo)') AS fiscal,
  (SELECT jsonb_object_agg(e.key, e.value)
     FROM jsonb_each(to_jsonb(pc)) AS e
    WHERE e.key ~ '(ncm|cest|pis|cofins|cst|tribut|natureza|cbs|ibs|reforma|classtrib|monofas|seletivo)') AS fiscal_loja
FROM vend
JOIN public.produtocomplemento pc ON pc.id_loja = vend.id_loja AND pc.id_produto = vend.id_produto
JOIN public.produto p ON p.id = pc.id_produto
LEFT JOIN barras b ON b.id_produto = p.id
LEFT JOIN ofe ON ofe.id_loja = pc.id_loja AND ofe.id_produto = pc.id_produto
LEFT JOIN public.familiaproduto fam ON fam.id = p.id_familiaproduto
LEFT JOIN public.mercadologico m1 ON m1.nivel = 1 AND m1.mercadologico1 = p.mercadologico1
LEFT JOIN public.mercadologico m2 ON m2.nivel = 2 AND m2.mercadologico1 = p.mercadologico1 AND m2.mercadologico2 = p.mercadologico2
LEFT JOIN public.mercadologico m3 ON m3.nivel = 3 AND m3.mercadologico1 = p.mercadologico1 AND m3.mercadologico2 = p.mercadologico2 AND m3.mercadologico3 = p.mercadologico3
ORDER BY p.id
