import { describe, expect, it } from "vitest";
import saida from "@/test/fixtures/inventarioWebsac.json";
import { lerApoio } from "@/lib/pricingTributario";
import { montarInventario, montarUnidades, resumirInventario, unidadeDoCadastro } from "@/lib/inventarioAbertura";
import { gerarBlocoH, siglaUnidade } from "@/lib/blocoH";

// A fixture é a saída real das consultas do WebSac numa base de teste, no formato em que o proxy do
// Hub as entrega: tudo como texto, vazio como null e o cadastro fiscal como JSON em texto.
const apoio = { pisCofins: lerApoio(saida.pricing_tributario_piscofins), ncm: lerApoio(saida.pricing_tributario_ncm) };
const unidades = montarUnidades(lerApoio(saida.inventario_abertura_unidades), lerApoio(saida.inventario_abertura_unidades_base));

describe("Inventário de 31/12 no WebSac", () => {
  it("lê NCM, PIS/Cofins e unidade pelas tabelas do WebSac", () => {
    const itens = montarInventario(saida.inventario_abertura, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    const por = Object.fromEntries(itens.map((i) => [i.codigo, i]));
    expect(Object.keys(por)).toEqual(["1", "3", "7"]);
    expect(por["1"]).toMatchObject({ ncm: "33051000", regimeHoje: "MONOFASICO", origemHoje: "erp", unidade: "emb:5", quantidade: 10, saldoDeAgora: true, custo: 10.123456, situacao: "ELEGIVEL", ultimaNota: "101", ultimaEntrada: "2026-12-10" });
    expect(por["3"]).toMatchObject({ ncm: "10063021", regimeHoje: "ZERO", situacao: "FORA" });
    expect(por["7"]).toMatchObject({ ncm: "02013000", unidade: "emb:7", quantidade: 12.346 });
    expect(por["7"].pendencias.join()).toMatch(/Sem nota de compra/);
    expect(resumirInventario(itens)).toMatchObject({ itens: 3, itensValorados: 3, creditoElegivel: 9.36 });
  });

  it("unidade: a embalagem aponta para a sigla da unidade", () => {
    expect(unidadeDoCadastro({ codembalvda: 5, codembalcpa: 6 })).toBe("emb:5");
    expect(unidadeDoCadastro({ id_tipoembalagem: 4 })).toBe("4");
    expect(siglaUnidade("emb:7", unidades)).toEqual({ sigla: "KG", padrao: false });
    expect(siglaUnidade("emb:5", unidades)).toEqual({ sigla: "UN", padrao: false });
    // sem a tabela de unidades, a descrição da embalagem não vira sigla
    expect(siglaUnidade("emb:6", montarUnidades(lerApoio(saida.inventario_abertura_unidades), undefined))).toEqual({ sigla: "UN", padrao: true });
    expect(siglaUnidade("emb:5", undefined)).toEqual({ sigla: "UN", padrao: true });
  });

  it("gera o Bloco H com os dados do WebSac", () => {
    const itens = montarInventario(saida.inventario_abertura, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    const r = gerarBlocoH(itens, { data: "2026-12-31", codCta: "", incluirCadastro: true, unidades });
    expect(r.texto.split("\r\n")).toEqual([
      "|0190|KG|QUILOGRAMA|",
      "|0190|UN|UNIDADE|",
      "|0200|1|XAMPU 350ML \"SUAVE\"|7891234567895||UN|00|33051000||33||||",
      "|0200|3|ARROZ 5KG|7896006711117||UN|00|10063021||10||||",
      "|0200|7|PATINHO KG|||KG|00|02013000||02||||",
      "|H001|0|",
      "|H005|31122026|600,13|01|",
      "|H010|1|UN|10,000|10,123456|101,23|0|||||",
      "|H010|3|UN|5,000|22,000000|110,00|0|||||",
      "|H010|7|KG|12,346|31,500000|388,90|0|||||",
      "|H990|6|",
      "",
    ]);
    expect(r).toMatchObject({ itens: 3, unidadePadrao: 0, semNcm: 0 });
  });
});
