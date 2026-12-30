import { describe, expect, it } from "vitest";
import { lerApoio } from "@/lib/pricingTributario";
import { montarInventario, resumirInventario } from "@/lib/inventarioAbertura";
import { controleVazio, lerControle, linhasControle, linhasDepartamento, linhasEmpresa, mesesDeUso, montarControle, nomeMes, totalEmpresa, type LojaEmpresa } from "@/lib/inventarioFechamento";

const apoio = { pisCofins: lerApoio([{ linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }, { linha: { id: 1, descricao: "ALIQUOTA ZERO", cst: 6 } }, { linha: { id: 2, descricao: "MONOFASICO", cst: 4 } }]) };
const linha = (p: Record<string, unknown>) => ({ id_loja: 1, mercadologico1: "MERCEARIA", custo_sem_imposto: 10, ultima_nota: 123, ultima_entrada: "2026-12-10", ultimo_fornecedor: "FORN", ...p });
const dados = [
  linha({ codigo: 1, descricao: "XAMPU", estoque_atual: 10, fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 2 }, mercadologico1: "PERFUMARIA" }),
  linha({ codigo: 2, descricao: "CERVEJA", estoque_atual: 100, fiscal: { ncm1: 2203, ncm2: 0, ncm3: 0, id_tipopiscofins: 2 }, mercadologico1: "BEBIDAS" }),
  linha({ codigo: 3, descricao: "ARROZ", estoque_atual: 5, fiscal: { ncm1: 1006, ncm2: 30, ncm3: 21, id_tipopiscofins: 1 } }),
  linha({ codigo: 4, descricao: "DETERGENTE", estoque_atual: 20, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 } }),
  linha({ codigo: 5, descricao: "NEGATIVO", estoque_atual: -3, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 } }),
];
const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio);

describe("crédito por departamento", () => {
  it("soma por departamento e fecha com o resumo da loja", () => {
    const linhas = linhasDepartamento(itens);
    const r = resumirInventario(itens);
    const total = linhas[linhas.length - 1];
    expect(total["Departamento"]).toBe("TOTAL");
    expect(total["Valor do inventário"]).toBe(r.valorInventario);
    expect(total["Crédito (9,25%)"]).toBe(r.creditoElegivel);
    expect(total["Crédito a confirmar"]).toBe(r.creditoConferir);
    const merc = linhas.find((l) => l["Departamento"] === "MERCEARIA")!;
    // arroz (alíquota zero, 50) fica sem crédito; detergente (200) gera; o negativo não entra
    expect(merc).toMatchObject({ "Itens com estoque": 2, "Valor do inventário": 250, "Base que gera crédito": 200, "Crédito (9,25%)": 18.5, "Valor sem crédito": 50 });
    const beb = linhas.find((l) => l["Departamento"] === "BEBIDAS")!;
    expect(beb).toMatchObject({ "Base que gera crédito": 0, "Base a confirmar": 1000, "Crédito a confirmar": 92.5 });
    // do maior crédito (confirmado + a confirmar) para o menor
    expect(linhas.map((l) => l["Departamento"])).toEqual(["BEBIDAS", "MERCEARIA", "PERFUMARIA", "TOTAL"]);
  });
  it("sem itens não gera linha de total", () => expect(linhasDepartamento([])).toEqual([]));
});

describe("total da empresa", () => {
  const r = resumirInventario(itens);
  const lojas: LojaEmpresa[] = [
    { storeId: "a", nome: "Loja 1", resumo: r, lidoEm: null, semNotas: false },
    { storeId: "b", nome: "Loja 2", resumo: r, lidoEm: null, semNotas: true },
    { storeId: "c", nome: "Loja 3", resumo: null, lidoEm: null, semNotas: true },
  ];
  it("soma só as lojas com leitura salva", () => {
    const t = totalEmpresa(lojas);
    expect(t).toMatchObject({ lojas: 3, comLeitura: 2, valorInventario: r.valorInventario * 2, creditoElegivel: Math.round(r.creditoElegivel * 200) / 100, parcela: Math.round(r.parcela * 200) / 100 });
  });
  it("aba do Excel avisa a loja sem leitura e a soma parcial", () => {
    const linhas = linhasEmpresa(lojas);
    expect(linhas).toHaveLength(4);
    expect(linhas[1]["Observação"]).toMatch(/Sem a leitura das notas/);
    expect(linhas[2]).toEqual({ "Loja": "Loja 3", "Observação": "Sem leitura salva desta data: fora do total" });
    expect(linhas[3]).toMatchObject({ "Loja": "TOTAL DA EMPRESA", "Observação": "Soma de 2 de 3 lojas" });
  });
});

describe("controle mensal do crédito", () => {
  it("as 12 parcelas começam no mês seguinte ao da escrituração", () => {
    expect(mesesDeUso("2027-01")).toEqual(["2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12", "2028-01"]);
    expect(mesesDeUso("2027-06")[11]).toBe("2028-06");
    expect(nomeMes("2028-01")).toBe("jan/2028");
  });
  it("parcelas iguais com os centavos na última, e o saldo cai com o que foi utilizado", () => {
    const c = { ...controleVazio(), creditoApropriado: 1000, meses: { "2027-02": { utilizado: 83.33, obs: "" }, "2027-03": { utilizado: 50, obs: "CBS menor" } } };
    const r = montarControle(c);
    expect(r.linhas.map((l) => l.parcela).slice(0, 11).every((p) => p === 83.33)).toBe(true);
    expect(r.linhas[11].parcela).toBe(83.37);
    expect(r.linhas.reduce((s, l) => s + l.parcela, 0)).toBeCloseTo(1000, 2);
    expect(r.linhas[0]).toMatchObject({ mes: "2027-02", utilizado: 83.33, diferenca: 0, saldo: 916.67 });
    expect(r.linhas[1]).toMatchObject({ utilizado: 50, diferenca: -33.33, saldo: 866.67 });
    expect(r.linhas[2]).toMatchObject({ utilizado: null, diferenca: null, saldo: 866.67 });
    expect(r).toMatchObject({ totalUtilizado: 133.33, saldo: 866.67, naoUtilizado: 33.33, mesesInformados: 2 });
    const excel = linhasControle(c);
    expect(excel).toHaveLength(13);
    expect(excel[12]).toMatchObject({ "Parcela": "TOTAL", "Parcela prevista": 1000, "Utilizado": 133.33, "Saldo a utilizar": 866.67 });
  });
  it("lê o que está salvo sem confiar no formato", () => {
    expect(lerControle(null)).toEqual(controleVazio());
    const c = lerControle({ mesApropriacao: "2030-01", creditoApropriado: "1234.567", dataInventario: "2026-12-31", meses: { "2027-02": { utilizado: "10.5", obs: 3 }, "x": { utilizado: 1 }, "2027-03": { utilizado: -4 }, "2027-04": { utilizado: "" } } });
    expect(c).toEqual({ mesApropriacao: "2027-01", creditoApropriado: 1234.57, dataInventario: "2026-12-31", meses: { "2027-02": { utilizado: 10.5, obs: "" }, "2027-03": { utilizado: null, obs: "" }, "2027-04": { utilizado: null, obs: "" } } });
  });
});
