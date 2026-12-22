import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Search } from "lucide-react";
import PesquisaModulos from "@/components/PesquisaModulos";

describe("Pesquisa de módulos", () => {
  it("pesquisa sem acentos e abre o endereço do módulo disponível", () => {
    render(<MemoryRouter><PesquisaModulos grupos={[{ id: "comercial", label: "Comercial", items: [{ path: "/cotacoes", label: "Cotação de Fornecedores", icon: Search }] }]} /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Pesquisar módulos"), { target: { value: "cotacao" } });
    expect(screen.getByRole("link")).toHaveAttribute("href", "/cotacoes");
    expect(screen.getByRole("status")).toHaveTextContent("1 módulo encontrado");
    fireEvent.change(screen.getByLabelText("Pesquisar módulos"), { target: { value: "Usuários" } });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Nenhum módulo encontrado");
    fireEvent.click(screen.getByRole("button", { name: "Limpar pesquisa de módulos" }));
    expect(screen.getByLabelText("Pesquisar módulos")).toHaveValue("");
  });
});