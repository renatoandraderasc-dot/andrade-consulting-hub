import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/query-core";

const { from, chamarRelatorio } = vi.hoisted(() => ({ from: vi.fn(), chamarRelatorio: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@/lib/vrReport", () => ({
  chamarRelatorio,
  avisoRelatorio: (r: { erro: string | null }) => r.erro,
}));

import { escolherLeituraInventario, lerInventarioMaisRecente, opcoesLeituraConferencia } from "./conferenciaCadastroLeitura";
import { montarInventario } from "./inventarioAbertura";

const semApoio = { dados: [], indisponivel: false, offline: false, erro: "Apoio não salvo." };
const respostaHub = (resultado: { data: unknown; error: { message: string } | null }) => {
  from.mockImplementation((tabela: string) => {
    if (tabela === "relatorio_cache") {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.gt = () => q;
      q.order = () => q;
      q.limit = async () => resultado;
      return q;
    }
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.maybeSingle = async () => ({ data: { codigo_loja: "1" }, error: null });
    return q;
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  chamarRelatorio.mockResolvedValue(semApoio);
});

describe("leitura mais recente do inventário", () => {
  it("usa a última leitura mesmo com data, origem e params diferentes", async () => {
    const registros = [
      { id: 1, params: { data: "2026-12-30", loja: "1" }, dados: [{ codigo: "antigo" }], linhas: 1, atualizado_em: "2026-12-31T13:00:00Z", origem: "manual" },
      { id: 2, params: { data: "2026-12-31" }, dados: [{ codigo: "novo" }], linhas: 8665, atualizado_em: "2026-12-31T14:36:00Z", origem: "proxy" },
    ];
    expect(escolherLeituraInventario(registros)?.id).toBe(2);
    respostaHub({ data: registros, error: null });
    const r = await lerInventarioMaisRecente("bom-de-preco");
    expect(r?.dia).toBe("2026-12-31");
    expect(r?.bruto).toEqual([{ codigo: "novo" }]);
    expect(r?.lidoEm).toBe("2026-12-31T14:36:00Z");
  });

  it("fiscal em texto JSON e departamento continuam formando o item", () => {
    const itens = montarInventario([{
      codigo: "1", descricao: "REFRIGERANTE 2L", departamento: "BEBIDAS", codigo_barras: "7891000100103",
      estoque_atual: 2, custo_sem_imposto: 10, ultima_nota: "123", fiscal: '{"ncm":"22021000"}',
    }], "PRESUMIDO", "SEM_IMPOSTO");
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ m1: "BEBIDAS", ncm: "22021000", quantidade: 2 });
  });

  it("erro da leitura é propagado, não vira ausência de inventário", async () => {
    respostaHub({ data: null, error: { message: "falha ao ler o inventário" } });
    await expect(lerInventarioMaisRecente("bom-de-preco")).rejects.toThrow("falha ao ler o inventário");
  });
});

describe("reabertura da aba", () => {
  it("busca de novo ao reabrir e troca a leitura antiga pela nova", async () => {
    const client = new QueryClient();
    const queryFn = vi.fn<() => Promise<{ lidoEm: string }>>()
      .mockResolvedValueOnce({ lidoEm: "2026-12-31T14:34:00Z" })
      .mockResolvedValueOnce({ lidoEm: "2026-12-31T15:11:00Z" });
    const options = { queryKey: ["conferencia-cadastro-leitura", "loja"], queryFn, ...opcoesLeituraConferencia };
    const abrir = () => {
      const observer = new QueryObserver(client, options);
      const fechar = observer.subscribe(() => {});
      return { observer, fechar };
    };

    const primeira = abrir();
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(primeira.observer.getCurrentResult().data?.lidoEm).toBe("2026-12-31T14:34:00Z"));
    primeira.fechar();

    const segunda = abrir();
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(segunda.observer.getCurrentResult().data?.lidoEm).toBe("2026-12-31T15:11:00Z"));
    segunda.fechar();
    client.clear();
  });
});
