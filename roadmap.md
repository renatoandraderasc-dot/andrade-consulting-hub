# Oportunidade Festas — Ribeirão Bonito
- [ ] Filtro de venda nos últimos 6 meses: depois de publicar a função vr-proxy, clicar em Atualizar no Oportunidade Festas para a lista sair sem os produtos parados (a leitura salva antiga continua aparecendo até lá).
- [ ] Aguardando o Renato clicar em Atualizar no Oportunidade Festas (o cálculo agora é feito no Hub; conferido contra a loja real fora do app, falta a conferência pela tela com o acesso dele).
- [ ] Opcional, aguardando o Renato: salvar `oportunidade_festas_apoio.sql` (em Arquivos) na pasta `consultas` da ponte para trazer famílias, oferta de hoje, "base em oferta" e tirar descontinuados. Não foi executado no banco da loja.

# Dados dos clientes — histórico
- [ ] Sm Mega: aguardando o Renato pedir a carga do histórico em Conexões e Dados › Dados do cliente (12 meses por vez: 2026 e depois 2025). A loja responde ~20s por dia, então cada ano leva horas; a Sugestão de Metas usa o que já estiver salvo.
- [x] Exclusão por cliente, relatório e período com prévia e confirmação; conferida no navegador sem apagar dados reais e em testes com dados fictícios.
- [x] Ajustes de metas, realizado e relatórios com confirmação e proteção contra importações; testes com dados fictícios passaram e prévias foram conferidas no navegador sem gravar dados reais.
- Olivo: meses de dez/2023 a mai/2025 acima de R$ 1 milhão na Análise Anual (loja sempre foi uma só) — revisar a consulta da loja; aguarda conferência com o relatório do sistema da loja.

# Galpão da Cerveja
- [x] Cadastrar três unidades com nomes provisórios Loja 1/2/3; códigos Alterdata 001/002/003 guardados como requisito, sem conexão ainda.
- [x] Disponibilizar acesso à visão de rede limitada às três unidades, sem uma quarta loja física; testes de seleção passaram. Conferência visual não concluída: a sessão restaurada voltou ao login.
- [x] Consultas da ponte Alterdata conferidas (9 arquivos): mesmo contrato das pontes VR (/relatorios, loja 1/2/3 = empresa 001/002/003); ponte respondeu online sem chave (401). Sistema ALTERDATA incluído no cadastro; conexão das três lojas preparada com endereço e código, sem chave e desativada.
- [ ] Aguardando o Renato: digitar a chave em Cadastro de Lojas (editar cada loja), marcar como ativa e sincronizar em Conexões; depois cadastrar o de-para dos grupos em departamentos com os nomes reais.
- [ ] Aguardando o Renato: salvar kpis_periodo.sql e cupons_e_ticket.sql (em Arquivos) na pasta de consultas da ponte — escritas pelo padrão das outras, não executadas no banco da loja. Sem compras, estoque e DRE na ponte ainda.
- [x] Rede cadastrada como loja ("Galpão da Cerveja — Rede (3 lojas)"), no padrão de Popular/Dom Bosco: grupo com as três unidades e conexão código 0, desativada e sem chave.
- [ ] Aguardando o Renato: as consultas da ponte, com código 0, somam todas as empresas do Alterdata, inclusive a 900. Confirmar se a 900 tem vendas; se tiver, ajustar as consultas para deixá-la fora da rede.
