import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/ClientLayout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/pricing/AplicarPrecosDialog", () => ({
  default: ({ open, itens }: { open: boolean; itens: { precoMeta: number }[] }) => (open ? <div data-testid="envio">{itens.map((i) => i.precoMeta).join("|")}</div> : null),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" }, isGlobalAdmin: true }) }));
vi.mock("@/hooks/useDepartamentosPermitidos", () => ({ useDepartamentosPermitidos: () => ({ permiteDept: () => true, restrito: false }) }));
vi.mock("@/lib/lojasPermitidas", () => ({ carregarLojasPermitidas: async () => [{ id: "s1", name: "Loja Teste" }] }));
vi.mock("@/lib/selectedStore", () => ({ saveSelectedStore: () => {} }));
vi.mock("@/integrations/supabase/client", () => {
  const tabela = (nome: string) => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => (nome === "store_vr_config"
      ? { data: { codigo_loja: "1", sistema: "VR" }, error: null }
      : { data: { config: { regime: "PRESUMIDO", aliquota2027: 10 } }, error: null }) }) }),
    upsert: async () => ({ error: null }),
  });
  return { supabase: { from: tabela } };
});
// O gráfico mede o próprio tamanho; o navegador de teste não tem ResizeObserver.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
const chamadas: string[] = [];
vi.mock("@/lib/vrReport", () => ({
  avisoRelatorio: (r: { erro: string | null }) => r.erro,
  chamarRelatorio: async (_s: string, relatorio: string, _p: unknown, opts: { forcar?: boolean }) => {
    chamadas.push(`${relatorio}:${opts.forcar ? "loja" : "salvo"}`);
    const base = { indisponivel: false, offline: false, erro: null as string | null, atualizadoEm: "2026-12-21T12:00:00Z", doCache: false };
    if (!opts.forcar) return { ...base, dados: [], erro: "Este período ainda não está salvo no Hub." };
    if (relatorio === "pricing_tributario_piscofins") return { ...base, dados: [{ linha: { id: 2, descricao: "MONOFASICO", cst: 4 } }, { linha: { id: 1, descricao: "ALIQUOTA ZERO", cst: 6 } }] };
    return { ...base, dados: [
      { id_loja: 1, codigo: 10, descricao: "CERVEJA LATA 350ML", mercadologico1: "BEBIDAS", preco_atual: 10, custo_com_imposto: 7, quantidade_periodo: 90, venda_periodo: 900, em_oferta_hoje: false, fiscal: { ncm1: 2203, ncm2: 0, ncm3: 0, id_tipopiscofins: 2 } },
      { id_loja: 1, codigo: 12, descricao: "ARROZ 5KG", mercadologico1: "MERCEARIA", preco_atual: 27.9, custo_com_imposto: 23, quantidade_periodo: 10, venda_periodo: 279, em_oferta_hoje: false, fiscal: { ncm1: 1006, ncm2: 30, ncm3: 21, id_tipopiscofins: 1 } },
    ] };
  },
}));

import PricingTributario from "@/pages/PricingTributario";

describe("tela Pricing Tributário", () => {
  it("abre sem consultar a loja e, no Atualizar, mostra o impacto e o preço sugerido", async () => {
    render(<PricingTributario />);
    await waitFor(() => expect(chamadas).toContain("pricing_tributario:salvo"));
    expect(chamadas.some((c) => c.endsWith(":loja"))).toBe(false);
    expect(await screen.findByText(/clique em Atualizar para consultar/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Atualizar/ }));
    expect(await screen.findByText("CERVEJA LATA 350ML")).toBeTruthy();
    expect(screen.getByText("ARROZ 5KG")).toBeTruthy();
    // cerveja: monofásica hoje, alíquota cheia + Seletivo em 2027; margem cai de 3,00 para 2,73 por unidade (x 30 por mês)
    expect(screen.getAllByText("Monofásico").length).toBeGreaterThan(0);
    expect(screen.getByText("IS")).toBeTruthy();
    expect(screen.getAllByText(/-R\$\s8,18/).length).toBeGreaterThan(0);
    expect(screen.getByText(/R\$\s10,49/)).toBeTruthy();
    // arroz: alíquota zero antes e depois, preço não muda e não pode ser marcado
    expect(screen.getAllByText("Alíquota zero").length).toBeGreaterThan(1);
    expect((screen.getByLabelText("Selecionar ARROZ 5KG") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText("Selecionar CERVEJA LATA 350ML"));
    fireEvent.click(screen.getByRole("button", { name: /Enviar ao lote do VR \(1\)/ }));
    expect(screen.getByTestId("envio").textContent).toBe("10.49");
  });
});
