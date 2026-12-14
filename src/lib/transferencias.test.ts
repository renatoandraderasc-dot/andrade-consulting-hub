import { describe, expect, it } from "vitest";
import { descontarComprasPorDepartamento, descontarComprasPorProduto, lerSaidas, linhasDeTransferencia } from "../../supabase/functions/_shared/transferencias";

const dep = (l: unknown) => { const o = l as Record<string, unknown>; return String(o.secao ?? o.SECAO ?? "").toUpperCase(); };
const saidas = lerSaidas([
  { codigo: "020172", secao: "Bebidas", qtd_saida: 100, valor_saida: "400,00", data_saida: "2026-11-10T03:00:00Z", loja_destino: "Popular 2" },
  { CODIGO: 20172, SECAO: "BEBIDAS", QTD_SAIDA: -24, VALOR_SAIDA: -96 },
  { codigo: 5, secao: "ACOUGUE", qtd_saida: 10, valor_saida: 250 },
], dep);

describe("transferências de saída entre lojas", () => {
  it("lê quantidades e valores sempre positivos, com código sem zeros à esquerda", () => {
    expect(saidas[0]).toMatchObject({ codigo: "20172", departamento: "BEBIDAS", qtd: 100, valor: 400, data: "2026-11-10" });
    expect(saidas[1]).toMatchObject({ codigo: "20172", qtd: 24, valor: 96 });
  });
  it("Compras x Vendas: subtrai da compra do departamento o que foi transferido", () => {
    const r = descontarComprasPorDepartamento([
      { secao: "BEBIDAS", total_compra: 1000, total_venda: 900 }, { secao: "ACOUGUE", total_compra: 5000 }, { secao: "PADARIA", total_compra: 300 },
    ], saidas, dep);
    expect(r.map(l => l.total_compra)).toEqual([504, 4750, 300]);
    expect(r[0].total_venda).toBe(900);
  });
  it("divide o desconto entre várias linhas do mesmo departamento sem descontar duas vezes", () => {
    const r = descontarComprasPorDepartamento([{ secao: "BEBIDAS", compra: 300 }, { secao: "BEBIDAS", compra: 700 }], saidas, dep);
    expect(r.map(l => l.compra)).toEqual([0, 504]);
  });
  it("transferência maior que a compra zera a compra, nunca fica negativa", () => {
    const r = descontarComprasPorDepartamento([{ secao: "ACOUGUE", total_compra: 100 }], saidas, dep);
    expect(r[0].total_compra).toBe(0);
  });
  it("abertura por produto desconta pelo código", () => {
    const r = descontarComprasPorProduto([{ codigo: 20172, total_compra: 1296 }, { codigo: 7, total_compra: 50 }], saidas);
    expect(r.map(l => l.total_compra)).toEqual([800, 50]);
  });
  it("sem transferências as linhas não mudam", () => {
    const linhas = [{ secao: "BEBIDAS", total_compra: 1000 }];
    expect(descontarComprasPorDepartamento(linhas, [], dep)).toBe(linhas);
  });
  it("Análise de Compras recebe cada saída como linha negativa", () => {
    const [l] = linhasDeTransferencia(saidas);
    expect(l).toMatchObject({ tipo_entrada: "TRANSFERÊNCIA DE SAÍDA", fornecedor: "Transferência para Popular 2", qtd_compra: -100, valor_compra: -400, custo_unit: 4, data_entrada: "2026-11-10" });
  });
});

describe("fonte de compras do histórico", () => {
  it("recusa relatório só de vendas e aceita o que traz coluna de compra", async () => {
    const { temCampoCompra } = await import("../../supabase/functions/_shared/transferencias");
    expect(temCampoCompra([{ departamento: "ACOUGUE", vendas: 100, custo: 70, volume: 5 }])).toBe(false);
    expect(temCampoCompra([{ departamento: "ACOUGUE", total_venda: 100, total_compra: 0 }])).toBe(true);
    expect(temCampoCompra([{ departamento: "ACOUGUE", Compra: "12,50" }])).toBe(true);
    expect(temCampoCompra([{ departamento: "ACOUGUE", total_compra: null }])).toBe(false);
    expect(temCampoCompra([])).toBe(false);
  });
});
