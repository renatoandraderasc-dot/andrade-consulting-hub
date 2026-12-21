import { describe, expect, it, vi } from "vitest";
import { consultarVendasDiarias, consultarVendasEmEtapas } from "./vendasDiarias";

describe("vendas diárias DIRECTOR", () => {
  it("mantém as vendas do Medeiros nos sete dias, sem concentrar no primeiro", async () => {
    const valores = [23719.26, 35108.76, 27789.15, 29300.55, 26142.68, 36478.33, 64471.78];
    const dados = valores.map((vendas, i) => ({ data: `2026-11-0${i + 1}`, vendas }));
    const consultar = vi.fn().mockResolvedValue({ data: { dados }, error: null });
    const r = await consultarVendasDiarias("DIRECTOR", "2026-11-01", "2026-11-07", consultar);
    expect(consultar).toHaveBeenCalledWith("vendas_secao_dia", { inicio: "2026-11-01", fim: "2026-11-07" });
    expect(r.data.dados.map((l: any) => l.data)).toEqual(dados.map(l => l.data));
    expect(r.data.dados[6].vendas).toBe(64471.78);
    expect(r.data.dados.reduce((s: number, l: any) => s + l.vendas, 0)).toBeCloseTo(243010.51, 2);
  });

  it("busca dias individualmente quando a ponte retorna totais sem data", async () => {
    const consultar = vi.fn()
      .mockResolvedValueOnce({ data: { dados: [{ vendas: 300 }] }, error: null })
      .mockResolvedValueOnce({ data: { dados: [{ vendas: 100 }] }, error: null })
      .mockResolvedValueOnce({ data: { dados: [{ vendas: 200 }] }, error: null });
    const r = await consultarVendasDiarias("DIRECTOR", "2026-11-01", "2026-11-02", consultar);
    expect(consultar.mock.calls.slice(1)).toEqual([
      ["vendas_secao_dia", { data: "2026-11-01" }],
      ["vendas_secao_dia", { data: "2026-11-02" }],
    ]);
    expect(r.data.dados).toEqual([{ data: "2026-11-01", vendas: 100 }, { data: "2026-11-02", vendas: 200 }]);
  });

  it.each(["VR", "ORACLE", "WEBSAC", "SISCOMP", null])("preserva o relatório existente para %s", async sistema => {
    const consultar = vi.fn().mockResolvedValue({ data: { dados: [] }, error: null });
    await consultarVendasDiarias(sistema, "2026-11-01", "2026-11-07", consultar);
    expect(consultar).toHaveBeenCalledExactlyOnceWith("vendas_secao_periodo", { inicio: "2026-11-01", fim: "2026-11-07" });
  });

  it("não entrega um mês parcial quando um dia falha", async () => {
    const consultar = vi.fn()
      .mockResolvedValueOnce({ data: { dados: [{ vendas: 300 }] }, error: null })
      .mockResolvedValueOnce({ data: { dados: [{ vendas: 100 }] }, error: null })
      .mockResolvedValueOnce({ data: { erro: "ponte indisponível" }, error: null });
    const r = await consultarVendasDiarias("DIRECTOR", "2026-11-01", "2026-11-02", consultar);
    expect(r.data.erro).toBe("ponte indisponível");
    expect(r.data.dados).toBeUndefined();
  });

  it("busca um dia por vez quando o período inteiro estoura o tempo, mostrando cada etapa", async () => {
    const consultar = vi.fn(async (_r: string, p: Record<string, string>) => p.inicio !== p.fim
      ? { data: { erro: "Signal timed out." }, error: null }
      : { data: { dados: [{ data: p.inicio, venda: Number(p.inicio.slice(8)) }] }, error: null });
    const etapas: number[] = [];
    const aoRecorrer = vi.fn();
    const r = await consultarVendasDiarias("DIRECTOR", "2026-12-01", "2026-12-03", consultar, {
      aoAvancar: (dados, p) => etapas.push(dados.length * 10 + p.total), aoRecorrer,
    });
    expect(consultar.mock.calls.map(c => c[1])).toEqual([
      { inicio: "2026-12-01", fim: "2026-12-03" },
      { inicio: "2026-12-01", fim: "2026-12-01" },
      { inicio: "2026-12-02", fim: "2026-12-02" },
      { inicio: "2026-12-03", fim: "2026-12-03" },
    ]);
    expect(etapas).toEqual([13, 23, 33]);
    expect(r.data.dados.map((l: any) => l.venda)).toEqual([1, 2, 3]);
    expect(r.data.parcial).toBeUndefined();
    expect(aoRecorrer).toHaveBeenCalledOnce();
  });

  it("em etapas, não pede à loja os dias já guardados nem os dias futuros", async () => {
    const consultar = vi.fn(async (_r: string, p: Record<string, string>) => ({ data: { dados: [{ venda: 5 }] }, error: null }));
    const r = await consultarVendasDiarias("DIRECTOR", "2026-12-01", "2026-12-31", consultar, {
      primeiro: true, hoje: "2026-12-03",
      salvos: new Map([["2026-12-01", [{ data: "2026-12-01", venda: 1 }]], ["2026-12-02", [{ data: "2026-12-02", venda: 2 }]]]),
    });
    expect(consultar).toHaveBeenCalledExactlyOnceWith("vendas_secao_dia", { inicio: "2026-12-03", fim: "2026-12-03" });
    expect(r.data.dados).toEqual([
      { data: "2026-12-01", venda: 1 }, { data: "2026-12-02", venda: 2 }, { data: "2026-12-03", venda: 5 },
    ]);
  });

  it("em etapas, para no dia que não respondeu e avisa até onde carregou", async () => {
    const consultar = vi.fn(async (_r: string, p: Record<string, string>) => p.inicio === "2026-12-03"
      ? { data: { erro: "Signal timed out." }, error: null }
      : { data: { dados: [{ data: p.inicio, venda: 1 }] }, error: null });
    const r = await consultarVendasEmEtapas("2026-12-01", "2026-12-05", consultar, { pausaMs: 0 });
    expect(r.data.dados).toHaveLength(2);
    expect(r.data.parcial).toEqual({ ate: "2026-12-02", falhou: "2026-12-03", erro: "Signal timed out." });
    // o dia que falhou é tentado duas vezes; os seguintes não são pedidos
    expect(consultar).toHaveBeenCalledTimes(4);
  });

  it("em etapas, falha no primeiro dia continua sendo falha, não período parcial", async () => {
    const consultar = vi.fn().mockResolvedValue({ data: { erro: "sem acesso a esta loja" }, error: null });
    const r = await consultarVendasEmEtapas("2026-12-01", "2026-12-05", consultar, { pausaMs: 0 });
    expect(r.data.erro).toBe("sem acesso a esta loja");
    expect(r.data.parcial).toBeUndefined();
  });
});
