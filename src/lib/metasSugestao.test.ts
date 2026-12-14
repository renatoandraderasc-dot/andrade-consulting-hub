import { describe, expect, it } from "vitest";
import {
  calcularPesosDiarios, calendarioDoMes, distribuirMeta, calcularCrescimentos, dataDoMix, mesesParaMix,
  type DiaVenda,
} from "./metasSugestao";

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
describe("Sugestão de Metas — mix consolidado", () => {
  it("linha com data mantém o próprio dia", () => {
    expect(dataDoMix("2026-01-05T03:00:00.000Z", { inicio: "2026-01-01", fim: "2026-12-13" })).toBe("2026-01-05");
  });
  it("linha sem data vale para o mês quando o período é um único mês", () => {
    expect(dataDoMix("", { inicio: "2026-01-01", fim: "2026-01-31" })).toBe("2026-01-01");
    expect(dataDoMix(undefined, { inicio: "2026-01-01", fim: "2026-01-31" })).toBe("2026-01-01");
  });
  it("consolidado de vários meses não vira mix de nenhum mês", () => {
    expect(dataDoMix("", { inicio: "2025-01-01", fim: "2025-12-31" })).toBeNull();
  });
  it("consulta o mês espelho e os 3 últimos meses fechados", () => {
    expect(mesesParaMix({ ano: 2027, mes: 1 }, "2026-12")).toEqual([
      { inicio: "2026-01-01", fim: "2026-01-31" },
      { inicio: "2026-09-01", fim: "2026-09-30" },
      { inicio: "2026-10-01", fim: "2026-10-31" },
      { inicio: "2026-11-01", fim: "2026-11-30" },
    ]);
  });
});

describe("Sugestão de Metas — volume e mix sem mês espelho", () => {
  const mesInteiro = (chave: string, vendas: number, volume: number, mix: number): DiaVenda[] => [
    { date: `${chave}-01`, vendas, lucro: vendas * 0.2, volume, mix },
  ];
  const alvo = { ano: 2027, mes: 1 };

  it("usa o volume e o mix do mês espelho quando existem", () => {
    const dias = [...mesInteiro("2026-01", 1000, 400, 50), ...mesInteiro("2026-11", 2000, 900, 80)];
    const c = calcularCrescimentos(dias, alvo, 0, 0, "2026-12");
    expect(c.volumeEspelho).toBe(400);
    expect(c.mixEspelho).toBe(50);
    expect(c.volumeOrigem).toBe("espelho");
    expect(c.mixOrigem).toBe("espelho");
  });
  it("sem espelho, volume segue a quantidade por real vendido e mix a média dos meses fechados", () => {
    const dias = [
      ...mesInteiro("2026-09", 1000, 500, 60),
      ...mesInteiro("2026-10", 2000, 1000, 80),
      ...mesInteiro("2026-11", 3000, 1500, 100),
      ...mesInteiro("2026-12", 900, 9999, 999), // mês em andamento não entra
    ];
    const c = calcularCrescimentos(dias, alvo, 0, 0, "2026-12");
    expect(c.temEspelho).toBe(false);
    expect(c.volumeEspelho).toBeCloseTo(c.base * 0.5);
    expect(c.mixEspelho).toBeCloseTo(80);
    expect(c.volumeOrigem).toBe("recente");
    expect(c.mixOrigem).toBe("recente");
  });
  it("espelho com venda mas sem mix lido usa a média recente só para o mix", () => {
    const dias = [...mesInteiro("2026-01", 1000, 400, 0), ...mesInteiro("2026-11", 2000, 900, 70)];
    const c = calcularCrescimentos(dias, alvo, 0, 0, "2026-12");
    expect(c.volumeOrigem).toBe("espelho");
    expect(c.mixEspelho).toBe(70);
    expect(c.mixOrigem).toBe("recente");
  });
  it("sem nenhuma leitura não inventa volume nem mix", () => {
    const c = calcularCrescimentos([], alvo, 0, 0, "2026-12");
    expect(c.volumeEspelho).toBe(0);
    expect(c.mixEspelho).toBe(0);
    expect(c.volumeOrigem).toBe("sem_dados");
    expect(c.mixOrigem).toBe("sem_dados");
  });
});
