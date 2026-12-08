import { describe, expect, it } from "vitest";
import { analisarCotacao } from "./analise";
import { gerarSenha, juntarItens, lerListaColada, lerPreco, linkFornecedor, linkWhatsApp, mensagemFornecedor, mensagemPedido } from "./util";

const itens = [
  { id: "arroz", descricao: "ARROZ 5KG", quantidade: 10 },
  { id: "feijao", descricao: "FEIJAO 1KG", quantidade: 20 },
  { id: "oleo", descricao: "OLEO 900ML", quantidade: 5 },
  { id: "sal", descricao: "SAL 1KG", quantidade: 1 },
];
const fornecedores = [{ convite_id: "A", nome: "Atacado A" }, { convite_id: "B", nome: "Distribuidora B" }, { convite_id: "C", nome: "Cerealista C" }];
const precos = [
  { convite_id: "A", item_id: "arroz", preco: 25 }, { convite_id: "A", item_id: "feijao", preco: 8 }, { convite_id: "A", item_id: "oleo", preco: 7 },
  { convite_id: "B", item_id: "arroz", preco: 24 }, { convite_id: "B", item_id: "feijao", preco: 8 }, { convite_id: "B", item_id: "oleo", preco: 7.5 }, { convite_id: "B", item_id: "sal", preco: 2 },
  { convite_id: "C", item_id: "arroz", preco: 26 },
];

describe("análise da cotação", () => {
  const r = analisarCotacao(itens, fornecedores, precos);
  const item = (id: string) => r.porItem.find((i) => i.item_id === id)!;
  it("ganha o produto quem deu o menor preço, com o segundo colocado e a diferença pela quantidade", () => {
    expect(item("arroz")).toMatchObject({ menor: 24, vencedores: ["B"], empate: false, segundo: 25, maior: 26, diferenca: 20 });
    expect(item("oleo")).toMatchObject({ menor: 7, vencedores: ["A"], diferenca: 2.5 });
  });
  it("preço igual é empate e conta para os dois", () => {
    expect(item("feijao")).toMatchObject({ menor: 8, vencedores: ["A", "B"], empate: true, segundo: null, diferenca: 0 });
  });
  it("produto que só um cotou é ganho por ele; produto sem preço não tem vencedor", () => {
    expect(item("sal").vencedores).toEqual(["B"]);
    const semPreco = analisarCotacao(itens, fornecedores, precos.filter((p) => p.item_id !== "sal"));
    expect(semPreco.porItem.find((i) => i.item_id === "sal")).toMatchObject({ menor: null, vencedores: [] });
    expect(semPreco.geral).toMatchObject({ itensCotados: 3, itensSemCotacao: 1 });
  });
  it("resume cada fornecedor: itens cotados, ganhos, empates e valores", () => {
    expect(r.porFornecedor.map((f) => [f.nome, f.itensCotados, f.itensGanhos, f.itensEmpatados, f.cotouTudo, f.totalCotado, f.valorGanho])).toEqual([
      ["Distribuidora B", 4, 3, 1, true, 439.5, 402],
      ["Atacado A", 3, 2, 1, false, 445, 195],
      ["Cerealista C", 1, 0, 0, false, 260, 0],
    ]);
  });
  it("no geral: quem ganhou mais produtos, menor total entre quem cotou tudo e a melhor combinação", () => {
    expect(r.geral.maisItens?.nome).toBe("Distribuidora B");
    expect(r.geral.menorTotal?.nome).toBe("Distribuidora B");
    expect(r.geral.totalMelhorCombinacao).toBe(24 * 10 + 8 * 20 + 7 * 5 + 2);
    expect(r.geral.economiaDividindo).toBe(2.5);
  });
  it("sem nenhum preço não inventa vencedor; ninguém cotou tudo = sem menor total", () => {
    const vazio = analisarCotacao(itens, fornecedores, []);
    expect(vazio.geral).toMatchObject({ maisItens: null, menorTotal: null, economiaDividindo: null, totalMelhorCombinacao: 0, itensSemCotacao: 4 });
    expect(analisarCotacao(itens, fornecedores, precos.filter((p) => p.convite_id !== "B")).geral.menorTotal).toBeNull();
  });
  it("ignora preço zerado, negativo e de fornecedor que saiu da cotação", () => {
    const x = analisarCotacao(itens, fornecedores.slice(0, 1), [...precos, { convite_id: "A", item_id: "sal", preco: 0 }, { convite_id: "A", item_id: "sal", preco: -1 }]);
    expect(x.porItem.find((i) => i.item_id === "arroz")?.vencedores).toEqual(["A"]);
    expect(x.porItem.find((i) => i.item_id === "sal")?.menor).toBeNull();
  });
});

describe("utilitários da cotação", () => {
  it("lê preço no formato brasileiro e recusa o que não é preço", () => {
    expect(["12,50", "R$ 1.234,56", "12.5", "1.234", "7", " 0,999 "].map(lerPreco)).toEqual([12.5, 1234.56, 12.5, 1234, 7, 0.999]);
    expect(["", "abc", "-5", "0", "1,2,3", null, undefined].map(lerPreco)).toEqual([null, null, null, null, null, null, null]);
  });
  it("lê lista colada do Excel em vários formatos e pula cabeçalho e linhas vazias", () => {
    expect(lerListaColada("Código\tDescrição\tQtd\n123\tARROZ 5KG\t10\n\n456;FEIJAO 1KG\nOLEO 900ML\nSAL 1KG;2,5\n789\t7891234567890\tCAFE 500G\t3").map((i) => [i.codigo, i.ean, i.descricao, i.quantidade])).toEqual([
      ["123", "", "ARROZ 5KG", 10], ["456", "", "FEIJAO 1KG", 1], ["", "", "OLEO 900ML", 1], ["", "", "SAL 1KG", 2.5], ["789", "7891234567890", "CAFE 500G", 3],
    ]);
  });
  it("não repete produto ao juntar listas", () => {
    const base = lerListaColada("1;ARROZ\nSAL");
    expect(juntarItens(base, lerListaColada("1;ARROZ TIPO 1\nsal\n2;FEIJAO")).map((i) => i.descricao)).toEqual(["ARROZ", "SAL", "FEIJAO"]);
  });
  it("gera senha de 6 dígitos, inclusive com zeros à esquerda", () => {
    expect([gerarSenha(() => 0), gerarSenha(() => 0.000123), gerarSenha(() => 0.999999)]).toEqual(["000000", "000123", "999999"]);
    expect(gerarSenha()).toMatch(/^\d{6}$/);
  });
  it("monta link, mensagem e WhatsApp do fornecedor", () => {
    const link = linkFornecedor("https://hub.exemplo/", "abc");
    expect(link).toBe("https://hub.exemplo/cotar/abc");
    const msg = mensagemFornecedor({ fornecedor: "Atacado A", loja: "Loja Um", titulo: "Mercearia", link, senha: "012345", prazo: "2026-12-15" });
    expect(msg).toContain("Sua senha: 012345"); expect(msg).toContain("15/12/2026");
    expect(linkWhatsApp("(19) 99999-0000", "oi")).toBe("https://wa.me/5519999990000?text=oi");
    expect(linkWhatsApp("", "oi")).toBe("https://wa.me/?text=oi");
  });
  it("monta o texto do pedido aprovado com total por linha e total geral", () => {
    const msg = mensagemPedido({ fornecedor: "Atacado A", loja: "Loja Um", titulo: "Mercearia", itens: [{ descricao: "ARROZ 5KG", quantidade: 12, unidade: "UN", preco: 24 }, { descricao: "QUEIJO", quantidade: 5.5, unidade: "KG", preco: 8 }] });
    expect(msg.replace(/\u00a0/g, " ")).toContain("12 UN — ARROZ 5KG — R$ 24,00 = R$ 288,00");
    expect(msg.replace(/\u00a0/g, " ")).toContain("5,5 KG — QUEIJO — R$ 8,00 = R$ 44,00");
    expect(msg.replace(/\u00a0/g, " ")).toContain("Total: R$ 332,00");
  });
});
