import { assertEquals } from "jsr:@std/assert@1";
import { linhas } from "./resumo.ts";
import { realizadoPic, statusPic } from "./pic.ts";

const metas = (dep: string, v: number) => ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"].map((date) => ({ date, department: dep, meta_vendas: v, meta_lucro: v / 4, meta_volume: 0, meta_mix: 0 }));
const vendas = linhas([
  { DIA: "2026-11-01T03:00:00.000Z", SECAO: "ACOUGUE", TOTAL_VENDIDO: 120, CUSTO_TOTAL: 90, VOLUME: 10 },
  { DIA: "2026-11-02T03:00:00.000Z", SECAO: "ACOUGUE", TOTAL_VENDIDO: 60, CUSTO_TOTAL: 50, VOLUME: 5 },
  { data: "2026-11-02", secao: "Padaria / Paes", vendas: 30, lucro: 12 },
  { data: "2026-11-02", secao: "BEBIDAS", vendas: 500, lucro: 100 },
]);

Deno.test("PIC: só os departamentos visíveis, com meta do mês e acumulado até o último dia vendido", () => {
  const s = statusPic({ visiveis: ["AÇOUGUE", "PADARIA"], kpis: ["faturamento"], metas: [...metas("AÇOUGUE", 100), ...metas("PADARIA", 50), ...metas("BEBIDAS", 10)], metaMix: {}, real: realizadoPic(vendas, [], {}), dia: "2026-11-03" });
  assertEquals(s.corte, "2026-11-02");
  assertEquals(s.deptos.map((d) => d.nome), ["AÇOUGUE", "PADARIA"]);
  assertEquals(s.deptos[0].kpis, [{ id: "faturamento", rotulo: "Faturamento", moeda: true, realizado: 180, metaMes: 400, metaAcumulada: 200 }]);
  assertEquals(s.deptos[1].kpis[0].realizado, 30);
  assertEquals(s.deptos[0].dia, null); // dia 03 ainda sem venda salva: não vira zero
});

Deno.test("PIC: meta do dia por departamento e lucro pelo custo", () => {
  const s = statusPic({ visiveis: ["AÇOUGUE"], kpis: null, metas: metas("AÇOUGUE", 100), metaMix: {}, real: realizadoPic(vendas, [], {}), dia: "2026-11-02" });
  assertEquals(s.deptos[0].dia, { realizado: 60, meta: 100 });
  assertEquals(s.deptos[0].kpis.find((k) => k.id === "arrecadacao")?.realizado, 40);
});

Deno.test("PIC: sem configuração entram loja, padrões e departamentos com meta; seção mapeada soma no departamento", () => {
  const real = realizadoPic(vendas, [], { BEBIDAS: "FRENTE DE CAIXA" });
  const s = statusPic({ visiveis: null, kpis: ["faturamento"], metas: [...metas("LOJA", 1000), ...metas("FRENTE DE CAIXA", 200)], metaMix: {}, real, dia: "2026-11-02", totalLoja: 800 });
  assertEquals(s.deptos.map((d) => [d.nome, d.kpis[0].realizado]), [["LOJA", 800], ["PADARIA", 30], ["AÇOUGUE", 180], ["FRENTE DE CAIXA", 500]]);
});

Deno.test("PIC: relatório só com total do período e mix pela positivação", () => {
  const real = realizadoPic(linhas([{ DEPARTAMENTO: "ACOUGUE", TOTAL_VENDIDO: 300, LUCRO: 90, MIX: 999 }]), linhas([{ DEPARTAMENTO: "ACOUGUE", MIX: 60 }]), {});
  const s = statusPic({ visiveis: ["AÇOUGUE"], kpis: ["faturamento", "volume"], metas: metas("AÇOUGUE", 100), metaMix: { ACOUGUE: 120 }, real, dia: "2026-11-02" });
  assertEquals(s.deptos[0].dia, null);
  assertEquals(s.deptos[0].kpis.map((k) => [k.id, k.realizado, k.metaMes, k.metaAcumulada]), [["faturamento", 300, 400, 200], ["volume", 60, 120, 60]]);
});
