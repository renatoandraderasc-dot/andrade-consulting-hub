import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/ClientLayout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" }, isGlobalAdmin: true }) }));
vi.mock("@/hooks/useDepartamentosPermitidos", () => ({ useDepartamentosPermitidos: () => ({ permiteDept: () => true }) }));
vi.mock("@/lib/lojasPermitidas", () => ({ carregarLojasPermitidas: async () => [{ id: "s1", name: "Loja Teste" }] }));
vi.mock("@/lib/selectedStore", () => ({ saveSelectedStore: () => {} }));
vi.mock("@/integrations/supabase/client", () => {
  const tabela = (nome: string) => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => (nome === "store_vr_config"
      ? { data: { codigo_loja: "1" }, error: null }
      : { data: { config: { regime: "PRESUMIDO" } }, error: null }) }) }),
  });
  return { supabase: { from: tabela } };
});
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
const chamadas: string[] = [];
vi.mock("@/lib/vrReport", () => ({
  avisoRelatorio: (r: { erro: string | null }) => r.erro,
  chamarRelatorio: async (_s: string, relatorio: string, params: { data?: string }, opts: { forcar?: boolean }) => {
    chamadas.push(`${relatorio}:${opts.forcar ? "loja" : "salvo"}:${params.data ?? ""}`);
    const base = { indisponivel: false, offline: false, erro: null as string | null, atualizadoEm: "2026-12-21T12:00:00Z", doCache: false };
    if (!opts.forcar) return { ...base, dados: [], erro: "Ainda não salvo." };
    if (relatorio === "pricing_tributario_piscofins") return { ...base, dados: [{ linha: { id: 2, descricao: "MONOFASICO", cst: 4 } }, { linha: { id: 0, descricao: "TRIBUTADO", cst: 1 } }] };
    return { ...base, dados: [
      { id_loja: 1, codigo: 1, descricao: "XAMPU 350ML", mercadologico1: "PERFUMARIA", estoque_atual: 10, estoque_na_data: null, custo_sem_imposto: 10, ultima_nota: 123, ultima_entrada: "2026-12-10", fiscal: { ncm1: 3305, ncm2: 10, ncm3: 0, id_tipopiscofins: 2 } },
      { id_loja: 1, codigo: 5, descricao: "ITEM NEGATIVO", mercadologico1: "LIMPEZA", estoque_atual: -3, estoque_na_data: null, custo_sem_imposto: 4, ultima_nota: 9, ultima_entrada: "2026-11-01", fiscal: { ncm1: 3402, ncm2: 20, ncm3: 0, id_tipopiscofins: 0 } },
    ] };
  },
}));

import InventarioAbertura from "@/pages/InventarioAbertura";

describe("tela Inventário de 31/12", () => {
  it("abre sem consultar a loja e, no Atualizar, mostra valor, crédito e pendências", async () => {
    render(<InventarioAbertura />);
    await waitFor(() => expect(chamadas.some((c) => c.startsWith("inventario_abertura:salvo"))).toBe(true));
    expect(chamadas.some((c) => c.includes(":loja:"))).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: /Atualizar/ }));
    expect(await screen.findByText("XAMPU 350ML")).toBeTruthy();
    expect(screen.getAllByText(/R\$\s100,00/).length).toBeGreaterThan(0); // valor do inventário e base
    expect(screen.getAllByText(/R\$\s9,25/).length).toBeGreaterThan(0); // crédito
    expect(screen.getByText(/R\$\s0,77/)).toBeTruthy(); // parcela de 1/12
    expect(screen.getByText(/Estoque negativo: contar e ajustar/)).toBeTruthy();
    expect(screen.getAllByText("Gera crédito").length).toBeGreaterThan(0);
  });
});
