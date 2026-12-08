import { describe, expect, it } from "vitest";
import { codigoVr, hojeSaoPaulo, lerResposta, lotes, novaSenha, separarItens } from "../../supabase/functions/enviar-cotacao-vr/lote";

describe("envio da cotação para o coletor do VR", () => {
  it("aceita só código numérico e ignora zeros à esquerda", () => {
    expect([codigoVr("079129"), codigoVr(" 48903 "), codigoVr("ABC1"), codigoVr(""), codigoVr("0"), codigoVr("7891234567890")]).toEqual([79129, 48903, null, null, null, null]);
  });
  it("separa quem pode ir ao VR de quem não tem código", () => {
    const r = separarItens([{ id: "a", codigo: "10", descricao: "A" }, { id: "b", codigo: "", descricao: "B" }, { id: "c", codigo: "010", descricao: "C" }]);
    expect([...r.enviaveis.keys()]).toEqual([10]);
    expect(r.enviaveis.get(10)?.map((i) => i.id)).toEqual(["a", "c"]);
    expect(r.semCodigo.map((i) => i.id)).toEqual(["b"]);
  });
  it("divide em lotes de 150 e gera senha de 4 dígitos", () => {
    expect(lotes(Array.from({ length: 301 }, (_, i) => i)).map((l) => l.length)).toEqual([150, 150, 1]);
    expect([novaSenha(0), novaSenha(0.999999)]).toEqual([1000, 9999]);
  });
  it("usa a data de Brasília", () => { expect(hojeSaoPaulo(new Date("2026-12-09T02:00:00Z"))).toBe("2026-12-08"); });
  it("só considera gravado o que a ponte confirmou", () => {
    expect(lerResposta([])).toBeNull();
    expect(lerResposta([{ data: "2026-12-01", vendas: 10 }])).toBeNull();
    expect(lerResposta([{ pedidos: 3, inseridos: "2", ja_existiam: 0, senha_em_uso: 0, nao_encontrados: "55" }])).toEqual({ inseridos: 2, ja_existiam: 0, senha_em_uso: 0, nao_encontrados: [55] });
  });
});
