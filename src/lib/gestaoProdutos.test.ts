import { describe, expect, it } from "vitest";
import type { LinhaHierarquia } from "@/hooks/useHierarquiaVendas";
import { analisarProdutosGestao, contarCategoriasGestao, datasCotacao, filtrarProdutosGestao, hojeSaoPaulo, linhasPlanilhaCotacao, pendenciasGestao, periodosGestao, subtotalGestao, selecionarProdutosGestao, processarLoteGestao } from "./gestaoProdutos";

const produto = (codigo: string, volume: number): LinhaHierarquia => ({ codigo, volume, n1: "MERCEARIA", n2: "", n3: "", produto: `Produto ${codigo}`, ean: "7891234567890", vendas: 0, lucro: 0 });
const ciente = { store_id: "loja-a", mes: "2026-11-01", produto_chave: "1" };

describe("Checklist mensal de produtos", () => {
  it("seleciona apenas a página e mantém as escolhas de outras páginas", () => {
    const itens = Array.from({ length: 120 }, (_, i) => ({ chave: String(i) }));
    const selecao = selecionarProdutosGestao(new Set(["100"]), itens.slice(0, 50), true);
    expect(selecao.size).toBe(51);
    expect(selecao.has("50")).toBe(false);
    expect(selecao.has("100")).toBe(true);
    expect([...selecionarProdutosGestao(selecao, itens.slice(0, 50), false)]).toEqual(["100"]);
  });
  it("seleciona todos os produtos filtrados além da primeira página, sem outros departamentos", () => {
    const itens = Array.from({ length: 120 }, (_, i) => ({ chave: String(i), categoria: i < 110 ? "MERCEARIA" : "LIMPEZA", tipo: "sem_giro", produto: "Arroz", codigo: String(i), ean: "" }));
    const filtrados = filtrarProdutosGestao(itens, "MERCEARIA", "todos", "");
    const selecao = selecionarProdutosGestao(new Set(), filtrados, true);
    expect(selecao.size).toBe(110);
    expect(selecao.has("109")).toBe(true);
    expect(selecao.has("110")).toBe(false);
  });
  it.each(["ciente", "cotacao"])("processa todos os selecionados em %s sem duplicar ou omitir produtos", async () => {
    const itens = Array.from({ length: 205 }, (_, i) => i);
    const lotes: number[][] = [];
    const progresso: number[] = [];
    await processarLoteGestao(itens, async (lote) => { lotes.push(lote); }, (n) => progresso.push(n));
    expect(lotes.flat()).toEqual(itens);
    expect(progresso).toEqual([100, 200, 205]);
  });
  it("não informa sucesso para lote falho nem processa os lotes seguintes", async () => {
    const itens = Array.from({ length: 250 }, (_, i) => i);
    const progresso: number[] = [];
    const tentativas: number[] = [];
    await expect(processarLoteGestao(itens, async (lote) => {
      tentativas.push(lote[0]);
      if (lote[0] === 100) throw new Error("Falha");
    }, (n) => progresso.push(n))).rejects.toThrow("Falha");
    expect(progresso).toEqual([100]);
    expect(tentativas).toEqual([0, 100]);
  });
  it("Ciente remove o produto da lista de pendências do mês e não altera o relatório original", () => {
    const itens = [{ chave: "1" }, { chave: "2" }];
    expect(pendenciasGestao(itens, [ciente], "loja-a", "2026-11-01")).toEqual([{ chave: "2" }]);
    expect(itens).toEqual([{ chave: "1" }, { chave: "2" }]);
  });
  it("a marcação de novembro não oculta produtos em dezembro", () => {
    expect(pendenciasGestao([{ chave: "1" }], [ciente], "loja-a", "2026-12-01")).toEqual([{ chave: "1" }]);
  });
  it("a marcação de uma loja não oculta produtos de outra", () => {
    expect(pendenciasGestao([{ chave: "1" }], [ciente], "loja-b", "2026-11-01")).toEqual([{ chave: "1" }]);
  });
  it("desfazer a ciência devolve o produto à lista", () => {
    expect(pendenciasGestao([{ chave: "1" }], [], "loja-a", "2026-11-01")).toHaveLength(1);
  });
  it("mantém os critérios atuais: sem venda e queda de pelo menos 10%", () => {
    const bases = Array.from({ length: 3 }, () => [produto("1", 100), produto("2", 100), produto("3", 100)]);
    const itens = analisarProdutosGestao([produto("2", 90), produto("3", 91)], bases);
    expect(itens.map((p) => [p.codigo, p.tipo, p.mediaVol, p.atualVol])).toEqual([["1", "sem_giro", 100, 0], ["2", "em_queda", 100, 90]]);
  });
  it("compara os mesmos dias nos três meses anteriores, como o PIC", () => {
    expect(periodosGestao(2026, 11, new Date(2026, 10, 25))).toEqual([
      { inicio: "2026-11-01", fim: "2026-11-24" }, { inicio: "2026-10-01", fim: "2026-10-24" },
      { inicio: "2026-09-01", fim: "2026-09-24" }, { inicio: "2026-08-01", fim: "2026-08-24" },
    ]);
  });
  it("mostrar os meses separados sem alterar a média dos meses com venda", () => {
    const itens = analisarProdutosGestao([], [[produto("1", 100)], [produto("1", 0)], [produto("1", 300)]]);
    expect(itens[0].volumesMeses).toEqual([100, 0, 300]);
    expect(itens[0].mediaVol).toBe(200);
  });
  it("subtotaliza somente os produtos filtrados e recalcula a queda consolidada", () => {
    const itens = analisarProdutosGestao(
      [produto("2", 50)],
      Array.from({ length: 3 }, () => [produto("1", 100), produto("2", 100)]),
    ).map((item, indice) => ({ ...item, estoque: indice === 0 ? 5 : null }));
    expect(subtotalGestao(itens)).toEqual({
      quantidade: 2,
      atualVol: 50,
      volumesMeses: [200, 200, 200],
      mediaVol: 200,
      queda: 75,
      estoque: 5,
    });
  });
  it("conta os produtos de cada categoria no recorte exibido", () => {
    expect(contarCategoriasGestao([{ categoria: "MERCEARIA" }, { categoria: "AÇOUGUE" }, { categoria: "MERCEARIA" }])).toEqual([
      { categoria: "AÇOUGUE", quantidade: 1 },
      { categoria: "MERCEARIA", quantidade: 2 },
    ]);
  });
  it("filtra contadores e subtotais pelo departamento selecionado, sem incluir outros departamentos", () => {
    const bases = Array.from({ length: 3 }, () => [produto("1", 100), produto("2", 200), { ...produto("3", 300), n1: "LIMPEZA" }]);
    const itens = analisarProdutosGestao([produto("2", 50)], bases).map((item) => ({ ...item, estoque: 10 }));
    const filtrados = filtrarProdutosGestao(itens, "MERCEARIA", "todos", "");
    expect(filtrados.filter((p) => p.tipo === "sem_giro")).toHaveLength(1);
    expect(filtrados.filter((p) => p.tipo === "em_queda")).toHaveLength(1);
    expect(subtotalGestao(filtrados)).toEqual({ quantidade: 2, atualVol: 50, volumesMeses: [300, 300, 300], mediaVol: 300, queda: (250 / 300) * 100, estoque: 20 });
    expect(filtrarProdutosGestao(itens, "todas", "todos", "")).toHaveLength(3);
    expect(filtrarProdutosGestao(itens, "PADARIA", "todos", "")).toHaveLength(0);
  });
  it("combina departamento, situação e busca também nos contadores de ciência", () => {
    const itens = [
      { categoria: "MERCEARIA", tipo: "sem_giro", produto: "Açúcar", codigo: "1", ean: "789" },
      { categoria: "MERCEARIA", tipo: "em_queda", produto: "Arroz", codigo: "2", ean: "790" },
      { categoria: "LIMPEZA", tipo: "sem_giro", produto: "Açúcar", codigo: "3", ean: "791" },
    ];
    expect(filtrarProdutosGestao(itens, "MERCEARIA", "sem_giro", "acucar").map((p) => p.codigo)).toEqual(["1"]);
  });
  it("produto enviado para cotação sai das pendências só do mês e da loja em que foi enviado", () => {
    const cotado = { store_id: "loja-a", mes: "2026-12-01", produto_chave: "2", data_envio: "2026-12-08" };
    const itens = [{ chave: "1" }, { chave: "2" }, { chave: "3" }];
    expect(pendenciasGestao(itens, [{ ...ciente, mes: "2026-12-01" }, cotado], "loja-a", "2026-12-01")).toEqual([{ chave: "3" }]);
    expect(pendenciasGestao(itens, [cotado], "loja-a", "2027-01-01")).toHaveLength(3);
    expect(pendenciasGestao(itens, [cotado], "loja-b", "2026-12-01")).toHaveLength(3);
  });
  it("registra o envio com a data de Brasília, mesmo quando já virou o dia em UTC", () => {
    expect(hojeSaoPaulo(new Date("2026-12-09T01:30:00Z"))).toBe("2026-12-08");
  });
  it("agrupa a lista de cotação por data de envio, da mais recente para a mais antiga", () => {
    expect(datasCotacao([{ data_envio: "2026-12-03" }, { data_envio: "2026-12-08" }, { data_envio: "2026-12-03" }])).toEqual([
      { data: "2026-12-08", quantidade: 1 }, { data: "2026-12-03", quantidade: 2 },
    ]);
  });
  it("monta a planilha da cotação com código, EAN e data no formato brasileiro", () => {
    expect(linhasPlanilhaCotacao([{ data_envio: "2026-12-08", codigo: "123", ean: "7891234567890", descricao: "ARROZ 5KG", categoria: "MERCEARIA", tipo: "sem_giro", estoque: 12, media_vol: 30, user_nome: null }])).toEqual([
      { "Data do envio": "08/12/2026", "Código": "123", "EAN": "7891234567890", "Descrição": "ARROZ 5KG", "Categoria": "MERCEARIA", "Situação": "Sem giro", "Estoque": 12, "Média 3 meses": 30, "Enviado por": "" },
    ]);
  });
});
