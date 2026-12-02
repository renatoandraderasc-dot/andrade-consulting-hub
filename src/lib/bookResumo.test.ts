import { describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { conferirResposta, montarResumoBook, numerosForaDoResumo, resumoEmTexto } from "@/lib/bookResumo";

const fontes = {
  "2026-10": { kpis: { FATURAMENTO: 1200000, cmv: 900000, cupons: 30000 } },
  "2026-09": { kpis: { faturamento: 1000000 } },
};
const paginas = montarResumoBook({ fontes, metasPic: [], mapaSecoes: {} }, "2026-10");

describe("resumo enviado à IA", () => {
  it("leva os números das páginas com dado e deixa de fora as páginas sem dado", () => {
    const texto = resumoEmTexto(paginas);
    expect(texto).toContain("[faturamento]");
    expect(texto).toMatch(/R\$\s1\.200\.000/);
    expect(texto).toContain("+20,0%");
    expect(texto).toContain("sem histórico");
    expect(paginas.some((p) => p.id === "ruptura")).toBe(false);
  });

  it("não gera página nenhuma para um mês sem números", () => {
    expect(montarResumoBook({ fontes: {}, metasPic: [], mapaSecoes: {} }, "2026-10")).toEqual([]);
  });
});

describe("a IA só pode citar números do resumo", () => {
  const resumo = resumoEmTexto(paginas);
  it("aceita número copiado do resumo e recusa número novo ou arredondado", () => {
    expect(numerosForaDoResumo("O faturamento subiu 20,0% e chegou a R$ 1.200.000.", resumo)).toEqual([]);
    expect(numerosForaDoResumo("O faturamento chegou a R$ 1,2 milhão.", resumo)).toEqual(["1,2"]);
    expect(numerosForaDoResumo("Reduzir a ruptura em 15% em 30 dias.", resumo)).toEqual(["15", "30"]);
  });

  it("descarta insights e ações com número fora do resumo e limita o plano a cinco ações", () => {
    const r = conferirResposta({
      insights: [
        { pagina: "faturamento", texto: "Subiu 20,0% contra setembro." },
        { pagina: "cupons", texto: "Foram 31.500 cupons." },
        { pagina: "inexistente", texto: "Texto sem número." },
      ],
      plano_de_acao: ["Revisar o mix do açougue.", "Crescer 7% em novembro.", "A", "B", "C", "D", "E"],
    }, paginas);
    expect(r.insights).toEqual({ faturamento: "Subiu 20,0% contra setembro." });
    expect(r.acoes).toBe(5);
    expect(r.plano.split("\n")[0]).toBe("1. Revisar o mix do açougue.");
    expect(r.plano).not.toContain("7%");
    expect(r.descartados).toBe(4);
  });
});

describe("pacote da função gerar-insights-book", () => {
  it("está em dia com os cálculos da tela (rode `bun run book:bundle` se falhar)", () => {
    const atual = execSync("bun build src/lib/bookServidor.ts --format=esm --target=browser", { encoding: "utf8" });
    expect(readFileSync("supabase/functions/gerar-insights-book/book.gen.js", "utf8")).toBe(atual);
  }, 30000);
});
