import { describe, expect, it } from "vitest";
import { pendentesDaAgenda } from "../../supabase/functions/sugerir-encarte/agendaPendentes";
import { linhasDeOferta } from "../../supabase/functions/_shared/ofertasLinhas";
import { planejarSincronizacao } from "../../supabase/functions/_shared/hubDados";

describe("agenda automática do encarte", () => {
  const dias = new Map([["loja", 2]]);
  const fimDeSemana = { id: "a1", store_id: "loja", dia_semana_inicio: 5, dia_semana_fim: 0 };
  const semana = { id: "a2", store_id: "loja", dia_semana_inicio: 1, dia_semana_fim: 4 };

  it("gera o rascunho só a partir de dois dias antes do início", () => {
    // 2026-12-15 é terça: sexta 18/12 está a 3 dias
    expect(pendentesDaAgenda([fimDeSemana], dias, "2026-12-15")).toEqual([]);
    expect(pendentesDaAgenda([fimDeSemana], dias, "2026-12-16")).toEqual([
      { agenda: fimDeSemana, inicio: "2026-12-18", fim: "2026-12-20" },
    ]);
  });

  it("no mesmo dia, o encarte que começa antes é gerado primeiro", () => {
    // sábado 19/12: a semana (21 a 24/12) está a 2 dias; o fim de semana seguinte só em 25/12
    const p = pendentesDaAgenda([fimDeSemana, semana], new Map([["loja", 7]]), "2026-12-19");
    expect(p.map((x) => x.inicio)).toEqual(["2026-12-21", "2026-12-25"]);
  });
});

describe("ofertas do sistema da loja", () => {
  it("guarda só ofertas com código, período válido e preço", () => {
    const linhas = linhasDeOferta([
      { codigo: 854, data_inicio: "2026-12-18", data_fim: "2026-12-20", preco_oferta: "61,99" },
      { codigo: 854, data_inicio: "2026-12-18", data_fim: "2026-12-21", preco_oferta: 59.99 },
      { codigo: 10, data_inicio: "2026-12-20", data_fim: "2026-12-18", preco_oferta: 5 },
      { codigo: 11, data_inicio: "2026-12-18", data_fim: "2026-12-20", preco_oferta: 0 },
    ], "loja");
    expect(linhas).toEqual([
      { store_id: "loja", codigo: "854", data_inicio: "2026-12-18", data_fim: "2026-12-21", preco_oferta: 59.99, origem: "erp" },
    ]);
  });
});

describe("venda com e sem promoção na sincronização diária", () => {
  const promo = (t: { relatorio: string }) => t.relatorio === "vendas_promo_dia";
  it("loja que nunca respondeu o relatório é consultada só para ontem", () => {
    const tarefas = planejarSincronizacao("2026-12-16", []);
    expect(tarefas.filter(promo).map((t) => t.params)).toEqual([{ inicio: "2026-12-16", fim: "2026-12-16" }]);
  });
  it("loja que já tem um dia salvo completa os dias do mês", () => {
    const tarefas = planejarSincronizacao("2026-12-16", [{ relatorio: "vendas_promo_dia", params: { inicio: "2026-12-15", fim: "2026-12-15" } }]);
    expect(tarefas.filter(promo)).toHaveLength(15);
  });
});
