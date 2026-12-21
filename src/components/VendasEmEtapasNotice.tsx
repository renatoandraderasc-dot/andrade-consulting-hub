import { AlertTriangle, Loader2 } from "lucide-react";
import type { ProgressoVendas, VendasParciais } from "@/lib/vendasDiarias";

interface Props {
  progresso?: ProgressoVendas | null;
  incompleto?: VendasParciais | null;
  className?: string;
}

const dataBr = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

/** Vendas buscadas na loja um dia por vez: mostra o andamento e avisa quando o periodo ficou incompleto. */
export default function VendasEmEtapasNotice({ progresso, incompleto, className = "" }: Props) {
  if (progresso && progresso.total > 0) {
    const pct = Math.round((progresso.feitos / progresso.total) * 100);
    return (
      <div role="status" className={`rounded-lg border border-border bg-card px-4 py-3 ${className}`}>
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
          Buscando as vendas na loja, um dia por vez: {progresso.feitos} de {progresso.total} dias
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Os números abaixo vão aumentando conforme os dias chegam. Cada dia buscado fica guardado e não é pedido de novo à loja.
        </p>
      </div>
    );
  }
  if (incompleto) {
    return (
      <div role="alert" className={`rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 ${className}`}>
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <AlertTriangle className="w-4 h-4 text-amber-500" />
          Vendas carregadas só até {incompleto.ate ? dataBr(incompleto.ate) : "—"}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          A loja não respondeu o dia {dataBr(incompleto.falhou)}. Os totais abaixo estão incompletos; clique em Atualizar para continuar de onde parou.
        </p>
        <p className="mt-1 font-mono text-[10px] text-muted-foreground/70">{incompleto.erro}</p>
      </div>
    );
  }
  return null;
}
