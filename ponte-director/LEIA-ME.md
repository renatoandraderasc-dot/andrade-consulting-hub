# Ponte Director (SQL Server) — Supermercado Santa Izabel

Consultas do **Inventário de 31/12** para o ERP Director (banco `DBdirector`). As demais consultas
da ponte (vendas, compras, financeiro) continuam só na máquina da loja, em `C:\ponte-director\consultas`.

Copiar os três arquivos de `consultas/` para `C:\ponte-director\consultas`. A ponte relê a pasta a
cada pedido: não precisa reiniciar.

| Arquivo | Para quê |
| --- | --- |
| `inventario_abertura.sql` | Estoque por produto, custo, NCM, PIS/Cofins do cadastro e última nota |
| `inventario_notas.sql` | Notas de compra que cobrem o estoque, com número, série, chave e CNPJ |
| `_diag_inventario.sql` | Conferência das premissas abaixo (rodar uma vez) |

## De onde vem cada dado

Os nomes de tabela e coluna foram lidos do banco da loja em 30/12/2026 (`_tabelas` e `_colunas`).

| Dado | Origem |
| --- | --- |
| Estoque | `TBresumo_estoque.DFquantidade_Atual`, somando os tipos de estoque da unidade principal do item |
| Custo | `TBunidade_item_estoque_preco`: `DFcusto_real_c_icms` (com imposto), `DFcusto_real` (sem), `DFcusto_medio` |
| NCM | `TBitem_estoque_atacado_varejo.DFcod_classificacao_fiscal`; sem ele, `DFncm` da última nota |
| PIS/Cofins | `DFcod_cst_pis` e `DFcod_cst_cofins` do mesmo cadastro (CST de saída) |
| Unidade | `TBunidade` da unidade do estoque (sigla EDI; sem ela, a descrição) |
| Notas | `TBnota_fiscal_entrada` + `TBitem_nota_fiscal_entrada`: nota finalizada (`DFstatus = 'F'`), não cancelada, CFO 306 a 309 |
| CST da entrada | `TBitem_nota_fiscal_entrada.DFcod_cst_pis` |

## Premissas ainda não conferidas no banco

As consultas rodaram só num banco de teste montado com essas colunas. `_diag_inventario` confere:

1. **Tipos de estoque**: a quantidade soma todos os tipos (`TBtipo_estoque`). Se algum tipo não
   for mercadoria da loja, ele precisa sair da soma.
2. **Fator de conversão**: a quantidade da nota vira unidade do estoque por
   `DFqtde × fator da unidade da nota ÷ fator da unidade do estoque`.
3. **Classificação fiscal**: o código do cadastro é tratado como o próprio NCM quando tem 7 ou 8 dígitos.
4. **Cadastro atacado/varejo**: `DFcod_item_estoque_atacado_varejo` é tratado como o código do item.
5. **Posição por data**: `estoque_na_data` sai vazio. O `TBhistorico_estoque` pode dar a posição de
   uma data passada; o diagnóstico compara o último histórico com o saldo de agora para decidir.

Enquanto a posição por data não estiver conferida, a consulta devolve o saldo do momento: rodar no
próprio dia do inventário, depois do fechamento, ou usar a posição guardada pelo botão da tela.
