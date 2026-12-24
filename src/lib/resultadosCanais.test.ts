import { describe, expect, it } from "vitest";
import { agregarCanais, agregarRecebimentos, rotuloCanal } from "./resultadosCanais";

describe("rotuloCanal", () => {
  it("traduz os nomes que a ponte devolve", () => {
    expect(rotuloCanal("BALCAO")).toBe("Balcão");
    expect(rotuloCanal("DELIVERY ORIGEM 8")).toBe("Delivery (origem 8)");
    expect(rotuloCanal("Ze Delivery")).toBe("Ze Delivery");
    expect(rotuloCanal("  ")).toBe("Sem canal");
  });
});

describe("agregarCanais", () => {
  const linhas = [
    { data: "2026-12-22", canal: "BALCAO", pedidos: 10, venda_mercadoria: 1000, taxa_entrega: 0, custo_com_imposto: 700, quantidade: 120, minutos_medio: null },
    { data: "2026-12-23", canal: "BALCAO", pedidos: 5, venda_mercadoria: 500, taxa_entrega: 0, custo_com_imposto: 300, quantidade: 60, minutos_medio: null },
    { data: "2026-12-22", canal: "DELIVERY ORIGEM 8", pedidos: 20, venda_mercadoria: 1400, taxa_entrega: 100, custo_com_imposto: 900, quantidade: 200, minutos_medio: 30 },
    { data: "2026-12-23", canal: "DELIVERY ORIGEM 8", pedidos: 10, venda_mercadoria: 600, taxa_entrega: 50, custo_com_imposto: 400, quantidade: 80, minutos_medio: 36 },
  ];

  it("soma os dias por canal e deixa o balcão primeiro", () => {
    const { canais } = agregarCanais(linhas);
    expect(canais.map((c) => c.canal)).toEqual(["BALCAO", "DELIVERY ORIGEM 8"]);
    expect(canais[0]).toMatchObject({ pedidos: 15, valorVendido: 1500, mercadoria: 1500, custo: 1000, lucro: 500, quantidade: 180 });
    expect(canais[1]).toMatchObject({ pedidos: 30, valorVendido: 2150, mercadoria: 2000, taxaEntrega: 150, custo: 1300, lucro: 700, quantidade: 280 });
  });

  it("calcula a margem só sobre a mercadoria, sem a taxa de entrega", () => {
    const { canais, total } = agregarCanais(linhas);
    expect(canais[1].margem).toBeCloseTo(35, 6);
    expect(total.margem).toBeCloseTo((1200 / 3500) * 100, 6);
    expect(total.valorVendido).toBe(3650);
  });

  it("calcula ticket, participação e tempo médio ponderado por pedido", () => {
    const { canais, total } = agregarCanais(linhas);
    expect(canais[0].ticket).toBe(100);
    expect(canais[0].participacao).toBeCloseTo((1500 / 3650) * 100, 6);
    expect(canais[0].minutos).toBeNull();
    expect(canais[1].minutos).toBeCloseTo(32, 6);
    expect(total.pedidos).toBe(45);
    expect(total.participacao).toBeCloseTo(100, 6);
  });

  it("aceita colunas em caixa alta e números como texto", () => {
    const { total } = agregarCanais([{ CANAL: "BALCAO", PEDIDOS: "2", VENDA_MERCADORIA: "10.50", CUSTO_COM_IMPOSTO: "4.5", QUANTIDADE: "3" }]);
    expect(total).toMatchObject({ pedidos: 2, mercadoria: 10.5, custo: 4.5, lucro: 6, quantidade: 3 });
  });

  it("não inventa margem nem ticket sem venda", () => {
    const { canais, total } = agregarCanais([]);
    expect(canais).toEqual([]);
    expect(total.margem).toBeNull();
    expect(total.ticket).toBeNull();
    expect(total.participacao).toBeNull();
  });
});

describe("agregarRecebimentos", () => {
  it("abre cada forma por canal e ordena pelo total", () => {
    const r = agregarRecebimentos([
      { canal: "BALCAO", forma: "DINHEIRO", valor: 300 },
      { canal: "BALCAO", forma: "PIX TEF", valor: 500 },
      { canal: "DELIVERY ORIGEM 8", forma: "PIX TEF", valor: 900 },
      { canal: "DELIVERY ORIGEM 8", forma: "DINHEIRO", valor: "100" },
      { canal: "BALCAO", forma: "DINHEIRO", valor: 50 },
    ]);
    expect(r.canais).toEqual(["BALCAO", "DELIVERY ORIGEM 8"]);
    expect(r.formas.map((f) => f.forma)).toEqual(["PIX TEF", "DINHEIRO"]);
    expect(r.formas[0]).toMatchObject({ total: 1400, porCanal: { BALCAO: 500, "DELIVERY ORIGEM 8": 900 } });
    expect(r.formas[1]).toMatchObject({ total: 450, porCanal: { BALCAO: 350, "DELIVERY ORIGEM 8": 100 } });
    expect(r.total).toBe(1850);
    expect(r.porCanal).toEqual({ BALCAO: 850, "DELIVERY ORIGEM 8": 1000 });
  });
});
