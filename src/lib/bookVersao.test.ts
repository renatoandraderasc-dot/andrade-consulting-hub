import { describe, expect, it } from "vitest";
import { INDICADORES } from "@/lib/book";
import { ehPercentual, fraseSemValor, indice, ocultarValores, versaoValida } from "@/lib/bookVersao";

const def = (id: string) => INDICADORES.find((i) => i.id === id)!;

describe("versões do book", () => {
  it("Proprietário é o padrão; Equipe só quando escolhida", () => {
    expect(versaoValida(null)).toBe("proprietario");
    expect(versaoValida("qualquer")).toBe("proprietario");
    expect(versaoValida("equipe")).toBe("equipe");
  });

  it("na Versão Equipe o título traz só o percentual, nunca o valor", () => {
    const t = fraseSemValor(def("faturamento"), "2026-11", 783542, 823000);
    expect(t).toBe("Faturamento caiu 4,8% contra outubro/2026");
    expect(t).not.toMatch(/R\$|783/);
    expect(fraseSemValor(def("cupons"), "2026-11", 19679, null)).not.toMatch(/19/);
    expect(fraseSemValor(def("faturamento"), "2026-11", null, 1)).toBe("Faturamento: dado ainda não sincronizado");
  });

  it("indicadores que já são percentuais continuam aparecendo na Versão Equipe", () => {
    expect(INDICADORES.filter((i) => ehPercentual(i.tipo)).map((i) => i.id)).toEqual(["margem", "compras_vendas", "ruptura"]);
    expect(fraseSemValor(def("margem"), "2026-11", 24.5, 23)).toContain("24,50%");
  });

  it("mostra cada período em relação ao mês atual", () => {
    expect(indice(950, 1000)).toBe(95);
    expect(indice(null, 1000)).toBeNull();
    expect(indice(10, 0)).toBeNull();
  });

  it("esconde valores em reais dos textos e mantém os percentuais", () => {
    expect(ocultarValores("Vendeu R$ 783.542,10, alta de 4,8%, e perdeu R$ 28 mil em quebras."))
      .toBe("Vendeu R$ •••, alta de 4,8%, e perdeu R$ ••• em quebras.");
  });
});
