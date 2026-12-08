import { describe, expect, it } from "vitest";
import { codigoVr, dataValida, lerResposta, montarItens, refPedido } from "../../supabase/functions/criar-pedido-vr/pedido";

describe("pedido da cotação para o VR Master", () => {
  it("monta os itens no formato produto:quantidade:custo e soma o total como o VR", () => {
    const r = montarItens([{ codigo: "047506", descricao: "OVOS", quantidade: 60, preco: 8 }, { codigo: "29180", descricao: "OVOS VERM", quantidade: 60, preco: 9 }, { codigo: "5", descricao: "QUEIJO KG", quantidade: 2.3456, preco: 31.99999 }]);
    expect(r.texto).toBe("47506:60:8,29180:60:9,5:2.346:32");
    expect(r).toMatchObject({ quantidade: 3, recusados: [], total: 480 + 540 + 75.07 });
  });
  it("recusa produto sem código, repetido, ou com quantidade/custo inválido", () => {
    const r = montarItens([{ codigo: "", descricao: "SEM COD", quantidade: 1, preco: 1 }, { codigo: "10", descricao: "A", quantidade: 1, preco: 1 }, { codigo: "010", descricao: "A DE NOVO", quantidade: 1, preco: 1 }, { codigo: "11", descricao: "ZERO", quantidade: 0, preco: 1 }, { codigo: "12", descricao: "SEM CUSTO", quantidade: 1, preco: 0 }]);
    expect(r.texto).toBe("10:1:1");
    expect(r.recusados).toEqual(["sem código SEM COD", "010 A DE NOVO", "11 ZERO", "12 SEM CUSTO"]);
  });
  it("a marca do pedido é sempre a mesma para o mesmo pedido do Hub", () => {
    expect(refPedido("1954a053-bafc-491e-b183-392133b3d871")).toBe("HUB-1954A053BAFC491E");
    expect(refPedido("1954a053-bafc-491e-b183-392133b3d871")).toBe(refPedido("1954a053-bafc-491e-b183-392133b3d871"));
  });
  it("valida códigos e data", () => {
    expect([codigoVr("001"), codigoVr(23), codigoVr("0"), codigoVr("a1"), codigoVr(null)]).toEqual([1, 23, null, null, null]);
    expect([dataValida("2026-12-09"), dataValida("2026-13-40"), dataValida("09/12/2026"), dataValida(undefined)]).toEqual([true, false, false, false]);
  });
  it("só considera criado o pedido que a ponte devolveu com número", () => {
    expect(lerResposta([])).toBeNull();
    expect(lerResposta([{ data: "2026-12-01", vendas: 10 }])).toBeNull();
    expect(lerResposta([{ id_pedido: 21830, ja_existia: false, itens_gravados: 2, itens_pedidos: 2, fornecedor_existe: true, total: "1020.00", recusados: "" }])).toEqual({ idPedido: 21830, jaExistia: false, itensGravados: 2, fornecedorExiste: true, total: 1020, recusados: [] });
    expect(lerResposta([{ id_pedido: null, ja_existia: false, itens_gravados: 0, fornecedor_existe: true, total: 0, recusados: "999,888" }])).toMatchObject({ idPedido: null, recusados: ["999", "888"] });
  });
});
