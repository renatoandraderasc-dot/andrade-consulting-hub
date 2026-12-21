import { describe, expect, it } from "vitest";
import { enquadrar2027, regimeHojePorNcm } from "@/lib/pricingTributarioNcm";
import {
  CONFIG_PADRAO, alternarSelecao, arredondarTerminacao, calcular, calcularTodos, classificarCurva, filtrar, filtrosIniciais,
  lerApoio, lerConfig, ncmDoCadastro, normalizarItens, periodoPadrao, regimePorCadastro, resumir, type ConfigTributaria,
} from "@/lib/pricingTributario";

const cfg = (p: Partial<ConfigTributaria>): ConfigTributaria => ({ ...CONFIG_PADRAO, ...p });
const item = (p: Record<string, unknown> = {}) => ({ preco: 10, custo: 7, regimeHoje: "TRIBUTADO" as const, tratamento: "PADRAO" as const, seletivo: null, qtdPeriodo: 90, ...p });

describe("enquadramento por NCM", () => {
  it("cesta básica vence a regra geral do capítulo", () => {
    expect(enquadrar2027("1006.30.21").tratamento).toBe("ZERO");
    expect(enquadrar2027("10061092").tratamento).toBe("RED60"); // arroz com casca: capítulo 10
    expect(enquadrar2027("11010010").tratamento).toBe("ZERO"); // farinha de trigo
    expect(enquadrar2027("11010020").tratamento).toBe("RED60"); // outras farinhas
  });
  it("hortifrúti e exceções", () => {
    expect(enquadrar2027("07020000").tratamento).toBe("ZERO");
    expect(enquadrar2027("07095100").tratamento).toBe("RED60"); // cogumelos: fora do anexo XV
    expect(enquadrar2027("07096000").tratamento).toBe("ZERO"); // pimentões
    expect(enquadrar2027("07115100").tratamento).toBe("PADRAO");
    expect(enquadrar2027("07134090").tratamento).toBe("RED60"); // lentilha
    expect(enquadrar2027("07133319").tratamento).toBe("ZERO"); // feijão
  });
  it("carnes e peixes com as exceções do anexo", () => {
    expect(enquadrar2027("02071200").tratamento).toBe("ZERO");
    expect(enquadrar2027("02074300").tratamento).toBe("PADRAO");
    expect(enquadrar2027("03028990").tratamento).toBe("ZERO");
    expect(enquadrar2027("03021400").tratamento).toBe("PADRAO"); // salmão
  });
  it("higiene: só os sete itens do anexo VIII", () => {
    expect(enquadrar2027("33061000").tratamento).toBe("RED60");
    expect(enquadrar2027("33051000").tratamento).toBe("PADRAO"); // xampu
    expect(enquadrar2027("48181000").tratamento).toBe("RED60");
    expect(enquadrar2027("34022000").tratamento).toBe("PADRAO"); // detergente
  });
  it("NCM que depende da descrição calcula pela alíquota cheia e avisa", () => {
    const e = enquadrar2027("22029900");
    expect(e.tratamento).toBe("PADRAO");
    expect(e.possivel).toBe("RED60");
    expect(e.conferir).toMatch(/lácteos/);
  });
  it("Imposto Seletivo e regime de hoje", () => {
    expect(enquadrar2027("22021000").seletivo).toBe("bebidas açucaradas");
    expect(enquadrar2027("22030000").seletivo).toBe("cervejas");
    expect(enquadrar2027("22011000").seletivo).toBeNull();
    expect(regimeHojePorNcm("22021000")?.regime).toBe("MONOFASICO");
    expect(regimeHojePorNcm("33051000")?.regime).toBe("MONOFASICO");
    expect(regimeHojePorNcm("33061000")?.regime).toBe("ZERO");
    expect(regimeHojePorNcm("24022000")?.regime).toBe("ST");
    expect(regimeHojePorNcm("34022000")).toBeNull();
    expect(enquadrar2027("").conferir).toMatch(/sem NCM/);
  });
});

describe("leitura do cadastro fiscal", () => {
  it("monta o NCM de ncm1/ncm2/ncm3, de ncm ou da tabela", () => {
    expect(ncmDoCadastro({ ncm1: 2202, ncm2: 10, ncm3: 0 })).toBe("22021000");
    expect(ncmDoCadastro({ ncm1: 402, ncm2: 21, ncm3: 10 })).toBe("04022110");
    expect(ncmDoCadastro({ ncm: "3305.10.00" })).toBe("33051000");
    expect(ncmDoCadastro({ id_ncm: 9 }, new Map([["9", { id: 9, ncm1: 1006, ncm2: 30, ncm3: 21 }]]))).toBe("10063021");
    expect(ncmDoCadastro({ ncm1: 0, ncm2: 0, ncm3: 0 })).toBe("");
  });
  it("traduz CST e descrição", () => {
    expect(regimePorCadastro("04", "")).toBe("MONOFASICO");
    expect(regimePorCadastro(6, "")).toBe("ZERO");
    expect(regimePorCadastro("01", "")).toBe("TRIBUTADO");
    expect(regimePorCadastro("", "MONOFÁSICO")).toBe("MONOFASICO");
    expect(regimePorCadastro("", "Alíquota Zero")).toBe("ZERO");
    expect(regimePorCadastro("", "")).toBeNull();
  });
  it("cadastro da loja prevalece e a divergência com o NCM vira alerta", () => {
    const apoio = { pisCofins: lerApoio([{ linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }, { linha: { id: 2, descricao: "MONOFASICO", cst: 4 } }]) };
    const linhas = normalizarItens([
      { id_loja: 1, codigo: 10, descricao: "REFRIGERANTE 2L", preco_atual: "8.99", custo_com_imposto: 6.5, venda_periodo: 900, quantidade_periodo: 100, fiscal: { ncm1: 2202, ncm2: 10, ncm3: 0, id_tipopiscofins: 2 } },
      { id_loja: 1, codigo: 11, descricao: "XAMPU 350ML", preco_atual: 15.9, custo_com_imposto: 10, venda_periodo: 100, quantidade_periodo: 10, fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 0 } },
      { id_loja: 1, codigo: 12, descricao: "DETERGENTE", preco_atual: 2.99, custo_com_imposto: 2, venda_periodo: 0, quantidade_periodo: 0, fiscal: {} },
    ], apoio);
    expect(linhas[0]).toMatchObject({ ncm: "22021000", regimeHoje: "MONOFASICO", origemHoje: "erp", seletivo: "bebidas açucaradas", curva: "A1" });
    expect(linhas[0].alertas).toEqual([]);
    expect(linhas[1]).toMatchObject({ regimeHoje: "TRIBUTADO", origemHoje: "erp" });
    expect(linhas[1].alertas[0]).toMatch(/pelo NCM seria Monofásico/);
    expect(linhas[2]).toMatchObject({ regimeHoje: "TRIBUTADO", origemHoje: "padrao", curva: "SV" });
  });
  it("sem tabela de apoio, cai no NCM", () => {
    const [l] = normalizarItens([{ codigo: 1, descricao: "CERVEJA", preco_atual: 4, custo_com_imposto: 3, fiscal: { ncm: "22030000", id_tipopiscofins: 2 } }]);
    expect(l).toMatchObject({ regimeHoje: "MONOFASICO", origemHoje: "ncm", cadastroErp: "tipo 2" });
  });
});

describe("cálculo", () => {
  it("Lucro Presumido, monofásico: passa a pagar CBS com crédito na compra", () => {
    const c = calcular(item({ regimeHoje: "MONOFASICO" }), cfg({ regime: "PRESUMIDO", pisCofinsHoje: 3.65, aliquota2027: 10 }), 90)!;
    expect(c.margemHoje).toBeCloseTo(3, 6); // 10 - 0 - 7
    expect(c.imposto2027).toBeCloseTo(10 * 0.1 / 1.1, 6);
    expect(c.custo2027).toBeCloseTo(7 / 1.1, 6);
    expect(c.margem2027).toBeCloseTo(3 / 1.1, 6);
    expect(c.diferenca).toBeCloseTo(3 / 1.1 - 3, 6);
    // equilíbrio: (3 + 7/1,1) x 1,1 = 10,30
    expect(c.precoEquilibrio).toBeCloseTo(10.3, 2);
    expect(c.precoSugerido).toBe(10.49);
    expect(c.impactoMes).toBeCloseTo((3 / 1.1 - 3) * 30, 6);
  });
  it("Lucro Presumido, tributado: troca 3,65% sem crédito por CBS com crédito", () => {
    const c = calcular(item(), cfg({ regime: "PRESUMIDO", pisCofinsHoje: 3.65, aliquota2027: 10 }), 90)!;
    expect(c.margemHoje).toBeCloseTo(10 - 0.365 - 7, 6);
    expect(c.margem2027).toBeCloseTo(3 / 1.1, 6);
    expect(c.diferenca).toBeGreaterThan(0);
  });
  it("Lucro Real, tributado: crédito de 9,25% hoje e de CBS em 2027", () => {
    const c = calcular(item(), cfg({ regime: "REAL", pisCofinsHoje: 9.25, aliquota2027: 10 }), 90)!;
    expect(c.custoHoje).toBeCloseTo(7 * 0.9075, 6);
    expect(c.margemHoje).toBeCloseTo(10 - 0.925 - 7 * 0.9075, 6);
    expect(c.margem2027).toBeCloseTo(3 / 1.1, 6);
  });
  it("Lucro Real, monofásico: sem crédito hoje", () => {
    const c = calcular(item({ regimeHoje: "MONOFASICO" }), cfg({ regime: "REAL", pisCofinsHoje: 9.25, aliquota2027: 10 }), 90)!;
    expect(c.custoHoje).toBe(7);
    expect(c.impostoHoje).toBe(0);
  });
  it("Simples: o monofásico perde a segregação do DAS e não há crédito", () => {
    const c = calcular(item({ regimeHoje: "MONOFASICO" }), cfg({ regime: "SIMPLES", simplesAliquota: 8, simplesFatiaPisCofins: 15.5 }), 90)!;
    expect(c.impostoHoje).toBeCloseTo(10 * 0.08 * 0.845, 6);
    expect(c.imposto2027).toBeCloseTo(0.8, 6);
    expect(c.custo2027).toBe(7);
    expect(c.diferenca).toBeCloseTo(-10 * 0.08 * 0.155, 6);
    const t = calcular(item(), cfg({ regime: "SIMPLES" }), 90)!;
    expect(t.diferenca).toBeCloseTo(0, 9);
    expect(t.precoSugerido).toBe(10); // nada muda: preço fica como está
  });
  it("alíquota zero e redução de 60%", () => {
    const z = calcular(item({ tratamento: "ZERO", regimeHoje: "ZERO" }), cfg({ regime: "PRESUMIDO", aliquota2027: 10 }), 90)!;
    expect(z.diferenca).toBeCloseTo(0, 9);
    const r = calcular(item({ tratamento: "RED60" }), cfg({ regime: "PRESUMIDO", aliquota2027: 10 }), 90)!;
    expect(r.imposto2027).toBeCloseTo(10 * 0.04 / 1.04, 6);
    expect(r.custo2027).toBeCloseTo(7 / 1.04, 6);
  });
  it("variação de custo por grupo e ICMS fora da base", () => {
    const c = calcular(item({ regimeHoje: "MONOFASICO", seletivo: "cervejas" }), cfg({ regime: "SIMPLES", varCusto: { monofasico: 5, seletivo: 10, demais: 0 } }), 90)!;
    expect(c.custo2027).toBeCloseTo(7.7, 6);
    const b = calcular(item(), cfg({ regime: "PRESUMIDO", aliquota2027: 10, icmsForaDaBase: 18 }), 90)!;
    expect(b.imposto2027).toBeCloseTo(10 * 0.1 * 0.82 / 1.1, 6);
  });
  it("sem preço ou sem custo não calcula", () => {
    expect(calcular(item({ custo: null }), CONFIG_PADRAO, 90)).toBeNull();
    expect(calcular(item({ preco: 0 }), CONFIG_PADRAO, 90)).toBeNull();
  });
  it("terminação: menor preço aceito que não fica abaixo do calculado", () => {
    expect(arredondarTerminacao(10.3, [49, 69, 79, 99])).toBe(10.49);
    expect(arredondarTerminacao(10.5, [49, 69, 79, 99])).toBe(10.69);
    expect(arredondarTerminacao(10.99, [49, 69, 79, 99])).toBe(10.99);
    expect(arredondarTerminacao(10.995, [49, 69, 79, 99])).toBe(11.49);
    expect(arredondarTerminacao(0.2, [49, 99])).toBe(0.49);
  });
});

describe("família, curva, filtros e resumo", () => {
  const base = (p: Record<string, unknown>) => ({ id_loja: 1, preco_atual: 10, custo_com_imposto: 7, quantidade_periodo: 90, venda_periodo: 900, ...p });
  const c = cfg({ regime: "PRESUMIDO", aliquota2027: 10 });
  it("mesma família e mesmo preço atual recebem o mesmo preço novo", () => {
    const itens = normalizarItens([
      base({ codigo: 1, descricao: "SUCO UVA", id_familia: 5, familia: "SUCO", fiscal: { ncm: "22021000" } }),
      base({ codigo: 2, descricao: "SUCO LARANJA", id_familia: 5, familia: "SUCO", custo_com_imposto: 6, fiscal: { ncm: "22021000" } }),
      base({ codigo: 3, descricao: "SUCO 1,5L", id_familia: 5, familia: "SUCO", preco_atual: 14, custo_com_imposto: 10, fiscal: { ncm: "22021000" } }),
    ]);
    const linhas = calcularTodos(itens, c, 90);
    expect(linhas[0].calc!.precoSugerido).toBe(linhas[1].calc!.precoSugerido);
    expect(linhas[2].calc!.precoSugerido).not.toBe(linhas[0].calc!.precoSugerido);
    const sel = alternarSelecao(new Set(), linhas[0], linhas, true);
    expect([...sel].sort()).toEqual([linhas[0].uid, linhas[1].uid].sort());
  });
  it("curva pelo acumulado e filtros", () => {
    const itens = classificarCurva([{ vendaPeriodo: 50, curva: "" }, { vendaPeriodo: 30, curva: "" }, { vendaPeriodo: 20, curva: "" }, { vendaPeriodo: 0, curva: "" }]);
    expect(itens.map((i) => i.curva)).toEqual(["A1", "B1", "C2", "SV"]);
    const linhas = calcularTodos(normalizarItens([
      base({ codigo: 1, descricao: "CERVEJA LATA", fiscal: { ncm: "22030000" } }),
      base({ codigo: 2, descricao: "ARROZ 5KG", fiscal: { ncm: "10063021" } }),
    ]), c, 90);
    expect(filtrar(linhas, { ...filtrosIniciais, soMonofasicos: true }).map((l) => l.codigo)).toEqual(["1"]);
    expect(filtrar(linhas, { ...filtrosIniciais, soPerde: true }).map((l) => l.codigo)).toEqual(["1"]);
    expect(filtrar(linhas, { ...filtrosIniciais, tratamento: "SELETIVO" }).map((l) => l.codigo)).toEqual(["1"]);
    expect(filtrar(linhas, { ...filtrosIniciais, busca: "arroz" }).map((l) => l.codigo)).toEqual(["2"]);
    const r = resumir(linhas, 90);
    expect(r.monofasicos).toBe(1);
    expect(r.perdem).toBe(1);
    expect(r.impactoMonofasicos).toBeCloseTo((3 / 1.1 - 3) * 30, 6);
    expect(r.vendaMes).toBeCloseTo(600, 6);
  });
  it("configuração salva é lida com limites", () => {
    expect(lerConfig(null)).toEqual(CONFIG_PADRAO);
    const l = lerConfig({ regime: "REAL", aliquota2027: "11,3", simplesAliquota: 999, centavos: [99, 99, 150] });
    expect(l).toMatchObject({ regime: "REAL", pisCofinsHoje: 9.25, aliquota2027: 11.3, simplesAliquota: 30, centavos: [99] });
    expect(periodoPadrao("2026-12-21")).toEqual({ inicio: "2026-09-22", fim: "2026-12-20", dias: 90 });
  });
});
