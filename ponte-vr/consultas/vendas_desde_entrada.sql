-- vendas_desde_entrada (VR Master / PostgreSQL) - SOMENTE LEITURA
-- Estoque dinamico do Inventario 31/12 numa consulta so: para cada produto e cada data de entrada
-- (nota de compra) dentro do periodo, a quantidade vendida dessa data ate o fim do periodo.
-- O Hub continua pegando a compra e a ultima entrada na consulta estoque_dinamico e subtrai a venda
-- que sai daqui; antes ele somava as vendas pedindo um dia de cada vez (ranking_produtos).
-- Parametros: loja (0 = todas), inicio e fim.
WITH pin AS (
  SELECT {{loja}}::int AS loja, {{inicio}}::date AS inicio, {{fim}}::date AS fim
),
entradas AS (
  SELECT DISTINCT nei.id_produto, ne.dataentrada::date AS data
  FROM public.notaentrada ne
  CROSS JOIN pin
  JOIN public.notaentradaitem nei ON nei.id_notaentrada = ne.id
  WHERE ne.dataentrada >= pin.inicio
    AND ne.dataentrada < pin.fim + 1
    AND (ne.id_loja = pin.loja OR pin.loja = 0)
),
vendas AS (
  SELECT v.id_produto, v.data::date AS data, SUM(v.quantidade) AS quantidade
  FROM public.venda v
  CROSS JOIN pin
  WHERE v.data >= pin.inicio
    AND v.data < pin.fim + 1
    AND (v.id_loja = pin.loja OR pin.loja = 0)
    AND v.id_produto IN (SELECT e.id_produto FROM entradas e)
  GROUP BY v.id_produto, v.data::date
),
dias AS (
  SELECT x.id_produto, x.data, SUM(x.quantidade) AS quantidade, BOOL_OR(x.entrada) AS entrada
  FROM (
    SELECT id_produto, data, quantidade, false AS entrada FROM vendas
    UNION ALL
    SELECT id_produto, data, 0, true FROM entradas
  ) x
  GROUP BY x.id_produto, x.data
),
acumulado AS (
  SELECT d.id_produto, d.data, d.entrada,
         SUM(d.quantidade) OVER (PARTITION BY d.id_produto ORDER BY d.data DESC) AS qtd_venda
  FROM dias d
)
SELECT a.id_produto                  AS codigo,
       to_char(a.data, 'YYYY-MM-DD') AS data_entrada,
       ROUND(a.qtd_venda, 3)         AS qtd_venda
FROM acumulado a
WHERE a.entrada
ORDER BY a.id_produto, a.data
