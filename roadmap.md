# Oportunidade Festas — Ribeirão Bonito
- [ ] Salvar na ponte local a consulta `oportunidade_festas` otimizada (entregue em Arquivos em 18/12/2026, resultado idêntico ao original em banco de teste) e testar o período completo no app; o arquivo da consulta não está neste projeto.

# Encarte automático (kit de 17/12/2026)
- [x] Banco, módulos do kit sem alteração, histórico (528 linhas) e regras do Duminduim (116 linhas dos encartes de dezembro) instalados.
- [x] Sugestão com histórico de promoções, preço último praticado e clube, não repetir rígido, regras de produto, capa por giro e categorias obrigatórias; encarte de sexta a domingo do Duminduim conferido (sem sal, polvilho, fígado, acém e suíno; com sabão em pó, molho de tomate e leite condensado; nada dos encartes de 18 a 24/12).
- [x] Telas: Regras (opções novas, regras de produto, categorias obrigatórias, agenda, importar promoções) e Montagem (resposta à promoção, clube, abrir encarte salvo, completar vazias, remover e sugerir outro, bloqueados com "Usar mesmo assim"); conferidas no navegador com o Duminduim.
- [x] Agenda automática de hora em hora das 09h às 13h; só gera rascunho.
- [ ] Aguardando o Renato: cadastrar as linhas da agenda do Duminduim (Regras > Agenda automática) e copiar as consultas do kit para a ponte da loja (vendas_promo_dia, ofertas_periodo, analise_compras). Sem analise_compras salvo por 28 dias, todo item sai com "estoque dinâmico não conferido".
- [ ] Não feito: produto digitado pelo código na Montagem ainda não é conferido contra regras de produto e repetição; botão "Adicionar posição" segue o que já existia (linha nova no fim da face). A agenda ainda não rodou uma vez de verdade.

# Escala Embu — 2 turnos
- [x] Parametrizar Abertura/Fechamento, pico 24 e 31/12, 5x2 desde 14/12 e setores de uma pessoa; rascunho de dezembro regerado com 0 erros e nenhum setor sem abertura ou fechamento.
- [ ] Aguardando respostas: horário da Fabiana (usando Abertura 07:00) e segunda folga dos setores de uma pessoa (usando sábado).

# Produtos fora do mix
- [x] Botão Fora do mix (linha e lote) na Gestão de Produtos e tela /produtos-fora-mix para devolver; marcar, recarregar e devolver conferidos no app com o produto 754, sem deixar registro.
- [x] Escondido em Gestão, PIC sem giro, Produtos sem venda, Estoque Dinâmico, Capilaridade e resumo diário do WhatsApp (publicado); Comparativo por produtos não foi escolhido. Estoque Dinâmico, Capilaridade, PIC e resumo real não foram abertos com um produto marcado.

# Gestão Produtos sem giro e em queda
- [x] Botões Excel e PDF da aba/filtros ativos, todos os produtos filtrados e subtotais; 24 testes aprovados e ambos downloads conferidos com dois cientes reais do Oliveira.
- [x] Seleção por página ou todos do filtro, cotação/ciência em lote com confirmação e progresso; 25 testes aprovados e gravação/reabertura das duas ações conferidas no Bom de Preço RS com conta temporária.
- [x] Mostrar subtotais dos produtos filtrados e quantidade por categoria; filtro Açougue conferido com 83 produtos e totais recalculados.
- [x] Identificar o usuário em Cientes do mês, inclusive nas marcações existentes, sem ampliar acesso aos perfis; nome conferido no Oliveira.
- [x] Exibir os três meses anteriores separadamente, preservando a média e os critérios atuais; nove testes aprovados e compilação OK.
- [x] Criar checklist mensal por loja com Ciente persistido, pendências e opção de desfazer; acesso para quem já tem PIC ou módulo próprio, sem alterar o PIC.
- [x] Seis testes aprovados; produto 864 do Nascimento Embu removido das pendências, ciência persistida após reabrir, outubro sem marcação de novembro, desfazer conferido e teste removido; celular sem transbordamento e compilação OK.
- [x] Aplicar à Gestão o layout do Estoque Dinâmico, preservando filtros, cálculos, ciências e o PIC; desktop, abas, busca e celular conferidos sem alterar dados.

# Sugestão de Mix
- [x] Criar página administrativa alimentada somente por `mix_sugestoes` e `mix_base_resumo`, sem pontes nem `relatorio_cache`.
- [x] Adicionar rota, módulo e menu; filtros em memória, agrupamento, gráfico, estados e exportação Excel.
- [x] Instalar a base autorizada, concluir carga com 25 lojas e 125.855 EANs; seis testes aprovados, RPCs 200, filtros sem nova chamada, Excel com 15 abas e celular sem transbordamento.

# Recebimento — vínculo manual de EAN
- [x] Colunas e chamada WebSac verificadas; recebimento publicado, com validação de entrada, estado EM_CONTAGEM e autoria antes de gravar no ERP.
- [x] Seletor nas duas etapas, cadastro opcional, ocorrências e preservação na recontagem; 18 testes aprovados e compilação OK.
- [ ] Conferir fluxo real e gravação WebSac: conta disponível redireciona /recebimento para /dashboard; função hub_vincular_ean no ERP não foi executada para não alterar cadastros reais sem item indicado.

# Recebimento — referência do fornecedor
- [x] Referência e consulta cadastradas e verificadas no Cloud; recebimento republicado com prioridade EAN → referência por fornecedor.
- [x] Referências nas três etapas com projeção sem valores na contagem; 14 testes aprovados e compilação OK.
- [ ] Conferência com nota real bloqueada: conta disponível redireciona /recebimento para /dashboard; necessário acesso autorizado e nota indicada.

# Ajustes do Painel de Compras

# Contagem — itens da nota sem quantidades/preços
- [x] Exibir identidades da nota e recontagem, status por rodada e Usar EAN; preservar funções/tabelas.
- [x] 17 testes aprovados, incluindo projeção segura, status e Usar EAN com foco na quantidade; compilação OK.
- [ ] Conferir visualmente desktop/celular com nota real: a conta do solicitante é redirecionada ao Dashboard ao abrir Recebimento, impedindo acesso à tela.

# Contagem cega — apresentação da recontagem
- [x] Decisão anterior substituída: itens agora visíveis por decisão explícita do dono do produto; somente quantidades e preços da nota ficam ocultos.
- [x] 12 testes aprovados e compilação OK; conferência com nota real bloqueada: a conta do solicitante foi redirecionada ao Dashboard ao abrir Recebimento.

# Recebimento de NF-e — passo 4 (fase 2)
- [x] Cadastrar hub_gerar_pedido sem alterar tabelas; aplicar somente as duas alterações solicitadas em recebimento e republicar.
- [x] Ativar criação por supervisor/admin no bloqueio sem pedido, com espera, erros do WebSac e revalidação automática; testes de criação/permissões/revalidação aprovados e publicação confirmada.
- [ ] Conferir criação com nota real: conta disponível não tem acesso ao módulo e foi redirecionada ao Dashboard; nenhuma nota foi indicada para gerar pedido real.

# Acesso de demonstração — supermercado fictício
- [x] Criar conta com e-mail e senha, sem perfil pessoal novo nem permissões de lojas reais; espaço fictício protegido no Cloud e instruções privadas em Files.
- [x] Preencher 59 telas demonstrativas em sete áreas, com 36 produtos, 16 funcionários, 12 meses e 5.840 marcações; edições salvas, exportações e ações simuladas sem ERP ou e-mails reais.
- [x] Login e 59 links conferidos; produto persistido após reabrir, Excel exportado, PIS lançado, escala publicada/travada/reaberta, contagem cega concluída e telão com três módulos; celular 405px sem transbordamento. 28 testes aprovados; sete tabelas reais bloqueadas e funções privilegiadas recusadas para a conta de demonstração; dados fictícios restaurados após os testes e compilação OK.

# Apresentação do SaaS para palestra
- [x] Criar apresentação pública separada dos dados das lojas, com 15 telas nos seis pilares, navegação e tela cheia em /apresentacao; link Demonstração no site.
- [x] Incluir 12 fotos ilustrativas e vídeo de 24 segundos sem expor clientes; uploads podem substituir cada tela.
- [x] Permitir adicionar a logo do parceiro, fotos e vídeos em IndexedDB no navegador, informando que não acompanham o link compartilhado.
- [x] Nove testes aprovados, incluindo recuperação de ponteiros de mídia vazios/incompletos; logo e vídeo persistidos após reabrir, vídeo reproduzido, notas salvas, grade, ampliação, apresentador sincronizado, teclado, tela cheia horizontal, swipe e celular 489px sem transbordamento; 15 páginas de impressão com imagens carregadas e compilação OK. Fotos/vídeo do CDN testados via encaminhamento do navegador ao host da prévia, pois localhost não serve /__l5e.

# Relatórios atualizados — Comparativo Cobal e Hub
- [x] Corrigir outubro fechado do Cobal usando a leitura completa já salva no Hub: 4.389 produtos, R$ 750.582,34 e volume 81.088,881.
- [x] Leituras compartilhadas, relatórios mensais/anuais e Cont Rede priorizam dados completos mais recentes do Hub, sem escrever lançamentos manuais.
- [x] Abrir o Comparativo com meses salvos, sem consulta automática à loja; filtros e troca de loja protegidos contra respostas antigas.
- [x] 62 testes aprovados; total e lucro de R$ 237.045,31 conferidos no Cobal autenticado, por produto e após reabrir; celular 405px sem transbordamento e sem erros.

# Conexões — sincronização individual e consultas sem 504
- [x] Corrigir relatórios pesados com consultas diárias sequenciais, reaproveitando o Hub e sem apresentar períodos incompletos como totais.
- [x] Mostrar última sincronização completa, última leitura salva, progresso persistido e botão individual por loja em Conexões; sem consultar ERP ao abrir.
- [x] Verificar fluxo autenticado desktop/celular e 32 testes; Oliveira terminou 37 consultas com 29 salvas, 7 indisponíveis e 1 falha no catálogo (resultado parcial exibido após reabrir). Nenhum lançamento manual alterado.

# Compras × Vendas — Cobal
- [x] Conferir relatórios completos de setembro e outubro e departamentos cadastrados do Cobal.
- [x] Mostrar todos os departamentos e movimentos em Compras × Vendas e realizado, sem filtros de ativação de metas ou atividade recente dos produtos; incluir departamentos sem movimento.
- [x] Cinco testes aprovados, compilação OK e consulta real conferida no Nascimento Embu sem erros. Valores completos do Cobal conferidos no Hub; sessão disponível não permite conferência visual nessa loja.

# Análise Anual — Medeiros 2026
- [x] Validar leitura mensal de 2026 com acesso administrativo ao Medeiros: janeiro a outubro exibidos; consultas dos meses faltantes concluídas e salvas no Hub. Novembro fica fora pela regra vigente de meses fechados.

# Recebimento de NF-e — passo 3
- [x] Criar fila, scanner, validação, lista cega, resultado, painel e parâmetros sem alterar funções ou tabelas.
- [x] Registrar navegação e restringir WebSac; seis testes de regras aprovados e compilação OK.
- [ ] Validar câmera e fluxo com nota real: sessão disponível é Usuário sem módulo recebimento autorizado; cadastro de perfil comprador não existe no modelo publicado (ações gerenciais usam supervisor/admin).

# Recebimento de NF-e — passo 2
- [x] Aplicar e conferir os dois relatórios enviados.
- [x] Criar recebimento e websac-entrada sem telas nem alterações em outras funções; CORS do SDK e verificações de nulidade exigidos pelo projeto.
- [x] Publicação das duas confirmada; ambas recusam token inválido com 401 e cinco testes passaram; nenhuma nota real gravada. Fluxo autenticado não testado por ausência de sessão nesta chamada.

# Revisão dos seis alertas
- [x] Restaurar fórmula de metas com ajuste de centavos e preservar metas dos compradores; definição real testada em PostgreSQL descartável.
- [x] Preservar foco e texto ao salvar campanhas; teste aprovado.
- [x] Complementar vendas desde última entrada por datas verificadas em analise_compras, sequencialmente até D-1; cinco testes aprovados. Produto 270410 confirmado no cache com entrada 30/09 e 75 unidades; conferência ao vivo bloqueada por acesso da sessão à loja.
- [x] Evitar soma duplicada de metas no Dashboard Financeiro; teste aprovado.
- [x] Corrigir imagem de premiação no celular; captura 768px validada. Conferência das páginas com dados reais bloqueada pelas permissões da sessão disponível.

# Escala de Funcionários
- [x] Receber e preservar o motor e seus testes; 17 testes aprovados.
- [x] Preparar as tabelas e permissões da escala, protegendo rascunhos e vínculos entre lojas.
- [x] Criar Escala do Mês com geração, edição, conformidade, publicação e exportações.
- [x] Criar Funcionários e Ausências com cadastro e importação Excel.
- [x] Criar Regras e Turnos, cobertura, datas especiais e marcos configuráveis.
- [x] Verificar cadastro, importação, ausências, geração atômica, preservação de travas, publicação/reabertura, leitura após recarregar, exportações e bloqueio de edição publicada; 19 testes aprovados, cadastros temporários removidos.

# Dimensões das TVs
- [x] Cadastrar dimensões, resolução e disposição por TV e aplicar a proporção no player.
- [x] Configurar União com quatro telas lado a lado sem inventar resolução; gravação conferida e quatro testes aprovados.
- [ ] Conferir gerenciador e player com acesso ao União: sessão disponível restrita a outras lojas, redirecionando para Dashboard.

# PIC TV — loja e visibilidade
- [x] Fixar loja do login e modo de exibição pelo perfil, sem controles de troca.
- [x] Mostrar logo, Mix final e previsão do tempo compacta; melhorar leitura.
- [x] Verificar tela e compilação.

- [x] Aplicar a configuração de departamento ativo no Painel.
- [x] Aplicar a configuração de departamento ativo em Compras × Vendas.
- [x] Aplicar a configuração de departamento ativo no Histórico.
- [x] Renomear Excesso 6M para Histórico e totalizar saldos positivos e negativos.
- [x] Unificar Saldo e Excesso em uma coluna no Compras × Vendas e no Excel.

- [x] Corrigir indisponibilidade persistente durante todo o dia na validação de acesso

- [x] Acelerar o login administrativo e garantir a lista completa de lojas

- [x] Corrigir resposta sem tabela do Estoque Dinâmico no WebSac Nascimento

# Controladoria — layout e fornecedores
- [x] Ajustar layout da Controladoria (DRE anual por mês).
- [x] Botão exportar PDF e Excel na Controladoria.
- [x] Linha "Pagamento de Fornecedores" (valor pago) e "Entrada de NF para revenda" (compras do mês).
- [x] Comercial calcula pelo CMV; Financeiro calcula pelo Pagamento de Fornecedores.
- [x] Todos os lançamentos com destino (Tipo e Subconta) + botão Classificar.

# Ajustes Medeiros — Mercadológicos e Compras

- [ ] Exibir todos os mercadológicos do Medeiros em todas as telas.
- [ ] Exibir Compras até o nível produto no Medeiros.
- [ ] Validar compilação e comportamento relevante.

# Recebimento — descrições e EANs
- [x] Adicionar EANs cadastrados e atualizar produto_por_ean.
- [x] Enriquecer validação e resultado; preservar contagem cega e republicar recebimento.
- [x] Executar 15 testes de conferência, contagem segura e criação/revalidação; compilação OK e publicação confirmada.
- [ ] Conferir telas com nota real: a conta disponível foi redirecionada ao Dashboard por falta de acesso ao módulo; sem revalidar ou alterar a nota real.

# Metas sazonais — dezembro
- [x] Corrigir os geradores do banco para alinhar 24/12 e 31/12 pela mesma data no ano anterior.
- [x] Corrigir a sugestão analítica e excluir picos sazonais das médias semanais.
- [x] Validar 19 testes dos cálculos e das funções, incluindo zeros confirmados, centavos e dias fechados.
- [x] Recalcular dezembro autorizado: 22 lojas, 52 departamentos, 1.612 dias; quatro totais mensais preservados e nenhum dia fechado com meta.

# Dashboard — sugestão de meta da loja
- [x] Usar a participação de vendas dos últimos 12 meses fechados somente quando não houver metas por departamento; preservar PIC e todas as metas já criadas.
- [x] Seis testes do rateio e 26 testes relacionados aprovados; compilação OK e Oliveira conferido com rateio visual, sem escritas nas metas.

## Book (dez/2026)
- [x] Publicar e agendar sync-book-metrics (dia 1, madrugada) e conferir o botão "Sincronizar book" na Carteira
- [x] Tela /book/:storeId com seletor de mês e 14 páginas (um indicador por página, barras horizontais, filtro Loja toda / Departamento), conforme o arquivo enviado
- [ ] Instalar os relatórios book_kpis_mes e book_produtos_mes nas pontes das lojas (depende de quem mantém cada ponte); sem eles ruptura, cupons por departamento e venda por produto ficam "não sincronizado".
- [ ] Conferir Carteira e botão "Sincronizar book" com login de administrador (o login disponível para testes não é admin).
- [x] Fechamento do Book: tabela book_fechamentos, função gerar-insights-book, "Gerar books do mês" e coluna Book na Carteira, edição com Salvar rascunho / Aprovar no Book
- [ ] Conferir com login de administrador: "Gerar books do mês", "Gerar com IA", Salvar rascunho e Aprovar (o login disponível para testes não é admin; a IA foi testada fora da tela com os números do Oliveira).
- [x] Identidade do book (Admin, logotipos) e botão "Baixar PDF" no Book, com "Marcar como enviado" para admin
- [ ] Conferir com login de administrador: tela Identidade do book (enviar/trocar/remover logotipo) e "Marcar como enviado".

# Escala — impressão, cartões e TV
- [x] Mural impresso com entrada, almoço (saída e volta) e saída em cada dia, status por extenso.
- [x] Cartões de escala: lista de funcionários com PDF individual, WhatsApp e PDF com todos.
- [x] Tela para TV (/escala/tv) com folgas de hoje, de amanhã e escala geral por setor.
- [x] Horas previstas por funcionário e por semana, na loja e por departamento.

# Cotação da loja
- [x] Aba com busca por descrição, câmera, código de barras ou código reduzido e ficha completa do produto; conferida no Nascimento Embu com o produto 104.
- [x] Parâmetros por loja (cobertura, lead time, segurança) e sugestão de compra, inclusive da loja toda (1.011 produtos sugeridos no Embu, sem incluir).
- [x] Análise da I.A. sobre a sugestão, com situação, quantidade ajustada e explicação; conferida com um produto real.
- [x] Filtro para calcular pelo estoque dinâmico ou pelo do sistema, mostrando os dois.
- [ ] Quantidade por caixa, última compra e venda por semana dependem da consulta de parâmetros de compra na ponte de cada loja; o Nascimento Embu ainda não tem. Leitura pela câmera não foi testada com um aparelho.

# Escala — regras por funcionário e funcionamento
- [x] Administrativo: folgas fixas sábado/domingo.
- [x] Aprendizes: 6x1, domingo de folga, 5h/dia e até 30h/semana.
- [x] Salvar funcionamento por loja e respeitar domingo às 15:30 no Nascimento Embu.
- [x] Conferir regras, escala existente e testes sem alterar o motor fornecido: 69 testes aprovados, aprendizes/Administrativo/domingo conferidos na escala real do Nascimento Embu. O botão de salvar funcionamento não foi exercitado: a sessão disponível é redirecionada ao Dashboard no Dimensionamento.

# Escala — almoço e filtro por turno
- [x] Respeitar intervalo configurado dos aprendizes; 120 jornadas automáticas não travadas do rascunho de dezembro do Nascimento Embu corrigidas para 07:00–13:00 com 60 minutos.
- [x] Filtro Abertura / Intermediário / Fechamento e turnos específicos, combinado com Departamento.
- [x] 77 testes aprovados; almoço real 09:30–10:30, saída 13:00 e 5h líquidas conferidos. Três filtros, combinação com Departamento e persistência do turno após recarregar conferidos no navegador.

# Escala — 2 turnos no Nascimento Embu
- [x] Fabiana (Padaria) mantida às 06:00–15:24, antes da abertura; rascunho de dezembro regravado com 0 erros.
- [x] Opção "Folgas preferidas" no cadastro do funcionário (um ou mais dias), aplicada na geração; setores de uma pessoa do Embu com domingo e sábado.
- [ ] Conferir pela tela: salvar folgas preferidas de um funcionário e clicar em "Gerar escala" (a escala de dezembro foi gravada direto com as mesmas regras).

# Cotação da loja — consulta na hora e novo layout
- [x] Consulta só na loja, na hora (sem leituras salvas), com compras vindas das entradas de notas.
- [x] Layout do Estoque Dinâmico, seleção de produtos (página / todos) e aba Parametrização.
- [x] Ícone de configuração em todas as telas, abrindo um popup; a Cotação já coloca nele a parametrização de compra.
- [ ] Definir com o Renato quais configurações cada uma das outras telas deve ter no popup (hoje abrem vazias).
