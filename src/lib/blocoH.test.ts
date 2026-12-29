import { describe, expect, it } from "vitest";
import { decimal, gerarBlocoH, limparTexto, siglaUnidade } from "@/lib/blocoH";
import type { ItemInventario } from "@/lib/inventarioAbertura";

const item = (p: Partial<ItemInventario>): ItemInventario => ({
  uid: "u", loja: "1", codigo: "10", ean: "7894900011517", descricao: "COCA 2L", m1: "BEBIDAS", m2: "", ncm: "22021000", unidade: "0",
  quantidade: 55, saldoDeAgora: false, dinamico: false, custo: 6.5, valor: 357.5, regimeHoje: "MONOFASICO", origemHoje: "erp",
  ultimaNota: "1", ultimaEntrada: "2026-12-20", ultimoFornecedor: "F", notas: [], qtdCoberta: null, compraSemTributo: false, pendencias: [], situacao: "FORA", motivo: "", base: 0, credito: 0, ...p,
});
const unidades = new Map<string, Record<string, unknown>>([["0", { id: 0, descricao: "UN" }], ["4", { id: 4, descricao: "Kg" }]]);

describe("Bloco H", () => {
  it("formata texto, decimais e unidade", () => {
    expect(limparTexto("  AÇÚCAR | CRISTAL\t5kg ")).toBe("ACUCAR CRISTAL 5kg");
    expect(decimal(1234.5, 2)).toBe("1234,50");
    expect(siglaUnidade("4", unidades)).toEqual({ sigla: "KG", padrao: false });
    expect(siglaUnidade("cx", undefined)).toEqual({ sigla: "CX", padrao: false });
    expect(siglaUnidade("9", unidades)).toEqual({ sigla: "UN", padrao: true });
  });

  it("gera H001, H005, H010 e H990 no leiaute do guia", () => {
    const r = gerarBlocoH([
      item({}),
      item({ codigo: "12", descricao: "PATINHO KG", ean: "212", ncm: "02013000", unidade: "4", quantidade: 12.3456, custo: 31.123456 }),
      item({ codigo: "13", quantidade: -2 }),
      item({ codigo: "14", custo: null }),
      item({ codigo: "15", quantidade: 0 }),
    ], { data: "2026-12-31", codCta: "1.1.03.01", incluirCadastro: false, unidades });
    const linhas = r.texto.split("\r\n");
    expect(linhas).toEqual([
      "|H001|0|",
      "|H005|31122026|741,75|01|",
      "|H010|10|UN|55,000|6,500000|357,50|0|||1.1.03.01||",
      "|H010|12|KG|12,346|31,123456|384,25|0|||1.1.03.01||",
      "|H990|5|",
      "",
    ]);
    expect(r).toMatchObject({ itens: 2, valor: 741.75, linhas: 5, fora: { negativos: 1, semCusto: 1, zerados: 1 }, unidadePadrao: 0, semNcm: 0 });
  });

  it("VL_INV é a soma dos VL_ITEM e cada H010 tem 11 campos", () => {
    const itens = Array.from({ length: 40 }, (_, k) => item({ codigo: String(100 + k), quantidade: 3.333, custo: 1.111111 + k / 7 }));
    const r = gerarBlocoH(itens, { data: "2026-12-31", codCta: "", incluirCadastro: false });
    const h010 = r.texto.split("\r\n").filter((l) => l.startsWith("|H010|"));
    expect(h010).toHaveLength(40);
    for (const l of h010) expect(l.split("|")).toHaveLength(13); // 11 campos + as duas pontas
    const soma = h010.reduce((s, l) => s + Math.round(Number(l.split("|")[6].replace(",", ".")) * 100), 0);
    const h005 = r.texto.split("\r\n")[1].split("|");
    expect(Math.round(Number(h005[3].replace(",", ".")) * 100)).toBe(soma);
    expect(r.texto.split("\r\n").filter(Boolean).pop()).toBe("|H990|43|");
    expect(r.unidadePadrao).toBe(40);
  });

  it("com cadastro, traz 0190 e 0200 antes do bloco; sem itens, H005 zerado", () => {
    const r = gerarBlocoH([item({}), item({ codigo: "12", descricao: "QUEIJO | MUÇARELA", ean: "x", ncm: "0406", unidade: "4" })],
      { data: "2026-12-31", codCta: "", incluirCadastro: true, unidades });
    expect(r.texto.split("\r\n").slice(0, 4)).toEqual([
      "|0190|KG|QUILOGRAMA|",
      "|0190|UN|UNIDADE|",
      "|0200|10|COCA 2L|7894900011517||UN|00|22021000||22||||",
      "|0200|12|QUEIJO MUCARELA|||KG|00|||||||",
    ]);
    expect(r.semNcm).toBe(1);
    const vazio = gerarBlocoH([item({ quantidade: 0 })], { data: "2026-12-31", codCta: "", incluirCadastro: true });
    expect(vazio.texto).toBe("|H001|0|\r\n|H005|31122026|0,00|01|\r\n|H990|3|\r\n");
  });

  it("não repete o mesmo código", () => {
    const r = gerarBlocoH([item({}), item({ loja: "2" })], { data: "2026-12-31", codCta: "", incluirCadastro: false });
    expect(r.itens).toBe(1);
  });
});
