import { describe, expect, it } from "vitest";
import { compactarPosicao, expandirPosicao, lerResumoPosicao, linhasPosicao, montarPosicao, nomeAba, resumirPosicao } from "@/lib/inventarioPosicao";

describe("posição de estoque guardada", () => {
  // formatos reais das pontes: Director (estoque, custo, departamento), iShop (custo_medio, ean, secao) e VR (estoque_atual)
  const dados = [
    { codigo: 13, descricao: "CAR SUI PICANHA kg", codigo_barras: "", departamento: "ACOUGUE", estoque: -0.503, custo: 21.9, valor_estoque: -11.02 },
    { codigo: 14, descricao: "CAR SUI JOELHO kg", codigo_barras: "789", departamento: "ACOUGUE", estoque: 11.026, custo: 18.5 },
    { codigo: 15, descricao: "MIX LEGUMES un", departamento: "HORTFRUT", estoque: 0, custo: 4 },
    { codigo: "0016", descricao: "CERVEJA", ean: "7891", secao: "BEBIDAS", estoque: "24", custo_medio: "3,10" },
    { codigo: 17, descricao: "SEM CUSTO", estoque_atual: 2, custo: 0 },
    { descricao: "SEM CODIGO", estoque: 5 },
  ];
  it("fica só com saldo diferente de zero e calcula o valor do saldo positivo com custo", () => {
    const itens = montarPosicao(dados);
    expect(itens.map((i) => i.codigo)).toEqual(["13", "14", "0016", "17"]);
    expect(itens[0]).toMatchObject({ estoque: -0.503, custo: 21.9, valor: 0, departamento: "ACOUGUE" });
    expect(itens[1]).toMatchObject({ ean: "789", valor: 203.98 });
    expect(itens[2]).toMatchObject({ ean: "7891", departamento: "BEBIDAS", estoque: 24, custo: 3.1, valor: 74.4 });
    expect(itens[3]).toMatchObject({ custo: null, valor: 0 });
    expect(resumirPosicao(itens)).toEqual({ itens: 4, positivos: 3, negativos: 1, semCusto: 1, valor: 278.38 });
  });
  it("resposta com várias lojas: fica só com a loja do Hub", () => {
    const multi = [{ id_loja: 1, codigo: 1, estoque: 5 }, { id_loja: 2, codigo: 1, estoque: 7 }, { id_loja: "002", codigo: 2, estoque: 1 }];
    expect(montarPosicao(multi, "2").map((i) => i.estoque)).toEqual([7, 1]);
    expect(montarPosicao(multi, "0")).toHaveLength(3); // loja-grupo ou sem código: tudo
    expect(montarPosicao(multi, "9")).toHaveLength(3); // código que não está na resposta: não filtra
    expect(montarPosicao([{ id_loja: 1, codigo: 1, estoque: 5 }], "2")).toHaveLength(1); // uma loja só: não filtra
  });
  it("guarda compactado e lê de volta igual", () => {
    const itens = montarPosicao(dados);
    expect(expandirPosicao(JSON.parse(JSON.stringify(compactarPosicao(itens))))).toEqual(itens);
    expect(expandirPosicao("x")).toEqual([]);
    expect(expandirPosicao([["", "", "", "", 1], "x", [1, "", "A", "", "abc"]])).toEqual([]);
    expect(lerResumoPosicao({ itens: 3, valor: "10.5" })).toEqual({ itens: 3, positivos: 0, negativos: 0, semCusto: 0, valor: 10.5 });
    expect(linhasPosicao(itens)[3]).toMatchObject({ "Código": "17", "Custo unitário": "", "Valor": 0 });
  });
  it("nome de aba do Excel: 31 caracteres, sem caracteres proibidos e sem repetir", () => {
    const usados = new Set<string>(["resumo"]);
    expect(nomeAba("Galpão da Cerveja — Rede (3 lojas) / Matriz", usados)).toBe("Galpão da Cerveja — Rede (3 loj");
    expect(nomeAba("Galpão da Cerveja — Rede (3 lojas) : Filial", usados)).toBe("Galpão da Cerveja — Rede (3 l 2");
    expect(nomeAba("Resumo", usados)).toBe("Resumo 2");
    expect(nomeAba("[]", usados)).toBe("Loja");
  });
});
