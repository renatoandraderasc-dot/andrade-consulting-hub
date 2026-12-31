import { describe, expect, it } from "vitest";
import { montarInventario, resumirInventario, type ItemInventario } from "@/lib/inventarioAbertura";
import { candidatosContar, candidatosNegativos, listaComEscolha, montarEstudo, valorNegativo } from "@/lib/inventarioEstudo";

const linha = (codigo: number, estoque: number, custo: number | null, ncm: string, depto: string) => ({
  codigo, descricao: `PRODUTO ${codigo}`, ean: `789${codigo}`, ncm, estoque_na_data: estoque, custo_sem_imposto: custo, custo_com_imposto: custo,
  mercadologico1: depto, ultima_nota: "123", ultima_entrada: `2026-0${(codigo % 9) + 1}-10`,
});
const dados = [
  linha(1, 10, 50, "24022000", "TABACARIA"), linha(2, 20, 10, "33051000", "PERFUMARIA"), linha(3, 5, 8, "10063021", "MERCEARIA"),
  linha(4, 100, 3, "19053100", "MERCEARIA"), linha(5, 7, 30, "22030000", "BEBIDAS"), linha(6, 9, 12, "04012010", "FRIOS"),
  linha(7, 30, 4, "19059090", "PADARIA"), linha(8, -4, 25, "02013000", "ACOUGUE"), linha(9, -10, 2, "07020000", "HORTIFRUTI"),
  linha(10, -1, null, "02071200", "ACOUGUE"), linha(11, 3, null, "19053100", "MERCEARIA"),
];
const opcoes = (contar: ItemInventario[], negativos: ItemInventario[]) => ({
  loja: "Loja Teste", data: "2026-12-30", dataInventario: "2026-12-31", consultadoEm: "2026-12-30T15:00:00Z",
  regimeNome: "Lucro Real", criterioValor: "Custo sem imposto", quantidadeNome: "estoque do sistema", semCredito: false, contar, negativos,
});

describe("estudo do crédito de CBS sobre o estoque", () => {
  for (const regime of ["REAL", "PRESUMIDO", "SIMPLES"] as const) {
    it(`mantém os totais iguais aos cartões da tela (${regime})`, () => {
      const itens = montarInventario(dados, regime, "SEM_IMPOSTO");
      const resumo = resumirInventario(itens);
      const e = montarEstudo(itens, resumo, opcoes([], []));
      expect(e.resumo).toBe(resumo);
      const soma = (v: number[]) => Math.round(v.reduce((s, x) => s + x, 0) * 100) / 100;
      expect(soma(e.situacoes.map((s) => s.valor))).toBe(resumo.valorInventario);
      expect(soma(e.departamentos.map((d) => d.valor))).toBe(resumo.valorInventario);
      expect(soma(e.grupos.map((g) => g.credito))).toBe(soma([resumo.creditoElegivel, resumo.creditoConferir]));
      expect(e.itensPositivos).toBe(itens.filter((i) => i.quantidade > 0).length);
    });
  }

  it("desmarcar um produto esconde a linha, chama o próximo da ordem e não muda os totais", () => {
    const itens = montarInventario(dados, "REAL", "SEM_IMPOSTO");
    const resumo = resumirInventario(itens);
    const cand = candidatosContar(itens);
    expect(cand.map((i) => i.codigo).slice(0, 5)).toEqual(["1", "4", "5", "2", "7"]);
    const escolha = listaComEscolha(cand, new Set([cand[1].uid]));
    expect(escolha.visiveis.map((i) => i.codigo)).toEqual(["1", "5", "2", "7", "6"]);
    expect(escolha.linhas.filter((l) => !l.marcado).map((l) => l.item.codigo)).toEqual(["4"]);
    const todos = montarEstudo(itens, resumo, opcoes(listaComEscolha(cand, new Set()).visiveis, []));
    const semUm = montarEstudo(itens, resumo, opcoes(escolha.visiveis, []));
    expect({ ...semUm, contar: [] }).toEqual({ ...todos, contar: [] });
  });

  it("ordena os negativos pelo valor em módulo e soma só os que têm custo", () => {
    const itens = montarInventario(dados, "REAL", "SEM_IMPOSTO");
    const neg = candidatosNegativos(itens);
    expect(neg.map((i) => i.codigo)).toEqual(["8", "9", "10"]);
    expect(neg.map(valorNegativo)).toEqual([100, 20, 0]);
    const e = montarEstudo(itens, resumirInventario(itens), opcoes([], neg));
    expect(e.valorNegativos).toBe(120);
    expect(e.resumo.negativos).toBe(3);
  });
});
