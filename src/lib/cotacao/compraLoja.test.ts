import { describe, expect, it } from "vitest";
import { lerEmbalagem, normalizarParametros, sugerirLojaToda, sugerirReposicao, tendenciaVendas, vendaPorDia } from "./compraLoja";

const P = { coberturaDias: 15, leadTimeDias: 3, segurancaDias: 2 };

describe("sugestão de reposição", () => {
  it("compra venda/dia × (lead time + cobertura + segurança) − estoque", () => {
    const r = sugerirReposicao(10, 50, P);
    expect(r.alvo).toBe(200);
    expect(r.pontoPedido).toBe(50);
    expect(r.sugestao).toBe(150);
    expect(r.coberturaAtual).toBe(5);
    expect(r.motivo).toBe("comprar");
  });
  it("arredonda para caixa fechada quando a embalagem é conhecida", () => {
    const r = sugerirReposicao(10, 50, P, 12);
    expect(r.caixas).toBe(13);
    expect(r.sugestao).toBe(156);
  });
  it("não sugere compra quando o estoque cobre nem quando não há venda", () => {
    expect(sugerirReposicao(10, 200, P)).toMatchObject({ sugestao: 0, motivo: "estoque_cobre" });
    expect(sugerirReposicao(0, 0, P)).toMatchObject({ sugestao: 0, motivo: "sem_venda", coberturaAtual: null });
  });
  it("estoque negativo ou desconhecido conta como zero", () => {
    expect(sugerirReposicao(2, -30, P).sugestao).toBe(40);
    expect(sugerirReposicao(2, null, P).sugestao).toBe(40);
  });
  it("parâmetros viram dias inteiros dentro do limite", () => {
    expect(normalizarParametros({ coberturaDias: 12.9, leadTimeDias: -4, segurancaDias: 999 })).toEqual({ coberturaDias: 12, leadTimeDias: 0, segurancaDias: 180 });
  });
});

describe("venda por dia", () => {
  it("divide o vendido pelos dias lidos, juntando códigos com zeros à esquerda", () => {
    const r = vendaPorDia(new Map([
      ["2026-12-08", [{ cod: "0123", quantidade: 6 }, { codigo: 9, qtd: "1,5" }]],
      ["2026-12-09", [{ codigo: "123", quantidade: 4 }]],
    ]));
    expect(r.dias).toBe(2);
    expect(r.porCodigo.get("123")).toBe(5);
    expect(r.porCodigo.get("9")).toBe(0.75);
  });
});

describe("embalagem", () => {
  it("só vale quando é maior que 1", () => {
    expect(lerEmbalagem({ qtd_embalagem: "12" })).toBe(12);
    expect(lerEmbalagem({ fator_embalagem: 1 })).toBeNull();
    expect(lerEmbalagem({})).toBeNull();
  });
});

describe("loja toda", () => {
  const produtos = [
    { codigo: "1", ean: "789", descricao: "ARROZ", categoria: "MERCEARIA", estoque: 500 },
    { codigo: "2", ean: "", descricao: "FEIJAO", categoria: "MERCEARIA", estoque: 0 },
    { codigo: "3", ean: "", descricao: "SEM VENDA", categoria: "BAZAR", estoque: 0 },
  ];
  it("usa o estoque dinâmico quando existe e só lista o que precisa comprar", () => {
    const r = sugerirLojaToda(produtos, new Map([["1", 10], ["2", 1]]), new Map([["1", 20]]), P);
    expect(r.map((x) => [x.codigo, x.reposicao.sugestao, x.dinamico])).toEqual([["1", 180, true], ["2", 20, false]]);
  });
  it("pelo estoque do sistema, o dinâmico é ignorado", () => {
    const r = sugerirLojaToda(produtos, new Map([["1", 10], ["2", 1]]), new Map([["1", 20]]), P, "sistema");
    expect(r.map((x) => [x.codigo, x.reposicao.sugestao, x.dinamico])).toEqual([["2", 20, false]]);
  });
  it("com estoque do sistema suficiente e sem dinâmico, o produto fica fora", () => {
    expect(sugerirLojaToda(produtos, new Map([["1", 10]]), new Map(), P)).toEqual([]);
  });
});

describe("tendência de venda", () => {
  const dia = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
  it("compara os 7 dias mais recentes com os anteriores", () => {
    const dias = new Map<string, unknown[]>();
    for (let n = 1; n <= 14; n++) dias.set(dia(n), [{ codigo: "1", quantidade: n <= 7 ? 10 : 15 }, { codigo: "2", quantidade: n <= 7 ? 0 : 3 }]);
    const t = tendenciaVendas(dias);
    expect(t.get("1")).toBeCloseTo(0.5);
    expect(t.has("2")).toBe(false);
  });
  it("sem 7 dias anteriores não há tendência", () => {
    const dias = new Map<string, unknown[]>();
    for (let n = 1; n <= 10; n++) dias.set(dia(n), [{ codigo: "1", quantidade: 5 }]);
    expect(tendenciaVendas(dias).size).toBe(0);
  });
});
