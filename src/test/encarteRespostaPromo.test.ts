// Destino: src/test/encarteRespostaPromo.test.ts (ajustar o caminho do import para
// "../../supabase/functions/sugerir-encarte/respostaPromo")
import { describe, expect, it } from "vitest";
import {
  atendeObrigatoria, degrauAbaixo, estoqueDinamicoJanela, eventosDoErp, eventosDoHub, familiaMarcaTipo, mesclarEventos,
  notaResposta, precosPraticados, respostaDoEvento, resumoDoProduto, somarDiaPromo, somarDiaVendas, type SerieVendas,
} from "../../supabase/functions/sugerir-encarte/respostaPromo";

const dia = (n: number) => new Date(Date.UTC(2026, 10, n, 12)).toISOString().slice(0, 10); // nov/2026

describe("histórico de promoções na sugestão de encarte", () => {
  it("monta o período de promoção pelos dias vendidos em oferta e tolera um buraco curto", () => {
    const serie: SerieVendas = new Map();
    for (let n = 1; n <= 20; n++) {
      const promo = (n >= 10 && n <= 12) || n === 14;
      somarDiaPromo(serie, dia(n), [{
        codigo: "0856", qtd_promo: promo ? 30 : 0, valor_promo: promo ? 30 * 44.99 : 0,
        qtd_normal: promo ? 0 : 10, valor_normal: promo ? 0 : 10 * 53.9,
      }]);
    }
    const eventos = eventosDoErp(serie);
    expect(eventos).toEqual([{
      codigo: "856", inicio: dia(10), fim: dia(14), origem: "erp", precoOferta: 44.99, precoClube: null,
    }]);
  });

  it("compara a venda por dia em promoção com a venda por dia normal antes dela", () => {
    const serie: SerieVendas = new Map();
    for (let n = 1; n <= 20; n++) {
      const promo = n >= 15 && n <= 17;
      somarDiaPromo(serie, dia(n), [{ codigo: "100", qtd_promo: promo ? 30 : 0, qtd_normal: promo ? 0 : 10 }]);
    }
    const [evento] = eventosDoErp(serie);
    const r = respostaDoEvento(evento, serie, [evento], { primeiroDia: dia(1), ultimoDia: dia(20) });
    expect(r.diasPromo).toBe(3);
    expect(r.qtdDiaPromo).toBe(30);
    expect(r.diasBase).toBe(14);
    expect(r.qtdDiaNormal).toBe(10);
    expect(r.indice).toBe(3);
  });

  it("loja sem marca de oferta no ERP: o período vem do encarte e a venda do ranking diário", () => {
    const serie: SerieVendas = new Map();
    for (let n = 1; n <= 20; n++) {
      somarDiaVendas(serie, dia(n), [{ codigo: 200, volume: n >= 13 && n <= 15 ? 24 : 8 }], new Set());
    }
    const eventos = eventosDoHub([
      { codigo: "200", data_inicio: dia(13), data_fim: dia(15), preco_oferta: 6.99, preco_clube: 6.49 },
    ], "importado");
    const r = respostaDoEvento(eventos[0], serie, eventos, { primeiroDia: dia(1), ultimoDia: dia(20) });
    expect(r.indice).toBe(3);
    expect(r.precoClube).toBe(6.49);
  });

  it("não compara quando faltam dias normais salvos antes da promoção", () => {
    const serie: SerieVendas = new Map();
    for (let n = 10; n <= 16; n++) somarDiaVendas(serie, dia(n), [{ codigo: 300, volume: 5 }], new Set());
    const [e] = eventosDoHub([{ codigo: "300", data_inicio: dia(13), data_fim: dia(15), preco_oferta: 2 }]);
    const r = respostaDoEvento(e, serie, [e], { primeiroDia: dia(10), ultimoDia: dia(16) });
    expect(r.diasBase).toBe(3);
    expect(r.indice).toBeNull();
  });

  it("dia já lido do relatório de promoção não é somado de novo pelo ranking", () => {
    const serie: SerieVendas = new Map();
    somarDiaPromo(serie, dia(5), [{ codigo: "1", qtd_promo: 4, qtd_normal: 6 }]);
    somarDiaVendas(serie, dia(5), [{ codigo: "1", volume: 10 }], new Set([dia(5)]));
    expect(serie.get("1")!.get(dia(5))).toEqual({ qtdPromo: 4, qtdNormal: 6, valorPromo: 0, valorNormal: 0 });
  });

  it("junta ERP e encarte do mesmo período e fica com os preços do encarte", () => {
    const juntos = mesclarEventos([
      { codigo: "9", inicio: dia(10), fim: dia(12), origem: "erp", precoOferta: 7.2, precoClube: null },
      { codigo: "9", inicio: dia(11), fim: dia(13), origem: "hub", precoOferta: 7.49, precoClube: 6.99 },
      { codigo: "9", inicio: dia(25), fim: dia(27), origem: "erp", precoOferta: 7.79, precoClube: null },
    ]);
    expect(juntos).toEqual([
      { codigo: "9", inicio: dia(10), fim: dia(13), origem: "hub", precoOferta: 7.49, precoClube: 6.99 },
      { codigo: "9", inicio: dia(25), fim: dia(27), origem: "erp", precoOferta: 7.79, precoClube: null },
    ]);
  });

  it("resume o produto: vezes em promoção, resposta mediana e último preço praticado", () => {
    const base = { codigo: "5", origem: "hub" as const, diasPromo: 3, qtdPromo: 0, diasBase: 14 };
    const resumo = resumoDoProduto([
      { ...base, inicio: dia(1), fim: dia(3), precoOferta: 9.99, precoClube: 8.99, qtdDiaPromo: 20, qtdDiaNormal: 10, indice: 2 },
      { ...base, inicio: dia(10), fim: dia(12), precoOferta: 9.49, precoClube: null, qtdDiaPromo: 30, qtdDiaNormal: 10, indice: 3 },
      { ...base, inicio: dia(20), fim: dia(22), precoOferta: null, precoClube: null, qtdDiaPromo: 12, qtdDiaNormal: null, indice: null },
    ], dia(28));
    expect(resumo).toMatchObject({
      eventos: 3, eventosComparados: 2, indiceMediano: 2.5, ultimaPromocao: dia(22),
      ultimoPrecoOferta: 9.49, ultimoPrecoClube: 8.99,
    });
  });

  it("nota: neutra sem histórico, baixa quando a promoção não mexe na venda, alta quando triplica", () => {
    const r = (indiceMediano: number | null, eventosComparados: number) =>
      ({ eventos: eventosComparados, eventosComparados, indiceMediano, qtdDiaPromo: null, qtdDiaNormal: null,
        ultimaPromocao: null, ultimoPrecoOferta: null, ultimoPrecoClube: null, ultimaOrigem: null });
    expect(notaResposta(null)).toBe(0.5);
    expect(notaResposta(r(null, 0))).toBe(0.5);
    expect(notaResposta(r(1, 3))).toBe(0.25);
    expect(notaResposta(r(2, 3))).toBe(0.625);
    expect(notaResposta(r(3, 3))).toBe(1);
    expect(notaResposta(r(5, 3))).toBe(1);
    // um evento só pesa um terço
    expect(notaResposta(r(3, 1))).toBe(0.667);
  });

  it("estoque dinâmico de 4 semanas: entradas menos vendas, desconhecido sem cobertura", () => {
    const entradas = new Map([[dia(5), 100], [dia(20), 50]]);
    const vendas = new Map([[dia(6), { qtdPromo: 0, qtdNormal: 40, valorPromo: 0, valorNormal: 0 }],
      [dia(21), { qtdPromo: 30, qtdNormal: 10, valorPromo: 0, valorNormal: 0 }]]);
    const cobre = { entradasDesde: "2026-10-01", vendasDesde: "2026-10-01" };
    expect(estoqueDinamicoJanela(entradas, vendas, dia(28), cobre)).toEqual({ entradas: 150, vendas: 80, saldo: 70 });
    expect(estoqueDinamicoJanela(undefined, vendas, dia(28), cobre)).toEqual({ entradas: 0, vendas: 80, saldo: -80 });
    expect(estoqueDinamicoJanela(entradas, vendas, dia(28), { entradasDesde: dia(15), vendasDesde: "2026-10-01" })).toBeNull();
  });

  it("mesmo produto com fragrância, sabor ou tamanho diferente é a mesma família", () => {
    const f = familiaMarcaTipo;
    expect(f("LAVA ROUPAS TIXAN CX PO MACIEZ 800G")).toBe(f("LAVA ROUPAS TIXAN CX PO PRIMAVERA 800G"));
    expect(f("LAVA ROUPAS SC TIXAN PO 800G MACIEZ")).toBe(f("LAVA ROUPAS TIXAN PO 1,6 KG PRIM CX"));
    expect(f("CERV ANTARCTICA PILSEN LATA 350ML")).toBe(f("CERV ANTARCTICA PILSEN 300ML RT"));
    expect(f("REFRI COCA COLA 2L PET")).toBe(f("REFRI COCA COLA 2,5  MENOS ACUCAR PET"));
    expect(f("PANETONE DI SANTO TRAD FRUTAS 400G")).toBe(f("PANETONE DI SANTO GOTAS CHOCOLATE SC 400G"));
    expect(f("CAFE TERREIRO 250 GR")).toBe(f("CAFE TERREIRO 500 GR"));
    expect(f("DETERG TRIEX NEUTRO 500ML")).toBe(f("DETERG TRIEX LIMAO  500 ML"));
    expect(f("ACUCAR CRISTAL DOCE VIDA 5KG")).toBe(f("ACUCAR CRISTAL DOCE VIDA 2KG"));
    expect(f("SABAO EM PO TRIEX FLOWERS 800G SC")).toBe(f("SABAO EM PO  SACHE  TRIEX PO 800G  COCO"));
  });

  it("marca ou produto diferente é outra família", () => {
    const f = familiaMarcaTipo;
    expect(f("LAVA ROUPAS TIXAN CX PO MACIEZ 800G")).not.toBe(f("SABAO OMO PO LAVAGEM PERFEITA 1,6KG"));
    expect(f("BOVINO ALCATRA MIOLO KG FRIGOSUL")).not.toBe(f("BOVINO CONTRA FILE KG FRIGOSUL"));
    expect(f("DETERG TRIEX NEUTRO 500ML")).not.toBe(f("DETERG MINUANO NEUTRO 500ML"));
    expect(f("YPE SABONETE  FLOR COCO ALEGRIM  85G")).not.toBe(f("YPE  AGUA SANIT  1LT"));
    expect(f("ACUCAR CRISTAL DOCE VIDA 5KG")).not.toBe(f("ACUCAR CRISTAL CARAVELA 5KG"));
    expect(f("FUGINI MOLHO TOMATE  TRAD SC 300G")).not.toBe(f("FUGINI MILHO VERDE  CONSERVA SC 170G"));
    expect(f("AGUA SANIT TRIEX VERDE 1L")).not.toBe(f("AMAC TRIEX MAX BLUE  2 LT"));
  });

  it("categoria obrigatória: sabão em pó", () => {
    const regra = { termos: ["SABAO PO", "LAVA ROUPAS PO"], exceto: ["LIQUIDO", "LIQ", "BARRA"] };
    expect(atendeObrigatoria("SABAO EM PO  SACHE  TRIEX PO 800G  COCO", regra)).toBe(true);
    expect(atendeObrigatoria("LAVA ROUPAS TIXAN CX PO MACIEZ 800G", regra)).toBe(true);
    expect(atendeObrigatoria("SABAO OMO PO LAVAGEM PERFEITA 1,6KG", regra)).toBe(true);
    expect(atendeObrigatoria("SABAO TRIEX LAVA ROUPAS LIQUIDO COCO 2LT", regra)).toBe(false);
    expect(atendeObrigatoria("SABAO GLICERINADO TRIEX BARRA  NEUTRO 800G", regra)).toBe(false);
    expect(atendeObrigatoria("YPE SABAO NEUTRO BARRA 800G", regra)).toBe(false);
  });

  it("degrau de preço abaixo, nas terminações do encarte", () => {
    expect(degrauAbaixo(5.19)).toBe(4.99);
    expect(degrauAbaixo(4.99)).toBe(4.79);
    expect(degrauAbaixo(2.79)).toBe(2.49);
    expect(degrauAbaixo(12.49)).toBe(11.99);
    expect(degrauAbaixo(11.99)).toBe(11.49);
    expect(degrauAbaixo(64.9)).toBe(63.99);
    expect(degrauAbaixo(0.2)).toBeNull();
  });

  it("preço no modo último praticado: repete, ajusta quando ficou acima da venda e sugere sem histórico", () => {
    const r = (ultimoPrecoOferta: number | null, ultimoPrecoClube: number | null) =>
      ({ eventos: 1, eventosComparados: 0, indiceMediano: null, qtdDiaPromo: null, qtdDiaNormal: null,
        ultimaPromocao: null, ultimoPrecoOferta, ultimoPrecoClube, ultimaOrigem: null });
    // alcatra: repete os dois
    expect(precosPraticados({ precoVenda: 64.9, custo: 49.48 }, r(61.99, 56.99), true))
      .toEqual({ oferta: 61.99, clube: 56.99, origem: "ultimo_praticado" });
    // detergente: última oferta 2,89 acima da venda 2,79 -> degrau abaixo da venda, clube antigo mantido
    expect(precosPraticados({ precoVenda: 2.79, custo: 1.98 }, r(2.89, 2.29), true))
      .toEqual({ oferta: 2.49, clube: 2.29, origem: "sugerido" });
    // sem histórico
    expect(precosPraticados({ precoVenda: 12.49, custo: 7.4 }, null, true))
      .toEqual({ oferta: 11.99, clube: 11.49, origem: "sugerido" });
    // loja de um preço só
    expect(precosPraticados({ precoVenda: 12.49, custo: 7.4 }, r(11.99, null), false))
      .toEqual({ oferta: 11.99, clube: null, origem: "ultimo_praticado" });
    // degrau cairia abaixo do custo: fica vazio
    expect(precosPraticados({ precoVenda: 3.79, custo: 3.6 }, null, true))
      .toEqual({ oferta: null, clube: null, origem: "sugerido" });
  });
});
