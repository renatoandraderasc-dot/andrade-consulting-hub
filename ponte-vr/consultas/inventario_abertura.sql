-- inventario_abertura (VR Master / PostgreSQL) - SOMENTE LEITURA
-- Tela Inventario 31/12 do Hub: posicao de estoque por produto com custo, NCM, cadastro fiscal e a
-- ultima nota de compra (para o Bloco H e para o credito presumido de CBS sobre o estoque).
-- Parametros: loja (0 = todas) e data (data do inventario).
-- estoque_na_data vem da tabela historica de estoque do VR, quando ela tem a posicao da data pedida;
-- estoque_atual e sempre o saldo de agora. Os campos fiscais e de unidade saem como estao gravados.
WITH pin AS (
  SELECT {{loja}}::int AS loja, {{data}}::date AS data
),
hist AS (
  SELECT DISTINCT ON (e.id_loja, e.id_produto)
         e.id_loja, e.id_produto,
         COALESCE(NULLIF(to_jsonb(e) ->> 'estoque', '')::numeric,
                  NULLIF(to_jsonb(e) ->> 'quantidade', '')::numeric,
                  NULLIF(to_jsonb(e) ->> 'saldo', '')::numeric) AS quantidade
  FROM public.estoque e
  CROSS JOIN pin
  WHERE e.data = pin.data
    AND (e.id_loja = pin.loja OR pin.loja = 0)
  ORDER BY e.id_loja, e.id_produto
),
ult AS (
  SELECT DISTINCT ON (ne.id_loja, nei.id_produto)
         ne.id_loja, nei.id_produto,
         ne.numeronota, ne.dataentrada, nei.custocomimposto,
         COALESCE(NULLIF(f.razaosocial, ''), f.nomefantasia) AS fornecedor
  FROM public.notaentrada ne
  CROSS JOIN pin
  JOIN public.notaentradaitem nei ON nei.id_notaentrada = ne.id
  LEFT JOIN public.fornecedor f ON f.id = ne.id_fornecedor
  WHERE ne.dataentrada <= pin.data
    AND ne.dataentrada >= pin.data - 730
    AND (ne.id_loja = pin.loja OR pin.loja = 0)
  ORDER BY ne.id_loja, nei.id_produto, ne.dataentrada DESC, ne.id DESC
),
barras AS (
  SELECT DISTINCT ON (pa.id_produto) pa.id_produto, pa.codigobarras
  FROM public.produtoautomacao pa
  ORDER BY pa.id_produto, (length(pa.codigobarras::text) = 13) DESC, pa.codigobarras DESC
)
SELECT
  pc.id_loja,
  p.id                              AS codigo,
  b.codigobarras::text              AS codigo_barras,
  p.descricaocompleta               AS descricao,
  m1.descricao                      AS mercadologico1,
  m2.descricao                      AS mercadologico2,
  pc.estoque                        AS estoque_atual,
  hist.quantidade                   AS estoque_na_data,
  pc.custocomimposto                AS custo_com_imposto,
  pc.custosemimposto                AS custo_sem_imposto,
  pc.customediocomimposto           AS custo_medio_com_imposto,
  pc.precovenda                     AS preco_atual,
  ult.numeronota                    AS ultima_nota,
  ult.dataentrada                   AS ultima_entrada,
  ult.fornecedor                    AS ultimo_fornecedor,
  ult.custocomimposto               AS ultimo_custo,
  (SELECT jsonb_object_agg(e.key, e.value)
     FROM jsonb_each(to_jsonb(p)) AS e
    WHERE e.key ~ '(ncm|cest|pis|cofins|cst|tribut|natureza|cbs|ibs|reforma|classtrib|monofas|seletivo|embalagem|unidade|origem|importa)') AS fiscal,
  (SELECT jsonb_object_agg(e.key, e.value)
     FROM jsonb_each(to_jsonb(pc)) AS e
    WHERE e.key ~ '(ncm|cest|pis|cofins|cst|tribut|natureza|cbs|ibs|reforma|classtrib|monofas|seletivo)') AS fiscal_loja
FROM public.produtocomplemento pc
JOIN pin ON (pc.id_loja = pin.loja OR pin.loja = 0)
JOIN public.produto p ON p.id = pc.id_produto
LEFT JOIN hist ON hist.id_loja = pc.id_loja AND hist.id_produto = pc.id_produto
LEFT JOIN ult ON ult.id_loja = pc.id_loja AND ult.id_produto = pc.id_produto
LEFT JOIN barras b ON b.id_produto = p.id
LEFT JOIN public.mercadologico m1 ON m1.nivel = 1 AND m1.mercadologico1 = p.mercadologico1
LEFT JOIN public.mercadologico m2 ON m2.nivel = 2 AND m2.mercadologico1 = p.mercadologico1 AND m2.mercadologico2 = p.mercadologico2
WHERE COALESCE(hist.quantidade, 0) <> 0 OR COALESCE(pc.estoque, 0) <> 0
ORDER BY p.id
