import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

const ABAS = [
  { to: "/precificacao/inventario", nome: "Inventário" },
  { to: "/precificacao/inventario/cadastro", nome: "Conferência de cadastro" },
];

/** Abas entre o Inventário de 31/12 e a Conferência de cadastro (mesma permissão de acesso). */
export default function InventarioAbas() {
  return (
    <nav aria-label="Telas do inventário" className="flex flex-wrap gap-1 border-b border-border">
      {ABAS.map((a) => (
        <NavLink key={a.to} to={a.to} end
          className={({ isActive }) => cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
            isActive ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {a.nome}
        </NavLink>
      ))}
    </nav>
  );
}
