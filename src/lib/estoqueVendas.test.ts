import { expect, it, vi } from "vitest";
import { aplicarComprasFiltradas, complementarVendasEstoque } from "./estoqueVendas";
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
