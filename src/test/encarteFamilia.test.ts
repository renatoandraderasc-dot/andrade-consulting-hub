import { describe, expect, it } from "vitest";
import { familiaProduto, podeSelecionarFamilia } from "../../supabase/functions/sugerir-encarte/familia";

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
  it("deixa pendente produto sem família identificável em vez de arriscar duplicação", () => {
    expect(podeSelecionarFamilia(familiaProduto(produto("1", "Produto", { grupo: "OUTROS" })), new Set()))
      .toBe(false);
  });
});