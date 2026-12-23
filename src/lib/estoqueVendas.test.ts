import { describe, expect, it, vi } from "vitest";
import { aplicarComprasFiltradas, complementarVendasEstoque, descontarTransferencias, estoquePorEntrada } from "./estoqueVendas";
const linha = { codigo: "270410", ultimaCompra: "", qtdCompra: 75, valorCompra: 1150, qtdVenda: 0, valorVenda: 0, progresso: 0, estoqueDinamico: 75 };
const resposta = (dados: unknown[]) => ({ dados, offline: false, indisponivel: false, erro: null });

it("compra respeita filtro e usa 75 unidades, não 5 caixas", () => {
  const r = aplicarComprasFiltradas([linha, { ...linha, codigo: "outro" }], [{ codigo: 270410, qtd_compra: 75, valor_compra: 1150, data_entrada: "2026-09-30T03:00:00Z" }]);
  expect(r).toHaveLength(1); expect(r[0].qtdCompra).toBe(75); expect(r[0].ultimaCompra).toBe("2026-09-30");
});
it("vendas vão da entrada do período (30/09) até ontem, ignorando o fim do filtro de compras", async () => {
  const consultar = vi.fn().mockResolvedValueOnce(resposta([{ codigo: 270410, quantidade: 30, total_vendido: 540 }]));
  const r = await complementarVendasEstoque([{ ...linha, ultimaCompra: "2026-09-30" }], "2026-09-01", "2026-09-30", "2026-10-27", consultar);
  expect(consultar).toHaveBeenCalledTimes(1);
  expect(consultar).toHaveBeenLastCalledWith("ranking_produtos", { inicio: "2026-09-30", fim: "2026-10-27", limite: 200000 });
  expect(r[0].qtdCompra).toBe(75); expect(r[0].qtdVenda).toBe(30); expect(r[0].estoqueDinamico).toBe(45); expect(r[0].progresso).toBe(40);
});
it("Coca 600ml Popular: compra de 20/10 com 324 un e 292 vendidas até ontem deixa 32", async () => {
  const coca = { ...linha, codigo: "20172", ultimaCompra: "2026-10-20", qtdCompra: 324, qtdVenda: 2, valorVenda: 11.98, estoqueDinamico: 322 };
  const consultar = vi.fn().mockResolvedValueOnce(resposta([{ codigo: "20172", quantidade: 292, total_vendido: 1749.08 }]));
  const r = await complementarVendasEstoque([coca], "2026-10-01", "2026-12-02", "2026-12-01", consultar);
  expect(consultar).toHaveBeenLastCalledWith("ranking_produtos", { inicio: "2026-10-20", fim: "2026-12-01", limite: 200000 });
  expect(r[0].qtdVenda).toBe(292); expect(r[0].estoqueDinamico).toBe(32);
});
it("produto sem venda desde a entrada fica com venda zero, não com o número antigo", async () => {
  const consultar = vi.fn().mockResolvedValueOnce(resposta([]));
  const r = await complementarVendasEstoque([{ ...linha, ultimaCompra: "2026-10-01", qtdVenda: 9 }], "2026-10-01", "2026-10-31", "2026-10-27", consultar);
  expect(r[0].qtdVenda).toBe(0); expect(r[0].estoqueDinamico).toBe(75);
});
it("entrada de hoje ainda não tem venda fechada e não consulta a ponte", async () => {
  const consultar = vi.fn();
  const r = await complementarVendasEstoque([{ ...linha, ultimaCompra: "2026-10-28" }], "2026-10-01", "2026-10-28", "2026-10-27", consultar);
  expect(consultar).not.toHaveBeenCalled(); expect(r[0].qtdVenda).toBe(0); expect(r[0].estoqueDinamico).toBe(75);
});
it("falha nunca substitui vendas anteriores por zero", async () => {
  const anterior = { ...linha, ultimaCompra: "2026-09-30", qtdVenda: 20 };
  const consultar = vi.fn().mockResolvedValue({ ...resposta([]), offline: true });
  await expect(complementarVendasEstoque([anterior], "2026-09-01", "2026-09-30", "2026-10-27", consultar)).rejects.toThrow();
  expect(anterior.qtdVenda).toBe(20);
});
it("sem data de entrada do período não inventa o início das vendas", async () => {
  const consultar = vi.fn();
  await expect(complementarVendasEstoque([linha], "2026-09-01", "2026-09-30", "2026-10-27", consultar)).rejects.toThrow("Última entrada");
  expect(consultar).not.toHaveBeenCalled();
});

describe("estoquePorEntrada (Gestão de Produtos e PIC)", () => {
  const dias = (mapa: Record<string, unknown[]>) => vi.fn(async (pedidos: string[]) => new Map(pedidos.filter(d => d in mapa).map(d => [d, mapa[d]])));
  const todos = (inicio: string, fim: string, extra: Record<string, unknown[]> = {}) => {
    const m: Record<string, unknown[]> = {};
    for (const d = new Date(`${inicio}T12:00:00Z`); d.toISOString().slice(0, 10) <= fim; d.setUTCDate(d.getUTCDate() + 1)) m[d.toISOString().slice(0, 10)] = [];
    return { ...m, ...extra };
  };
  it("Coca 600ml: 324 compradas em 20/10 menos 292 vendidas até ontem deixa 32, não 322", async () => {
    const ler = dias(todos("2026-10-20", "2026-12-01", {
      "2026-10-20": [{ codigo: 20172, volume: 100 }], "2026-11-10": [{ codigo: "020172", quantidade: 190 }], "2026-12-01": [{ codigo: 20172, volume: 2 }, { codigo: 9, volume: 50 }],
    }));
    const r = await estoquePorEntrada([{ codigo: "20172", data: "2026-10-20", qtd: 324 }], "2026-12-01", ler);
    expect(r.get("20172")).toBe(32);
  });
  it("vendas anteriores à entrada não são descontadas", async () => {
    const ler = dias(todos("2026-11-01", "2026-12-01", { "2026-11-05": [{ codigo: 1, volume: 40 }, { codigo: 2, volume: 7 }], "2026-11-20": [{ codigo: 1, volume: 10 }] }));
    const r = await estoquePorEntrada([{ codigo: "1", data: "2026-11-10", qtd: 100 }, { codigo: "2", data: "2026-11-01", qtd: 50 }], "2026-12-01", ler);
    expect(r.get("1")).toBe(90); expect(r.get("2")).toBe(43);
  });
  it("dia de venda ausente depois da entrada deixa o produto desconhecido, nunca com venda zero", async () => {
    const mapa = todos("2026-11-01", "2026-12-01"); delete mapa["2026-11-15"];
    const r = await estoquePorEntrada([{ codigo: "1", data: "2026-11-10", qtd: 100 }, { codigo: "2", data: "2026-11-20", qtd: 30 }], "2026-12-01", dias(mapa));
    expect(r.has("1")).toBe(false); expect(r.get("2")).toBe(30);
  });
  it("entrada de hoje fica com a quantidade comprada e sem data ou quantidade fica desconhecido", async () => {
    const ler = dias({});
    const r = await estoquePorEntrada([{ codigo: "1", data: "2026-12-02", qtd: 12 }, { codigo: "2", data: "", qtd: 5 }, { codigo: "3", data: "2026-12-02", qtd: "" }], "2026-12-01", ler);
    expect(ler).not.toHaveBeenCalled(); expect(r.get("1")).toBe(12); expect(r.has("2")).toBe(false); expect(r.has("3")).toBe(false);
  });
});

describe("descontarTransferencias", () => {
  const base = { ...linha, codigo: "20172", ultimaCompra: "2026-10-20", qtdCompra: 324, valorCompra: 1296 };
  it("subtrai da compra o que saiu para outra loja", () => {
    const r = descontarTransferencias([base], [{ codigo: 20172, qtd_saida: 100, valor_saida: 400 }, { codigo: "020172", qtd_saida: 24, valor_saida: 96 }]);
    expect(r[0].qtdCompra).toBe(200); expect(r[0].valorCompra).toBe(800); expect(r[0].estoqueDinamico).toBe(200); expect(r[0].qtdTransferida).toBe(124);
  });
  it("sem valor informado desconta pelo custo médio da compra", () => {
    const r = descontarTransferencias([base], [{ codigo: 20172, quantidade: 81 }]);
    expect(r[0].qtdCompra).toBe(243); expect(r[0].valorCompra).toBeCloseTo(972);
  });
  it("transferência maior que a compra zera a compra, nunca fica negativa", () => {
    const r = descontarTransferencias([base], [{ codigo: 20172, qtd_saida: 500, valor_saida: 2000 }]);
    expect(r[0].qtdCompra).toBe(0); expect(r[0].valorCompra).toBe(0);
  });
  it("produto sem transferência não muda", () => {
    expect(descontarTransferencias([base], [{ codigo: 1, qtd_saida: 5 }])[0]).toBe(base);
  });
  it("vendas contam sobre a compra já descontada", async () => {
    const consultar = vi.fn().mockResolvedValueOnce(resposta([{ codigo: "20172", quantidade: 150, total_vendido: 900 }]));
    const r = await complementarVendasEstoque(descontarTransferencias([base], [{ codigo: 20172, qtd_saida: 124 }]), "2026-10-01", "2026-12-02", "2026-12-01", consultar);
    expect(r[0].estoqueDinamico).toBe(50); expect(r[0].progresso).toBe(75);
  });
});

describe("regra única: vendas desde a primeira entrada do período", () => {
  const base = { codigo: "7", ultimaCompra: "", qtdCompra: 0, valorCompra: 0, qtdVenda: 0, valorVenda: 0, progresso: 0, estoqueDinamico: 0 };
  it("duas entradas no período: soma as duas compras e conta as vendas desde a primeira", async () => {
    // 100 em 01/10 e 100 em 15/11; vendeu 90 entre as entradas e 30 depois
    const [l] = aplicarComprasFiltradas([base], [
      { codigo: "7", qtd_compra: 100, valor_compra: 500, data_entrada: "2026-11-15" },
      { codigo: "7", qtd_compra: 100, valor_compra: 500, data_entrada: "2026-10-01" },
    ]);
    expect(l).toMatchObject({ qtdCompra: 200, ultimaCompra: "2026-11-15", primeiraCompra: "2026-10-01" });
    const consultar = vi.fn().mockResolvedValue({ dados: [{ codigo: "7", quantidade: 120 }], indisponivel: false, offline: false, erro: null });
    const [r] = await complementarVendasEstoque([l], "2026-10-01", "2026-12-22", "2026-12-22", consultar);
    expect(consultar).toHaveBeenCalledWith("ranking_produtos", { inicio: "2026-10-01", fim: "2026-12-22", limite: 200000 });
    expect(r).toMatchObject({ qtdVenda: 120, estoqueDinamico: 80, ultimaCompra: "2026-11-15" });
  });
});
