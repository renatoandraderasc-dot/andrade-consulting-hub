import { describe, expect, it } from "vitest";
import { descricaoEncarte, gerarDescricoesEncarte } from "@/lib/descricaoEncarte";
import { codigosComCompra, codigosComVenda } from "@/lib/catalogoMovimento";

describe("descrição para encarte", () => {
  it("tira o sabor e o que vem depois da gramagem (exemplo do Renato)", () => {
    expect(descricaoEncarte("REFR FRISCO LARANJA 18G PO              DP18")).toBe("REFR FRISCO 18G");
  });

  it("mantém o sabor quando ele é o próprio produto", () => {
    expect(descricaoEncarte("LEITE COCO SOCOCO 200ML")).toBe("LEITE COCO SOCOCO 200ML");
    expect(descricaoEncarte("SUCO LARANJA PRATS 900ML")).toBe("SUCO LARANJA PRATS 900ML");
  });

  it("tira fragrância com conector e gramagem separada", () => {
    expect(descricaoEncarte("AMAC COMFORT FLOR DE LAVANDA 500 ML")).toBe("AMAC COMFORT 500ML");
  });

  it("usa a família para tirar variações que não estão na lista", () => {
    const itens = [
      { codigo: "1", descricao: "SABAO PO OMO LAVAGEM PERFEITA 800G", familia: "F1" },
      { codigo: "2", descricao: "SABAO PO OMO PURO CUIDADO 800G", familia: "F1" },
      { codigo: "3", descricao: "SABAO PO TIXAN PRIMAVERA 800G", familia: "F1" },
    ];
    const m = gerarDescricoesEncarte(itens);
    expect(m.get("1")).toBe("SABAO PO OMO 800G");
    expect(m.get("2")).toBe("SABAO PO OMO 800G");
    expect(m.get("3")).toBe("SABAO PO TIXAN 800G");
  });
});

describe("movimentação no catálogo", () => {
  it("considera só produtos com venda ou compra de fato", () => {
    expect([...codigosComVenda([{ codigo: "0012", volume: 3 }, { codigo: "13", volume: 0, vendas: 0 }])]).toEqual(["12"]);
    expect([...codigosComCompra([{ codigo: "7", qtd_compra: 0, valor_compra: "15,50" }, { codigo: "8" }])]).toEqual(["7"]);
  });
});
