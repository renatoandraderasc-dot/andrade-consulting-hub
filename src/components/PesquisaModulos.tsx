import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Grupo = {
  id: string;
  label: string;
  items: { path: string; label: string; icon: React.ElementType }[];
};

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

/** Recebe a mesma lista já autorizada que aparece no menu. */
export default function PesquisaModulos({ grupos }: { grupos: Grupo[] }) {
  const [params, setParams] = useSearchParams();
  const pesquisa = params.get("modulo") || "";
  const termos = normalizar(pesquisa).trim().split(/\s+/).filter(Boolean);
  const resultados = grupos.flatMap(grupo => grupo.items
    .filter(item => termos.every(termo => normalizar(`${item.label} ${grupo.label}`).includes(termo)))
    .map(item => ({ ...item, grupo: grupo.label })));
  const alterar = (valor: string) => setParams(anterior => {
    const proximo = new URLSearchParams(anterior);
    if (valor) proximo.set("modulo", valor); else proximo.delete("modulo");
    return proximo;
  }, { replace: true });

  return (
    <section aria-label="Pesquisa de módulos" className="mx-6 mt-6 rounded-xl border border-border bg-card p-4" data-no-print="true">
      <label htmlFor="pesquisa-modulos" className="mb-2 block text-sm font-semibold text-foreground">Pesquisar módulos</label>
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input id="pesquisa-modulos" type="search" placeholder="Digite o nome do módulo, como Compras, Book ou Escala..." value={pesquisa} onChange={evento => alterar(evento.target.value)} className="pl-9 pr-12" />
        {pesquisa && <Button variant="ghost" size="icon" aria-label="Limpar pesquisa de módulos" onClick={() => alterar("")} className="absolute right-1 top-1 h-8 w-8"><X className="h-4 w-4" /></Button>}
      </div>
      {termos.length > 0 ? <>
        <p role="status" className="mt-3 text-xs text-muted-foreground">{resultados.length === 0 ? "Nenhum módulo encontrado. Tente outro nome." : `${resultados.length} módulo${resultados.length === 1 ? "" : "s"} encontrado${resultados.length === 1 ? "" : "s"}`}</p>
        <div className="mt-2 grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {resultados.map(item => <Link key={item.path} to={item.path} className="flex items-center gap-3 rounded-lg border border-border p-3 text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <item.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.label}</span><span className="block text-xs text-muted-foreground">{item.grupo}</span></span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>)}
        </div>
      </> : <p className="mt-2 text-xs text-muted-foreground">Encontre e abra os módulos disponíveis no seu menu.</p>}
    </section>
  );
}