import { describe, expect, it } from "vitest";
import { calcularPesosDiarios, calendarioDoMes, distribuirMeta, type DiaVenda } from "./metasSugestao";

const espelho: DiaVenda[] = calendarioDoMes(2025, 12).map(({ date, dia }) => ({
  date, vendas: dia === 24 ? 400 : dia === 31 ? 500 : 100,
  lucro: 20, volume: 10,
}));
const pesos = () => calcularPesosDiarios({ ano: 2026, mes: 12 }, espelho, []);
const peso = (dia: number) => pesos().find((p) => p.dia === dia)?.peso;

describe("Metas sazonais — Natal e Ano Novo", () => {
  it("24/12/2026 segue 24/12/2025, não a quinta-feira; o pico não vai para 23", () => {
    expect(peso(24)).toBeCloseTo(400 / 3800);
    expect(peso(23)).toBeCloseTo(100 / 3800);
    expect(pesos().find((p) => p.dia === 24)?.origem).toBe("sazonal");
  });
  it("31/12/2026 segue 31/12/2025; o pico não vai para 30", () => {
    expect(peso(31)).toBeCloseTo(500 / 3800);
    expect(peso(30)).toBeCloseTo(100 / 3800);
  });
  it("distribui R$ 38.000 sem alterar o total mensal", () => {
    const metas = distribuirMeta(pesos(), 38000, {});
    expect(metas.find((d) => d.dia === 24)?.meta).toBe(4000);
    expect(metas.find((d) => d.dia === 31)?.meta).toBe(5000);
    expect(metas.reduce((s, d) => s + d.meta, 0)).toBe(38000);
  });
  it("mantém travas e dias fechados informados pelo usuário", () => {
    const metas = distribuirMeta(pesos(), 38000, {
      "2026-12-23": { travado: true, valor: 1234.56 },
      "2026-12-25": { fechado: true },
    });
    expect(metas.find((d) => d.dia === 23)?.meta).toBe(1234.56);
    expect(metas.find((d) => d.dia === 25)?.meta).toBe(0);
    expect(metas.reduce((s, d) => s + d.meta, 0)).toBeCloseTo(38000, 2);
  });
  it("arredondamento não cria meta nas vésperas com venda zero confirmada", () => {
    const zero = espelho.map((d) => d.date.endsWith("12-24") || d.date.endsWith("12-31") ? { ...d, vendas: 0 } : d);
    const metas = distribuirMeta(calcularPesosDiarios({ ano: 2026, mes: 12 }, zero, []), 38000, {});
    expect(metas.find((d) => d.dia === 24)?.meta).toBe(0);
    expect(metas.find((d) => d.dia === 31)?.meta).toBe(0);
    expect(metas.reduce((s, d) => s + d.meta, 0)).toBeCloseTo(38000, 2);
  });
  it("sem leitura de 24/12 não usa o pico da quinta-feira", () => {
    const incompleto = espelho.filter((d) => d.date !== "2025-12-24").map((d) => (
      d.date === "2025-12-25" ? { ...d, vendas: 900 } : d
    ));
    const result = calcularPesosDiarios({ ano: 2026, mes: 12 }, incompleto, []);
    expect(result.find((d) => d.dia === 24)?.origem).toBe("fallback_8s");
    const sazonal = result.find((d) => d.dia === 24)?.peso ?? 0;
    const comum = result.find((d) => d.dia === 23)?.peso ?? 0;
    expect(sazonal / comum).toBeCloseTo((3700 / 29) / 100);
  });
});