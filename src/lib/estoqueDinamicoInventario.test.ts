import { beforeEach, describe, expect, it, vi } from "vitest";

const salvosNoHub = new Map<string, unknown[]>();
const naLoja = new Map<string, unknown[] | "erro">();
const chamadas: string[] = [];
let entradas: unknown[] = [];
vi.mock("@/lib/hubDiario", () => ({
  ontemIso: () => "2026-12-21",
  lerDiasSalvos: async (_s: string, _r: string, dias: string[]) => new Map(dias.filter((d) => salvosNoHub.has(d)).map((d) => [d, salvosNoHub.get(d)!])),
}));
vi.mock("@/lib/vrReport", async (original) => ({
  ...(await original<typeof import("@/lib/vrReport")>()),
  chamarRelatorio: async (_s: string, relatorio: string, p: { inicio: string; fim: string }) => {
    const base = { erro: null as string | null, offline: false, indisponivel: false, aviso: null };
    if (relatorio === "estoque_dinamico") { chamadas.push(`dinamico:${p.inicio}:${p.fim}`); return { ...base, dados: entradas }; }
    chamadas.push(p.inicio);
    const d = naLoja.get(p.inicio);
    return d === "erro" || d === undefined ? { ...base, erro: "sem resposta", dados: [] } : { ...base, dados: d };
  },
}));

import { carregarEstoqueDinamicoInventario } from "@/lib/estoqueDinamicoInventario";

const venda = (codigo: number, quantidade: number) => ({ codigo, quantidade });

beforeEach(() => { salvosNoHub.clear(); naLoja.clear(); chamadas.length = 0; });

describe("estoque dinâmico do inventário", () => {
  it("busca na loja os dias que faltam, um por vez, e calcula compra menos vendas desde a entrada", async () => {
    // A data de entrada chega como o VR manda: meia-noite de Brasília em UTC.
    entradas = [
      { codigo: 10, ultima_compra: "2026-12-18T03:00:00.000Z", qtd_compra: "100.000" },
      { codigo: "0020", ultima_compra: "2026-12-20T03:00:00.000Z", qtd_compra: "8" },
      { codigo: 30, ultima_compra: null, qtd_compra: "5" },
    ];
    salvosNoHub.set("2026-12-18", []); // leitura vazia salva: confere de novo
    salvosNoHub.set("2026-12-19", [venda(10, 7)]);
    naLoja.set("2026-12-18", [venda(10, 3), venda(99, 50)]);
    naLoja.set("2026-12-20", [venda(10, 5), venda(20, 1)]);
    naLoja.set("2026-12-21", [venda(20, 2.5)]);
    const progresso: string[] = [];
    const r = await carregarEstoqueDinamicoInventario("s1", { aoProgredir: (f, t) => progresso.push(`${f}/${t}`) });
    expect(chamadas).toEqual(["dinamico:2026-09-23:2026-12-21", "2026-12-18", "2026-12-20", "2026-12-21"]);
    expect(progresso).toEqual(["0/3", "1/3", "2/3", "3/3"]);
    expect([...r.estoque.entries()].sort()).toEqual([["10", 85], ["20", 4.5]]);
    expect(r).toMatchObject({ comEntrada: 2, diasSemLeitura: [] });
  });

  it("dia que a loja não devolve deixa sem cálculo só os produtos com entrada até esse dia", async () => {
    entradas = [
      { codigo: 10, ultima_compra: "2026-12-19", qtd_compra: 100 },
      { codigo: 20, ultima_compra: "2026-12-21", qtd_compra: 8 },
    ];
    naLoja.set("2026-12-19", [venda(10, 1)]);
    naLoja.set("2026-12-20", "erro");
    naLoja.set("2026-12-21", [venda(20, 3)]);
    const r = await carregarEstoqueDinamicoInventario("s1");
    expect([...r.estoque.entries()]).toEqual([["20", 5]]);
    expect(r.diasSemLeitura).toEqual(["2026-12-20"]);
  });

  it("dia sem venda confirmado pela loja vale como zero; sem entradas não consulta vendas", async () => {
    entradas = [{ codigo: 10, ultima_compra: "2026-12-20", qtd_compra: 12 }];
    naLoja.set("2026-12-20", []);
    naLoja.set("2026-12-21", [venda(10, 2)]);
    expect((await carregarEstoqueDinamicoInventario("s1")).estoque.get("10")).toBe(10);
    entradas = []; chamadas.length = 0;
    const r = await carregarEstoqueDinamicoInventario("s1");
    expect(r.estoque.size).toBe(0);
    expect(chamadas).toHaveLength(1);
  });
});
