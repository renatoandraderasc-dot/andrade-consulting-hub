import { describe, expect, it } from "vitest";
import { calcularResultado, periodosComparacao, resumoEmTexto } from "@/lib/overpricingResultado";

const campanha = { inicio: "2026-12-18", fim: "2026-12-20" };
const itens = [
  { codigo: "10", descricao: "A", preco_original: 10, preco_programado: 11 },
  { codigo: "20", descricao: "B", preco_original: 5, preco_programado: 6 },
];
const v = (codigo: string, data: string, quantidade: number, valor: number, custo = 0, valorCustoAtual = 0) => ({ codigo, data, quantidade, valor, custo, valorCustoAtual });

describe("resultado da campanha do Overpricing", () => {
  it("compara com o mesmo fim de semana do mes nos 3 meses anteriores", () => {
    const p = periodosComparacao(campanha);
    expect(p.map((x) => [x.inicio, x.fim])).toEqual([["2026-12-18", "2026-12-20"], ["2026-11-20", "2026-11-22"], ["2026-10-16", "2026-10-18"], ["2026-09-18", "2026-09-20"]]);
    expect(p[0].rotulo).toBe("3º fim de semana de dez (18/12 a 20/12)");
    expect(p[1].rotulo).toBe("3º fim de semana de nov (20/11 a 22/11)");
    expect(p[0].campanha).toBe(true);
  });

  it("5o fim de semana cai no ultimo do mes que nao tem cinco; virada de ano", () => {
    const p = periodosComparacao({ inicio: "2027-01-29", fim: "2027-01-31" }); // 5o sabado de jan/2027 = 30
    expect(p[1]).toMatchObject({ inicio: "2026-12-25", fim: "2026-12-27" });     // dez tem 4 sabados: usa o 4o
    expect(p[2]).toMatchObject({ inicio: "2026-11-27", fim: "2026-11-29" });
  });

  it("periodo sem sabado usa o dia de inicio como referencia", () => {
    const p = periodosComparacao({ inicio: "2026-12-22", fim: "2026-12-24" }, 1); // 4a terca de dez
    expect(p[1]).toMatchObject({ inicio: "2026-11-24", fim: "2026-11-26" });
    expect(p[0].rotulo).toContain("período");
  });

  it("volume, faturamento, margem, mix, cupons e ganho de preco", () => {
    const periodos = periodosComparacao(campanha, 2);
    const r = calcularResultado(itens, [
      v("10", "2026-12-19T03:00:00.000Z", 8, 88, 48), v("20", "2026-12-20", 4, 24, 12, 24),
      v("10", "2026-11-21", 10, 100, 60), v("10", "2026-10-17", 12, 120, 72), v("20", "2026-10-18", 2, 10, 6),
      v("99", "2026-12-19", 100, 1000, 500), v("10", "2026-12-17", 50, 500, 300),
    ], periodos, [30, 40, 20]);
    const [c, nov, out] = r.periodos;
    expect(c).toMatchObject({ quantidade: 12, faturamento: 112, lucro: 52, margemPct: 46.43, mix: 2, cupons: 30 });
    expect(c.custoAtualPct).toBe(21.43);
    expect(nov).toMatchObject({ quantidade: 10, faturamento: 100, mix: 1, margemPct: 40 });
    expect(out).toMatchObject({ quantidade: 14, faturamento: 130, mix: 2 });
    expect(r.media).toMatchObject({ quantidade: 12, faturamento: 115, lucro: 46, margemPct: 40, mix: 2, cupons: 30, periodos: 2 });
    expect(r.ganhoPreco).toBe(12);
    const a = r.produtos.find((p) => p.codigo === "10")!;
    expect(a.quantidades).toEqual([8, 10, 12]);
    expect(a.qtdMedia).toBe(11);
    expect(a.ganhoPreco).toBe(8);
    expect(a.variacaoQtdPct).toBe(-27.27);
    const texto = resumoEmTexto(r).join(" ");
    expect(texto).toMatch(/Ganho de preço: R\$\s12,00/);
    expect(texto).toContain("Cupons com esses produtos: 30, contra 30");
    expect(texto).toContain("custo atual do cadastro");
  });

  it("mes sem venda fica fora da media", () => {
    const r = calcularResultado(itens, [v("10", "2026-12-19", 8, 88), v("10", "2026-11-21", 10, 100)], periodosComparacao(campanha));
    expect(r.media.periodos).toBe(1);
    expect(r.media.quantidade).toBe(10);
    expect(r.periodos[0].cupons).toBeNull();
  });
});
