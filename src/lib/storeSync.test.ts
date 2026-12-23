import { describe, expect, it } from "vitest";
import { agregarDias, diaVazioProvisorio, houveVenda, juntarDias, paramsParaLoja, planejarSincronizacao, precisaConferirVenda } from "../../supabase/functions/_shared/hubDados";
import { permiteSincronizar } from "../../supabase/functions/_shared/syncAutorizacao";

describe("sincronização por loja", () => {
  it("usuário sem acesso aprovado não sincroniza loja", () => {
    expect(permiteSincronizar(false, false, "loja-a")).toBe(false);
    expect(permiteSincronizar(false, true, "loja-a")).toBe(true);
  });
  it("atualização de toda a rede exige administrador", () => {
    expect(permiteSincronizar(false, true, undefined)).toBe(false);
    expect(permiteSincronizar(true, false, undefined)).toBe(true);
  });
  it("relatórios pesados são pedidos dia a dia até D-1", () => {
    const tasks = planejarSincronizacao("2026-11-12", []);
    const compras = tasks.filter(t => t.relatorio === "analise_compras");
    expect(compras).toHaveLength(12);
    expect(compras.every(t => t.params.inicio === t.params.fim)).toBe(true);
    expect(compras.some(t => t.params.fim === "2026-11-13")).toBe(false);
  });
  it("dia de venda salvo vazio cedo demais é pedido de novo; depois de 7 dias vale como dia sem venda", () => {
    const dia = { inicio: "2026-12-18", fim: "2026-12-18" };
    expect(diaVazioProvisorio("ranking_produtos", dia, 0, "2026-12-21T12:48:54Z")).toBe(true);
    expect(diaVazioProvisorio("ranking_produtos", { ...dia, limite: 200000 }, 0, "2026-12-25T12:00:00Z")).toBe(true);
    expect(diaVazioProvisorio("ranking_produtos", dia, 0, "2026-12-26T12:00:00Z")).toBe(false);
    expect(diaVazioProvisorio("ranking_produtos", dia, 621, "2026-12-21T12:48:54Z")).toBe(false);
    expect(diaVazioProvisorio("ranking_produtos", { inicio: "2026-12-01", fim: "2026-12-18" }, 0, "2026-12-21T12:48:54Z")).toBe(false);
    expect(diaVazioProvisorio("analise_compras", dia, 0, "2026-12-21T12:48:54Z")).toBe(false);
  });
  it("reusa dias já salvos em vez de repetir histórico", () => {
    const tasks = planejarSincronizacao("2026-11-12", [{ relatorio: "ranking_produtos", params: { inicio: "2026-11-01", fim: "2026-11-01" } }]);
    expect(tasks.some(t => t.relatorio === "ranking_produtos" && t.params.inicio === "2026-11-01")).toBe(false);
    expect(tasks.some(t => t.relatorio === "ranking_produtos" && t.params.inicio === "2026-11-12")).toBe(true);
  });
  it("vendas por produto sempre pedem todos os produtos à loja", () => {
    expect(paramsParaLoja("ranking_produtos", { inicio: "2026-12-07", fim: "2026-12-07" })).toEqual({ inicio: "2026-12-07", fim: "2026-12-07", limite: 200000 });
    expect(paramsParaLoja("ranking_produtos", { inicio: "2026-12-07", fim: "2026-12-07", limite: 50 }).limite).toBe(50);
    expect(paramsParaLoja("analise_compras", { inicio: "2026-12-07", fim: "2026-12-07" })).toEqual({ inicio: "2026-12-07", fim: "2026-12-07" });
  });
  it("dia com venda e nenhum produto não é salvo como dia sem venda", () => {
    const dia = { inicio: "2026-12-07", fim: "2026-12-07" };
    expect(precisaConferirVenda("ranking_produtos", dia, 0)).toBe(true);
    expect(precisaConferirVenda("ranking_produtos", dia, 1544)).toBe(false);
    expect(precisaConferirVenda("analise_compras", dia, 0)).toBe(false);
    expect(houveVenda([{ secao: "ACOUGUE", vendas: "21034.55" }])).toBe(true);
    expect(houveVenda([{ FATURAMENTO: "30.120,90", cupons: 800 }])).toBe(true);
    expect(houveVenda([{ faturamento: 0, cupons: 0 }])).toBe(false);
    expect(houveVenda([])).toBe(false);
  });
  it("compra preserva notas separadas sem somar custos unitários", () => {
    expect(juntarDias("analise_compras", [[{ codigo: 1, custo: 2, quantidade: 10 }], [{ codigo: 1, custo: 3, quantidade: 5 }]])).toEqual([
      { codigo: 1, custo: 2, quantidade: 10 }, { codigo: 1, custo: 3, quantidade: 5 },
    ]);
  });
  it("vendas somam números retornados como texto sem somar datas ou códigos", () => {
    const rows = agregarDias([[{ CODIGO: "270410", DATA: "2026-09-30", QUANTIDADE: "30", TOTAL_VENDIDO: "540" }], [{ CODIGO: "270410", DATA: "2026-10-27", QUANTIDADE: "5", TOTAL_VENDIDO: "90" }]]);
    expect(rows).toHaveLength(1);
    expect(rows[0].CODIGO).toBe("270410");
    expect(rows[0].QUANTIDADE).toBe(35);
    expect(rows[0].TOTAL_VENDIDO).toBe(630);
  });
  it("código do produto nunca é somado entre os dias, em qualquer nome de coluna", () => {
    const dia = (qtd: number, valor: number) => [{ cod: 65536, barras: 281, descricao: "COXA C/SOBRECOXA FRANGO", qtd, valor }];
    const rows = agregarDias([dia(10, 100), dia(5, 50), dia(1, 10)]);
    expect(rows).toEqual([{ cod: 65536, barras: 281, descricao: "COXA C/SOBRECOXA FRANGO", qtd: 16, valor: 160 }]);
    const websac = agregarDias([[{ codigo: 104, codigo_barras: "00001045", volume: 2 }], [{ codigo: 104, codigo_barras: "00001045", volume: 3 }]]);
    expect(websac).toEqual([{ codigo: 104, codigo_barras: "00001045", volume: 5 }]);
  });
});