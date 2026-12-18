import { describe, it, expect } from "vitest";
import { HUB_TABELAS } from "@/lib/mcp/hub-tabelas";

describe("MCP do Hub: lista de tabelas liberadas", () => {
  it("nao libera configuracao interna nem colunas de senha, token ou chave de API", () => {
    expect(HUB_TABELAS.saas_config).toBeUndefined();
    expect(HUB_TABELAS.store_vr_config).not.toContain("api_key");
    expect(HUB_TABELAS.cotacao_fornecedores).not.toContain("senha");
    expect(HUB_TABELAS.cotacao_convites).not.toContain("token");
    expect(HUB_TABELAS.produtos_gestao_cotacoes).not.toContain("vr_senha");
    for (const cols of Object.values(HUB_TABELAS))
      for (const c of cols) expect(/senha|password|secret|token|api_key/i.test(c)).toBe(false);
  });
  it("cobre os modulos principais", () => {
    for (const t of ["overpricing_itens", "compras_historico", "cotacoes", "encartes", "escala_funcionarios", "book_kpis_mensais", "store_daily_metrics"])
      expect(HUB_TABELAS[t]?.length).toBeGreaterThan(0);
  });
});
