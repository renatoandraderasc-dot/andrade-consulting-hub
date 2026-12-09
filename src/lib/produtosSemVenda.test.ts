import { describe, it, expect } from "vitest";
import { produtosSemVenda, semVendaTv, type ProdutoVenda } from "./produtosSemVenda";

const p = (codigo: string, departamento: string, venda: number): ProdutoVenda => ({ codigo, descricao: codigo, barras: "", departamento, venda, volume: venda ? 1 : 0 });

describe("produtosSemVenda", () => {
  it("lista só quem vendeu nos 3 meses anteriores e não vendeu no mês atual, por departamento", () => {
    const ref = [[p("1", "MERCEARIA", 10), p("2", "BEBIDAS", 5)], [p("1", "MERCEARIA", 20)], [p("3", "BEBIDAS", 7)]];
    const atual = [p("2", "BEBIDAS", 3)];
    const r = produtosSemVenda(ref, atual);
    expect([...r.keys()]).toEqual(["MERCEARIA", "BEBIDAS"]);
    expect(r.get("MERCEARIA")![0]).toMatchObject({ codigo: "1", venda: 30, mesesComVenda: 2 });
    expect(r.get("BEBIDAS")!.map((x) => x.codigo)).toEqual(["3"]);
  });
  it("produto sem venda também nos meses anteriores não aparece", () => {
    expect(produtosSemVenda([[p("9", "X", 0)]], []).size).toBe(0);
  });
});

const t = (codigo: string, vendas: number, produto = codigo) => ({ codigo, produto, n1: "ACOUGUE", vendas });

describe("semVendaTv", () => {
  it("sem as vendas do mês confirmadas não informa nenhum produto como parado", () => {
    const passado = [t("116", 1300, "PAO FRANCES KG")];
    expect(semVendaTv(passado, null)).toBeNull();
    expect(semVendaTv(null, [t("116", 10)])).toBeNull();
    // consulta por produto falhou e veio só o resumo por seção
    expect(semVendaTv(passado, [t("", 5000, "ACOUGUE")])).toBeNull();
  });
  it("produto vendido neste mês não aparece, mesmo com o código escrito com zeros à esquerda", () => {
    const r = semVendaTv([t("116", 1300), t("12", 900), t("5106", 300)], [t("000116", 50), t("5106", 1)]);
    expect(r!.map((x) => x.codigo)).toEqual(["12"]);
  });
  it("ordena pelo que mais vendeu no mês passado", () => {
    expect(semVendaTv([t("1", 10), t("2", 30)], [t("9", 1)])!.map((x) => x.codigo)).toEqual(["2", "1"]);
  });
});
