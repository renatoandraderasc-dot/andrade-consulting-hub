import { describe, expect, it } from "vitest";
import { chaveCodigo, coberturaAposPedido, lerParametros, margemPrevista, sugerirCompra, variacaoCusto } from "./sugestao";

describe("sugestão de compra", () => {
  it("sugere venda média por dia × dias de cobertura − estoque, arredondando para cima", () => {
    const s = sugerirCompra({ venda28d: 280, vendaSemanas: [70, 70, 70, 70], estoque: 55 }, 30);
    expect(s).toMatchObject({ vendaDia: 10, vendaSemana: 70, necessidade: 300, sugestao: 245, coberturaAtual: 5.5, tendencia: 0, motivo: "ok" });
    expect(sugerirCompra({ venda28d: 26, vendaSemanas: [2, 3, 7, 14], estoque: 4 }, 30).sugestao).toBe(24); // 27,86 − 4 = 23,86
  });
  it("estoque que já cobre o período zera a sugestão; estoque negativo conta como zero", () => {
    expect(sugerirCompra({ venda28d: 28, vendaSemanas: [7, 7, 7, 7], estoque: 100 }, 30)).toMatchObject({ sugestao: 0, motivo: "estoque_cobre", coberturaAtual: 100 });
    expect(sugerirCompra({ venda28d: 28, vendaSemanas: [7, 7, 7, 7], estoque: -12 }, 30)).toMatchObject({ sugestao: 30, coberturaAtual: 0 });
  });
  it("produto sem venda não recebe sugestão nem cobertura", () => {
    expect(sugerirCompra({ venda28d: 0, vendaSemanas: [0, 0, 0, 0], estoque: 8 }, 30)).toMatchObject({ sugestao: 0, coberturaAtual: null, tendencia: null, motivo: "sem_venda" });
  });
  it("tendência compara a última semana com a média das três anteriores", () => {
    expect(sugerirCompra({ venda28d: 50, vendaSemanas: [10, 10, 10, 20], estoque: 0 }, 7).tendencia).toBe(1);
    expect(sugerirCompra({ venda28d: 35, vendaSemanas: [10, 10, 10, 5], estoque: 0 }, 7).tendencia).toBe(-0.5);
    expect(sugerirCompra({ venda28d: 5, vendaSemanas: [0, 0, 0, 5], estoque: 0 }, 7).tendencia).toBeNull();
  });
  it("dias de cobertura inválido vira 1 dia, nunca sugestão negativa", () => {
    expect(sugerirCompra({ venda28d: 280, vendaSemanas: [70, 70, 70, 70], estoque: 0 }, 0).sugestao).toBe(10);
  });
  it("cobertura depois do pedido, variação de custo e margem prevista", () => {
    expect(coberturaAposPedido(55, 245, 10)).toBe(30);
    expect(coberturaAposPedido(-5, 20, 10)).toBe(2);
    expect(coberturaAposPedido(10, 10, 0)).toBeNull();
    expect(variacaoCusto(21, 20)).toBeCloseTo(0.05);
    expect([variacaoCusto(21, null), variacaoCusto(null, 20), variacaoCusto(21, 0)]).toEqual([null, null, null]);
    expect(margemPrevista(21, 30)).toBeCloseTo(0.3);
    expect(margemPrevista(21, null)).toBeNull();
  });
  it("lê a linha do relatório da ponte (texto ou número) e casa o código sem zeros à esquerda", () => {
    const p = lerParametros({ codigo: 79129, estoque: "40.000", custo_atual: "22.00", preco_venda: null, qtd_comprada_30d: "23", valor_comprado_30d: 496, entradas_30d: "2", ultima_compra_data: "2026-12-03T03:00:00.000Z", ultima_compra_qtd: 3, ultimo_custo: "22", ultimo_fornecedor: "Atacado A", venda_sem1: 14, venda_sem2: 7, venda_sem3: 3, venda_sem4: 2, venda_28d: "26", dias_com_venda_28d: 5, venda_90d: 76, ultima_venda: "2026-12-07" });
    expect(p).toMatchObject({ codigo: "79129", estoque: 40, custoAtual: 22, precoVenda: null, qtdComprada30d: 23, entradas30d: 2, ultimaCompraData: "2026-12-03", ultimoCusto: 22, vendaSemanas: [2, 3, 7, 14], venda28d: 26, ultimaVenda: "2026-12-07" });
    expect([chaveCodigo("079129"), chaveCodigo(" 79129 "), chaveCodigo("0"), chaveCodigo("")]).toEqual(["79129", "79129", "0", ""]);
  });
});
