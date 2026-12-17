-- =====================================================================================
-- DUMINDUIM - regras de selecao combinadas em 16 e 17/12/2026 + os 3 encartes de dezembro
-- Rodar DEPOIS de: 01-migration, 03-migration e 03-carga-historico-duminduim.
-- Pode rodar de novo.
--
-- ATENCAO aos 3 encartes carregados aqui (servem para o Hub nao repetir produto):
--   14 a 17/12  : so os codigos que o Renato informou; sem preco.
--   18 a 20/12  : "Detona Precos", como estava na planilha em 17/12 as 09h54. Nao foi salva por
--                 mim; se voce mudou algo depois, corrija pela tela "Importar promocoes antigas".
--   22 a 24/12  : "Ofertas Natalinas", como estava na planilha em 16/12 as 14h30.
-- =====================================================================================
DO $regras$
DECLARE
  v_loja uuid;
  v_qtd integer;
BEGIN
  SELECT count(*) INTO v_qtd FROM public.stores WHERE name ILIKE '%duminduim%';
  IF v_qtd <> 1 THEN
    -- banco sem a loja (ex.: copia de teste): nao ha o que carregar
    RAISE NOTICE 'Esperava 1 loja com Duminduim no nome, achei %. Nada foi carregado.', v_qtd;
    RETURN;
  END IF;
  SELECT id INTO v_loja FROM public.stores WHERE name ILIKE '%duminduim%';

  -- 1. Configuracao ------------------------------------------------------------------
  INSERT INTO public.encarte_config_loja (store_id) VALUES (v_loja) ON CONFLICT (store_id) DO NOTHING;
  UPDATE public.encarte_config_loja
     SET usa_preco_clube = true,                 -- Promocao e Connect
         preco_modo = 'ultimo_praticado',        -- repete o ultimo preco; sem historico, um degrau abaixo
         estoque_dinamico_modo = 'filtro',       -- so entra com entradas - vendas > 0
         estoque_dinamico_janela_dias = 28,      -- 4 semanas
         familia_criterio = 'tipo',              -- dentro do encarte: 1 produto por tipo (nada de 2 feijoes)
         familia_escopo = 'encarte',             -- a regra de 1 por tipo vale para capa e verso juntos
         nao_repetir_rigido = true,              -- nunca relaxa o "nao repetir"
         nao_repetir_criterio = 'marca_tipo',    -- outra fragrancia/sabor da mesma marca conta como repetido
         nao_repetir_futuros = true,             -- nao repete o que ja esta no encarte seguinte (ex.: Natal)
         janela_nao_repetir_semanas = 1,         -- fim de semana anterior + encarte da semana
         capa_giro_top_pct = 30,                 -- capa: so os 30% de maior venda do departamento
         gerar_automatico = true,
         gerar_dias_antes = 2
   WHERE store_id = v_loja;

  -- 2. Produtos que nunca entram e produtos so de semana -----------------------------------
  INSERT INTO public.encarte_regra_produto (store_id, nome, acao, face, departamento, termos, exceto, observacao)
  VALUES
    (v_loja, 'Sal', 'nunca', NULL, NULL,
       ARRAY['SAL REFINADO','SAL FINO','SAL GROSSO','SAL MOC','SAL MARINHO','SAL IODADO'], ARRAY[]::text[],
       'Renato, 17/12/2026: nunca colocar sal em encarte'),
    (v_loja, 'Biscoito de polvilho', 'nunca', NULL, NULL,
       ARRAY['BISCOITO POLV','BISCOITO POLVILHO'], ARRAY[]::text[],
       'Renato, 17/12/2026: nao quer biscoito de polvilho'),
    (v_loja, 'Fígado só na semana', 'so_semana', NULL, 'Açougue',
       ARRAY['FIGADO'], ARRAY[]::text[],
       'Renato, 17/12/2026: acougue de fim de semana e de cortes mais caros'),
    (v_loja, 'Acém só na semana', 'so_semana', NULL, 'Açougue',
       ARRAY['ACEM'], ARRAY[]::text[],
       'Renato, 17/12/2026: acougue de fim de semana e de cortes mais caros'),
    (v_loja, 'Suínos só na semana', 'so_semana', NULL, 'Açougue',
       ARRAY['SUINO'], ARRAY['LINGUICA'],
       'Renato, 17/12/2026: suinos sao produtos de semana (linguica continua liberada)')
  ON CONFLICT (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome)) DO UPDATE
    SET acao = EXCLUDED.acao, face = EXCLUDED.face, departamento = EXCLUDED.departamento,
        termos = EXCLUDED.termos, exceto = EXCLUDED.exceto, observacao = EXCLUDED.observacao, ativo = true;

  -- 3. Itens que nao podem faltar (o sabao em po ja e regra geral da 01-migration) ---------
  INSERT INTO public.encarte_categoria_obrigatoria (store_id, nome, departamento, termos, exceto)
  VALUES
    (v_loja, 'Molho de tomate', 'MERCEARIA',
       ARRAY['MOLHO TOMATE','MOLHO TRADICIONAL','MOLHO TRAD','MOLHO POMAROLA'],
       ARRAY['PIMENTA','CHURRASCO','BARBECUE','SHOYU','INGLES','ALHO','PIZZA','BOLONHESA']),
    (v_loja, 'Leite condensado', 'MERCEARIA',
       ARRAY['LEITE COND','LEITE CONDENSADO'],
       ARRAY['IOG','SEQUILHO','SUSPIRO','PUDIM'])
  ON CONFLICT (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome)) DO UPDATE
    SET departamento = EXCLUDED.departamento, termos = EXCLUDED.termos, exceto = EXCLUDED.exceto, ativo = true;

  -- 4. Encartes de dezembro que ainda nao estao no Hub -------------------------------------
  INSERT INTO public.encarte_promo_evento
    (store_id, codigo, descricao, data_inicio, data_fim, preco_oferta, preco_clube, origem, nome_encarte)
  SELECT v_loja, v.codigo, v.descricao, v.data_inicio, v.data_fim, v.preco_oferta, v.preco_clube, 'importado', v.nome_encarte
  FROM (VALUES
  ('854','BOVINO CONTRA FILE KG FRIGOSUL',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('857','BOVINO PATINHO TRASEIRO KG FRIGOSUL',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('861','BOVINO PONTA PEITO KG FRIGOSUL',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('863','BOVINO MUSCULO KG FRIGOSUL',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('109','AVES COXINHA ASA GONZALEZ KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('30810','LEITE CONDENSADO ITALAC SEMIDESNATADO 395G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('33994','ACHOC PO NESCAU 200G CILINDRO',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('35543','ARROZ VASCONCELOS T1 5KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('27148','FEIJAO MAGICO CARIOCA 1KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('33667','MAC BASILAR SEMOLADO ESPAGUETE 400G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('25345','FUGINI MOLHO TOMATE  TRAD SC 300G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('28708','MIST CREME DE LEITE MOCOCA 200G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('32441','LAVA ROUPAS TIXAN CX PO MACIEZ 800G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('24635','PAPEL HIG NEVE TOQUE DE SEDA L12 P11 30M',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('19992','CERV SKOL PILSEN LATA 350ML',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('20132','REFRI FANTA LARANJA 2LT',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('34555','CERV IMPERIO LAGER 330 ML GRF',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('20227','REFRI H2O LIMONETO PET 1,5L',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('11078','STEAK DE FRANGO PERDIGAO UND 100G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('10709','HAMB PERDIGAO BOVINO 56G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('90','FILE PEITO LAR EMPANADO KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('11476','DAN DANONINHO PETIT SUISSE MORANGO UNID 40G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('33036','REQUEIJAO SCALA CREMOSO COPO 380G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('62','MORTADELA REZENDE TRADICIONAL KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('32333','FUBA MIMOSO SINHA FINO  500G (30)',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('32031','BLCHA MARILAN MAIZENA 300GR',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('30749','FUGINI MILHO VERDE  CONSERVA SC 170G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('17127','BLCHA NIKITO CHOC C/ MOR 120G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('17247','PAO PANCO FORMA PREMIUM 500G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('12523','BATATA PALHA KININO 90G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('11812','ACHOC MOCOCA PRONTO 200ML',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('18591','SAL FINO REFINADO 1KG',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('11849','AGUA SANIT TRIEX VERDE 1L',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('14848','ESPONJA SCOTCH BRITE LIMP PESADA 1UNID',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('11991','AMAC TRIEX BRASILIDADES ALEGRIA 2L',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('36106','SABONETE NIVEA HIDRADANTE ANTIBAC 3 EM 1 85G',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('18512','SACO LIXO POLILUZ 50 LT',DATE '2026-12-14',DATE '2026-12-17',NULL::numeric,NULL::numeric,'Segunda a Quinta 14 a 17/12'),
  ('864','BOVINO COXAO DURO KG FRIGOSUL',DATE '2026-12-18',DATE '2026-12-20',50.79,50.49,'Detona Preços'),
  ('878','BOVINO MAMINHA  DA ALCATRA RESERVA KG',DATE '2026-12-18',DATE '2026-12-20',63.79,63.49,'Detona Preços'),
  ('860','BOVINO FRALDINHA KG FRIGOSUL',DATE '2026-12-18',DATE '2026-12-20',59.99,59.79,'Detona Preços'),
  ('35','SUINO LING PERDIGAO NA BRASA KG',DATE '2026-12-18',DATE '2026-12-20',24.79,24.49,'Detona Preços'),
  ('19831','LING CAMARI FINA KG S/ PIMENTA 500G',DATE '2026-12-18',DATE '2026-12-20',17.29,16.99,'Detona Preços'),
  ('21128','ACUCAR REFINADO CARAVELA 1KG',DATE '2026-12-18',DATE '2026-12-20',4.79,4.49,'Detona Preços'),
  ('10449','CREME DE LEITE NESTLE 300G LATA',DATE '2026-12-18',DATE '2026-12-20',9.29,8.99,'Detona Preços'),
  ('21167','ARROZ SAO LUCAS TIPO 1 5KG',DATE '2026-12-18',DATE '2026-12-20',20.79,19.99,'Detona Preços'),
  ('21803','OVOS BENEDINI BRANCO C/12 UND',DATE '2026-12-18',DATE '2026-12-20',9.29,8.99,'Detona Preços'),
  ('36149','FEIJAO CARIOCA DU LINO 1KG',DATE '2026-12-18',DATE '2026-12-20',8.99,8.49,'Detona Preços'),
  ('22628','CAFE 3 CORACOES EXTRA FORTE  500G',DATE '2026-12-18',DATE '2026-12-20',19.79,19.49,'Detona Preços'),
  ('35461','PANETTONE PARATI CHOCOMAX AO LEITE 400G',DATE '2026-12-18',DATE '2026-12-20',26.79,26.49,'Detona Preços'),
  ('34303','SABAO PO BRILHANTE CUIDADO TOTAL CX 800G',DATE '2026-12-18',DATE '2026-12-20',13.29,12.99,'Detona Preços'),
  ('26126','PAPEL HIG DUETTO NEUTRO FD 30M C/4',DATE '2026-12-18',DATE '2026-12-20',6.99,5.99,'Detona Preços'),
  ('19929','CERV ANTARCTICA PILSEN LATA 350ML',DATE '2026-12-18',DATE '2026-12-20',3.79,3.49,'Detona Preços'),
  ('22395','REFRI MACA CABECA DE BUGRE 2L',DATE '2026-12-18',DATE '2026-12-20',6.29,5.99,'Detona Preços'),
  ('19254','SUCO TAMPICO FRUTAS CITRICAS 2 L',DATE '2026-12-18',DATE '2026-12-20',8.99,7.99,'Detona Preços'),
  ('28807','CERV CORONA EXTRA N LONG NECK 330ML',DATE '2026-12-18',DATE '2026-12-20',7.49,6.99,'Detona Preços'),
  ('10089','HAMBURGUER REZENDE AVES/ BOVINO 56G',DATE '2026-12-18',DATE '2026-12-20',0.99,0.99,'Detona Preços'),
  ('16435','LASANHA SEARA BOLONHESA 600G',DATE '2026-12-18',DATE '2026-12-20',19.29,18.99,'Detona Preços'),
  ('33075','FILE SEARA EMPANADO RECHEADO PRES/QUEIJO 110G',DATE '2026-12-18',DATE '2026-12-20',5.29,4.99,'Detona Preços'),
  ('30786','DAN DANONE NATURAL INTEGRAL 160G',DATE '2026-12-18',DATE '2026-12-20',4.49,3.99,'Detona Preços'),
  ('21859','REQUEIJAO NESTLE TRADICINAL 200G',DATE '2026-12-18',DATE '2026-12-20',14.29,13.99,'Detona Preços'),
  ('11066','SALAME SADIA ITALIANO FATIADO 100G',DATE '2026-12-18',DATE '2026-12-20',10.99,9.99,'Detona Preços'),
  ('16452','LEITE CONDENSADO PIRACANJUBA 395G SEMIDESN',DATE '2026-12-18',DATE '2026-12-20',6.99,6.49,'Detona Preços'),
  ('36207','MAC INST PANCO LAMEN CARNE COM TOMATE 80G',DATE '2026-12-18',DATE '2026-12-20',2.79,2.49,'Detona Preços'),
  ('24139','TAPIOCA DA TERRINHA 500G',DATE '2026-12-18',DATE '2026-12-20',6.79,6.49,'Detona Preços'),
  ('30000','BATATA PALHA YOKI TRADICIONAL 105GR',DATE '2026-12-18',DATE '2026-12-20',9.79,9.49,'Detona Preços'),
  ('12573','ACHOC NESTLE LACTEA NESCAU 1LT',DATE '2026-12-18',DATE '2026-12-20',15.79,15.49,'Detona Preços'),
  ('10129','PIPOCA DOCE CRAC 65G',DATE '2026-12-18',DATE '2026-12-20',2.29,1.99,'Detona Preços'),
  ('33920','AZEITE ANDORINHA PORTUGAL EXTRA VIRGEM 500ML',DATE '2026-12-18',DATE '2026-12-20',29.79,28.99,'Detona Preços'),
  ('33195','CHOC LACTA DIAMANTE NEGRO 80G',DATE '2026-12-18',DATE '2026-12-20',11.29,10.99,'Detona Preços'),
  ('28672','ESPONJA CONDOR MULT USO UNID 1555',DATE '2026-12-18',DATE '2026-12-20',1.79,1.49,'Detona Preços'),
  ('17063','MULTI USO TRIEX BROTO BAMBU 500ML',DATE '2026-12-18',DATE '2026-12-20',3.49,3.29,'Detona Preços'),
  ('18524','SACO LIXO DULIXO 100LT C/5UNI',DATE '2026-12-18',DATE '2026-12-20',4.79,4.49,'Detona Preços'),
  ('11709','SABONETE PALMOLIVE  MANTEIGA KARITE 150G',DATE '2026-12-18',DATE '2026-12-20',4.79,4.59,'Detona Preços'),
  ('10986','AP GILETTE PREST ULTRAGRIP FIXO UN',DATE '2026-12-18',DATE '2026-12-20',3.79,3.49,'Detona Preços'),
  ('11210','CR DEN COLGATE TRIPA ACAO 90G HORTELA',DATE '2026-12-18',DATE '2026-12-20',6.29,5.99,'Detona Preços'),
  ('10720','HASTES FLEX JOHNSONS C/ 75 UNI',DATE '2026-12-18',DATE '2026-12-20',8.99,7.99,'Detona Preços'),
  ('15112','COADOR FILTRO DE PAPEL MELITA CAFE  103 AROMA 6X8',DATE '2026-12-18',DATE '2026-12-20',5.49,4.99,'Detona Preços'),
  ('30756','PRENDEDOR QUATRO ESTACOES MADEIRA C/12',DATE '2026-12-18',DATE '2026-12-20',3.29,2.99,'Detona Preços'),
  ('14234','COPO DESC COPOPLAST 50ML (50)',DATE '2026-12-18',DATE '2026-12-20',2.99,2.79,'Detona Preços'),
  ('25','SUINO PERNIL S/ OSSO KG',DATE '2026-12-22',DATE '2026-12-24',24.99,23.99,'Ofertas Natalinas'),
  ('16','BOVINO PICANHA B FRIGOSUL KG',DATE '2026-12-22',DATE '2026-12-24',79.99,74.99,'Ofertas Natalinas'),
  ('1688','AVES FRANGO SEARA CAIPIRA KG',DATE '2026-12-22',DATE '2026-12-24',16.99,15.99,'Ofertas Natalinas'),
  ('865','BOVINO COSTELA MINGA TRASEIRA KG FRIGOSUL',DATE '2026-12-22',DATE '2026-12-24',28.99,27.99,'Ofertas Natalinas'),
  ('108','AVES COXA SOBRE COXA KG',DATE '2026-12-22',DATE '2026-12-24',8.29,7.99,'Ofertas Natalinas'),
  ('35715','PANETONE DI SANTO TRAD FRUTAS 400G',DATE '2026-12-22',DATE '2026-12-24',11.99,10.99,'Ofertas Natalinas'),
  ('16460','LEITE COND MOCA 395G LT',DATE '2026-12-22',DATE '2026-12-24',9.99,9.49,'Ofertas Natalinas'),
  ('36076','MAIONESE SALADA SACHE  500 G',DATE '2026-12-22',DATE '2026-12-24',5.99,5.49,'Ofertas Natalinas'),
  ('21157','ARROZ MANA T 1 5KG',DATE '2026-12-22',DATE '2026-12-24',27.99,26.99,'Ofertas Natalinas'),
  ('30120','CHAMPIGNONS DIZA SC INTEIRO 100G',DATE '2026-12-22',DATE '2026-12-24',6.99,6.49,'Ofertas Natalinas'),
  ('21215','CAFE LA SANTE 500G',DATE '2026-12-22',DATE '2026-12-24',20.79,19.99,'Ofertas Natalinas'),
  ('35678','FAROFA AMIL ARTESC SABOR BACON GOURMET 350 G',DATE '2026-12-22',DATE '2026-12-24',9.99,9.49,'Ofertas Natalinas'),
  ('34187','SABAO EM PO  SACHE  TRIEX PO 800G  COCO',DATE '2026-12-22',DATE '2026-12-24',4.49,3.99,'Ofertas Natalinas'),
  ('32937','ATUALLE PAPEL HIG 20 M FD NEUTRO 12 ROLOS (8)',DATE '2026-12-22',DATE '2026-12-24',16.99,14.99,'Ofertas Natalinas'),
  ('19954','CERV  BRAHMA PILSEN 300ML RT',DATE '2026-12-22',DATE '2026-12-24',2.59,2.49,'Ofertas Natalinas'),
  ('22258','REFRI COCA COLA 2L PET',DATE '2026-12-22',DATE '2026-12-24',10.79,10.49,'Ofertas Natalinas'),
  ('35855','SIDRA GOTAS DO VALE MACA LT 660 ML',DATE '2026-12-22',DATE '2026-12-24',13.99,12.99,'Ofertas Natalinas'),
  ('19716','VINHO CANTINHO DO VALE TINTO SUAVE 2 LT',DATE '2026-12-22',DATE '2026-12-24',13.99,12.99,'Ofertas Natalinas'),
  ('15642','HAMB FRIBOI BOVINO 56G',DATE '2026-12-22',DATE '2026-12-24',1.49,1.29,'Ofertas Natalinas'),
  ('26483','BATATA BEM BRASIL PALITO 2 KG',DATE '2026-12-22',DATE '2026-12-24',27.99,24.99,'Ofertas Natalinas'),
  ('25763','LASANHA PERDIGAO BOLONHESA 600G',DATE '2026-12-22',DATE '2026-12-24',15.99,14.99,'Ofertas Natalinas'),
  ('26393','MANTEIGA RELIQUIA C/ SAL 200G',DATE '2026-12-22',DATE '2026-12-24',13.99,12.99,'Ofertas Natalinas'),
  ('21752','MARGARINA CLAYBOM 250G',DATE '2026-12-22',DATE '2026-12-24',4.29,3.99,'Ofertas Natalinas'),
  ('454','FRIOS PRESUNTO SEARA KG',DATE '2026-12-22',DATE '2026-12-24',29.90,27.90,'Ofertas Natalinas'),
  ('17586','PESSEGO EM CALDA OLE  450G',DATE '2026-12-22',DATE '2026-12-24',14.99,13.99,'Ofertas Natalinas'),
  ('15496','GELATINA KININO MORANGO 20G',DATE '2026-12-22',DATE '2026-12-24',1.49,1.29,'Ofertas Natalinas'),
  ('32920','UVA PASSA KININO PRETA 100G',DATE '2026-12-22',DATE '2026-12-24',4.49,3.99,'Ofertas Natalinas'),
  ('35968','CREME DE LEITE JUSSARA 200G',DATE '2026-12-22',DATE '2026-12-24',3.79,3.49,'Ofertas Natalinas'),
  ('10083','FERMENTO BIOLOGICO DR OETKER 10G',DATE '2026-12-22',DATE '2026-12-24',1.79,1.49,'Ofertas Natalinas'),
  ('16468','LEITE DE COCO MENINA 200 ML',DATE '2026-12-22',DATE '2026-12-24',3.99,3.49,'Ofertas Natalinas'),
  ('33767','CHOC BIS  BRANCO 100,8G',DATE '2026-12-22',DATE '2026-12-24',6.99,6.49,'Ofertas Natalinas'),
  ('12893','BLCHA TUC S CHURRASCO 100GR',DATE '2026-12-22',DATE '2026-12-24',1.99,1.79,'Ofertas Natalinas'),
  ('14451','DETERG TRIEX CLEAR 500 ML',DATE '2026-12-22',DATE '2026-12-24',1.99,1.89,'Ofertas Natalinas'),
  ('30383','ALCOOL  FLOPS 70 1LT',DATE '2026-12-22',DATE '2026-12-24',8.99,7.99,'Ofertas Natalinas'),
  ('25694','DESINF POLILUZ FLORAL 2LT',DATE '2026-12-22',DATE '2026-12-24',6.49,5.99,'Ofertas Natalinas'),
  ('20073','CR DEN SORRISO DENTES BRANCOS 180G',DATE '2026-12-22',DATE '2026-12-24',7.29,6.99,'Ofertas Natalinas'),
  ('15627','GUARDANAPO SNOB 24X22 CM',DATE '2026-12-22',DATE '2026-12-24',2.99,2.49,'Ofertas Natalinas')
  ) AS v(codigo, descricao, data_inicio, data_fim, preco_oferta, preco_clube, nome_encarte)
  ON CONFLICT (store_id, codigo, data_inicio, origem) DO UPDATE
    SET data_fim = EXCLUDED.data_fim, preco_oferta = EXCLUDED.preco_oferta,
        preco_clube = EXCLUDED.preco_clube, descricao = EXCLUDED.descricao, nome_encarte = EXCLUDED.nome_encarte;
END
$regras$;
