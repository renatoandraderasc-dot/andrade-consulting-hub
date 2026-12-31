import { describe, it, expect } from "vitest";
import { aplicarDigitado, aprovarSugeridos, conferir, filtrarConferencia, indexarReferencias, montarConferencia, ncmDoFiscal, ncmValido, normalizarEan, planilhaAjustes, TODOS } from "@/lib/conferenciaCadastro";
import type { ItemInventario } from "@/lib/inventarioAbertura";

describe("código de barras", () => {
  it("fica só com dígitos e sem zeros à esquerda", () => {
    expect(normalizarEan("7891000100103")).toBe("7891000100103");
    expect(normalizarEan(" 0007891000100103 ")).toBe("7891000100103");
    expect(normalizarEan("789.1000-100103")).toBe("7891000100103");
  });
  it("completa para 12 quando sobram 11 dígitos", () => {
    expect(normalizarEan("036000291452")).toBe("036000291452");
    expect(normalizarEan("36000291452")).toBe("036000291452");
  });
  it("aceita 8 dígitos com verificador correto", () => expect(normalizarEan("96385074")).toBe("96385074"));
  it("recusa dígito verificador errado", () => {
    expect(normalizarEan("7891000100104")).toBeNull();
    expect(normalizarEan("96385075")).toBeNull();
  });
  it("recusa tamanhos fora de 8, 12 e 13", () => {
    for (const v of ["", null, "149", "1234567", "1234567890", "12345678901234"]) expect(normalizarEan(v)).toBeNull();
  });
  it("recusa códigos internos e de balança", () => {
    expect(normalizarEan("2000000000008")).toBeNull(); // 13 dígitos começando com 2, verificador correto
    expect(normalizarEan("20000004")).toBeNull();      // 8 dígitos começando com 2, verificador correto
    expect(normalizarEan("00000017")).toBeNull();      // código interno com zeros
  });
});

describe("NCM", () => {
  it("VR: junta ncm1, ncm2 e ncm3 com zeros à esquerda", () => {
    expect(ncmDoFiscal({ ncm1: 201, ncm2: 20, ncm3: 20 })).toBe("02012020");
    expect(ncmDoFiscal({ ncm1: 1601, ncm2: 0, ncm3: 0 })).toBe("16010000");
    expect(ncmDoFiscal({ ncm1: "2202", ncm2: "10", ncm3: null })).toBe("22021000");
  });
  it("demais sistemas: fiscal.ncm, como objeto ou texto JSON", () => {
    expect(ncmDoFiscal('{"ncm":"02101200","cst_pis":"06"}')).toBe("02101200");
    expect(ncmDoFiscal({ ncm: "2202.10.00" })).toBe("22021000");
  });
  it("loja que só tem idncm fica fora", () => expect(ncmDoFiscal('{ "idncm" : 1360, "codipi" : 7 }')).toBeNull());
  it("ignora vazio, zerado e diferente de 8 dígitos", () => {
    for (const f of [null, "", "não é json", [], { ncm: "" }, { ncm: "00000000" }, { ncm: "2202" }, { ncm: "220210001" }, { ncm1: 0, ncm2: 0, ncm3: 0 }, { ncm1: 12345, ncm2: 1, ncm3: 1 }]) {
      expect(ncmDoFiscal(f)).toBeNull();
    }
    expect(ncmValido("0201.20.20")).toBe("02012020");
    expect(ncmValido("0201")).toBeNull();
  });
});

const EAN = "7891000100103";
describe("situação", () => {
  it("Certo: todos os outros usam o mesmo NCM", () => {
    expect(conferir("22021000", EAN, [{ ncm: "22021000", qtd: 3 }])).toMatchObject({ situacao: "CERTO", sugerido: "22021000", concordam: 3, outros: 3, selo: "Forte" });
  });
  it("Confere em parte: um usa o mesmo e outro usa diferente", () => {
    expect(conferir("22021000", EAN, [{ ncm: "22021000", qtd: 1 }, { ncm: "22029900", qtd: 2 }])).toMatchObject({ situacao: "PARTE", sugerido: "22029900", concordam: 2, outros: 3, selo: "Forte" });
  });
  it("Divergente: nenhum usa o mesmo; um só cadastro dá sugestão Fraca", () => {
    expect(conferir("22021000", EAN, [{ ncm: "22029900", qtd: 1 }])).toMatchObject({ situacao: "DIVERGENTE", sugerido: "22029900", concordam: 1, selo: "Fraca" });
  });
  it("Sem referência: produto não achado em outro cadastro ou sem código de barras válido", () => {
    expect(conferir("22021000", EAN, undefined)).toMatchObject({ situacao: "SEM_REFERENCIA", sugerido: null, selo: null, outros: 0 });
    expect(conferir("22021000", null, [{ ncm: "22029900", qtd: 4 }])).toMatchObject({ situacao: "SEM_REFERENCIA", sugerido: null, outros: 0 });
  });
  it("NCM inválido: vazio ou malformado, mesmo com referência", () => {
    expect(conferir("", EAN, [{ ncm: "22029900", qtd: 2 }])).toMatchObject({ situacao: "INVALIDO", sugerido: "22029900", selo: "Forte" });
    expect(conferir("2202", EAN, undefined).situacao).toBe("INVALIDO");
    expect(conferir("00000000", EAN, undefined).situacao).toBe("INVALIDO");
  });
});

describe("empate", () => {
  it("mostra as opções e não sugere", () => {
    const c = conferir("22021000", EAN, [{ ncm: "22029900", qtd: 2 }, { ncm: "22021000", qtd: 2 }, { ncm: "22030000", qtd: 1 }]);
    expect(c).toMatchObject({ situacao: "PARTE", sugerido: null, selo: null, concordam: 2, outros: 5 });
    expect(c.empate).toEqual(["22021000", "22029900"]);
  });
  it("linha em empate não entra em Aprovar NCM sugerido", () => {
    const refs = indexarReferencias([{ ean: EAN, ncm: "22029900", qtd: 1 }, { ean: EAN, ncm: "22030000", qtd: 1 }]);
    const [l] = montarConferencia([item({ ncm: "22021000" })], refs);
    expect(aprovarSugeridos([l], refs)).toMatchObject({ ajustes: [], semSugestao: 1, jaIguais: 0 });
  });
});

function item(p: Partial<ItemInventario>): ItemInventario {
  return { uid: `u${p.codigo ?? "1"}`, loja: "1", codigo: "1", ean: EAN, descricao: "REFRIGERANTE 2L", m1: "BEBIDAS", m2: "", ncm: "22021000", unidade: "", quantidade: 1, saldoDeAgora: false, dinamico: false, custo: 5, valor: 5, regimeHoje: "TRIBUTADO", origemHoje: "erp", ultimaNota: "", ultimaEntrada: "", ultimoFornecedor: "", notas: [], qtdCoberta: null, compraSemTributo: false, pendencias: [], situacao: "FORA", motivo: "", base: 0, credito: 0, ...p };
}

describe("ajuste em massa", () => {
  const refs = indexarReferencias([{ ean: EAN, ncm: "22029900", qtd: 2 }, { ean: EAN, ncm: "22021000", qtd: 1 }]);
  const linhas = montarConferencia([item({ codigo: "1", ncm: "22021000" }), item({ codigo: "2", ncm: "22029900" }), item({ codigo: "3", ean: "149", ncm: "0201" })], refs);
  it("aprovar leva só quem tem sugestão diferente do NCM atual", () => {
    const r = aprovarSugeridos(linhas, refs);
    expect(r).toMatchObject({ semSugestao: 1, jaIguais: 1 });
    expect(r.ajustes).toEqual([expect.objectContaining({ codigo: "1", ncmAntigo: "22021000", ncmNovo: "22029900", concordam: 2, outros: 3, origem: "sugerido" })]);
  });
  it("NCM digitado precisa ter 8 dígitos", () => {
    expect(aplicarDigitado(linhas, "2202", refs)).toBeNull();
    expect(aplicarDigitado(linhas, "00000000", refs)).toBeNull();
    const r = aplicarDigitado(linhas, "22021000", refs)!;
    expect(r.jaIguais).toBe(1);
    expect(r.ajustes.map((a) => [a.codigo, a.origem, a.concordam])).toEqual([["2", "digitado", 1], ["3", "digitado", 0]]);
  });
  it("planilha grava código de barras e NCM como texto", () => {
    const ws = planilhaAjustes([{ uid: "u", codigo: "007", ean: "036000291452", descricao: "X", ncmAntigo: "02012020", ncmNovo: "02013000", concordam: 2, outros: 3, origem: "sugerido" }]);
    for (const c of ["A2", "B2", "D2", "E2"]) expect(ws[c]).toMatchObject({ t: "s", z: "@" });
    expect([ws.B2.v, ws.D2.v, ws.E2.v, ws.F2.v, ws.G2.v]).toEqual(["036000291452", "02012020", "02013000", "2 de 3", "Sugerido"]);
  });
  it("busca por código, código de barras, descrição e NCM", () => {
    const f = (busca: string) => filtrarConferencia(linhas, { busca, m1: TODOS, situacao: TODOS }).map((l) => l.item.codigo);
    expect(f("3")).toEqual(["3"]);
    expect(f("789100010")).toEqual(["1", "2"]);
    expect(f("refrig")).toEqual(["1", "2", "3"]);
    expect(f("2202.99")).toEqual(["1", "2"]);
    expect(filtrarConferencia(linhas, { busca: "", m1: TODOS, situacao: "INVALIDO" }).map((l) => l.item.codigo)).toEqual(["3"]);
  });
});
