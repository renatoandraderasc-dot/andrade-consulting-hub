import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { excelGestao, tabelaGestaoExport, type OpcoesGestaoExport } from "./exportGestaoProdutos";

const opcoes: OpcoesGestaoExport = { loja: "Loja Teste", mes: "2026-12", aba: "pendentes", meses: ["nov/2026", "out/2026", "set/2026"], filtros: "AÇOUGUE", linhas: [
  { codigo: "001", ean: "0123456789012", produto: "Produto A", categoria: "AÇOUGUE", tipo: "sem_giro", atualVol: 0, volumesMeses: [10, 20, 30], mediaVol: 20, queda: 100, estoque: null },
  { codigo: "002", ean: "", produto: "Produto B", categoria: "AÇOUGUE", tipo: "em_queda", atualVol: 5, volumesMeses: [10, 10, 10], mediaVol: 10, queda: 50, estoque: 7 },
] };
describe("Exportação Gestão Produtos", () => {
  it("subtotal usa todos os produtos filtrados e a mesma queda ponderada da tela", () => {
    expect(tabelaGestaoExport(opcoes).total?.slice(5)).toEqual([5, 20, 30, 40, 30, (25 / 30) * 100, 7]);
  });
  it("preserva códigos/EAN e estoque desconhecido sem transformar em zero", () => {
    const primeira = tabelaGestaoExport(opcoes).linhas[0];
    expect(primeira[0]).toBe("001");
    expect(primeira[2]).toBe("0123456789012");
    expect(primeira.at(-1)).toBeNull();
  });
  it("exporta mais que a página de 50 produtos em Excel", async () => {
    const linhas = Array.from({ length: 60 }, (_, i) => ({ ...opcoes.linhas[0], codigo: String(i) }));
    const blob = excelGestao({ ...opcoes, linhas });
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result as ArrayBuffer); r.onerror = reject; r.readAsArrayBuffer(blob); });
    const wb = XLSX.read(bytes, { type: "array" });
    const dados = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.Produtos, { header: 1 });
    expect(dados).toHaveLength(62);
    expect(dados[60][0]).toBe("59");
    expect(dados[1][2]).toBe("0123456789012");
  });
  it("cientes mantém autoria e não inventa volumes históricos", () => {
    const { colunas, linhas, total } = tabelaGestaoExport({ ...opcoes, aba: "cientes", linhas: [{ ...opcoes.linhas[0], created_at: "2026-12-10T14:00:00Z", user_nome: "Responsável" }] });
    expect(colunas.slice(-2)).toEqual(["Ciência em", "Marcado por"]);
    expect(linhas[0].at(-1)).toBe("Responsável");
    expect(total).toBeNull();
  });
});