import { describe, expect, it } from "vitest";
import { expandirDescricao, familiaLivre, familiaProduto, podeSelecionarFamilia } from "../../supabase/functions/sugerir-encarte/familia";

const produto = (codigo: string, descricao: string, extra = {}) =>
  ({ codigo, descricao, secao: "", grupo: "", subgrupo: "", ...extra });

describe("famílias na sugestão de encarte", () => {
  it("não seleciona Ypê neutro e clear no mesmo encarte, nem no relaxamento", () => {
    const neutro = familiaProduto(produto("14464", "YPE DETERG NEUTRO 500 ML"));
    const clear = familiaProduto(produto("14460", "YPE DETERG CLEAR 500 ML"));
    const usadas = new Set([neutro]);
    expect(neutro).toBe("tipo:DETERGENTE");
    for (let nivel = 0; nivel < 8; nivel++) expect(podeSelecionarFamilia(clear, usadas)).toBe(false);
  });
  it("não combina papel higiênico Duetto e Mili entre capa e verso", () => {
    const capa = familiaProduto(produto("25394", "PAPEL.HIG DUETTO NEUTRO FD 30M L+ P- C/12"));
    const verso = familiaProduto(produto("10122", "MILI PAPEL HIG 60M FS NEUTRO 16R (6)"));
    expect(capa).toBe("tipo:PAPEL HIGIENICO");
    expect(podeSelecionarFamilia(verso, new Set([capa]))).toBe(false);
    expect(podeSelecionarFamilia("tipo:DETERGENTE", new Set([capa]))).toBe(true);
  });
  it("bloqueia também família cadastrada de produtos fixos", () => {
    const fixo = familiaProduto(produto("1", "Arroz", { familia: "Arroz Branco" }));
    const candidato = familiaProduto(produto("2", "Outra marca", { familia: "ARROZ BRANCO" }));
    expect(podeSelecionarFamilia(candidato, new Set([fixo]))).toBe(false);
  });
  it("usa subgrupo e categoria quando não há família explícita", () => {
    expect(familiaProduto(produto("1", "Produto", { secao: "Mercearia", subgrupo: "Café" })))
      .toBe("subgrupo:MERCEARIA:CAFE");
    expect(familiaProduto(produto("2", "Produto", { grupo: "OUTROS" }), "Feijão"))
      .toBe("categoria::FEIJAO");
  });
  it("produto sem classificação usa o tipo da descrição e continua elegível", () => {
    const lata = familiaProduto(produto("1", "CERV ANTARCTICA PILSEN LATA 350ML", { secao: "Bebidas" }));
    const garrafa = familiaProduto(produto("2", "CERVEJA BRAHMA 600ML RT", { secao: "Bebidas" }));
    const refri = familiaProduto(produto("3", "REFRI COCA COLA 2L PET", { secao: "Bebidas" }));
    expect(lata).toBe("desc:BEBIDAS:CERVEJA");
    expect(garrafa).toBe(lata);
    expect(podeSelecionarFamilia(refri, new Set([lata]))).toBe(true);
    expect(expandirDescricao("MILI PAPEL HIG 60M")).toBe("MILI PAPEL HIGIENICO 60M");
  });
  it("respeita onde a loja proíbe repetir família", () => {
    const usadas = new Set(["tipo:DETERGENTE", "capa|tipo:PAPEL HIGIENICO"]);
    expect(familiaLivre("tipo:DETERGENTE", "verso", "encarte", usadas)).toBe(false);
    expect(familiaLivre("tipo:PAPEL HIGIENICO", "capa", "face", usadas)).toBe(false);
    expect(familiaLivre("tipo:PAPEL HIGIENICO", "verso", "face", usadas)).toBe(true);
    expect(familiaLivre("tipo:DETERGENTE", "verso", "desligado", usadas)).toBe(true);
  });
});
