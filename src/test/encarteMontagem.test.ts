import { describe, expect, it } from "vitest";
import { departamentosDisponiveis, novaLinha, produtoNaLinha, removerLinha } from "@/lib/encarteMontagem";
import { linhaDoRetorno } from "@/components/encarte-sugestao/manualTypes";
import type { ItemEncarte } from "@/components/encarte-sugestao/types";

const item = (face: "capa" | "verso", posicao: number, codigo: string | null): ItemEncarte => ({
  face, posicao, tipo_faixa: "neutro", departamento: "LIMPEZA", categoria: null, codigo, descricao: codigo,
  custo: null, pmz: null, venda_atual: null, margem_atual: null, preco_oferta: null, margem_oferta: null,
});

describe("edição manual da montagem do encarte", () => {
  const itens = [item("capa", 1, "10"), item("capa", 2, "20"), item("verso", 2, "30")];

  it("apagar o item apaga a linha inteira, só daquela face", () => {
    const r = removerLinha(itens, "capa", 2);
    expect(r.map((i) => `${i.face}${i.posicao}`)).toEqual(["capa1", "verso2"]);
  });
  it("linha nova entra vazia no fim da face", () => {
    const n = novaLinha(itens, "capa");
    expect(n).toMatchObject({ face: "capa", posicao: 3, codigo: null, origem: "manual" });
    expect(novaLinha([], "verso").posicao).toBe(1);
  });
  it("produto adicionado pelo código entra sem desconto e leva o departamento para a linha vazia", () => {
    const l = linhaDoRetorno({ codigo: "77", descricao: "CAFE 500G", secao: "XXX - MERCEARIA", custo: 9, preco_venda: 12 }, "77", 1);
    const r = produtoNaLinha({ ...novaLinha(itens, "capa") }, l, 10);
    expect(r).toMatchObject({ codigo: "77", descricao: "CAFE 500G", venda_atual: 12, preco_oferta: 12, departamento: "MERCEARIA" });
    expect(r.pmz).toBeCloseTo(10, 5);
    expect(r.margem_oferta).toBeCloseTo((2 / 12) * 100, 5);
    expect(produtoNaLinha(item("capa", 1, null), l, 0).departamento).toBe("LIMPEZA");
  });
  it("lista de departamentos junta o padrão e os do encarte sem repetir", () => {
    expect(departamentosDisponiveis(itens, ["Limpeza", "BAZAR"])).toEqual(["BAZAR", "Limpeza"]);
  });
});
