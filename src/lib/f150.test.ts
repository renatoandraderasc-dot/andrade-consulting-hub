import { describe, expect, it } from "vitest";
import { lerApoio } from "@/lib/pricingTributario";
import { cstDaEntrada, dataDeInventarioPara, dataInicialDaTela, ehDataDeInventario, lerNotas, montarInventario } from "@/lib/inventarioAbertura";
import { gerarF150, linhasF150 } from "@/lib/f150";

const apoio = { pisCofins: lerApoio([{ linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }, { linha: { id: 4, descricao: "MONOFASICO", cst: 4 } }]) };
const item = (p: Record<string, unknown>) => ({ id_loja: 1, descricao: "ITEM", mercadologico1: "LOJA", custo_sem_imposto: 10, custo_com_imposto: 10, ultima_nota: "1", fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 }, ...p });
const nota = (p: Record<string, unknown>) => ({ id_nota: 9, numero_nota: 100, serie: "1", chave_nfe: "3".repeat(44), data_entrada: "2026-12-10", fornecedor: "FORN", cnpj_fornecedor: "12345678000199", quantidade: 1000, custo_unitario: 10, ...p });

describe("registro F150 do crédito de CBS sobre o estoque", () => {
  const dados = [
    item({ codigo: 1, estoque_atual: 1200 }),                                                                  // R$ 12.000, regime cumulativo
    item({ codigo: 2, estoque_atual: 100, fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 4 } }),   // R$ 1.000, shampoo monofásico da lista
    item({ codigo: 3, estoque_atual: 50, fiscal: { ncm1: 2202, ncm2: 10, ncm3: 0, id_tipopiscofins: 4 } }),    // R$ 500, bebida fria: confirmar
    item({ codigo: 4, estoque_atual: -5 }),                                                                    // negativo: fora
  ];

  it("separa por descrição do estoque e fecha o total com o inventário", () => {
    const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    const r = gerarF150(itens, { regime: "PRESUMIDO", incluirConferir: false, codCta: "1.1.03" });
    expect(r.linhas.map((l) => [l.descEst, l.vlTotEst, l.estImp, l.vlBcEst, l.vlBcMenEst])).toEqual([
      ["1", 12500, 500, 12000, 1000],
      ["5", 1000, 0, 1000, 83.33],
    ]);
    expect(r.linhas[0]).toMatchObject({ vlCredPis: 16.5, vlCredCofins: 76 });
    expect(r.valorEstoque).toBe(13500);
    expect(r.parcela).toBe(r2(16.5 + 76 + 1.37 + 6.33));
    expect(r.credito).toBe(r2(r.parcela * 12));
    expect(r.creditoFora).toBe(46.25);
    expect(r.texto.split("\r\n")[0]).toBe("|F150|18|12500,00|500,00|12000,00|1000,00|50|1,6500|16,50|50|7,6000|76,00|1|1.1.03|");
    expect(linhasF150(r)).toHaveLength(2);
  });

  it("com os itens a confirmar incluídos a base cresce e nada fica de fora", () => {
    const itens = montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO", apoio);
    const r = gerarF150(itens, { regime: "PRESUMIDO", incluirConferir: true, codCta: "" });
    expect(r.base).toBe(13500);
    expect(r.creditoFora).toBe(0);
    expect(r.linhas[0]).toMatchObject({ descEst: "1", vlTotEst: 12500, estImp: 0 });
  });

  it("Simples com a CBS no DAS não gera registro", () => {
    const itens = montarInventario(dados, "SIMPLES", "SEM_IMPOSTO", apoio);
    expect(gerarF150(itens, { regime: "SIMPLES", incluirConferir: true, codCta: "" })).toMatchObject({ linhas: [], texto: "", credito: 0 });
  });
});

describe("compra com alíquota zero na nota (canal de compra)", () => {
  it("lê o CST da entrada direto ou pelo tipo de PIS/Cofins", () => {
    expect(cstDaEntrada({ cstpiscofins: 73 })).toBe("73");
    expect(cstDaEntrada({ id_tipopiscofins: 7 }, lerApoio([{ linha: { id: 7, cst: 73 } }]))).toBe("73");
    expect(cstDaEntrada({ id_tipopiscofins: 7 })).toBe("");
    expect(cstDaEntrada({})).toBe("");
  });

  it("tira do valor seguro o item cuja nota entrou com alíquota zero", () => {
    const shampoo = [item({ codigo: 2, estoque_atual: 100, fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 4 } })];
    const fabricante = montarInventario(shampoo, "REAL", "SEM_IMPOSTO", apoio, undefined, lerNotas([nota({ codigo: 2, fiscal_entrada: { cstpiscofins: 70 } })]))[0];
    expect(fabricante).toMatchObject({ situacao: "ELEGIVEL", compraSemTributo: false });
    const distribuidor = montarInventario(shampoo, "REAL", "SEM_IMPOSTO", apoio, undefined, lerNotas([nota({ codigo: 2, fiscal_entrada: { cstpiscofins: 73 } })]))[0];
    expect(distribuidor).toMatchObject({ situacao: "CONFERIR", compraSemTributo: true });
    expect(distribuidor.motivo).toContain("alíquota zero");
    expect(distribuidor.pendencias.join(" ")).toContain("CST 73");
    // nota sem o campo fiscal continua como antes
    expect(montarInventario(shampoo, "REAL", "SEM_IMPOSTO", apoio, undefined, lerNotas([nota({ codigo: 2 })]))[0].situacao).toBe("ELEGIVEL");
  });
});

describe("datas do inventário (31/12/2026 e 28/02/2027)", () => {
  it("reconhece as duas datas que valem", () => {
    expect(ehDataDeInventario("2026-12-31")).toBe(true);
    expect(ehDataDeInventario("2027-02-28")).toBe(true);
    expect(ehDataDeInventario("2027-01-15")).toBe(false);
  });
  it("uma posição no meio do caminho é prévia do próximo inventário", () => {
    expect(dataDeInventarioPara("2026-12-29")).toBe("2026-12-31");
    expect(dataDeInventarioPara("2027-01-15")).toBe("2027-02-28");
    expect(dataDeInventarioPara("2027-03-10")).toBe("2027-02-28");
  });
  it("a tela abre em hoje antes do primeiro inventário e, depois, no último já vencido", () => {
    expect(dataInicialDaTela("2026-12-29")).toBe("2026-12-29");
    expect(dataInicialDaTela("2026-12-31")).toBe("2026-12-31");
    expect(dataInicialDaTela("2027-01-20")).toBe("2026-12-31");
    expect(dataInicialDaTela("2027-02-28")).toBe("2027-02-28");
    expect(dataInicialDaTela("2027-04-01")).toBe("2027-02-28");
  });
});

function r2(n: number) { return Math.round(n * 100) / 100; }
