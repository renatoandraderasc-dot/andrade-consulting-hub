import { beforeEach, describe, expect, it, vi } from "vitest";

const salvosNoHub = new Map<string, unknown[]>();
const naLoja = new Map<string, unknown[] | "erro">();
const chamadas: string[] = [];
let entradas: unknown[] = [];
vi.mock("@/lib/hubDiario", () => ({
  ontemIso: () => "2026-12-21",
  lerDiasSalvos: async (_s: string, _r: string, dias: string[]) => new Map(dias.filter((d) => salvosNoHub.has(d)).map((d) => [d, salvosNoHub.get(d)!])),
}));
let codigoLoja: string | null = "3";
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { codigo_loja: codigoLoja }, error: null }) }) }) }) },
}));
// Consulta única da loja: null = a ponte ainda não tem a consulta.
let unica: unknown[] | null = null;
vi.mock("@/lib/vrReport", async (original) => ({
  ...(await original<typeof import("@/lib/vrReport")>()),
  chamarRelatorio: async (_s: string, relatorio: string, p: { inicio: string; fim: string }) => {
    const base = { erro: null as string | null, offline: false, indisponivel: false, aviso: null };
    if (relatorio === "estoque_dinamico") { chamadas.push(`dinamico:${p.inicio}:${p.fim}`); return { ...base, dados: entradas }; }
    if (relatorio === "vendas_desde_entrada") {
      if (unica === null) return { ...base, indisponivel: true, dados: [] };
      chamadas.push(`unica:${(p as { loja?: unknown }).loja}:${p.inicio}:${p.fim}`);
      return { ...base, dados: unica };
    }
    chamadas.push(p.inicio);
    const d = naLoja.get(p.inicio);
    return d === "erro" || d === undefined ? { ...base, erro: "sem resposta", dados: [] } : { ...base, dados: d };
  },
}));

import { carregarEstoqueDinamicoInventario, periodoValido } from "@/lib/estoqueDinamicoInventario";

const venda = (codigo: number, quantidade: number) => ({ codigo, quantidade });

beforeEach(() => { salvosNoHub.clear(); naLoja.clear(); chamadas.length = 0; unica = null; codigoLoja = "3"; });

describe("estoque dinâmico do inventário — consulta única", () => {
  const dozeEntradas = () => Array.from({ length: 12 }, (_, i) => ({ codigo: 100 + i, ultima_compra: "2026-12-10T03:00:00.000Z", qtd_compra: 50 }));

  it("usa as vendas somadas pela loja e não pede nenhum dia", async () => {
    entradas = [
      { codigo: 10, ultima_compra: "2026-12-18T03:00:00.000Z", qtd_compra: "100.000" },
      { codigo: "0020", ultima_compra: "2026-12-20", qtd_compra: "8" },
      { codigo: 30, ultima_compra: null, qtd_compra: "5" },
    ];
    // O WebSac manda tudo como texto; o VR manda número. Vale a PRIMEIRA entrada do período:
    // o produto 10 entrou em 02/11 e em 18/12; as vendas contam desde 02/11.
    unica = [
      { codigo: 10, data_entrada: "2026-12-18", qtd_venda: 4 },
      { codigo: 10, data_entrada: "2026-11-02", qtd_venda: "15.000" },
      { codigo: 20, data_entrada: "2026-12-20", qtd_venda: 3.5 },
    ];
    const r = await carregarEstoqueDinamicoInventario("s1");
    expect(chamadas).toEqual(["dinamico:2026-09-23:2026-12-21", "unica:3:2026-09-23:2026-12-21"]);
    // 100 comprados − 15 vendidos desde a primeira entrada; 8 − 3,5
    expect([...r.estoque.entries()].sort()).toEqual([["10", 85], ["20", 4.5]]);
    expect(r).toMatchObject({ comEntrada: 2, diasSemLeitura: [], consultaUnica: true, semVendaLida: 0 });
  });

  it("loja sem código cadastrado consulta todas (0); produto sem a data devolvida fica sem cálculo", async () => {
    codigoLoja = null;
    entradas = dozeEntradas();
    unica = entradas.slice(0, 11).map((e, i) => ({ codigo: (e as { codigo: number }).codigo, data_entrada: "2026-12-10", qtd_venda: i }));
    const r = await carregarEstoqueDinamicoInventario("s1", { dias: 30 });
    expect(chamadas[1]).toBe("unica:0:2026-11-22:2026-12-21");
    expect(r.estoque.size).toBe(11);
    expect(r.estoque.get("110")).toBe(40);
    expect(r).toMatchObject({ consultaUnica: true, semVendaLida: 1 });
  });

  it("consulta única que não cobre as entradas da loja: descarta e vai dia a dia", async () => {
    entradas = dozeEntradas();
    unica = entradas.slice(0, 5).map((e) => ({ codigo: (e as { codigo: number }).codigo, data_entrada: "2026-12-10", qtd_venda: 1 }));
    for (let d = 10; d <= 21; d++) naLoja.set(`2026-12-${d}`, [venda(100, 2)]);
    const r = await carregarEstoqueDinamicoInventario("s1");
    expect(r.consultaUnica).toBeUndefined();
    // a loja não informou a primeira entrada: a tela avisa que a conta saiu desde a última
    expect(r.desdeUltimaEntrada).toBe(true);
    expect(chamadas.filter((c) => /^2026-12-\d\d$/.test(c))).toHaveLength(12);
    expect(r.estoque.get("100")).toBe(26);
  });
});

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

  it("o período de compras é configurável e limita os dias de venda consultados", async () => {
    expect(periodoValido(180)).toBe(180);
    expect(periodoValido("365")).toBe(365);
    expect(periodoValido(45)).toBe(90);
    expect(periodoValido(undefined)).toBe(90);
    entradas = [{ codigo: 10, ultima_compra: "2026-06-01", qtd_compra: 50 }];
    const r30 = await carregarEstoqueDinamicoInventario("s1", { dias: 30 });
    expect(r30).toMatchObject({ inicio: "2026-11-22", fim: "2026-12-21" });
    expect(chamadas[0]).toBe("dinamico:2026-11-22:2026-12-21");
    expect(chamadas).toHaveLength(31); // a consulta de entradas + 30 dias de venda, nunca antes do período
    chamadas.length = 0;
    const r365 = await carregarEstoqueDinamicoInventario("s1", { dias: 365 });
    expect(r365.inicio).toBe("2025-12-22");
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

  it("dia a dia: quando a loja informa a primeira entrada do período, as vendas contam desde ela", async () => {
    entradas = [{ codigo: 10, primeira_compra: "2026-12-19", ultima_compra: "2026-12-21", qtd_compra: 100 }];
    naLoja.set("2026-12-19", [venda(10, 30)]);
    naLoja.set("2026-12-20", [venda(10, 20)]);
    naLoja.set("2026-12-21", [venda(10, 5)]);
    const r = await carregarEstoqueDinamicoInventario("s1");
    expect(r.estoque.get("10")).toBe(45);
    expect(r.desdeUltimaEntrada).toBeUndefined();
  });
});
