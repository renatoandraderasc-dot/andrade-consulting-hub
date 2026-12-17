import { describe, expect, it } from "vitest";
import { lerImportacaoPromocoes, listaTermos, promoDoItem, respostaTexto } from "./encarteHistorico";

describe("importar promoções antigas", () => {
  it("lê colagem do Excel com datas brasileiras e preço com vírgula", () => {
    const r = lerImportacaoPromocoes("codigo\tdata_inicio\tdata_fim\tpreco_oferta\tpreco_clube\tnome_encarte\n00854\t16/10/2026\t18/10/2026\t61,99\t57,99\tFim de Semana");
    expect(r.erros).toEqual([]);
    expect(r.linhas).toEqual([{
      codigo: "854", data_inicio: "2026-10-16", data_fim: "2026-10-18",
      preco_oferta: 61.99, preco_clube: 57.99, nome_encarte: "Fim de Semana",
    }]);
  });

  it("recusa linha com data inválida ou fim antes do início e mantém as boas", () => {
    const r = lerImportacaoPromocoes("62;2026-12-14;2026-12-17;;;\n63;31/02/2026;;9,99\n64;2026-12-20;2026-12-18;9,99\nabc;2026-12-20;2026-12-21");
    expect(r.linhas).toEqual([{
      codigo: "62", data_inicio: "2026-12-14", data_fim: "2026-12-17", preco_oferta: null, preco_clube: null, nome_encarte: null,
    }]);
    expect(r.erros).toEqual(["Linha 2: data de início inválida", "Linha 3: o fim é antes do início", "Linha 4: código inválido"]);
  });

  it("a mesma promoção repetida fica com a última linha", () => {
    const r = lerImportacaoPromocoes("62;2026-12-14;2026-12-17;5,99\n62;2026-12-14;2026-12-17;4,99");
    expect(r.linhas.map((l) => l.preco_oferta)).toEqual([4.99]);
  });
});

describe("histórico de promoções na tela", () => {
  it("mostra a resposta com uma casa e x, e traço sem comparação", () => {
    expect(respostaTexto(2.42)).toBe("2,4x");
    expect(respostaTexto(null)).toBe("—");
  });
  it("lê o resumo gravado no item e separa os termos da regra", () => {
    expect(promoDoItem({ promo: { vezes: 3, comparadas: 2, indice: 1.8, eventos: [] } })?.vezes).toBe(3);
    expect(promoDoItem({ promo: null })).toBeNull();
    expect(listaTermos("sal fino, Sal Grosso;sal fino\nSAL MOC")).toEqual(["SAL FINO", "SAL GROSSO", "SAL MOC"]);
  });
});
