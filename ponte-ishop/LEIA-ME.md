# Ponte iShop (Alterdata Shop)

Consultas da ponte para clientes com ERP iShop / Alterdata Shop sobre PostgreSQL
(banco `ALTERDATA_SHOP`, schema `ishop`). Primeiro cliente: Galpão da Cerveja.

A loja precisa estar cadastrada no Hub com o código da loja (1, 2, 3): todas as
consultas com período usam o parâmetro `loja`, e `0` traz todas as lojas.

## Regras usadas

| Indicador | Origem |
| --- | --- |
| Venda | `docitem.vlmovimento`, operação `V`, sem cancelados (`stdocumentocancelado = '*'`) |
| Custo | `docitem.vlcusto`, que é o custo total da linha |
| Compra | `docitem.vlmovimento`, operação `C` |
| Departamento | `grupo.nmgrupo` |
| Taxa de entrega | produto `P006DD6PDC` (TAXA HUB), em departamento próprio e fora da margem |
| Estoque atual | última linha de `ishop.estoque` por produto e loja |
| Dinheiro recebido | `movcaix`, com as linhas de troco (`sttroco = '*'`) descontadas |
| Canal | venda sem registro em `documento_spice` é balcão; com registro, delivery pela `origem_pedido` |

## Consultas próprias deste ERP

- `resultados_canal_periodo` e `recebimentos_canal_periodo` alimentam a tela
  Resultados por Canal (`/resultados-canais`).
- `vendas_canal_periodo` e `recebimentos_periodo` são versões anteriores, por dia.

O código do produto da taxa de entrega é do Galpão da Cerveja. Em outro cliente
iShop ele precisa ser trocado nas consultas.
