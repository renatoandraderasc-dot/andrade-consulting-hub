import { describe, expect, it } from "vitest";
import {
  PARAMETROS_PADRAO, calcularFds, estaSelecionada, normalizarFds, normalizarMargemVenda,
  precoTerminacao9, resumirFds, resumirMargemVenda, selecionadasParaEnvio,
} from "@/lib/margens";

const item = (extra: Record<string, unknown> = {}) => normalizarFds([{
  codigo: "1", descricao: "ARROZ", curva: "C2", volume: 90, pct_vendas_em_oferta: 5,
  custo: 4, preco_atual: 5, margem_venda_atual: 20, em_oferta: "NAO", ...extra,
}])[0];

describe("fim de semana", () => {
  it("sobe o preço para a terminação ,x9 (5,43 vira 5,49)", () => {
    expect(precoTerminacao9(5.43)).toBe(5.49);
    expect(precoTerminacao9(5.41)).toBe(5.49);
    expect(precoTerminacao9(12.01)).toBe(12.09);
  });

  it("soma os pontos do nível na margem e calcula o preço pelo custo", () => {
    const l = calcularFds(item(), PARAMETROS_PADRAO);
    expect(l.margemFds).toBe(23);              // 20 + 3 pontos do nível C
    expect(l.precoFds).toBe(5.19);             // 4 / 0,77 = 5,1948 → 5,19
    expect(l.diferenca).toBe(0.19);
    expect(l.diferencaPct).toBeCloseTo(3.8, 5);
    expect(calcularFds(item({ curva: "B1" }), PARAMETROS_PADRAO).margemFds).toBe(22);
    expect(calcularFds(item({ curva: "D4" }), PARAMETROS_PADRAO).margemFds).toBe(25);
  });

  it("deixa o preço vazio quando a margem chega a 95", () => {
    expect(calcularFds(item({ margem_venda_atual: 92 }), PARAMETROS_PADRAO).precoFds).toBeNull();
  });

  it("define o status na ordem das regras", () => {
    const s = (extra: Record<string, unknown>) => calcularFds(item(extra), PARAMETROS_PADRAO).status;
    expect(s({ em_oferta: "SIM", pct_vendas_em_oferta: 80 })).toBe("Fora: em oferta");
    expect(s({ pct_vendas_em_oferta: 21 })).toBe("Fora: item de oferta");
    expect(s({ pct_vendas_em_oferta: 20 })).toBe("Entra");
    expect(s({ preco_atual: 3.5 })).toBe("Fora: margem negativa");
    expect(s({ curva: "D1" })).toBe("Entra");
    expect(s({ curva: "B3" })).toBe("Avaliar");
  });

  it("marca só as linhas Entra, respeitando a escolha manual", () => {
    const entra = calcularFds(item(), PARAMETROS_PADRAO);
    const avaliar = calcularFds(item({ curva: "B1" }), PARAMETROS_PADRAO);
    expect(estaSelecionada(entra, new Map())).toBe(true);
    expect(estaSelecionada(avaliar, new Map())).toBe(false);
    expect(estaSelecionada(entra, new Map([[entra.uid, false]]))).toBe(false);
    expect(estaSelecionada(avaliar, new Map([[avaliar.uid, true]]))).toBe(true);
  });

  it("envia só o que está marcado nos departamentos deixados no filtro", () => {
    const bebida = calcularFds(item({ codigo: "1", departamento: "BEBIDAS" }), PARAMETROS_PADRAO);
    const limpeza = calcularFds(item({ codigo: "2", departamento: "LIMPEZA" }), PARAMETROS_PADRAO);
    const linhas = [bebida, limpeza];
    // Sem departamento escolhido valem todos os marcados.
    expect(selecionadasParaEnvio(linhas, new Map(), []).map((l) => l.codigo)).toEqual(["1", "2"]);
    // Tirar LIMPEZA do filtro tira os produtos dela do envio, mesmo marcados.
    expect(selecionadasParaEnvio(linhas, new Map(), ["BEBIDAS"]).map((l) => l.codigo)).toEqual(["1"]);
    expect(selecionadasParaEnvio(linhas, new Map([[limpeza.uid, true]]), ["BEBIDAS"]).map((l) => l.codigo)).toEqual(["1"]);
    // Desmarcado à mão não vai, mesmo com o departamento na tela.
    expect(selecionadasParaEnvio(linhas, new Map([[bebida.uid, false]]), ["BEBIDAS"])).toEqual([]);
  });

  it("estima o ganho de um fim de semana", () => {
    const r = resumirFds([calcularFds(item(), PARAMETROS_PADRAO)], 90);
    expect(r.ganho).toBeCloseTo(0.38, 5);      // 0,19 × 90 ÷ 90 × 2
    expect(r.aumentoMedio).toBeCloseTo(3.8, 5);
  });
});

describe("margem sobre venda", () => {
  it("faz a média simples só dos itens OK e conta as situações", () => {
    const itens = normalizarMargemVenda([
      { codigo: "1", descricao: "A", margem_venda_vigente: 20, situacao: "OK" },
      { codigo: "2", descricao: "B", margem_venda_vigente: 30, situacao: "ok" },
      { codigo: "3", descricao: "C", margem_venda_vigente: 90, situacao: "EM OFERTA" },
      { codigo: "4", descricao: "D", margem_venda_vigente: 0, situacao: "CUSTO ZERADO" },
      { codigo: "5", descricao: "E", margem_venda_vigente: -5, situacao: "MARGEM NEGATIVA" },
    ]);
    expect(resumirMargemVenda(itens)).toEqual({ itens: 5, margemMedia: 25, custoZerado: 1, margemNegativa: 1 });
  });
});
