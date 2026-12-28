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

## Lançamentos da Controladoria

- `pagamentos_periodo` alimenta a importação horária de lançamentos. Traz os títulos
  a pagar de `ishop.fluxo` (`tptitulo = 'P'`, sem excluídos) pela data da baixa.
  Título sem baixa entra pela data do vencimento, com o aviso "sem baixa no iShop"
  na descrição, porque a loja lança os títulos mas quase não dá baixa neles.
- `contas_a_pagar` traz os mesmos títulos só pelo vencimento, com a situação
  (PAGO, VENCIDO, ABERTO).
- O código do tipo (`id_tipo`) sai do nome da natureza de lançamento: os 7 primeiros
  dígitos do md5 do nome, só com letras e números. O de-para dessas naturezas para as
  contas da Controladoria fica em `vr_lancamento_map`, por loja. Natureza nova no iShop
  entra como Despesas / OUTROS até ser classificada na tela.
- Título sem natureza é tratado como FORNECEDOR (compra de mercadoria).
- Transferências entre filiais saem com `origem = 'TRANSFERENCIA'` e o Hub não as grava.
- Número do documento e histórico são lidos de colunas opcionais de `fluxo`
  (`nrdocumento`, `nrtitulo`, `nrnotafiscal`, `nrduplicata`, `dsdocumento`, `dshistorico`,
  `dsobservacao`, `txobservacao`, `dsfluxo`). Se nenhuma existir, o documento é o `idfluxo`.

## Consultas próprias deste ERP

- `resultados_canal_periodo` e `recebimentos_canal_periodo` alimentam a tela
  Resultados por Canal (`/resultados-canais`).
- `vendas_canal_periodo` e `recebimentos_periodo` são versões anteriores, por dia.

O código do produto da taxa de entrega é do Galpão da Cerveja. Em outro cliente
iShop ele precisa ser trocado nas consultas.
