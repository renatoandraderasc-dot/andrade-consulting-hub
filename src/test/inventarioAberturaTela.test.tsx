import { dataInicialDaTela } from "@/lib/inventarioAbertura";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/ClientLayout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" }, isGlobalAdmin: true }) }));
vi.mock("@/hooks/useDepartamentosPermitidos", () => ({ useDepartamentosPermitidos: () => ({ permiteDept: () => true }) }));
vi.mock("@/lib/lojasPermitidas", () => ({ carregarLojasPermitidas: async () => [{ id: "s1", name: "Loja Teste" }, { id: "s2", name: "Loja Dois" }] }));
vi.mock("@/lib/selectedStore", () => ({ saveSelectedStore: () => {} }));
const periodosPedidos: (number | undefined)[] = [];
vi.mock("@/lib/estoqueDinamicoInventario", () => ({
  PERIODOS_DINAMICO: [30, 60, 90, 180, 365],
  PERIODO_DINAMICO_PADRAO: 90,
  periodoValido: (v: unknown) => ([30, 60, 90, 180, 365].includes(Number(v)) ? Number(v) : 90),
  carregarEstoqueDinamicoInventario: async (_s: string, o: { aoProgredir?: (f: number, t: number) => void; dias?: number }) => {
    periodosPedidos.push(o.dias);
    o.aoProgredir?.(2, 2);
    return { estoque: new Map([["1", 4]]), comEntrada: 1, diasSemLeitura: ["2026-12-01"], inicio: "2026-09-23", fim: "2026-12-21" };
  },
}));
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
    if (relatorio === "inventario_notas") return { ...base, dados: [
      { codigo: 1, ordem: 1, id_nota: 7, numero_nota: 123, serie: "1", chave_nfe: "3".repeat(44), data_entrada: "2026-12-10", fornecedor: "FORN", quantidade: 6, custo_unitario: 10 },
      { codigo: 1, ordem: 2, id_nota: 6, numero_nota: 98, serie: "1", chave_nfe: "", data_entrada: "2026-10-02", fornecedor: "FORN", quantidade: 24, custo_unitario: 9 },
    ] };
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
    expect(screen.getAllByText(/R\$\s0,77/).length).toBeGreaterThan(0); // parcela de 1/12 (resumo e registro F150)
    expect(screen.getByText(/Registro F150/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Baixar F150/ })).toBeTruthy();
    expect(screen.getByText(/Estoque negativo: contar e ajustar/)).toBeTruthy();
    expect(screen.getAllByText("Gera crédito").length).toBeGreaterThan(0);
    // as notas cobrem o estoque de 10: 6 da nota 123 e 4 das 24 da nota 98
    expect(screen.getByText("Notas que cobrem o estoque")).toBeTruthy();
    expect(screen.getByText(/6 de 6/)).toBeTruthy();
    expect(screen.getByText(/4 de 24/)).toBeTruthy();
    expect(screen.getByText(/1 itens com o estoque todo coberto/)).toBeTruthy();
    expect(screen.getByText(/1 com nota sem chave de acesso gravada/)).toBeTruthy();
    expect(chamadas.some((c) => c.startsWith("inventario_notas:loja"))).toBe(true);
    // total da empresa: a outra loja só entra com leitura salva no Hub; sem ela, fica fora e a tela avisa
    expect(screen.getByText("Crédito total da empresa")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Somar Loja Dois"));
    expect(await screen.findByText(/Sem leitura salva de .*abra esta loja/)).toBeTruthy();
    expect(screen.getByText(/Total da empresa \(1 de 2 lojas\)/)).toBeTruthy();
    // controle mensal: parte do crédito do F150 e monta as 12 parcelas; sem a tabela no Hub, guarda no navegador
    expect(screen.getByText("Controle mensal do aproveitamento do crédito")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Usar o crédito do F150 desta tela/ }));
    expect(screen.getByText("12/12")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Utilizado em fev/2027"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar controle/ }));
    expect(await screen.findByText(/Guardado só neste navegador/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("inventario_credito_controle:s1")!).controle.meses["2027-02"].utilizado).toBe(0.5);
    // posição de todas as lojas: lê o estoque de agora de cada loja só no clique; sem a tabela no Hub, avisa para baixar o Excel
    expect(chamadas.some((c) => c.startsWith("estoque_atual"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Guardar a posição de 2 lojas/ }));
    expect(await screen.findByText(/2 lojas foram lidas mas o Hub não conseguiu guardar/)).toBeTruthy();
    expect(chamadas.filter((c) => c.startsWith("estoque_atual:loja")).length).toBe(2);
    expect(screen.getByText(/2 de 2 lojas com a posição de/)).toBeTruthy();
    // Bloco H: só o item com saldo positivo entra; o botão gera o arquivo no leiaute da EFD
    const blobs: Blob[] = [];
    URL.createObjectURL = (b: Blob) => { blobs.push(b); return "blob:x"; };
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = () => {}; // o navegador de teste não baixa arquivos
    fireEvent.change(screen.getByLabelText(/Conta contábil do estoque/), { target: { value: "1.1.03" } });
    fireEvent.click(screen.getByRole("button", { name: /Baixar Bloco H/ }));
    const texto = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsText(blobs[0]); });
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const dia = dataInicialDaTela(hoje);
    expect(texto.split("\r\n")).toEqual([
      "|0190|UN|UNIDADE|",
      "|0200|1|XAMPU 350ML|||UN|00|33051000||33||||",
      "|H001|0|",
      `|H005|${dia.slice(8, 10)}${dia.slice(5, 7)}${dia.slice(0, 4)}|100,00|01|`,
      "|H010|1|UN|10,000|10,000000|100,00|0|||1.1.03||",
      "|H990|4|",
      "",
    ]);
  });
});

describe("tela Inventário de 31/12 com estoque dinâmico", () => {
  it("usa o estoque dinâmico no Bloco H quando a opção está escolhida", async () => {
    localStorage.setItem("inventario_abertura:s1", JSON.stringify({ baseQtd: "DINAMICO", codCta: "1.1.03", diasDinamico: 180 }));
    const blobs: Blob[] = [];
    URL.createObjectURL = (b: Blob) => { blobs.push(b); return "blob:x"; };
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = () => {};
    render(<InventarioAbertura />);
    fireEvent.click(await screen.findByRole("button", { name: /Atualizar/ }));
    expect(await screen.findByText(/Estoque dinâmico em 1 de 2 itens: compras de 23\/09\/2026 a 21\/12\/2026/)).toBeTruthy();
    expect(await screen.findByText(/não devolveu as vendas de 1 dias \(o mais recente, 01\/12\/2026\)/)).toBeTruthy();
    expect(screen.getByText(/quantidade pelo estoque dinâmico/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Baixar Bloco H/ }));
    const texto = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsText(blobs[0]); });
    expect(texto).toContain("|H010|1|UN|4,000|10,000000|40,00|0|||1.1.03||");
    expect(periodosPedidos).toEqual([180]); // o período salvo vai para o cálculo
    expect(screen.getByLabelText("Compras consideradas no estoque dinâmico")).toBeTruthy();
    expect(texto).toMatch(/\|H005\|\d{8}\|40,00\|01\|/);
  });
});
