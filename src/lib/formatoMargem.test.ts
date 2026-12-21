import { describe, expect, it } from "vitest";
import { decMargem, fmtMargem, margemPlanilha } from "./formatoMargem";

describe("margem sempre com 2 casas apos a virgula", () => {
  it("mostra 2 casas mesmo em numero redondo ou com 1 casa", () => {
    expect(fmtMargem(27.97)).toBe("27,97%");
    expect(fmtMargem(29)).toBe("29,00%");
    expect(fmtMargem(27.9)).toBe("27,90%");
    expect(fmtMargem(27.966)).toBe("27,97%");
    expect(fmtMargem(-3.5)).toBe("-3,50%");
  });
  it("sem valor nao vira zero", () => {
    expect(fmtMargem(null)).toBe("—");
    expect(fmtMargem(undefined, "")).toBe("");
    expect(fmtMargem(NaN)).toBe("—");
  });
  it("numero sem simbolo e valor de planilha", () => {
    expect(decMargem(1.5)).toBe("1,50");
    expect(margemPlanilha(27.966)).toBe(27.97);
    expect(margemPlanilha(null)).toBe("");
  });
});
