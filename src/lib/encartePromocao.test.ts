import { describe, expect, it } from "vitest";
import { diasDesde, itensParaPromocao, motivoSugestao, ultimaPromocao, validarVigencia } from "./encartePromocao";

describe("ultima promoção", () => {
  it("fica com a mais recente entre o sistema da loja e o encarte do Hub", () => {
    const r = ultimaPromocao([
      { preco: 14.99, data: "2026-10-20", origem: "loja" },
      { preco: 13.9, data: "2026-11-04T00:00:00", origem: "hub" },
    ]);
    expect(r).toMatchObject({ preco: 13.9, data: "2026-11-04", origem: "hub" });
  });
  it("sem nenhuma promoção conhecida não inventa valor", () => {
    expect(ultimaPromocao([null, { preco: 0, data: null }])).toBeNull();
  });
  it("conta os dias sem deslocar a data pelo fuso", () => {
    expect(diasDesde("2026-11-04", "2026-12-02")).toBe(28);
  });
});

describe("motivo da sugestão", () => {
  it("destaca o critério que mais pesou na pontuação", () => {
    const r = motivoSugestao({
      codigo: "10", origem: "sugerido",
      motivo: { giro: 0.5, folga_margem: 0.9, competitividade: 0.5, estoque: 0.2,
        pesos: { peso_giro: 0.4, peso_margem: 0.15, peso_concorrente: 0.35, peso_estoque: 0.1 } },
    });
    expect(r?.principal).toBe("Alto giro de vendas");
  });
  it("produto fixado informa a origem", () => {
    expect(motivoSugestao({ codigo: "10", origem: "fixo", motivo: { fixo: true } })?.principal)
      .toBe("Fixado em Capa & Verso");
  });
});

describe("programar promoção", () => {
  const item = (codigo: string | null, venda: number | null, oferta: number | null) =>
    ({ codigo, descricao: "x", venda_atual: venda, preco_oferta: oferta });
  it("só envia item com código e oferta menor que o preço atual", () => {
    const r = itensParaPromocao([
      item("1", 10, 8.99), item(null, null, null), item("2", 10, 10), item("3", 10, 0), item("1", 10, 7.99),
    ]);
    expect(r.validos.map((i) => i.codigo)).toEqual(["1"]);
    expect(r.ignorados.map((i) => i.motivo)).toEqual([
      "oferta não é menor que o preço atual", "sem preço de oferta", "produto repetido",
    ]);
  });
  it("vigência precisa de início e fim, em ordem, e não pode ter terminado", () => {
    expect(validarVigencia("", "2026-12-10", "2026-12-02")).toBeTruthy();
    expect(validarVigencia("2026-12-10", "2026-12-05", "2026-12-02")).toBeTruthy();
    expect(validarVigencia("2026-11-01", "2026-11-30", "2026-12-02")).toBeTruthy();
    expect(validarVigencia("2026-12-03", "2026-12-10", "2026-12-02")).toBeNull();
  });
});
