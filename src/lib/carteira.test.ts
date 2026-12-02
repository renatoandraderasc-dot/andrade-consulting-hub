import { describe, expect, it } from "vitest";
import {
  corMeta, corVariacao, faturamentoDeKpis, comprasDeRelatorio, limitesMes, moeda, montarLinha,
  ordenar, pct, situacaoGeral, somarMeses, ultimoMesFechado, variacao,
} from "./carteira";

describe("carteira", () => {
  it("usa o último mês fechado no fuso de Brasília", () => {
    // 01/12 às 02:00 UTC ainda é 30/11 em Brasília → último fechado é outubro
    expect(ultimoMesFechado(new Date("2026-12-01T02:00:00Z"))).toBe("2026-10");
    expect(ultimoMesFechado(new Date("2026-12-02T14:00:00Z"))).toBe("2026-11");
    expect(ultimoMesFechado(new Date("2027-01-15T12:00:00Z"))).toBe("2026-12");
  });

  it("calcula meses de comparação e limites", () => {
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(somarMeses("2026-11", -12)).toBe("2025-11");
    expect(limitesMes("2024-02").fim).toBe("2024-02-29");
  });

  it("semáforo da meta: verde 100%+, âmbar 80% a 99%, vermelho abaixo", () => {
    expect(corMeta(100)).toBe("verde");
    expect(corMeta(99.9)).toBe("ambar");
    expect(corMeta(80)).toBe("ambar");
    expect(corMeta(79.9)).toBe("vermelho");
    expect(corMeta(null)).toBe("cinza");
  });

  it("semáforo da variação: verde positiva, âmbar queda até 5%, vermelho abaixo", () => {
    expect(corVariacao(3)).toBe("verde");
    expect(corVariacao(-5)).toBe("ambar");
    expect(corVariacao(-5.1)).toBe("vermelho");
    expect(corVariacao(null)).toBe("cinza");
  });

  it("sem dado de comparação vira sem histórico, nunca zero", () => {
    expect(variacao(100, null)).toBeNull();
    expect(variacao(100, 0)).toBeNull();
    const l = montarLinha({ id: "1", name: "A" }, { faturamento: 100, compras: null }, undefined, undefined, null);
    expect(l.varMes).toBeNull();
    expect(l.varAno).toBeNull();
    expect(l.pctMeta).toBeNull();
    expect(l.situacao).toBe("sem_historico");
  });

  it("situação geral é o pior semáforo disponível", () => {
    expect(situacaoGeral(["verde", "cinza", "verde"])).toBe("saudavel");
    expect(situacaoGeral(["verde", "ambar", "cinza"])).toBe("atencao");
    expect(situacaoGeral(["verde", "ambar", "vermelho"])).toBe("critica");
    const l = montarLinha({ id: "1", name: "A" }, { faturamento: 950, compras: 500 }, { faturamento: 1000, compras: 400 }, { faturamento: 900, compras: null }, 1000);
    expect(l.varMes).toBeCloseTo(-5);
    expect(l.varCompras).toBeCloseTo(25);
    expect(l.pctMeta).toBeCloseTo(95);
    expect(l.situacao).toBe("atencao");
  });

  it("lê os nomes de coluna de cada sistema", () => {
    expect(faturamentoDeKpis([{ faturamento: 1140501.38 }])).toBeCloseTo(1140501.38);
    expect(faturamentoDeKpis([{ vendas: "604314.82", compras: "284152.37" }])).toBeCloseTo(604314.82);
    expect(faturamentoDeKpis([{ faturamento: 0 }])).toBeNull();
    expect(faturamentoDeKpis([{ FATURAMENTO: 500, VOLUME: 3 }])).toBe(500);
    expect(comprasDeRelatorio([{ compras: 10 }, { compras: "5.5" }])).toBeCloseTo(15.5);
    expect(comprasDeRelatorio([{ total_venda: 10 }])).toBeNull();
  });

  it("ordena deixando lojas sem valor no fim e formata em pt-BR", () => {
    const base = { varMes: null, varAno: null, compras: null, varCompras: null, meta: null, pctMeta: null, situacao: "sem_historico" as const };
    const ls = [
      { ...base, id: "a", nome: "A", faturamento: null },
      { ...base, id: "b", nome: "B", faturamento: 10 },
      { ...base, id: "c", nome: "C", faturamento: 30 },
    ];
    expect(ordenar(ls, "faturamento", "desc").map((l) => l.id)).toEqual(["c", "b", "a"]);
    expect(ordenar(ls, "faturamento", "asc").map((l) => l.id)).toEqual(["b", "c", "a"]);
    expect(moeda(1250000).replace(/\s/g, " ")).toBe("R$ 1.250.000");
    expect(pct(5)).toBe("5,0%");
  });
});
