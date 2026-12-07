import { beforeEach, expect, it, vi } from "vitest";

const { chamar, salvo } = vi.hoisted(() => ({ chamar: vi.fn(), salvo: vi.fn() }));
vi.mock("@/lib/vrReport", () => ({ chamarRelatorio: chamar }));
vi.mock("@/lib/hubDiario", async original => ({
  ...await original<typeof import("./hubDiario")>(), lerRelatorioSalvo: salvo,
}));
import { consultarProdutosCompras } from "./comprasDetalhe";

const ok = (dados: unknown[] = []) => ({ dados, erro: null, offline: false, indisponivel: false });
beforeEach(() => { vi.clearAllMocks(); salvo.mockResolvedValue(null); });

it("reaproveita o período completo salvo sem consultar a ponte", async () => {
  salvo.mockResolvedValue({ dados: [{ codigo: 18023, total_venda: 500 }], atualizadoEm: "2026-12-01" });
  const r = await consultarProdutosCompras("loja", "2026-11-01", "2026-11-30");
  expect(chamar).not.toHaveBeenCalled();
  expect(r.dados[0].total_venda).toBe(500);
});

it("consulta dias sequenciais e soma venda, CMV e compra sem somar estoque", async () => {
  let ativas = 0, maximo = 0;
  chamar.mockImplementation(async () => {
    ativas++; maximo = Math.max(maximo, ativas);
    await Promise.resolve(); ativas--;
    return ok([{ codigo: "18023", total_venda: 100, cmv: 60, total_compra: 40, estoque_atual: 369 }]);
  });
  const r = await consultarProdutosCompras("loja", "2026-11-29", "2026-11-30");
  expect(maximo).toBe(1);
  expect(chamar.mock.calls.map(c => c[2])).toEqual([
    { inicio: "2026-11-29", fim: "2026-11-29", limite: 200000 },
    { inicio: "2026-11-30", fim: "2026-11-30", limite: 200000 },
  ]);
  expect(r.dados).toEqual([{ codigo: "18023", total_venda: 200, cmv: 120, total_compra: 80, estoque_atual: 369 }]);
});

it("não publica total parcial quando um dia falha e permite nova tentativa", async () => {
  chamar.mockResolvedValueOnce(ok([{ codigo: 1, total_venda: 100 }]))
    .mockResolvedValueOnce({ ...ok(), erro: "Signal timed out" });
  const falhou = await consultarProdutosCompras("loja", "2026-11-29", "2026-11-30");
  expect(falhou.erro).toBe("Signal timed out");
  expect(falhou.dados).toEqual([]);
  chamar.mockResolvedValue(ok([{ codigo: 1, total_venda: 100 }]));
  const retomou = await consultarProdutosCompras("loja", "2026-11-29", "2026-11-30");
  expect(retomou.dados[0].total_venda).toBe(200);
});

it("o relatório alternativo também consulta um dia por vez", async () => {
  chamar.mockImplementation(async (_loja, relatorio) => relatorio === "compras_vendas_produto"
    ? { ...ok(), indisponivel: true } : ok([{ codigo: 1, total_vendido: 50 }]));
  const r = await consultarProdutosCompras("loja", "2026-11-29", "2026-11-30");
  expect(chamar.mock.calls.map(c => c[1])).toEqual(["compras_vendas_produto", "vendas_hierarquia_periodo", "vendas_hierarquia_periodo"]);
  expect(r.dados[0].total_vendido).toBe(100);
});

it("rejeita leituras truncadas sem virar ausência de vendas", async () => {
  chamar.mockResolvedValue(ok(Array.from({ length: 200000 }, () => ({ codigo: 1 }))));
  const r = await consultarProdutosCompras("loja", "2026-11-29", "2026-11-30");
  expect(r.erro).toContain("incompleta");
  expect(r.dados).toEqual([]);
  expect(chamar).toHaveBeenCalledTimes(1);
});