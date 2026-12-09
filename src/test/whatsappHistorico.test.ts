import { describe, expect, it } from "vitest";
import { lerPrint, montarHistorico, resumoEnviado } from "@/lib/whatsappHistorico";

const LOJA = "a0e2d7f3-7017-4b27-9afe-6749be40f7df";
const base = {
  contatos: [
    { id: "c1", nome: "João", telefone: "5511999990000", store_id: LOJA },
    { id: "c2", nome: "Grupo Diretoria", telefone: "123@g.us", store_id: null },
  ],
  lojas: [{ id: LOJA, name: "Sm Medeiros" }],
  relatorios: [{ id: "compras_vendas", nome: "Compras × Vendas" }],
};

describe("histórico do WhatsApp", () => {
  it("lê a loja e a tela do caminho do print", () => {
    expect(lerPrint(`prints/abc/${LOJA}-compras_vendas-2.png`)).toEqual({ lojaId: LOJA, relatorioId: "compras_vendas" });
    expect(lerPrint("foto.png")).toBeNull();
  });

  it("mostra cliente, contatos e o que foi enviado em cada mensagem", () => {
    const [auto, manual] = montarHistorico({
      ...base,
      campanhas: [{ id: "k1", titulo: "Status", mensagem: "Bom dia", imagens: ["a.png"], contato_ids: ["c1"], status: "concluida", created_at: "2026-12-01T12:00:00Z" }],
      envios: [{ campanha_id: "k1", contato_id: "c1", telefone: "5511999990000", status: "enviado", imagens: [`prints/k1/${LOJA}-compras_vendas-1.png`] }],
      status: [{ id: "s1", tipo: "diario", contato_id: "c2", status: "enviado", erro: null, mensagem: "📊 *Resumo de 07/12/2026 — Supermercado Santa*\nMeta do dia", created_at: "2026-12-08T12:00:00Z" }],
    });
    expect(manual).toMatchObject({ clientes: ["Sm Medeiros"], contatos: ["João"], prints: ["Compras × Vendas"], imagens: 1, enviados: 1 });
    expect(resumoEnviado(manual)).toBe("Bom dia · 1 imagem · Prints: Compras × Vendas");
    expect(auto).toMatchObject({ origem: "automatico", titulo: "Resumo diário", clientes: ["Supermercado Santa"], contatos: ["Grupo Diretoria"] });
  });

  it("teste não é atribuído aos contatos marcados", () => {
    const [t] = montarHistorico({
      ...base, envios: [], status: [],
      campanhas: [{ id: "k2", titulo: "teste", mensagem: "", imagens: [], contato_ids: ["c1"], status: "teste", created_at: "2026-11-23T10:00:00Z" }],
    });
    expect(t.contatos).toEqual(["Número de teste"]);
    expect(t.clientes).toEqual([]);
    expect(resumoEnviado(t)).toBe("Sem conteúdo registrado");
  });
});
