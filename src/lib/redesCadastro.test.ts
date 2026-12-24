import { describe, expect, it } from "vitest";
import { lojasDaRede, redesCadastro } from "./redesCadastro";

const lojas = [
  { id: "1", name: "Galpão da Cerveja — Loja 1" },
  { id: "2", name: "Galpão da Cerveja — Loja 2" },
  { id: "3", name: "Galpão da Cerveja — Loja 3" },
  { id: "4", name: "Outra loja" },
];

describe("rede virtual", () => {
  it("agrupa as três unidades enquanto a rede não tem cadastro próprio", () => {
    expect(redesCadastro(lojas)).toEqual([{ nome: "Galpão da Cerveja", ids: ["1", "2", "3"] }]);
  });
  it("não repete a rede quando ela já está cadastrada como loja", () => {
    expect(redesCadastro([...lojas, { id: "5", name: "Galpão da Cerveja — Rede (3 lojas)" }])).toEqual([]);
  });
  it("limita a rede às três lojas mesmo ao selecionar todos", () => {
    expect(lojasDaRede(lojas, ["1", "2", "3"]).map((l) => l.id)).toEqual(["1", "2", "3"]);
    expect(lojasDaRede(lojas, [])).toEqual([]);
    expect(lojasDaRede(lojas, null)).toEqual(lojas);
  });
});