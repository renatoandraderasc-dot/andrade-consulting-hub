import { describe, expect, it } from "vitest";
import { movimentouNoPeriodo, sugerirPreco, precosEmVigor, precoAssumido, amanhaDe } from "./repricingPrecos";

describe("movimentação do cadastro", () => {
  const hoje = "2026-12-02";
  it("3 meses aceita venda ou compra a partir de 02/09", () => {
    expect(movimentouNoPeriodo("2026-09-02T03:00:00.000Z", null, 3, hoje)).toBe(true);
    expect(movimentouNoPeriodo(null, "2026-11-25", 3, hoje)).toBe(true);
    expect(movimentouNoPeriodo("2026-09-01", "2026-01-10", 3, hoje)).toBe(false);
  });
  it("6 meses inclui o que 3 meses deixa de fora", () => {
    expect(movimentouNoPeriodo("2026-07-15", null, 3, hoje)).toBe(false);
    expect(movimentouNoPeriodo("2026-07-15", null, 6, hoje)).toBe(true);
    expect(movimentouNoPeriodo("2026-05-30", null, 6, hoje)).toBe(false);
  });
  it("produto sem data de movimento fica fora", () => {
    expect(movimentouNoPeriodo(null, undefined, 6, hoje)).toBe(false);
  });
});

describe("preço sugerido", () => {
  it("fica logo abaixo da pesquisa, terminado em 9", () => {
    expect(sugerirPreco({ custo: 3, precoRef: 5 })?.preco).toBe(4.99);
    expect(sugerirPreco({ custo: 3, precoRef: 5.48 })?.preco).toBe(5.39);
  });
  it("não sugere preço abaixo da margem padrão", () => {
    // custo 8 com margem 20% => piso 10,00
    expect(sugerirPreco({ custo: 8, precoRef: 9.5, margemMinPct: 20 })?.preco).toBe(10.09);
  });
  it("sem margem cadastrada, não sugere abaixo do custo", () => {
    expect(sugerirPreco({ custo: 6, precoRef: 5 })!.preco).toBeGreaterThan(6);
  });
  it("sem pesquisa usa a margem padrão, e sem as duas não sugere", () => {
    expect(sugerirPreco({ custo: 8, precoRef: null, margemMinPct: 20 })?.preco).toBe(10.09);
    expect(sugerirPreco({ custo: 8, precoRef: null })).toBeNull();
  });
});

describe("preço assumido para o próximo dia", () => {
  const reg = { id_produto: 10, preco_anterior: 5.99, preco_aplicado: 5.49, vigencia: "2026-12-03", applied_at: "2026-12-02T13:00:00Z" };
  it("vale a partir do dia seguinte ao da alteração", () => {
    expect(amanhaDe("2026-12-02")).toBe("2026-12-03");
    expect(amanhaDe("2026-12-31")).toBe("2027-01-01");
    expect(precosEmVigor([reg], "2026-12-02").has(10)).toBe(false);
    expect(precosEmVigor([reg], "2026-12-03").get(10)?.preco_aplicado).toBe(5.49);
  });
  it("usa a alteração mais recente e respeita o preço que a loja já mudou", () => {
    const novo = { ...reg, preco_anterior: 5.49, preco_aplicado: 5.29, applied_at: "2026-12-02T15:00:00Z" };
    expect(precosEmVigor([reg, novo], "2026-12-04").get(10)?.preco_aplicado).toBe(5.29);
    expect(precoAssumido(5.99, reg)).toBe(5.49);
    expect(precoAssumido(6.2, reg)).toBe(6.2);
  });
});
