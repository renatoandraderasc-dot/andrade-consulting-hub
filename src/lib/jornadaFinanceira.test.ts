import { describe, expect, it } from "vitest";
import { analisarJornada, lerJornada, periodoPadrao } from "./jornadaFinanceira";
import { PREMISSAS_PADRAO } from "./saudeFinanceira";

const L = (bloco: string, chave: string | null, rotulo: string | null, v1: number | null, v2: number | null = null, v3: number | null = null, v4: number | null = null) =>
  ({ bloco, chave, rotulo, v1, v2, v3, v4 });

const linhas = [
  L("MES", "2026-09", null, 1000000, 780000, 20000, 25000),
  L("MES", "2026-10", null, 1100000, 860000, 30000, 28000),
  L("MES", "2026-11", null, 1200000, 1010000, 60000, 30000),
  L("COMPRA_MES", "2026-09", null, 760000), L("COMPRA_MES", "2026-10", null, 820000), L("COMPRA_MES", "2026-11", null, 1000000),
  L("PERDA_MES", "2026-09", null, 30000, null, null, 1400), L("PERDA_MES", "2026-10", null, 40000, null, null, 1700), L("PERDA_MES", "2026-11", null, 90000, null, null, 3000),
  L("DESPESA_MES", "2026-09", null, 170000, null, null, 20), L("DESPESA_MES", "2026-10", null, 190000, null, null, 18), L("DESPESA_MES", "2026-11", null, 58000, null, null, 3),
  L("PAGAR_MES", "2026-09", null, 800000, 10, 380, 300), L("PAGAR_MES", "2026-10", null, 800000, 12, 400, 0), L("PAGAR_MES", "2026-11", null, 800000, 8, 350, 0),
  L("LOJA", "001", null, 1500000, 1200000), L("LOJA", "002", null, 900000, 720000),
  L("DEPTO", null, "CERVEJAS LATA", 800000, 720000, 100000), L("DEPTO", null, "CARVAO E GELO", 90000, 40000, 0),
  L("CREDOR", null, "AMBEV", 1000000, null, null, 300), L("CREDOR", null, "COCA", 200000, null, null, 50), L("CREDOR_TOTAL", null, null, 2400000, null, null, 1130),
  L("DESPESA", null, "ALUGUEL", 130000, null, null, 3), L("DESPESA", null, "ENERGIA", 24000, null, null, 2),
  L("CREDIARIO", "2024", null, 60000, 60000, null, 100), L("CREDIARIO", "2026", null, 50000, 40000, null, 300), L("CREDIARIO", "2027", null, 5000, 0, null, 20),
  L("ESTOQUE", null, null, 750000, null, 8000, 900),
  L("RECEB", null, "Pix", 1200000), L("RECEB", null, "Cartao de credito", 900000), L("RECEB", null, "Cartao de debito", 720000), L("RECEB", null, "Pago por terceiros", 300000),
];

describe("lerJornada", () => {
  it("junta os blocos por mês e ordena", () => {
    const d = lerJornada(linhas);
    expect(d.meses.map((m) => m.mes)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(d.meses[2]).toMatchObject({ venda: 1200000, custo: 1010000, taxa: 60000, cupons: 30000, compras: 1000000, perda: 90000, linhasPerda: 3000, despesas: 58000, naturezas: 3, pagar: 800000, prazo: 8, titulos: 350, baixados: 0 });
    expect(d.deptos[0].nome).toBe("CERVEJAS LATA");
    expect(d.credorTotal).toBe(2400000);
    expect(d.estoque).toEqual({ valor: 750000, produtos: 8000, negativos: 900 });
    expect(d.recebimentos.map((r) => r.forma)).toEqual(["Pix", "Cartão de crédito", "Cartão de débito", "Pago por terceiros"]);
  });

  it("aceita caixa alta, números como texto e prazo ausente", () => {
    const d = lerJornada([{ BLOCO: "pagar_mes", CHAVE: "2026-01", V1: "10.5", V2: null, V3: "2", V4: "1" }]);
    expect(d.meses[0]).toMatchObject({ pagar: 10.5, prazo: null, titulos: 2, baixados: 1 });
  });
});

describe("analisarJornada", () => {
  const a = analisarJornada(lerJornada(linhas), PREMISSAS_PADRAO, "2026");

  it("fecha o resultado do período", () => {
    expect(a.nMeses).toBe(3);
    expect(a.venda).toBe(3300000);
    expect(a.lucroBruto).toBe(650000);
    expect(a.margem).toBeCloseTo((650000 / 3300000) * 100, 6);
    expect(a.piorMes).toMatchObject({ mes: "2026-11" });
    expect(a.melhorMes).toMatchObject({ mes: "2026-09" });
    expect(a.ticket).toBeCloseTo(3410000 / 83000, 6);
  });

  it("mede o destino do dinheiro", () => {
    expect(a.compras).toBe(2580000);
    expect(a.perda).toBe(160000);
    expect(a.perdaSobreLucro).toBeCloseTo((160000 / 650000) * 100, 6);
    expect(a.piorMesPerda).toEqual({ mes: "2026-11", perda: 90000 });
    expect(a.credorPrincipal?.nome).toBe("AMBEV");
    expect(a.credorPrincipal?.participacao).toBeCloseTo((1000000 / 2400000) * 100, 6);
    expect(a.terceirosPct).toBeCloseTo((300000 / 3120000) * 100, 6);
  });

  it("usa só os meses com lançamento completo para a despesa mensal", () => {
    expect(a.mesesComDespesa).toEqual(["2026-09", "2026-10"]);
    expect(a.despesaLancadaMensal).toBe(180000);
  });

  it("calcula ponto de equilíbrio, folga e limite de despesa não lançada", () => {
    const m = 650000 / 3300000;
    const taxa = 110000 / 3;
    expect(a.pontoEquilibrio).toBeCloseTo((180000 - taxa) / m, 4);
    expect(a.folga).toBeCloseTo(((1100000 - (180000 - taxa) / m) / 1100000) * 100, 4);
    expect(a.limiteDespesaExtra).toBeCloseTo(1100000 * m + taxa - 180000, 4);
    const comExtra = analisarJornada(lerJornada(linhas), { ...PREMISSAS_PADRAO, despesaExtraMensal: 200000 }, "2026");
    expect(comExtra.folga).toBeLessThan(0);
    expect(comExtra.situacoes.equilibrio).toBe("critico");
  });

  it("calcula capital de giro e prazos", () => {
    const recebiveis = 300000 + 240000 / 30 + 100000;
    const fornecedores = (860000 / 30) * 10;
    expect(a.recebiveis).toBeCloseTo(recebiveis, 4);
    expect(a.pmp).toBeCloseTo(10, 6);
    expect(a.fornecedores).toBeCloseTo(fornecedores, 4);
    expect(a.ncg).toBeCloseTo(750000 + recebiveis - fornecedores, 4);
    expect(a.pme).toBeCloseTo(750000 / (883333.3333333334 / 30), 4);
  });

  it("mede o crediário e a baixa das contas", () => {
    expect(a.crediarioAberto).toBe(115000);
    expect(a.crediarioVencido).toBe(100000);
    expect(a.crediarioAntigo).toBe(60000);
    expect(a.pctBaixa).toBeCloseTo((300 / 1130) * 100, 6);
    expect(a.ultimoMesComBaixa).toBe("2026-09");
    expect(a.mesesSemBaixa).toBe(2);
  });

  it("classifica cada etapa", () => {
    expect(a.situacoes).toMatchObject({ resultado: "atencao", destino: "critico", controle: "atencao", plano: "critico" });
  });

  it("não inventa indicador sem dados", () => {
    const v = analisarJornada(lerJornada([]), PREMISSAS_PADRAO, "2026");
    expect(v.margem).toBeNull();
    expect(v.pontoEquilibrio).toBeNull();
    expect(v.pme).toBeNull();
    expect(v.pctBaixa).toBeNull();
  });
});

describe("periodoPadrao", () => {
  it("devolve os 12 meses fechados anteriores", () => {
    expect(periodoPadrao("2026-12-24")).toEqual({ inicio: "2025-12-01", fim: "2026-11-30" });
    expect(periodoPadrao("2027-01-05")).toEqual({ inicio: "2026-01-01", fim: "2026-12-31" });
  });
});
