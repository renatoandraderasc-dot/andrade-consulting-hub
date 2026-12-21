import { describe, expect, it } from "vitest";
import { calcularResultado, periodosBase } from "@/lib/overpricingResultado";

const campanha = { inicio: "2026-12-18", fim: "2026-12-20" };
const itens = [
  { codigo: "10", descricao: "A", preco_original: 10, preco_programado: 11 },
  { codigo: "20", descricao: "B", preco_original: 5, preco_programado: 6 },
];
const v = (codigo: string, data: string, quantidade: number, valor: number, custo = 0) => ({ codigo, data, quantidade, valor, custo });

describe("resultado da campanha do Overpricing", () => {
  it("compara com os mesmos dias da semana das semanas anteriores", () => {
    expect(periodosBase(campanha, 2)).toEqual([{ inicio: "2026-12-11", fim: "2026-12-13" }, { inicio: "2026-12-04", fim: "2026-12-06" }]);
  });

  it("ganho de preco e o que entrou acima do preco original; volume e medido contra a media", () => {
    const base = periodosBase(campanha, 2);
    const r = calcularResultado(itens, [
      v("10", "2026-12-19T03:00:00.000Z", 8, 88, 48),   // campanha: 8 un a 11
      v("10", "2026-12-12", 10, 100, 60), v("10", "2026-12-05", 12, 120, 72), // media base: 11 un, 110
      v("20", "2026-12-20", 4, 24, 12),
      v("99", "2026-12-19", 100, 1000, 500),            // fora da campanha
      v("10", "2026-12-17", 50, 500, 300),              // dia fora dos periodos
    ], campanha, base);
    const a = r.linhas.find((l) => l.codigo === "10")!;
    expect(a.qtdCampanha).toBe(8);
    expect(a.qtdBase).toBe(11);
    expect(a.ganhoPreco).toBe(8);          // 88 - 8 x 10
    expect(a.efeitoVolume).toBe(-30);      // (8 - 11) x 10
    expect(a.variacaoQtdPct).toBe(-27.27);
    expect(a.lucroCampanha).toBe(40);
    expect(a.lucroBase).toBe(44);
    const b = r.linhas.find((l) => l.codigo === "20")!;
    expect(b.ganhoPreco).toBe(4);
    expect(b.variacaoQtdPct).toBeNull();   // sem venda na base
    expect(r.total.valorCampanha).toBe(112);
    expect(r.total.valorBase).toBe(110);
    expect(r.total.ganhoPreco).toBe(12);
    expect(r.total.comVenda).toBe(2);
    expect(r.periodosComVenda).toBe(2);
  });

  it("periodo de comparacao sem nenhuma venda nao entra na media", () => {
    const r = calcularResultado(itens, [v("10", "2026-12-19", 8, 88), v("10", "2026-12-12", 10, 100)], campanha, periodosBase(campanha, 4));
    expect(r.periodosComVenda).toBe(1);
    expect(r.linhas.find((l) => l.codigo === "10")!.qtdBase).toBe(10);
  });
});
