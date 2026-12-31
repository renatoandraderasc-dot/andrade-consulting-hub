import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { montarInventario } from "@/lib/inventarioAbertura";
import EstudoPdfDialog from "./EstudoPdfDialog";

vi.mock("@/lib/inventarioEstudoPdf", () => ({ carregarLogoEstudo: () => Promise.resolve(null) }));

const dados = Array.from({ length: 8 }, (_, k) => ({
  codigo: k + 1, descricao: `POSITIVO ${k + 1}`, ncm: "19053100", estoque_na_data: 10, custo_sem_imposto: 100 - k, mercadologico1: "MERCEARIA", ultima_nota: "1",
})).concat(Array.from({ length: 7 }, (_, k) => ({
  codigo: k + 20, descricao: `NEGATIVO ${k + 1}`, ncm: "19053100", estoque_na_data: -10, custo_sem_imposto: 50 - k, mercadologico1: "MERCEARIA", ultima_nota: "1",
})));

describe("diálogo Exportar estudo (PDF)", () => {
  it("abre com 5 de cada lista marcados; desmarcar um chama o próximo e o PDF sai sem ele", async () => {
    const onGerar = vi.fn();
    render(<EstudoPdfDialog open onOpenChange={() => {}} itens={montarInventario(dados, "PRESUMIDO", "SEM_IMPOSTO")} onGerar={onGerar} />);
    const contar = screen.getByRole("region", { name: "Contar primeiro" });
    const negativos = screen.getByRole("region", { name: "Maiores negativos" });
    expect(within(contar).getAllByRole("checkbox", { checked: true })).toHaveLength(5);
    expect(within(negativos).getAllByRole("checkbox", { checked: true })).toHaveLength(5);
    expect(within(contar).queryByText("POSITIVO 6")).toBeNull();

    fireEvent.click(within(contar).getByRole("checkbox", { name: "Contar primeiro: POSITIVO 2" }));
    expect(within(contar).getByText("POSITIVO 6")).toBeTruthy();
    expect(within(contar).getAllByRole("checkbox", { checked: true })).toHaveLength(5);
    expect(within(contar).getByRole("checkbox", { name: "Contar primeiro: POSITIVO 2" }).getAttribute("aria-checked")).toBe("false");

    const gerar = screen.getByRole("button", { name: "Gerar PDF" });
    await waitFor(() => expect((gerar as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(gerar);
    const [c, n] = onGerar.mock.calls[0];
    expect(c.map((i: { descricao: string }) => i.descricao)).toEqual(["POSITIVO 1", "POSITIVO 3", "POSITIVO 4", "POSITIVO 5", "POSITIVO 6"]);
    expect(n.map((i: { descricao: string }) => i.descricao)).toEqual(["NEGATIVO 1", "NEGATIVO 2", "NEGATIVO 3", "NEGATIVO 4", "NEGATIVO 5"]);
  });
});
