import { describe, expect, it } from "vitest";
import { classificarFalha, mapearKpis, mapearProdutos, mesFechado, periodoDoMes } from "../../supabase/functions/sync-book-metrics/mapear";

const AGORA = "2026-12-01T06:00:00.000Z";

describe("sync-book-metrics", () => {
  it("lê indicadores da loja toda e por departamento, sem transformar vazio em zero", () => {
    const r = mapearKpis([
      { DEPARTAMENTO: "LOJA", CUPONS: "19679", MIX: 4830, VOLUME: "108.954,92", RUPTURA_PCT: 3.2, COMPRAS: 700000 },
      { departamento: "Açougue", cupons: 5100, mix_itens: 210, volume: 9000, ruptura: "", compra: "1234.5" },
      { departamento: "Vazio" },
    ], "s1", "2026-11", AGORA);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ departamento: "", cupons: 19679, mix_itens: 4830, volume: 108954.92, ruptura_pct: 3.2, compras: 700000 });
    expect(r[1]).toMatchObject({ departamento: "AÇOUGUE", cupons: 5100, mix_itens: 210, ruptura_pct: null, compras: 1234.5 });
  });

  it("lê produtos, exige código e não repete o mesmo código", () => {
    const r = mapearProdutos([
      { codigo: 29742, ean: "789.1000-100103", descricao: " PICANHA KG ", secao: "acougue", qtd: 10, venda: "28.179,91", estoque: 4 },
      { codigo: 29742, descricao: "repetido", qtd: 1, venda: 1 },
      { descricao: "sem código", qtd: 1 },
    ], "s1", "2026-11", AGORA);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ codigo: "29742", ean: "7891000100103", descricao: "PICANHA KG", departamento: "ACOUGUE", quantidade: 10, valor: 28179.91, estoque_fim_mes: 4 });
  });

  it("separa ponte sem o relatório de ponte fora do ar e de erro", () => {
    expect(classificarFalha({ erro: "API DIRECTOR 404: relatorio nao encontrado" })).toBe("sem_relatorio");
    expect(classificarFalha({ semConexao: true, erro: "sem conexao VR" })).toBe("offline");
    expect(classificarFalha({ semConfig: true })).toBe("sem_conexao");
    expect(classificarFalha({ erro: "Invalid column name" })).toBe("erro");
  });

  it("no dia 1 de madrugada sincroniza o mês que fechou, em Brasília", () => {
    expect(mesFechado(new Date("2026-12-01T06:00:00Z"))).toBe("2026-11");
    expect(mesFechado(new Date("2027-01-01T06:00:00Z"))).toBe("2026-12");
    expect(periodoDoMes("2026-11")).toEqual({ inicio: "2026-11-01", fim: "2026-11-30" });
  });
});
