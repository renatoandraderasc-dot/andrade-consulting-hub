import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chamadas: { relatorio: string; inicio: string; fim: string }[] = [];
let responder: (relatorio: string, p: { inicio: string; fim: string }) => any[] = () => [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [] }) }) }) },
}));
vi.mock("@/lib/vrReport", async () => {
  const { pick } = await vi.importActual<typeof import("@/lib/pick")>("@/lib/pick");
  const num = (v: unknown) => parseFloat(String(v ?? "")) || 0;
  return {
    pick, num,
    lucroDaLinha: (l: any) => num(pick(l, "lucro")),
    avisoRelatorio: () => null,
    chamarRelatorio: async (_s: string, relatorio: string, p: { inicio: string; fim: string }) => {
      chamadas.push({ relatorio, inicio: p.inicio, fim: p.fim });
      return { dados: responder(relatorio, p), indisponivel: false, offline: false, erro: null };
    },
  };
});

import { carregarSugestaoMetas } from "./useSugestaoMetas";

const venda = (data: string, extra: Record<string, unknown> = {}) =>
  ({ data, secao: "PERFUMARIA", vendas: 1000, lucro: 200, volume: 50, ...extra });
const vendasDe = (p: { inicio: string }) =>
  p.inicio.startsWith("2025") ? [] : [venda("2026-01-10"), venda("2026-11-10")];
const mixDoMes = (dados: Awaited<ReturnType<typeof carregarSugestaoMetas>>, chave: string) =>
  dados.porDept["PERFUMARIA"].serie.find((s) => s.ym === chave)?.mix ?? 0;
const mensais = () => chamadas.filter((c) => c.relatorio === "mix_positivacao_periodo" && c.inicio.slice(0, 7) === c.fim.slice(0, 7));

describe("Sugestão de Metas — leitura do mix", () => {
  beforeEach(() => {
    chamadas.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("mix consolidado sem data: consulta mês a mês e nunca usa o total do ano", async () => {
    responder = (rel, p) => {
      if (rel === "vendas_secao_periodo") return vendasDe(p);
      if (p.inicio.slice(0, 7) !== p.fim.slice(0, 7)) return [{ DEPARTAMENTO: "PERFUMARIA", MIX: 3000 }];
      return [{ DEPARTAMENTO: "PERFUMARIA", MIX: p.inicio.startsWith("2026-01") ? 300 : 341 }];
    };
    const dados = await carregarSugestaoMetas("loja", { ano: 2027, mes: 1 });
    expect(mensais().map((c) => c.inicio)).toEqual(["2026-01-01", "2026-09-01", "2026-10-01", "2026-11-01"]);
    expect(mixDoMes(dados, "2026-01")).toBe(300);
    expect(mixDoMes(dados, "2026-11")).toBe(341);
    expect(dados.porDept["LOJA"].serie.some((s) => s.mix >= 3000)).toBe(false);
  });

  it("mix por dia: soma no mês e não faz consultas extras", async () => {
    responder = (rel, p) => {
      if (rel === "vendas_secao_periodo") return vendasDe(p);
      return p.inicio.startsWith("2026")
        ? [{ data: "2026-01-05", secao: "PERFUMARIA", mix: 40 }, { data: "2026-01-06T03:00:00.000Z", secao: "PERFUMARIA", mix: 10 }]
        : [];
    };
    const dados = await carregarSugestaoMetas("loja", { ano: 2027, mes: 1 });
    expect(mensais()).toEqual([]);
    expect(mixDoMes(dados, "2026-01")).toBe(50);
  });

  it("sem relatório de positivação: usa o mix das linhas de venda", async () => {
    responder = (rel, p) =>
      rel === "vendas_secao_periodo" && p.inicio.startsWith("2026") ? [venda("2026-01-10", { mix: 77 })] : [];
    const dados = await carregarSugestaoMetas("loja", { ano: 2027, mes: 1 });
    expect(mixDoMes(dados, "2026-01")).toBe(77);
  });
});
