import { describe, expect, it } from "vitest";
import { lerApoio } from "@/lib/pricingTributario";
import { enquadrarCredito, filtrarInventario, filtrosInventarioIniciais, linhasLivro, linhasMemoria, linhasPendencias, montarInventario, naListaFechada, resumirInventario, creditoPorDepartamento } from "@/lib/inventarioAbertura";

const apoio = { pisCofins: lerApoio([{ linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }, { linha: { id: 1, descricao: "ALIQUOTA ZERO", cst: 6 } }, { linha: { id: 2, descricao: "MONOFASICO", cst: 4 } }]) };
const linha = (p: Record<string, unknown>) => ({ id_loja: 1, mercadologico1: "MERCEARIA", custo_sem_imposto: 10, custo_com_imposto: 12, custo_medio_com_imposto: 11, ultima_nota: 123, ultima_entrada: "2026-12-10T00:00:00.000Z", ultimo_fornecedor: "FORN", ...p });
const dados = [
  linha({ codigo: 1, descricao: "XAMPU", estoque_atual: 8, estoque_na_data: 10, fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 2 }, mercadologico1: "PERFUMARIA" }),
  linha({ codigo: 2, descricao: "CERVEJA", estoque_atual: 100, estoque_na_data: null, fiscal: { ncm1: 2203, ncm2: 0, ncm3: 0, id_tipopiscofins: 2 }, mercadologico1: "BEBIDAS" }),
  linha({ codigo: 3, descricao: "ARROZ", estoque_atual: 5, estoque_na_data: 5, fiscal: { ncm1: 1006, ncm2: 30, ncm3: 21, id_tipopiscofins: 1 } }),
  linha({ codigo: 4, descricao: "DETERGENTE", estoque_atual: 20, estoque_na_data: 20, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 }, mercadologico1: "LIMPEZA" }),
  linha({ codigo: 5, descricao: "NEGATIVO", estoque_atual: -3, estoque_na_data: -3, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 } }),
  linha({ codigo: 6, descricao: "SEM CUSTO E SEM NCM", estoque_atual: 2, estoque_na_data: 2, custo_sem_imposto: 0, custo_com_imposto: null, custo_medio_com_imposto: null, fiscal: {} }),
  linha({ codigo: 7, descricao: "SEM NOTA", estoque_atual: 4, estoque_na_data: 4, ultima_nota: null, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 } }),
];

describe("hipóteses do crédito", () => {
  it("lista fechada pelo NCM", () => {
    expect(naListaFechada("33051000")).toBe("higiene pessoal");
    expect(naListaFechada("24022000")).toBe("cigarros");
    expect(naListaFechada("33061000")).toBeNull(); // posição 33.06 fica fora
    expect(naListaFechada("22030000")).toBeNull();
  });
  it("por regime", () => {
    expect(enquadrarCredito("SIMPLES", "MONOFASICO", "33051000").situacao).toBe("FORA");
    expect(enquadrarCredito("PRESUMIDO", "TRIBUTADO", "34022000").situacao).toBe("ELEGIVEL");
    expect(enquadrarCredito("PRESUMIDO", "ZERO", "10063021").situacao).toBe("FORA");
    expect(enquadrarCredito("PRESUMIDO", "MONOFASICO", "22030000").situacao).toBe("CONFERIR");
    expect(enquadrarCredito("REAL", "MONOFASICO", "22030000").situacao).toBe("FORA");
    expect(enquadrarCredito("REAL", "MONOFASICO", "33051000").situacao).toBe("ELEGIVEL");
    expect(enquadrarCredito("REAL", "TRIBUTADO", "34022000").situacao).toBe("FORA");
    expect(enquadrarCredito("REAL", "ST", "24022000").situacao).toBe("ELEGIVEL");
    expect(enquadrarCredito("SIMPLES_REGULAR", "TRIBUTADO", "34022000").situacao).toBe("CONFERIR");
    expect(enquadrarCredito("SIMPLES_REGULAR", "MONOFASICO", "33051000").situacao).toBe("ELEGIVEL");
  });
});

describe("inventário e crédito", () => {
  it("Lucro Presumido: valores, situações e pendências", () => {
    const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    const por = Object.fromEntries(itens.map((i) => [i.codigo, i]));
    expect(por["1"]).toMatchObject({ quantidade: 10, saldoDeAgora: false, valor: 100, situacao: "ELEGIVEL", credito: 9.25 });
    expect(por["2"]).toMatchObject({ quantidade: 100, saldoDeAgora: true, valor: 1000, situacao: "CONFERIR", credito: 92.5 });
    expect(por["3"]).toMatchObject({ valor: 50, situacao: "FORA", credito: 0 });
    expect(por["4"]).toMatchObject({ valor: 200, situacao: "ELEGIVEL", credito: 18.5 });
    expect(por["5"]).toMatchObject({ valor: 0, situacao: "FORA", motivo: "Estoque negativo" });
    expect(por["5"].pendencias[0]).toMatch(/negativo/);
    expect(por["6"]).toMatchObject({ custo: null, valor: 0, situacao: "FORA" });
    expect(por["6"].pendencias.join()).toMatch(/Sem custo.*Sem NCM/);
    expect(por["7"]).toMatchObject({ situacao: "CONFERIR", credito: 3.7 });
    const r = resumirInventario(itens);
    expect(r).toMatchObject({ itens: 7, itensValorados: 5, valorInventario: 1390, negativos: 1, semCusto: 1, semNcm: 1, semNota: 1, comSaldoDeAgora: 1 });
    expect(r.baseElegivel).toBe(300);
    expect(r.creditoElegivel).toBe(27.75);
    expect(r.parcela).toBe(2.31);
    expect(r.creditoConferir).toBe(96.2);
    expect(creditoPorDepartamento(itens)[0]).toEqual({ nome: "BEBIDAS", elegivel: 0, conferir: 92.5 });
  });
  it("Lucro Real só credita monofásico da lista; Simples no DAS não credita nada", () => {
    const real = resumirInventario(montarInventario(dados, "REAL", "SEM_IMPOSTO", apoio));
    expect(real.creditoElegivel).toBe(9.25);
    expect(real.creditoConferir).toBe(0);
    expect(real.valorInventario).toBe(1390); // o inventário é o mesmo; só o crédito muda
    const simples = resumirInventario(montarInventario(dados, "SIMPLES", "SEM_IMPOSTO", apoio));
    expect(simples.creditoElegivel + simples.creditoConferir).toBe(0);
  });
  it("estoque dinâmico troca a quantidade só dos produtos calculados", () => {
    const dinamico = new Map<string, number>([["1", 7.5], ["4", -2], ["3", 0]]);
    const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio, dinamico);
    const por = Object.fromEntries(itens.map((i) => [i.codigo, i]));
    expect(por["1"]).toMatchObject({ quantidade: 7.5, dinamico: true, saldoDeAgora: false, valor: 75, credito: 6.94 });
    expect(por["2"]).toMatchObject({ quantidade: 100, dinamico: false, saldoDeAgora: true }); // sem cálculo: fica o sistema
    expect(por["3"]).toMatchObject({ quantidade: 0, dinamico: true, valor: 0, motivo: "Sem estoque" });
    expect(por["4"]).toMatchObject({ quantidade: -2, dinamico: true, valor: 0, situacao: "FORA" });
    expect(por["4"].pendencias[0]).toMatch(/dinâmico negativo/);
    expect(resumirInventario(itens)).toMatchObject({ comDinamico: 3, valorInventario: 1115 });
    expect(linhasLivro(itens)[0]).toMatchObject({ "Quantidade": 7.5, "Base da quantidade": "Estoque dinâmico" });
    // código com zeros à esquerda casa com a chave sem zeros
    const z = montarInventario([linha({ codigo: "0012", descricao: "X", estoque_atual: 1, fiscal: {} })], "PRESUMIDO", "SEM_IMPOSTO", apoio, new Map([["12", 9]]));
    expect(z[0].quantidade).toBe(9);
  });
  it("custo escolhido muda o valor; filtros e planilhas", () => {
    const com = montarInventario(dados, "PRESUMIDO", "COM_IMPOSTO", apoio);
    expect(com.find((i) => i.codigo === "1")!.valor).toBe(120);
    const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    expect(filtrarInventario(itens, { ...filtrosInventarioIniciais, soPendencias: true }).map((i) => i.codigo)).toEqual(["5", "6", "7"]);
    expect(filtrarInventario(itens, { ...filtrosInventarioIniciais, situacao: "ELEGIVEL" }).map((i) => i.codigo)).toEqual(["1", "4"]);
    expect(linhasLivro(itens)).toHaveLength(6); // negativo fica fora do livro
    expect(linhasMemoria(itens).map((l) => l["Código"])).toEqual(["1", "2", "4", "7"]);
    expect(linhasMemoria(itens)[0]).toMatchObject({ "Base do crédito": 100, "Crédito (9,25%)": 9.25, "Última nota": "123", "Data da nota": "2026-12-10" });
    expect(linhasPendencias(itens)).toHaveLength(3);
  });
});
