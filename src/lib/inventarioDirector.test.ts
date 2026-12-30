import { describe, expect, it } from "vitest";
import { lerNotas, montarInventario, resumirInventario } from "@/lib/inventarioAbertura";
import { gerarBlocoH } from "@/lib/blocoH";

// Linhas no formato que ponte-director/consultas devolve (inventario_abertura e inventario_notas):
// o cadastro fiscal vem como texto JSON, com o NCM de 8 dígitos e o CST de PIS direto.
const abertura = [
  { id_loja: 1, codigo: 100, codigo_barras: "7891234567895", descricao: "ARROZ T1 5KG", mercadologico1: "MERCEARIA", mercadologico2: "BASICA", estoque_atual: 50, estoque_na_data: null,
    custo_com_imposto: 20, custo_sem_imposto: 18, custo_medio_com_imposto: 19, ultima_nota: 5001, ultima_entrada: "2026-12-28", ultimo_fornecedor: "FORN A",
    fiscal: '{"ncm":"10063021","cst_pis":"6","cst_cofins":"6","cst_pis_entrada":"73","cest":"1700100","unidade":"UN","erp":"director"}' },
  { id_loja: 1, codigo: 200, descricao: "XAMPU 350ML", mercadologico1: "PERFUMARIA", estoque_atual: 8, estoque_na_data: null, custo_com_imposto: 9, custo_medio_com_imposto: 9,
    ultima_nota: 5002, ultima_entrada: "2026-12-10", fiscal: '{"ncm":"33051000","cst_pis":"4","cst_cofins":"4","unidade":"UN","erp":"director"}' },
  { id_loja: 1, codigo: 300, descricao: "BISCOITO", mercadologico1: "MERCEARIA", estoque_atual: 5, estoque_na_data: null, custo_com_imposto: 36, custo_sem_imposto: 30,
    ultima_nota: 5005, ultima_entrada: "2026-10-11", fiscal: '{"ncm":"19053100","cst_pis":"1","unidade":"CAIXA","erp":"director"}' },
];
const notas = [
  { id_loja: 1, codigo: 300, ordem: 1, id_nota: 5, numero_nota: 5005, serie: "1", chave_nfe: "6".repeat(44), data_entrada: "2026-10-11", fornecedor: "FORN A", cnpj_fornecedor: "11.222.333/0001-44", tipo_entrada: "COMPRA", quantidade: 3, custo_unitario: 36, cst_entrada: 50 },
  { id_loja: 1, codigo: 200, ordem: 1, id_nota: 2, numero_nota: 5002, serie: "1", chave_nfe: null, data_entrada: "2026-12-10", fornecedor: "FORN A", cnpj_fornecedor: "11.222.333/0001-44", tipo_entrada: "COMPRA", quantidade: 8, custo_unitario: 9, cst_entrada: 4 },
];

describe("Inventário com as consultas do Director", () => {
  it("lê NCM, CST e unidade do texto JSON e enquadra o crédito", () => {
    const itens = montarInventario(abertura, "PRESUMIDO", "COM_IMPOSTO", {});
    const [arroz, xampu, biscoito] = itens;
    expect(arroz).toMatchObject({ ncm: "10063021", regimeHoje: "ZERO", origemHoje: "erp", situacao: "FORA", unidade: "UN", quantidade: 50, saldoDeAgora: true, valor: 1000 });
    expect(xampu).toMatchObject({ ncm: "33051000", regimeHoje: "MONOFASICO", situacao: "ELEGIVEL", credito: 6.66 });
    expect(biscoito).toMatchObject({ regimeHoje: "TRIBUTADO", situacao: "ELEGIVEL", unidade: "CAIXA", valor: 180, credito: 16.65 });
    expect(resumirInventario(itens)).toMatchObject({ valorInventario: 1252, comSaldoDeAgora: 3, semNcm: 0 });
    const h = gerarBlocoH(itens, { data: "2026-12-31", codCta: "", incluirCadastro: true });
    expect(h.texto).toContain("|0200|300|BISCOITO|||CAIXA|00|19053100||19||||");
    expect(h.unidadePadrao).toBe(0);
  });
  it("cobre o estoque com as notas e lê o CST da entrada e o CNPJ", () => {
    const porProduto = lerNotas(notas);
    expect(porProduto.get("200")![0]).toMatchObject({ numero: "5002", chave: "", cstEntrada: "04", cnpj: "11222333000144" });
    const itens = montarInventario(abertura, "PRESUMIDO", "COM_IMPOSTO", {}, undefined, porProduto);
    expect(itens[2]).toMatchObject({ qtdCoberta: 3, base: 108 }); // 3 de 5 caixas com nota
    expect(itens[2].pendencias.join(" ")).toMatch(/cobrem 3 de 5/);
    expect(itens[1].pendencias).toContain("Nota de compra sem chave de acesso gravada");
    expect(itens[0]).toMatchObject({ qtdCoberta: 0 }); // arroz sem nota nos 24 meses
  });
});
