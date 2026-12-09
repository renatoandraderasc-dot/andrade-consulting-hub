import { describe, expect, it } from "vitest";
import { executarFila, mesesEntre, montarFila, progressoLoja, type ItemCarga, type ResultadoCarga } from "@/lib/bookCarga";
import { gravaEstoque, mapearKpis, mapearProdutos, resumirCarga, semCamposDeEstoque } from "../../supabase/functions/sync-book-metrics/mapear";

const OK: ResultadoCarga = { status: "ok", mensagem: null, pular_loja: false };

async function rodar(fila: ItemCarga[], responder: (i: ItemCarga) => ResultadoCarga | Promise<ResultadoCarga>, parar?: () => boolean) {
  const eventos: string[] = [];
  const feitos: Record<string, string> = {};
  await executarFila(fila, {
    chamar: async (i) => { eventos.push(`${i.store_id}:${i.mes}`); return responder(i); },
    esperar: async (ms) => { eventos.push(`espera ${ms}`); },
    aoConcluir: (i, r) => { feitos[`${i.store_id}:${i.mes}`] = r.status; },
    parar,
  });
  return { eventos, feitos };
}

describe("carga histórica do book", () => {
  it("vai do mês inicial até o último mês fechado, mês a mês", () => {
    expect(mesesEntre("2022-01", "2026-11")).toHaveLength(59);
    expect(mesesEntre("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(mesesEntre("2026-12", "2026-11")).toEqual([]);
  });

  it("roda uma loja por vez e um mês por vez, com 5 segundos entre as chamadas", async () => {
    const fila = montarFila(["a", "b"], ["2026-10", "2026-11"], {});
    const { eventos } = await rodar(fila, () => OK);
    expect(eventos).toEqual(["a:2026-10", "espera 5000", "a:2026-11", "espera 5000", "b:2026-10", "espera 5000", "b:2026-11"]);
  });

  it("continua de onde parou e não refaz mês concluído", () => {
    const fila = montarFila(["a", "b"], ["2026-09", "2026-10", "2026-11"], {
      "a|2026-09": "ok", "a|2026-10": "ok", "a|2026-11": "pendente", "b|2026-09": "erro",
    });
    expect(fila).toEqual([{ store_id: "a", mes: "2026-11" }, { store_id: "b", mes: "2026-10" }, { store_id: "b", mes: "2026-11" }]);
    expect(progressoLoja("a", ["2026-09", "2026-10", "2026-11"], { "a|2026-09": "ok", "a|2026-10": "ok" })).toEqual({ total: 3, ok: 2, erro: 0 });
  });

  it("ponte sem o relatório marca erro e segue para a próxima loja", async () => {
    const fila = montarFila(["a", "b"], ["2026-10", "2026-11"], {});
    const { eventos, feitos } = await rodar(fila, (i) =>
      i.store_id === "a" ? { status: "erro", mensagem: "sem relatório", pular_loja: true } : OK);
    expect(eventos).toEqual(["a:2026-10", "espera 5000", "b:2026-10", "espera 5000", "b:2026-11"]);
    expect(feitos).toEqual({ "a:2026-10": "erro", "b:2026-10": "ok", "b:2026-11": "ok" });
  });

  it("uma chamada que falha vira erro do mês e a fila continua; parar interrompe", async () => {
    const fila = montarFila(["a"], ["2026-09", "2026-10", "2026-11"], {});
    const r = await rodar(fila, (i) => { if (i.mes === "2026-09") throw new Error("rede"); return OK; });
    expect(r.feitos).toEqual({ "a:2026-09": "erro", "a:2026-10": "ok", "a:2026-11": "ok" });
    let n = 0;
    const p = await rodar(fila, () => OK, () => n++ >= 1);
    expect(p.feitos).toEqual({ "a:2026-09": "ok" });
  });

  it("resume o mês: sem relatório encerra a loja, mês sem linhas conta como concluído", () => {
    const sem = resumirCarga([
      { relatorio: "book_kpis_mes", status: "sem_relatorio", erro: "API 404: relatorio nao encontrado" },
      { relatorio: "book_produtos_mes", status: "sem_relatorio", erro: "API 404: relatorio nao encontrado" },
    ]);
    expect(sem).toMatchObject({ status: "erro", pular_loja: true });
    expect(sem.mensagem).toContain("book_kpis_mes");
    expect(resumirCarga([
      { relatorio: "book_kpis_mes", status: "ok", erro: null },
      { relatorio: "book_produtos_mes", status: "erro", erro: "Invalid column name" },
    ])).toMatchObject({ status: "erro", pular_loja: false });
    expect(resumirCarga([
      { relatorio: "book_kpis_mes", status: "vazio", erro: "relatório sem linhas" },
      { relatorio: "book_produtos_mes", status: "vazio", erro: "relatório sem linhas" },
    ])).toEqual({ status: "ok", mensagem: "Sem movimento neste mês", pular_loja: false });
    expect(resumirCarga([{ relatorio: "book_kpis_mes", status: "vazio", erro: "formato não reconhecido" }]).status).toBe("erro");
  });

  it("só o último mês fechado grava ruptura, itens ativos, itens sem estoque e estoque por produto", () => {
    const hoje = new Date("2026-12-03T12:00:00Z");
    expect(gravaEstoque("2026-11", hoje)).toBe(true);
    expect(gravaEstoque("2026-10", hoje)).toBe(false);
    expect(gravaEstoque("2022-01", hoje)).toBe(false);

    const kpis = [{ departamento: "LOJA", cupons: 100, ruptura_pct: 3.2, itens_ativos: 5000, itens_sem_estoque: 160 }];
    expect(mapearKpis(kpis, "s1", "2026-11", "x", true)[0])
      .toMatchObject({ cupons: 100, ruptura_pct: 3.2, itens_ativos: 5000, itens_sem_estoque: 160 });
    expect(mapearKpis(kpis, "s1", "2026-10", "x", false)[0])
      .toMatchObject({ cupons: 100, ruptura_pct: null, itens_ativos: null, itens_sem_estoque: null });

    const produtos = [{ codigo: 1, qtd: 10, venda: 50, estoque: 4 }];
    expect(mapearProdutos(produtos, "s1", "2026-11", "x", true)[0].estoque_fim_mes).toBe(4);
    expect(mapearProdutos(produtos, "s1", "2026-10", "x", false)[0]).toMatchObject({ quantidade: 10, valor: 50, estoque_fim_mes: null });
  });

  it("mês antigo não envia ruptura nem estoque na gravação, preservando o que já estava salvo", () => {
    const kpi = mapearKpis([{ departamento: "LOJA", cupons: 100, ruptura_pct: 3.2 }], "s1", "2026-10", "x", false);
    const [k] = semCamposDeEstoque(kpi as unknown as Record<string, unknown>[]);
    expect(k).toMatchObject({ store_id: "s1", mes: "2026-10", departamento: "", cupons: 100, atualizado_em: "x" });
    for (const campo of ["ruptura_pct", "itens_ativos", "itens_sem_estoque"]) expect(k).not.toHaveProperty(campo);

    const prod = mapearProdutos([{ codigo: 1, qtd: 10, venda: 50, estoque: 4 }], "s1", "2026-10", "x", false);
    const [p] = semCamposDeEstoque(prod as unknown as Record<string, unknown>[]);
    expect(p).toMatchObject({ codigo: "1", quantidade: 10, valor: 50 });
    expect(p).not.toHaveProperty("estoque_fim_mes");
  });
});
