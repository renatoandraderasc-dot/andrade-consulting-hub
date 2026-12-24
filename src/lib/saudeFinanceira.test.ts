import { describe, expect, it } from "vitest";
import { calcularIndicadores, diasDoPeriodo, lerResumo, PREMISSAS_PADRAO, rotuloItem } from "./saudeFinanceira";

const linhas = [
  { bloco: "RESULTADO", item: "Venda de mercadoria", valor: 1000000 },
  { bloco: "RESULTADO", item: "Taxa de entrega", valor: 30000 },
  { bloco: "RESULTADO", item: "Custo da mercadoria vendida", valor: 780000 },
  { bloco: "RESULTADO", item: "Perda em vendas abaixo do custo", valor: 25000 },
  { bloco: "COMPRAS", item: "Compras de mercadoria", valor: 810000 },
  { bloco: "DESPESAS", item: "ALUGUEL", valor: 43000 },
  { bloco: "DESPESAS", item: "ENERGIA ELETRICA", valor: 8000 },
  { bloco: "DESPESAS", item: "ALUGUEL", valor: 2000 },
  { bloco: "PAGAR", item: "Titulos emitidos no periodo", valor: 800000 },
  { bloco: "PAGAR", item: "Prazo medio de pagamento (dias)", valor: 10 },
  { bloco: "PAGAR", item: "A vencer nos 30 dias seguintes", valor: 120000 },
  { bloco: "RECEBER", item: "Crediario em aberto", valor: 60000 },
  { bloco: "RECEBER", item: "Crediario vencido", valor: 40000 },
  { bloco: "ESTOQUE", item: "Estoque a custo medio", valor: 650000 },
  { bloco: "RECEBIMENTOS", item: "Pix", valor: 400000 },
  { bloco: "RECEBIMENTOS", item: "Cartao de credito", valor: 300000 },
  { bloco: "RECEBIMENTOS", item: "Cartao de debito", valor: 240000 },
  { bloco: "RECEBIMENTOS", item: "Pago por terceiros", valor: 90000 },
];

describe("lerResumo", () => {
  it("separa os blocos e soma itens repetidos", () => {
    const r = lerResumo(linhas);
    expect(r).toMatchObject({
      vendaMercadoria: 1000000, taxaEntrega: 30000, cmv: 780000, perdaAbaixoCusto: 25000, compras: 810000,
      titulosEmitidos: 800000, prazoPagamento: 10, pagarProximos30: 120000,
      crediarioAberto: 60000, crediarioVencido: 40000, estoque: 650000,
    });
    expect(r.despesas).toEqual([{ item: "ALUGUEL", valor: 45000 }, { item: "ENERGIA ELETRICA", valor: 8000 }]);
    expect(r.recebimentos.map((x) => x.item)).toEqual(["Pix", "Cartão de crédito", "Cartão de débito", "Pago por terceiros"]);
  });

  it("aceita caixa alta e números como texto, e ignora blocos desconhecidos", () => {
    const r = lerResumo([{ BLOCO: "estoque", ITEM: "Estoque a custo medio", VALOR: "12.5" }, { bloco: "OUTRO", item: "x", valor: 9 }]);
    expect(r.estoque).toBe(12.5);
    expect(r.vendaMercadoria).toBe(0);
  });
});

describe("diasDoPeriodo", () => {
  it("conta o primeiro e o último dia", () => {
    expect(diasDoPeriodo("2026-11-01", "2026-11-30")).toBe(30);
    expect(diasDoPeriodo("2026-12-22", "2026-12-22")).toBe(1);
    expect(diasDoPeriodo("2026-12-22", "2026-12-01")).toBe(0);
  });
});

describe("calcularIndicadores", () => {
  const r = lerResumo(linhas);

  it("calcula resultado e margem só sobre a mercadoria", () => {
    const i = calcularIndicadores(r, 30, PREMISSAS_PADRAO);
    expect(i.lucroBruto).toBe(220000);
    expect(i.margem).toBeCloseTo(22, 6);
    expect(i.despesasLancadas).toBe(53000);
    expect(i.resultado).toBe(220000 + 30000 - 53000);
  });

  it("calcula capital de giro e prazos", () => {
    const i = calcularIndicadores(r, 30, PREMISSAS_PADRAO);
    // crédito 300000 (30 dias) + débito 240000 (1 dia) + terceiros 90000 (30 dias) + crediário em aberto
    expect(i.recebiveis).toBeCloseTo(300000 + 8000 + 90000 + 60000, 6);
    expect(i.fornecedores).toBeCloseTo(270000, 6);
    expect(i.ncg).toBeCloseTo(650000 + 458000 - 270000, 6);
    expect(i.pme).toBeCloseTo(25, 6);
    expect(i.pmr).toBeCloseTo(458000 / (1030000 / 30), 6);
    expect(i.ciclo).toBeCloseTo(25 + 458000 / (1030000 / 30) - 10, 6);
  });

  it("calcula o ponto de equilíbrio com a despesa não lançada e a taxa de entrega", () => {
    const i = calcularIndicadores(r, 30, { ...PREMISSAS_PADRAO, despesaExtraMensal: 100000 });
    expect(i.despesaMensal).toBe(153000);
    expect(i.pontoEquilibrio).toBeCloseTo((153000 - 30000) / 0.22, 4);
    expect(i.margemSeguranca).toBeCloseTo(((1000000 - 123000 / 0.22) / 1000000) * 100, 4);
  });

  it("mensaliza períodos que não têm 30 dias", () => {
    const i = calcularIndicadores(r, 60, { ...PREMISSAS_PADRAO, despesaExtraMensal: 10000 });
    expect(i.vendaMensal).toBe(500000);
    expect(i.despesasTotais).toBe(53000 + 20000);
    expect(i.despesaMensal).toBe(36500);
  });

  it("não inventa indicador sem venda", () => {
    const i = calcularIndicadores(lerResumo([]), 30, PREMISSAS_PADRAO);
    expect(i.margem).toBeNull();
    expect(i.pme).toBeNull();
    expect(i.pmr).toBeNull();
    expect(i.ciclo).toBeNull();
    expect(i.pontoEquilibrio).toBeNull();
    expect(i.margemSeguranca).toBeNull();
  });
});

describe("rotuloItem", () => {
  it("devolve o acento que a ponte não manda", () => {
    expect(rotuloItem("Cartao de credito")).toBe("Cartão de crédito");
    expect(rotuloItem("ALUGUEL")).toBe("ALUGUEL");
  });
});
