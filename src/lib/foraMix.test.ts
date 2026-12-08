import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { estaForaMix, indiceForaMix } from "./foraMix";

describe("Produtos fora do mix", () => {
  const indice = indiceForaMix([{ produto_chave: "00123", codigo: "00123", ean: "7891000100103" }, { produto_chave: "Pão francês", codigo: "", ean: "" }]);
  it("tira o produto marcado dos relatórios, mesmo com o código escrito de outra forma", () => {
    expect(estaForaMix(indice, { codigo: "123", ean: "" })).toBe(true);
    expect(estaForaMix(indice, { chave: "Pão francês" })).toBe(true);
    expect(estaForaMix(indice, { codigo: "", ean: "7891000100103" })).toBe(true);
  });
  it("mantém os produtos que não foram marcados", () => {
    expect(estaForaMix(indice, { codigo: "124", ean: "7891000100103" })).toBe(false);
    expect(estaForaMix(indice, { chave: "Pão doce", codigo: "", ean: "" })).toBe(false);
  });
  it("devolve o produto aos relatórios quando ele volta ao mix", () => {
    expect(estaForaMix(indiceForaMix([]), { codigo: "123" })).toBe(false);
  });
});
