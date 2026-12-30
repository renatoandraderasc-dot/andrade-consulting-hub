-- inventario_notas (VR Master / PostgreSQL) - SOMENTE LEITURA
-- Tela Inventario 31/12 do Hub: notas de compra que cobrem o estoque de cada produto.
-- Para cada produto com estoque, traz as notas de entrada da mais recente para a mais antiga, ate a
-- soma das quantidades cobrir o estoque (e sempre as 3 ultimas, para a tela poder cobrir tambem o
-- estoque dinamico). Busca nos 24 meses anteriores a data. Parametros: loja (0 = todas) e data.
-- numero, serie e chave saem como estao gravados na nota; a chave e o campo de 44 digitos.
-- fiscal_entrada traz os campos de PIS/Cofins do item da nota como estao gravados (para a tela
-- reconhecer compra com aliquota zero, isencao ou suspensao); vem vazio se a nota nao guarda isso.
-- Para a loja responder dentro do tempo do tunel: so entram as notas dos produtos que tem estoque,
-- e os campos de PIS/Cofins sao lidos so das notas que saem no resultado (nao de todas as de 24 meses).
WITH pin AS (
  SELECT {{loja}}::int AS loja, {{data}}::date AS data
),
alvo AS (
  SELECT pc.id_loja, pc.id_produto,
         GREATEST(COALESCE(pc.estoque, 0), COALESCE(h.quantidade, 0)) AS quantidade
  FROM public.produtocomplemento pc
  JOIN pin ON (pc.id_loja = pin.loja OR pin.loja = 0)
  LEFT JOIN (
    SELECT DISTINCT ON (e.id_loja, e.id_produto) e.id_loja, e.id_produto,
           COALESCE(NULLIF(to_jsonb(e) ->> 'estoque', '')::numeric,
                    NULLIF(to_jsonb(e) ->> 'quantidade', '')::numeric,
                    NULLIF(to_jsonb(e) ->> 'saldo', '')::numeric) AS quantidade
    FROM public.estoque e
    CROSS JOIN pin
    WHERE e.data = pin.data AND (e.id_loja = pin.loja OR pin.loja = 0)
    ORDER BY e.id_loja, e.id_produto
  ) h ON h.id_loja = pc.id_loja AND h.id_produto = pc.id_produto
  WHERE GREATEST(COALESCE(pc.estoque, 0), COALESCE(h.quantidade, 0)) > 0
),
itens AS (
  SELECT ne.id_loja, nei.id_produto, ne.id AS id_nota, ne.dataentrada,
         SUM(nei.quantidade * COALESCE(NULLIF(nei.qtdembalagem, 0), 1)) AS quantidade,
         SUM(nei.custocomimposto * nei.quantidade * COALESCE(NULLIF(nei.qtdembalagem, 0), 1)) AS valor
  FROM public.notaentrada ne
  CROSS JOIN pin
  JOIN public.notaentradaitem nei ON nei.id_notaentrada = ne.id
  JOIN alvo ON alvo.id_loja = ne.id_loja AND alvo.id_produto = nei.id_produto
  WHERE ne.dataentrada <= pin.data
    AND ne.dataentrada >= pin.data - 730
    AND (ne.id_loja = pin.loja OR pin.loja = 0)
  GROUP BY ne.id_loja, nei.id_produto, ne.id, ne.dataentrada
  HAVING SUM(nei.quantidade * COALESCE(NULLIF(nei.qtdembalagem, 0), 1)) > 0
),
acum AS (
  SELECT i.*,
         SUM(i.quantidade) OVER w - i.quantidade AS antes,
         ROW_NUMBER() OVER w AS ordem
  FROM itens i
  WINDOW w AS (PARTITION BY i.id_loja, i.id_produto ORDER BY i.dataentrada DESC, i.id_nota DESC)
)
SELECT a.id_loja,
       a.id_produto                       AS codigo,
       a.ordem,
       a.id_nota,
       ne.numeronota                      AS numero_nota,
       to_jsonb(ne) ->> 'serie'           AS serie,
       (SELECT c.value FROM jsonb_each_text(to_jsonb(ne)) AS c
         WHERE c.key ~ 'chave' AND c.value ~ '^[0-9]{44}$' LIMIT 1) AS chave_nfe,
       a.dataentrada                      AS data_entrada,
       COALESCE(NULLIF(f.razaosocial, ''), f.nomefantasia) AS fornecedor,
       to_jsonb(f) ->> 'cnpj'             AS cnpj_fornecedor,
       te.descricao                       AS tipo_entrada,
       ROUND(a.quantidade, 3)             AS quantidade,
       ROUND(a.valor / a.quantidade, 6)   AS custo_unitario,
       (SELECT jsonb_object_agg(e.key, e.value)
          FROM (SELECT to_jsonb(x) AS linha
                  FROM public.notaentradaitem x
                 WHERE x.id_notaentrada = a.id_nota AND x.id_produto = a.id_produto
                 LIMIT 1) AS item,
               jsonb_each(item.linha) AS e
         WHERE e.key ~ '(pis|cofins|cst)') AS fiscal_entrada
FROM acum a
JOIN alvo ON alvo.id_loja = a.id_loja AND alvo.id_produto = a.id_produto
JOIN public.notaentrada ne ON ne.id = a.id_nota
LEFT JOIN public.fornecedor f ON f.id = ne.id_fornecedor
LEFT JOIN public.tipoentrada te ON te.id = ne.id_tipoentrada
WHERE a.antes < alvo.quantidade OR a.ordem <= 3
ORDER BY a.id_produto, a.ordem
