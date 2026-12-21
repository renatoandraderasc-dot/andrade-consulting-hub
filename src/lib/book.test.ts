import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  INDICADORES, acumuladoPorDepartamento, categoriasQueMaisVariaram, comparar, fraseResultado, indicadoresDoMes,
  mesesDoBook, picPorDepartamento, produtosQueDeixaramDeVender, type FontesMes,
} from "./book";

const def = (id: string) => INDICADORES.find((i) => i.id === id)!;
const secoes = (acougue: number, mercearia: number) => [
  { secao: "AÇOUGUE", categoria: "BOVINOS", vendas: acougue * 0.6, lucro: acougue * 0.18, volume: 10 },
  { secao: "AÇOUGUE", categoria: "AVES", vendas: acougue * 0.4, lucro: acougue * 0.12, volume: 5 },
  { secao: "MERCEARIA", categoria: "BASICA", vendas: mercearia, lucro: mercearia * 0.2, volume: 100 },
];

describe("book", () => {
  it("monta os indicadores da loja e deixa sem dado o que não foi sincronizado", () => {
    const f: FontesMes = {
      kpis: [{ FATURAMENTO: 1000, CMV: 700, cupons: 50, mix: 400, volume: 900 }],
      historico: [{ departamento: "ACOUGUE", venda: 300, cmv: 200, compra: 450 }, { departamento: "LOJA", venda: 1000, cmv: 700, compra: 999 }],
    };
    const i = indicadoresDoMes(f);
    expect(i).toMatchObject({ faturamento: 1000, cupons: 50, ticket: 20, mix: 400, volume: 900, compras: 450, rupturaPct: null });
    expect(i.margemPct).toBeCloseTo(30);
    expect(i.comprasVendasPct).toBeCloseTo(45);
    expect(indicadoresDoMes(undefined).faturamento).toBeNull();
  });

  it("restringe ao departamento e usa a ruptura sincronizada", () => {
    const f: FontesMes = {
      secoes: secoes(500, 1500),
      historico: [{ departamento: "ACOUGUE", venda: 500, cmv: 350, compra: 250 }],
      book: [{ departamento: "AÇOUGUE", cupons: 25, mix_itens: 80, volume: null, ruptura_pct: 4.5, compras: null }],
    };
    const i = indicadoresDoMes(f, "ACOUGUE");
    expect(i).toMatchObject({ faturamento: 500, cupons: 25, ticket: 20, mix: 80, volume: 15, compras: 250, rupturaPct: 4.5 });
    expect(i.margemPct).toBeCloseTo(30);
    expect(i.comprasVendasPct).toBeCloseTo(50);
  });

  it("compara em % ou em pontos percentuais, e subir ruptura é ruim", () => {
    expect(comparar(def("faturamento"), 105, 100)).toMatchObject({ texto: "+5,0%", cor: "verde" });
    expect(comparar(def("faturamento"), 96, 100).cor).toBe("ambar");
    expect(comparar(def("faturamento"), 90, 100).cor).toBe("vermelho");
    expect(comparar(def("margem"), 28.5, 30)).toMatchObject({ texto: "-1,50 p.p.", cor: "ambar" });
    expect(comparar(def("ruptura"), 6, 4)).toMatchObject({ texto: "+2,0 p.p.", cor: "vermelho" });
    expect(comparar(def("ruptura"), 3, 4).cor).toBe("verde");
    expect(comparar(def("faturamento"), 100, null)).toMatchObject({ texto: "sem histórico", cor: "cinza" });
  });

  it("escreve o resultado em uma frase", () => {
    expect(fraseResultado(def("faturamento"), "2026-11", 1050000, 1000000).replace(/\s/g, " "))
      .toBe("Faturamento subiu 5,0% contra outubro/2026, para R$ 1.050.000");
    expect(fraseResultado(def("ruptura"), "2026-11", null, null)).toBe("Ruptura: dado ainda não sincronizado");
  });

  it("lê o ano anterior inteiro e o ano atual até o mês", () => {
    const m = mesesDoBook("2026-03");
    expect(m).toHaveLength(15);
    expect(m[0]).toBe("2025-01");
    expect(m[14]).toBe("2026-03");
  });

  it("acumula por departamento e só compara anos nos meses que os dois têm", () => {
    const fontes: Record<string, FontesMes> = {
      "2026-01": { secoes: secoes(100, 300) },
      "2026-02": { secoes: secoes(120, 300) },
      "2025-02": { secoes: secoes(100, 400) },
    };
    const [mercearia, acougue] = acumuladoPorDepartamento(fontes, "2026-02");
    expect(mercearia).toMatchObject({ chave: "MERCEARIA", acumulado: 600 });
    expect(acougue.acumulado).toBeCloseTo(220);
    expect(acougue.varAno).toBeCloseTo(20); // só fevereiro existe nos dois anos
    expect(acougue.varMes).toBeCloseTo(20);
    expect(mercearia.varMesAno).toBeCloseTo(-25);
  });

  it("lista categorias que mais cresceram e caíram", () => {
    const r = categoriasQueMaisVariaram({ A: 10, B: 5, C: 1 }, { A: 4, B: 9, D: 3 });
    expect(r.cresceram.map((c) => c.categoria)).toEqual(["A", "C"]);
    expect(r.cairam.map((c) => c.categoria)).toEqual(["B", "D"]);
  });

  it("produtos que deixaram de vender: zerou ou caiu mais de 50%", () => {
    const p = (codigo: string, valor: number, estoque: number | null = null) =>
      ({ codigo, ean: null, descricao: codigo, departamento: null, valor, quantidade: null, estoque_fim_mes: estoque });
    const r = produtosQueDeixaramDeVender(
      [p("zerou", 100), p("caiu", 100), p("metade", 100), p("subiu", 100), p("sem-venda", 0)],
      [p("caiu", 40, 12), p("metade", 50), p("subiu", 130)],
    );
    expect(r.map((x) => x.codigo)).toEqual(["zerou", "caiu"]);
    expect(r[0]).toMatchObject({ vendaAnterior: 100, vendaAtual: 0, vendaPerdida: 100, estoque: null });
    expect(r[1]).toMatchObject({ vendaAtual: 40, vendaPerdida: 60, estoque: 12 });
  });

  it("PIC por departamento usa as faixas do PIC", () => {
    const r = picPorDepartamento(
      [
        { department: "LOJA", meta_vendas: 2000, realizado_vendas: 0 },
        { department: "AÇOUGUE", meta_vendas: 600, realizado_vendas: 0 },
        { department: "PADARIA", meta_vendas: 100, realizado_vendas: 0 },
      ],
      { secoes: secoes(500, 1500) }, {},
    );
    expect(r[0]).toMatchObject({ departamento: "LOJA", realizado: 2000, pct: 100, cor: "verde" });
    expect(r[1].departamento).toBe("AÇOUGUE");
    expect(r[1].pct).toBeCloseTo(83.33, 1);
    expect(r[1].cor).toBe("ambar");
    expect(r[2]).toMatchObject({ departamento: "PADARIA", realizado: null, pct: null, cor: "cinza" });
  });
});
