import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { mapearEstoque } from "@/lib/estoqueAtual";

describe("estoque atual por produto", () => {
  it("casa o código sem zeros à esquerda e aceita os nomes de coluna dos conectores", () => {
    const m = mapearEstoque([
      { codigo: 18023, estoque: 369 },
      { cod_produto: "0018056", saldo_estoque: "778,5" },
      { id_produto: "7", qtd_estoque: -2 },
    ]);
    expect(m.get("18023")).toBe(369);
    expect(m.get("18056")).toBe(778.5);
    expect(m.get("7")).toBe(-2);
  });

  it("produto sem estoque informado fica fora, em vez de virar zero", () => {
    const m = mapearEstoque([{ codigo: 1, estoque: null }, { codigo: 2, estoque: "" }, { codigo: 3, estoque: 0 }]);
    expect(m.has("1")).toBe(false);
    expect(m.has("2")).toBe(false);
    expect(m.get("3")).toBe(0);
  });
});
