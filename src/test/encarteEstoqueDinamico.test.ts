import { describe, expect, it } from "vitest";
import {
  calcularEstoqueDinamico, compararPrioridade, entradaConfiavel, prioridadesDoProduto,
  somarVendasDoDia, ultimasEntradas,
} from "../../supabase/functions/sugerir-encarte/estoqueDinamico";
import { produtoBloqueado } from "@/lib/encarteMontagem";
import { estoqueDinamicoDoItem, motivoSugestao } from "@/lib/encartePromocao";

describe("estoque dinâmico na sugestão de encarte", () => {
  it("é a quantidade da última entrada menos a venda desde essa entrada", () => {
    const entradas = ultimasEntradas([
      { codigo: "856", data_entrada: "2026-11-10", qtd_compra: 500 },
      { codigo: "856", data_entrada: "2026-11-24", qtd_compra: 80 },
      { codigo: "0856", data_entrada: "2026-11-24", qtd_compra: 20 },
    ]);
    expect(entradas.get("856")).toEqual({ data: "2026-11-24", qtd: 100 });

    const vendido = new Map<string, number>();
    somarVendasDoDia(vendido, "2026-11-23", [{ codigo: "856", volume: 40 }], entradas);
    somarVendasDoDia(vendido, "2026-11-24", [{ codigo: "856", volume: 10 }], entradas);
    somarVendasDoDia(vendido, "2026-12-01", [{ id_produto: 856, volume: 25.5 }], entradas);
    expect(vendido.get("856")).toBe(35.5);

    const d = calcularEstoqueDinamico(entradas.get("856")!, 35.5, "2026-09-01", "2026-12-01");
    expect(d?.estoque_dinamico).toBe(64.5);
    expect(d?.vendas_ate).toBe("2026-12-01");
  });

  it("fica desconhecido sem a entrada ou sem vendas salvas desde ela", () => {
    expect(calcularEstoqueDinamico(null, 0, "2026-09-01", "2026-12-01")).toBeNull();
    expect(calcularEstoqueDinamico({ data: "2026-08-01", qtd: 50 }, 10, "2026-09-01", "2026-12-01")).toBeNull();
    expect(calcularEstoqueDinamico({ data: "2026-11-01", qtd: 50 }, 0, "", "")).toBeNull();
  });

  it("só usa a entrada salva quando ela é mesmo a última", () => {
    const salva = { data: "2026-11-20", qtd: 30 };
    expect(entradaConfiavel(salva, "2026-11-20", "2026-11-22", "2026-12-02")).toEqual(salva);
    expect(entradaConfiavel(salva, "2026-11-28", "2026-12-01", "2026-12-02")).toBeNull();
    expect(entradaConfiavel(salva, "", "2026-11-22", "2026-12-02")).toBeNull();
    expect(entradaConfiavel(salva, "", "2026-12-01", "2026-12-02")).toEqual(salva);
  });

  it("prioriza quem esteve em promoção em 60 dias ou tem estoque dinâmico alto", () => {
    const cfg = { promoDias: 60, estoqueAltoDias: 30 };
    const hoje = "2026-12-02";
    expect(prioridadesDoProduto({ ultimaOferta: "2026-10-10", estoqueDinamico: null, vendaDia: 5 }, hoje, cfg))
      .toEqual(["promocao_recente"]);
    expect(prioridadesDoProduto({ ultimaOferta: "2026-09-30", estoqueDinamico: null, vendaDia: 5 }, hoje, cfg))
      .toEqual([]);
    expect(prioridadesDoProduto({ ultimaOferta: null, estoqueDinamico: 300, vendaDia: 5 }, hoje, cfg))
      .toEqual(["estoque_dinamico_alto"]);
    expect(prioridadesDoProduto({ ultimaOferta: null, estoqueDinamico: 100, vendaDia: 5 }, hoje, cfg))
      .toEqual([]);

    const ordem = [
      { id: "melhor pontuacao", prioridades: [], score: 0.9 },
      { id: "promocao", prioridades: ["promocao_recente" as const], score: 0.2 },
      { id: "os dois", prioridades: ["promocao_recente" as const, "estoque_dinamico_alto" as const], score: 0.1 },
    ].sort(compararPrioridade).map((x) => x.id);
    expect(ordem).toEqual(["os dois", "promocao", "melhor pontuacao"]);
  });

  it("reconhece produto bloqueado por código ou código de barras", () => {
    const lista = [{ codigo: "14464", ean: null }, { codigo: null, ean: "7891234567890" }];
    expect(produtoBloqueado(lista, { codigo: "014464" })).toBe(true);
    expect(produtoBloqueado(lista, { codigo: "999", ean: "7891234567890" })).toBe(true);
    expect(produtoBloqueado(lista, { codigo: "999", ean: "789" })).toBe(false);
    expect(produtoBloqueado(lista, { codigo: "", ean: "" })).toBe(false);
  });

  it("mostra a prioridade no motivo e lê o estoque dinâmico do item", () => {
    const motivo = { giro: 0.8, pesos: { peso_giro: 0.4 }, prioridades: ["promocao_recente"], estoque_dinamico: 64.5, entrada_qtd: 100, venda_desde_entrada: 35.5, entrada_data: "2026-11-24" };
    expect(motivoSugestao({ codigo: "1", origem: "sugerido", motivo })?.principal)
      .toBe("Prioridade: esteve em promoção recentemente");
    expect(estoqueDinamicoDoItem(motivo)?.valor).toBe(64.5);
    expect(estoqueDinamicoDoItem({ estoque_dinamico: null })).toBeNull();
  });
});
