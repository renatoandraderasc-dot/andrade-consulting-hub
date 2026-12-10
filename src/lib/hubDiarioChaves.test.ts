import { describe, expect, it } from "vitest";
import { listaDeChaves } from "./hubDiario";

describe("filtro de dias salvos", () => {
  it("escapa as aspas das chaves em JSON para o filtro casar com a linha salva", () => {
    expect(listaDeChaves(['{"fim":"2026-12-09","inicio":"2026-12-09"}', "x"]))
      .toBe('("{\\"fim\\":\\"2026-12-09\\",\\"inicio\\":\\"2026-12-09\\"}","x")');
  });
});
