# Conferência das metas sazonais

Regra: 24 e 31 de dezembro seguem a sazonalidade da mesma data do ano anterior, não uma quinta-feira comum; seus picos não migram para 23 ou 30. Os totais mensais e dias fechados são preservados.

## Caminhos lidos e resultado
- Gerador de Metas (MetasGerador): geração individual e para todas as lojas chama distribuir_metas; geração pelo histórico chama gerar_metas. As duas funções foram corrigidas e executadas em PostgreSQL isolado nos testes.
- Sugestão Analítica (MetasSugestao, useSugestaoMetas, metasSugestao): cálculo por departamento e total passa por calcularPesosDiarios/distribuirMeta. Corrigido o alinhamento sazonal, a exclusão dos picos das médias e o ajuste de centavos em datas com peso zero.
- Redistribuição por dia ativo (redistribuir_metas): preserva o total e os dias desativados; ajuste de centavos corrigido para não criar meta numa véspera de peso zero.
- Calendário (gerar_calendario): informa o dia da semana; os geradores agora verificam a data sazonal diretamente, sem depender dessa classificação. Nenhuma edição manual do calendário foi alterada.
- Dashboard (Dashboard, dashboardMetas): lê metas salvas por data; rateio entre departamentos preserva a data. Não faz novo alinhamento semanal.
- PIC, PIC TV e canal PIC TV (PIC, PicTv, PicTvCanal): leem e somam metas salvas por data e departamento. Não geram pesos diários.
- Metas Cadastradas, Realizado, Premiação, Premiação Compradores e configuração de premiação: leem/somam metas salvas ou seus departamentos. Não geram pesos sazonais.
- Admin Metas: cadastra metas mensais diretamente; não distribui metas por dia da semana.
- Carteira e Book (Carteira, bookLeitura e resumo compartilhado do Book): somam as metas do mês. Não redistribuem metas diárias; books aprovados/enviados não foram alterados.
- WhatsApp diário (whatsapp-status/index e resumo): consulta metas salvas pela data exata. Mensagens já enviadas não foram alteradas.
- Sync diário (sync-diario-d1): consulta relatórios do Hub/ponte; não gera metas diárias.
- Sync VR, sync WebSac e importar-historico-vr: escrevem realizado na data do relatório, sem alinhar metas por dia da semana.
- Sync OneDrive: importa as datas/valores da planilha; não calcula pesos semanais. Sua configuração e seus fluxos de importação não foram alterados.

## Validação
- 19 testes aprovados: Sugestão Analítica, geradores SQL, recálculo autorizado e rateio do Dashboard.
- Recálculo de dezembro/2026 autorizado pelo usuário: 22 lojas, 52 departamentos, 1.612 dias. Retorno da operação confirmou preservação exata dos quatro totais mensais e zero dias fechados com meta.
- Leitura posterior do Duminduim: 23/12 R$ 15.422,17; 24/12 R$ 42.489,08; 30/12 R$ 15.422,17; 31/12 R$ 44.337,13.
- Compilação: último registro build OK.
- Conferência visual do Gerador bloqueada: a conta disponibilizada para o teste tem papel user, e a página exige admin/supervisor. A sessão foi restaurada, mas a página redirecionou ao login; nenhuma permissão foi modificada.
