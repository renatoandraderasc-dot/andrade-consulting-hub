import { describe, expect, it } from "vitest";
import {
  agruparPorFamilia, alternarSelecao, filtrarItens, filtrosIniciais, ganhoPorMercadologico,
  linhasExportacao, normalizarItens, ordenarPadrao, periodosPadrao, resumir, selecionadosNoFiltro,
} from "./oportunidadeFestas";

const linha = (o: Record<string, unknown>) => ({
  id_loja: 1, mercadologico1: "BEBIDAS", prioridade_analise: "MEDIA", status_historico: "COMPARAVEL", ...o,
});

const itens = normalizarItens([
  linha({ id_produto: 10, descricaocompleta: "ESPUMANTE", id_familia: 7, familia: "ESPUMANTES", precos_distintos_familia: 2,
    prioridade_analise: "ALTA", faturamento_festivo: 1000, margem_atual: 20, preco_atual: "19,90", estoque_atual: 5,
    preco_5: 20.9, margem_projetada_5: 24, ganho_bruto_5: 50, ganho_bruto_10: 100 }),
  linha({ id_produto: 11, descricaocompleta: "ESPUMANTE ROSE", id_familia: 7, familia: "ESPUMANTES", precos_distintos_familia: 2,
    faturamento_festivo: 3000, margem_atual: 10, estoque_atual: 0, em_oferta_hoje: "S",
    preco_5: 31.4, margem_projetada_5: 12, ganho_bruto_5: 150 }),
  linha({ id_produto: 12, descricaocompleta: "PANETONE", mercadologico1: "MERCEARIA", id_familia: 0, prioridade_analise: "ALTA",
    faturamento_festivo: null, margem_atual: 30, ganho_bruto_5: 80 }),
]);

describe("Oportunidade de Festas", () => {
  it("usa base 08/11–19/11 e festas 20/12–31/12 do ano anterior", () => {
    expect(periodosPadrao(2026)).toEqual({ inicioBase: "2025-11-08", fimBase: "2025-11-19", inicioFestivo: "2025-12-20", fimFestivo: "2025-12-31" });
  });

  it("soma o ganho do cenário e pondera as margens pelo faturamento de festas", () => {
    const r = resumir(itens, 5);
    expect(r.itens).toBe(3);
    expect(r.alta).toBe(2);
    expect(r.ganhoBruto).toBe(280);
    expect(r.margemAtualMedia).toBeCloseTo((20 * 1000 + 10 * 3000) / 4000);
    expect(r.margemProjetadaMedia).toBeCloseTo((24 * 1000 + 12 * 3000) / 4000);
    expect(resumir(itens, 10).ganhoBruto).toBe(100);
  });

  it("mantém vazio o que a loja não devolveu", () => {
    expect(itens[2].faturamentoFestivo).toBeNull();
    expect(itens[0].precoAtual).toBe(19.9);
    expect(itens[2].idFamilia).toBe("");
  });

  it("ordena por prioridade e depois por maior ganho bruto", () => {
    expect(ordenarPadrao(itens, 5).map((i) => i.codigo)).toEqual(["12", "10", "11"]);
  });

  it("filtra oferta, estoque e busca sem nova consulta", () => {
    expect(filtrarItens(itens, { ...filtrosIniciais, esconderOferta: true }).map((i) => i.codigo)).toEqual(["10", "12"]);
    expect(filtrarItens(itens, { ...filtrosIniciais, soComEstoque: true }).map((i) => i.codigo)).toEqual(["10"]);
    expect(filtrarItens(itens, { ...filtrosIniciais, busca: "rose" }).map((i) => i.codigo)).toEqual(["11"]);
    expect(filtrarItens(itens, { ...filtrosIniciais, m1: "MERCEARIA" }).map((i) => i.codigo)).toEqual(["12"]);
  });

  it("agrupa por família, soma o grupo e avisa preços diferentes", () => {
    const { grupos, avulsos } = agruparPorFamilia(itens, 5);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ nome: "ESPUMANTES", ganhoBruto: 200, precosDiferentes: true });
    expect(avulsos.map((i) => i.codigo)).toEqual(["12"]);
  });

  it("marcar um item marca a família inteira", () => {
    const sel = alternarSelecao(new Set(), itens[0], itens, true);
    expect([...sel].sort()).toEqual([itens[0].uid, itens[1].uid].sort());
    expect(alternarSelecao(sel, itens[1], itens, false).size).toBe(0);
    expect(alternarSelecao(new Set(), itens[2], itens, true).size).toBe(1);
  });

  it("envia só o que está marcado no mercadológico deixado no filtro", () => {
    const todos = new Set(itens.map((i) => i.uid));
    expect(selecionadosNoFiltro(itens, todos, filtrosIniciais).map((i) => i.codigo)).toEqual(["10", "11", "12"]);
    // Com MERCEARIA na tela, as bebidas marcadas antes não vão.
    expect(selecionadosNoFiltro(itens, todos, { ...filtrosIniciais, m1: "MERCEARIA" }).map((i) => i.codigo)).toEqual(["12"]);
    // Sem marcar, nada vai.
    expect(selecionadosNoFiltro(itens, new Set(), filtrosIniciais)).toEqual([]);
  });

  it("soma o ganho por mercadológico 1 e exporta o preço do cenário", () => {
    expect(ganhoPorMercadologico(itens, 5)).toEqual([{ nome: "BEBIDAS", ganho: 200 }, { nome: "MERCEARIA", ganho: 80 }]);
    expect(linhasExportacao([itens[0]], 5)[0]).toEqual({ "Código": "10", "EAN": "", "Descrição": "ESPUMANTE", "Preço atual": 19.9, "Preço novo (5%)": 20.9 });
  });
});
