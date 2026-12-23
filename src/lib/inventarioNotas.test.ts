import { describe, expect, it } from "vitest";
import saida from "@/test/fixtures/inventarioWebsac.json";
import { lerApoio } from "@/lib/pricingTributario";
import { cobrirComNotas, lerNotas, linhasMemoriaNotas, montarInventario, resumirInventario } from "@/lib/inventarioAbertura";

const nota = (p: Record<string, unknown>) => ({ codigo: 1, id_nota: 9, numero_nota: 100, serie: "1", chave_nfe: "3".repeat(44), data_entrada: "2026-12-10T03:00:00.000Z", fornecedor: "FORN", cnpj_fornecedor: "12.345.678/0001-99", tipo_entrada: "COMPRA", quantidade: "12.000", custo_unitario: "10.000000", ...p });
const apoio = { pisCofins: lerApoio([{ linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }]) };
const item = (p: Record<string, unknown>) => ({ id_loja: 1, codigo: 1, descricao: "DETERGENTE", mercadologico1: "LIMPEZA", estoque_atual: 20, estoque_na_data: 20, custo_sem_imposto: 9, custo_com_imposto: 11, fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 }, ...p });

describe("notas que cobrem o estoque", () => {
  it("usa as notas da mais recente para a mais antiga até fechar a quantidade", () => {
    const notas = lerNotas([
      nota({ ordem: 2, numero_nota: 90, data_entrada: "2026-11-01", quantidade: 30, custo_unitario: 9.5 }),
      nota({ ordem: 1 }),
      nota({ ordem: 3, numero_nota: 80, data_entrada: "2026-09-01", quantidade: 50 }),
    ]).get("1")!;
    expect(notas.map((n) => n.numero)).toEqual(["100", "90", "80"]);
    expect(notas[0]).toMatchObject({ chave: "3".repeat(44), cnpj: "12345678000199", data: "2026-12-10", quantidade: 12, custo: 10 });
    const c = cobrirComNotas(20, notas);
    expect(c.usos.map((u) => [u.numero, u.qtdUsada, u.valorUsado])).toEqual([["100", 12, 120], ["90", 8, 76]]);
    expect(c).toMatchObject({ coberta: 20, falta: 0, valor: 196 });
    expect(cobrirComNotas(100, notas)).toMatchObject({ coberta: 92, falta: 8 });
    expect(cobrirComNotas(5, undefined)).toMatchObject({ usos: [], coberta: 0, falta: 5, valor: 0 });
    expect(cobrirComNotas(0.333, [notas[0]]).usos[0].qtdUsada).toBe(0.333);
    // chave que não tem 44 dígitos não é chave
    expect(lerNotas([nota({ chave_nfe: "123" })]).get("1")![0].chave).toBe("");
  });

  it("o crédito vale só para a quantidade coberta por nota", () => {
    const notas = lerNotas([nota({ ordem: 1 })]); // 12 unidades com nota, estoque de 20
    const [i] = montarInventario([item({})], "PRESUMIDO", "SEM_IMPOSTO", apoio, undefined, notas);
    expect(i).toMatchObject({ quantidade: 20, qtdCoberta: 12, valor: 180, base: 108, credito: 9.99, situacao: "ELEGIVEL", ultimaNota: "100", ultimaEntrada: "2026-12-10" });
    expect(i.pendencias[0]).toMatch(/cobrem 12 de 20/);
    const [semNota] = montarInventario([item({ codigo: 2 })], "PRESUMIDO", "SEM_IMPOSTO", apoio, undefined, notas);
    expect(semNota).toMatchObject({ qtdCoberta: 0, base: 0, credito: 0, situacao: "CONFERIR" });
    expect(semNota.pendencias.join()).toMatch(/Sem nota de compra/);
    // sem a consulta de notas, vale a regra antiga
    const [antigo] = montarInventario([item({ ultima_nota: 7 })], "PRESUMIDO", "SEM_IMPOSTO", apoio);
    expect(antigo).toMatchObject({ qtdCoberta: null, notas: [], base: 180, ultimaNota: "7" });
  });

  it("custo das notas: valor do item é a soma das notas usadas mais a parte sem nota pelo cadastro", () => {
    const notas = lerNotas([nota({ ordem: 1 }), nota({ ordem: 2, numero_nota: 90, quantidade: 5, custo_unitario: 8 })]);
    const [i] = montarInventario([item({})], "PRESUMIDO", "NOTAS", apoio, undefined, notas);
    // 12 x 10 + 5 x 8 = 160 com nota; 3 sem nota pelo custo com imposto (11) = 33
    expect(i).toMatchObject({ qtdCoberta: 17, valor: 193, base: 160, credito: 14.8 });
    expect(i.custo).toBeCloseTo(9.65, 6);
    const memoria = linhasMemoriaNotas([i]);
    expect(memoria.map((l) => [l["Nº da nota"], l["Qtd usada"], l["Base do crédito"], l["Chave de acesso"]])).toEqual([["100", 12, 120, "3".repeat(44)], ["90", 5, 40, "3".repeat(44)]]);
    expect(memoria.reduce((s, l) => s + Number(l["Base do crédito"]), 0)).toBe(i.base);
    expect(resumirInventario([i])).toMatchObject({ baseElegivel: 160, creditoElegivel: 14.8 });
  });

  it("lê as notas do WebSac como o proxy as devolve", () => {
    const notas = lerNotas(saida.inventario_notas);
    expect(notas.get("1")!.map((n) => [n.numero, n.quantidade, n.custo, n.cnpj, n.chave.length])).toEqual([["9101", 12, 10.5, "11222333000144", 44], ["9100", 24, 10, "11222333000144", 44]]);
  });
});
