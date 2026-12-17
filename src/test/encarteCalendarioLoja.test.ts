import { describe, expect, it } from "vitest";
import { ajustarDomingo, campanhaDoPeriodo, opcoesDaLoja } from "@/lib/encarteCalendarioLoja";
import { segmentosMes } from "@/components/encarte-sugestao/CalendarioPromocionalTab";
import { dadosDoEncarte } from "../../supabase/functions/sugerir-encarte/campanhaLoja";

const camp = (id: string, inicio: string, fim: string, nome = "Fim de semana", destaque = false, agv: number | null = 85) =>
  ({ id, nome, data_inicio: inicio, data_fim: fim, agv_pct: agv, destaque });

describe("encarte do mês pelo calendário da loja", () => {
  it("loja que fecha no domingo termina o encarte no sábado", () => {
    // 18/12/2026 é sexta e 20/12/2026 é domingo
    expect(ajustarDomingo("2026-12-18", "2026-12-20", true)).toEqual({ inicio: "2026-12-18", fim: "2026-12-19" });
  });
  it("loja que abre no domingo mantém as datas do calendário", () => {
    expect(ajustarDomingo("2026-12-18", "2026-12-20", false)).toEqual({ inicio: "2026-12-18", fim: "2026-12-20" });
  });
  it("encarte que começaria no domingo começa na segunda e o que era só domingo some", () => {
    expect(ajustarDomingo("2026-12-20", "2026-12-23", true)).toEqual({ inicio: "2026-12-21", fim: "2026-12-23" });
    expect(ajustarDomingo("2026-12-20", "2026-12-20", true)).toBeNull();
  });
  it("lista as campanhas da loja com nome, em ordem de data, com a faixa pela cor", () => {
    const ops = opcoesDaLoja([
      camp("b", "2026-12-21", "2026-12-24", "Natal", true, 100),
      camp("vazia", "2026-12-25", "2026-12-27", " "),
      camp("a", "2026-12-18", "2026-12-20"),
    ], true);
    expect(ops.map((o) => o.id)).toEqual(["a", "b"]);
    expect(ops[0]).toMatchObject({ inicio: "2026-12-18", fim: "2026-12-19", tipo_faixa: "amarelo" });
    expect(ops[1]).toMatchObject({ tipo_faixa: "vermelho", agv_pct: 100 });
    expect(ops[0].rotulo).toContain("18/12 a 19/12");
    expect(campanhaDoPeriodo(ops, "2026-12-22")?.id).toBe("b");
    expect(campanhaDoPeriodo(ops, "2026-12-30")).toBeNull();
  });
  it("o calendário promocional de loja fechada no domingo vai de sexta a sábado", () => {
    const fds = segmentosMes(2026, 11, true).map((s) => s.fds).filter(Boolean);
    expect(fds.every((s) => s!.fim.getDay() !== 0)).toBe(true);
    expect(segmentosMes(2026, 11).some((s) => s.fds?.fim.getDay() === 0)).toBe(true);
  });
  it("a campanha da loja manda no nome, na faixa e no AGV; sem ela vale o calendário geral", () => {
    const geral = { nome: "Detona Preços", tipo_faixa: "neutro", agv_pct: 70 };
    expect(dadosDoEncarte({ nome: "Natal", destaque: true, agv_pct: 100 }, geral)).toEqual({ nome: "Natal", faixa: "vermelho", agv: 100 });
    expect(dadosDoEncarte({ nome: "Saldão", destaque: false, agv_pct: null }, geral)).toEqual({ nome: "Saldão", faixa: "amarelo", agv: 70 });
    expect(dadosDoEncarte(null, geral)).toEqual({ nome: "Detona Preços", faixa: "neutro", agv: 70 });
  });
});
