import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { celulaRelatorio, gruposPadrao, pedidoDeCarga, pedidoExclusao, type RelatorioMes } from "./dadosCliente";
import { planejarHistorico } from "../../supabase/functions/_shared/hubDados";
import { avisoHistorico, historicoPorMes } from "./metasHistorico";

const linha = (p: Partial<RelatorioMes>): RelatorioMes => ({
  relatorio: "vendas_secao_dia", mes: "2026-11", dias: 0, dias_vazios: 0, periodos: 0,
  periodo_inicio: null, periodo_fim: null, linhas: 0, atualizado_em: null, ...p,
});

describe("exclusão de leituras por período", () => {
  it("limita o pedido ao relatório e aos meses escolhidos", () => {
    expect(pedidoExclusao("2024-02", "2024-02", "ranking_produtos")).toEqual({ p_relatorio: "ranking_produtos", p_inicio: "2024-02-01", p_fim: "2024-02-29" });
  });
  it("recusa período invertido ou meses inválidos", () => {
    expect(() => pedidoExclusao("2026-12", "2026-11", "ranking_produtos")).toThrow();
    expect(() => pedidoExclusao("2026-13", "2026-13", "ranking_produtos")).toThrow();
  });
  it("exige relatório explícito e no máximo 12 meses", () => {
    expect(() => pedidoExclusao("2026-01", "2026-12", "")).toThrow();
    expect(() => pedidoExclusao("2025-01", "2026-01", "ranking_produtos")).toThrow(/12 meses/);
  });
});

describe("carga do histórico do cliente", () => {
  it("dia já salvo não é pedido de novo à loja", () => {
    const salvos = [{ relatorio: "ranking_produtos", params: { inicio: "2026-11-02", fim: "2026-11-02" } }];
    const fila = planejarHistorico("2026-12-21", salvos, { inicio: "2026-11-01", fim: "2026-11-03", grupos: ["produtos"] });
    expect(fila.map((t) => t.params.inicio)).toEqual(["2026-11-03", "2026-11-01"]);
  });
  it("dia salvo pelas telas com o limite total de produtos conta como salvo", () => {
    const salvos = [{ relatorio: "ranking_produtos", params: { inicio: "2026-11-02", fim: "2026-11-02", limite: 200000 } }];
    const fila = planejarHistorico("2026-12-21", salvos, { inicio: "2026-11-02", fim: "2026-11-02", grupos: ["produtos"] });
    expect(fila).toEqual([]);
  });
  it("ler de novo o que está salvo só acontece quando pedido", () => {
    const salvos = [{ relatorio: "ranking_produtos", params: { inicio: "2026-11-02", fim: "2026-11-02" } }];
    const fila = planejarHistorico("2026-12-21", salvos, { inicio: "2026-11-01", fim: "2026-11-03", grupos: ["produtos"], renovar: true });
    expect(fila).toHaveLength(3);
  });
  it("DIRECTOR recebe as vendas um dia por vez; os demais, o mês com a data de cada dia", () => {
    const pedido = { inicio: "2026-11-01", fim: "2026-11-30", grupos: ["vendas"] as const };
    const director = planejarHistorico("2026-12-21", [], { ...pedido, sistema: "DIRECTOR" });
    expect(director).toHaveLength(30);
    expect(director.every((t) => t.relatorio === "vendas_secao_dia" && t.params.inicio === t.params.fim)).toBe(true);
    expect(planejarHistorico("2026-12-21", [], { ...pedido, sistema: "VR" })).toEqual([
      { relatorio: "vendas_secao_periodo", params: { inicio: "2026-11-01", fim: "2026-11-30" } },
    ]);
  });
  it("nunca pede dia depois de ontem e começa pelas vendas mais recentes", () => {
    const fila = planejarHistorico("2026-12-21", [], { inicio: "2026-12-01", fim: "2026-12-31", grupos: ["produtos", "vendas"], sistema: "DIRECTOR" });
    expect(fila[0]).toEqual({ relatorio: "vendas_secao_dia", params: { inicio: "2026-12-21", fim: "2026-12-21" } });
    expect(fila.some((t) => String(t.params.fim) > "2026-12-21")).toBe(false);
    expect(fila).toHaveLength(42);
  });
  it("a carga aceita até 12 meses por vez", () => {
    expect(pedidoDeCarga("2025-01", "2025-12", ["vendas"], false, "2026-12-21").pedido).toEqual({ inicio: "2025-01-01", fim: "2025-12-31", grupos: ["vendas"] });
    expect(pedidoDeCarga("2025-01", "2026-01", ["vendas"], false, "2026-12-21").erro).toMatch(/12 meses/);
    expect(pedidoDeCarga("2026-12", "2026-12", ["vendas"], true, "2026-12-21").pedido).toEqual({ inicio: "2026-12-01", fim: "2026-12-21", grupos: ["vendas"], renovar: true });
    expect(pedidoDeCarga("2026-12", "2026-12", [], false, "2026-12-21").erro).toBeTruthy();
  });
  it("fechamento do mês inteiro fica fora do padrão das lojas DIRECTOR", () => {
    expect(gruposPadrao("DIRECTOR")).not.toContain("mensal");
    expect(gruposPadrao("VR")).toContain("mensal");
  });
});

describe("painel do que está salvo", () => {
  it("mês com todos os dias salvos é completo; faltando dia é parcial", () => {
    expect(celulaRelatorio(linha({ dias: 30 }), "2026-11", "2026-12-21")).toMatchObject({ situacao: "completo", texto: "30/30" });
    expect(celulaRelatorio(linha({ dias: 12 }), "2026-11", "2026-12-21")).toMatchObject({ situacao: "parcial", texto: "12/30" });
  });
  it("mês corrente conta só até ontem", () => {
    expect(celulaRelatorio(linha({ mes: "2026-12", dias: 21 }), "2026-12", "2026-12-21")).toMatchObject({ situacao: "completo", texto: "21/21" });
  });
  it("sem leitura é vazio, nunca zero dias completos; mês futuro não cobra dados", () => {
    expect(celulaRelatorio(undefined, "2026-11", "2026-12-21").situacao).toBe("vazio");
    expect(celulaRelatorio(undefined, "2027-01", "2026-12-21").situacao).toBe("futuro");
  });
  it("período salvo só vale como mês completo quando cobre o mês inteiro", () => {
    const mes = linha({ periodos: 1, periodo_inicio: "2026-11-01", periodo_fim: "2026-11-30" });
    expect(celulaRelatorio(mes, "2026-11", "2026-12-21").situacao).toBe("completo");
    expect(celulaRelatorio({ ...mes, periodo_fim: "2026-11-17" }, "2026-11", "2026-12-21")).toMatchObject({ situacao: "parcial", texto: "até 17" });
  });
});

describe("histórico das metas mês a mês", () => {
  it("loja que devolve o mês sem a data usa só os dias salvos e avisa o que falta", async () => {
    const periodo = vi.fn(async () => ({ dados: [{ secao: "ACOUGUE", venda: 1000 }], falhou: false }));
    const h = await historicoPorMes([{ inicio: "2026-11-01", fim: "2026-11-30" }, { inicio: "2026-12-01", fim: "2026-12-03" }], {
      periodo,
      diasSalvos: async (dias) => new Map(dias.filter((d) => d >= "2026-12-01").map((d) => [d, [{ secao: "ACOUGUE", venda: 10 }]])),
    });
    // o total sem data nunca entra como venda de um dia, e a loja não é consultada de novo
    expect(periodo).toHaveBeenCalledTimes(1);
    expect(h.dados).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"].map((data) => ({ secao: "ACOUGUE", venda: 10, data })));
    expect(h.diasFaltando).toBe(30);
    expect(avisoHistorico(h)).toMatch(/faltam 30 de 33 dias/);
  });
  it("loja que devolve o mês com a data de cada dia não depende dos dias salvos", async () => {
    const diasSalvos = vi.fn(async () => new Map());
    const h = await historicoPorMes([{ inicio: "2026-11-01", fim: "2026-11-30" }], {
      periodo: async (p) => ({ dados: [{ data: p.inicio, secao: "PADARIA", vendas: 5 }], falhou: false }),
      diasSalvos,
    });
    expect(diasSalvos).not.toHaveBeenCalled();
    expect(h.dados).toHaveLength(1);
    expect(avisoHistorico(h)).toBeNull();
  });
});
