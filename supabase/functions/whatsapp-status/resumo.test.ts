import { assertEquals } from "jsr:@std/assert@1";
import { codigosForaMix, custoMaior, margemNegativa, naoVendidos } from "./resumo.ts";
Deno.test("margem baixa só inclui margem abaixo de 0%", () => {
  const r = margemNegativa([{ codigo: 1, vendas: 10, lucro: -1, margem: -0.1 }, { codigo: 2, vendas: 10, lucro: 0, margem: 0 }, { codigo: 3, vendas: 10, lucro: 0.5, margem: 0.05 }]);
  assertEquals(r.map((x) => x.codigo), [1]);
});
Deno.test("produto de venda diária sem venda no dia é listado", () => {
  assertEquals(naoVendidos([{ codigo: 1, descricao: "A" }, { codigo: 2, descricao: "B" }], [{ codigo: 1, vendas: 5 }]).map((x) => x.codigo), [2]);
});
Deno.test("item mais caro que a última compra é listado", () => {
  const r = custoMaior([{ codproduto: 1, descricao: "A", custo: 11 }, { codproduto: 2, descricao: "B", custo: 10 }], new Map([[1, 10], [2, 10]]));
  assertEquals(r.map((x) => x.codproduto), [1]);
});

import { produtosFrequentes as pf } from "./resumo.ts";
Deno.test("produtosFrequentes: só quem vendeu em pelo menos 85% dos dias", () => {
  const v = (c: number) => ({ codigo: c, produto: `P${c}`, vendas: 1 });
  const dias = Array.from({ length: 20 }, (_, i) => [v(1), ...(i < 17 ? [v(2)] : []), ...(i < 16 ? [v(3)] : [])]);
  const r = pf(dias, 0.85).map((x) => x.codigo);
  if (JSON.stringify(r) !== "[1,2]") throw new Error(JSON.stringify(r));
});

import { linhas, produtoDe, somar, NOMES, num as n2 } from "./resumo.ts";
Deno.test("colunas em maiúsculas (Maninho) são reconhecidas", () => {
  const dia = linhas([{ CODIGO: 10, PRODUTO: "PAO FRANCES", VENDAS: 50, LUCRO: -5, CMV: 55, VOLUME: 3 }]);
  assertEquals(pf([dia, dia], 0.85).map((x) => [x.codigo, x.descricao]), [[10, "PAO FRANCES"]]);
  assertEquals(margemNegativa(dia).map((x) => x.codigo), [10]);
  assertEquals(naoVendidos([{ codigo: 10, descricao: "A" }], dia), []);
});
Deno.test("outros nomes de coluna: cod/valor/descricao e total_venda", () => {
  assertEquals(produtoDe({ cod: "7", descricao: "X", valor: "1.234,50", lucro: "123,45" }).vendas, 1234.5);
  assertEquals(somar(linhas([{ total_venda: 10, total_compra: 4 }, { Vendas: 5, Compras: 1 }]), NOMES.venda), 15);
  assertEquals(somar(linhas({ rows: [{ "Total Compra": 4 }, { COMPRAS: 1 }] }), NOMES.compra), 5);
  assertEquals(n2("R$ 1.000,00"), 1000);
});
Deno.test("margem calculada pelo lucro, mesmo com margem em % no relatório", () => {
  assertEquals(produtoDe({ codigo: 1, vendas: 100, lucro: -10, margem_pct: -10 }).margem, -0.1);
  assertEquals(produtoDe({ codigo: 1, vendas: 100, margem_pct: 20 }).margem, 0.2);
});

import { vendaDoDia } from "./resumo.ts";
Deno.test("venda do resumo vem da consulta na hora; a venda salva só vale para loja sem conexão", () => {
  assertEquals(vendaDoDia({ consultada: 500, porProduto: 480, salva: 900, semLigacao: false }), 500);
  assertEquals(vendaDoDia({ consultada: 0, porProduto: 480, salva: 900, semLigacao: false }), 480);
  assertEquals(vendaDoDia({ consultada: 0, porProduto: 0, salva: 900, semLigacao: false }), 0);
  assertEquals(vendaDoDia({ consultada: 0, porProduto: 0, salva: 900, semLigacao: true }), 900);
});

import { vendidosDoDia } from "./resumo.ts";
Deno.test("resumo compacto do dia mantém os mesmos produtos de venda diária", () => {
  const dia = linhas([{ CODIGO: 10, PRODUTO: "PAO", VENDAS: 50, CMV: 40 }, { CODIGO: 11, PRODUTO: "SEM VENDA", VENDAS: 0 }]);
  assertEquals(pf([vendidosDoDia(dia), vendidosDoDia(dia)], 0.85), pf([dia, dia], 0.85));
  assertEquals(vendidosDoDia(dia).length, 1);
});

Deno.test("produto fora do mix sai de vendidos com prejuízo e de não vendidos", () => {
  const fora = codigosForaMix([{ codigo: "0010" }, { codigo: "" }, { codigo: null }]);
  assertEquals([...fora], [10]);
  const neg = margemNegativa([{ codigo: 10, vendas: 10, lucro: -1 }, { codigo: 11, vendas: 10, lucro: -2 }]).filter((x) => !fora.has(x.codigo));
  assertEquals(neg.map((x) => x.codigo), [11]);
});
