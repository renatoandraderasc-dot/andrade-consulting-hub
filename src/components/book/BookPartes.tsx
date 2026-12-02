import { useEffect, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import type { Cor } from "@/lib/carteira";

export const COR: Record<Cor, string> = {
  verde: "hsl(var(--success))",
  ambar: "hsl(var(--warning))",
  vermelho: "hsl(var(--destructive))",
  cinza: "hsl(var(--muted-foreground))",
};

export const Semaforo = ({ cor, children }: { cor: Cor; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums" style={{ color: COR[cor] }}>
    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: COR[cor] }} aria-hidden />
    {children}
  </span>
);

export const Aviso = ({ children = "Dado ainda não sincronizado" }: { children?: React.ReactNode }) => (
  <div className="rounded-lg border border-dashed bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
    {children}
  </div>
);

export interface Barra {
  rotulo: string;
  valor: number | null;
  /** valor escrito ao lado da barra */
  texto: string;
  destaque?: boolean;
  /** cor própria (ex.: faixas do PIC); sem ela, destaque = cor principal e as demais cinza */
  cor?: string;
  extra?: React.ReactNode;
}

/** Barras horizontais com o rótulo e o valor sempre visíveis. `marca` desenha uma linha de referência. */
export const Barras = ({ barras, marca, maximo }: { barras: Barra[]; marca?: { valor: number; rotulo: string }; maximo?: number }) => {
  const max = Math.max(maximo || 0, marca?.valor || 0, ...barras.map((b) => Math.abs(b.valor ?? 0)), 0) || 1;
  return (
    <div className="space-y-3" role="list">
      {barras.map((b, i) => (
        <div key={`${b.rotulo}-${i}`} role="listitem" className="grid grid-cols-1 sm:grid-cols-[11rem_1fr] gap-x-4 gap-y-1 items-center">
          <div className={`text-sm ${b.destaque ? "font-semibold" : "text-muted-foreground"}`}>{b.rotulo}</div>
          <div>
            <div className="flex items-center gap-3">
              <div className="relative h-8 flex-1 rounded bg-muted/50">
                {b.valor != null && (
                  <div
                    className="h-8 rounded"
                    style={{
                      width: `${Math.max((Math.abs(b.valor) / max) * 100, 0.5)}%`,
                      backgroundColor: b.cor ?? (b.destaque ? "hsl(var(--primary))" : "hsl(var(--muted-foreground) / 0.35)"),
                    }}
                  />
                )}
                {marca && (
                  <div className="absolute inset-y-[-4px] w-0.5 bg-foreground" style={{ left: `${(marca.valor / max) * 100}%` }} aria-hidden />
                )}
              </div>
              <div className={`w-32 shrink-0 text-right tabular-nums text-sm ${b.destaque ? "font-semibold" : ""} ${b.valor == null ? "text-muted-foreground" : ""}`}>
                {b.texto}
              </div>
            </div>
            {b.extra && <div className="mt-1 text-xs">{b.extra}</div>}
          </div>
        </div>
      ))}
      {marca && <p className="text-xs text-muted-foreground">A linha vertical marca {marca.rotulo}.</p>}
    </div>
  );
};

/** Espaço de texto "Insight": o administrador escreve, os demais só leem. Salva ao sair do campo. */
export const Insight = ({
  texto, podeEditar, onSalvar, titulo = "Insight", linhas = 4,
}: { texto: string; podeEditar: boolean; onSalvar: (t: string) => void; titulo?: string; linhas?: number }) => {
  const [valor, setValor] = useState(texto);
  useEffect(() => setValor(texto), [texto]);
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {podeEditar ? (
        <Textarea
          aria-label={titulo}
          rows={linhas}
          value={valor}
          placeholder="Escreva aqui a leitura deste resultado."
          onChange={(e) => setValor(e.target.value)}
          onBlur={() => valor !== texto && onSalvar(valor)}
        />
      ) : (
        <p className="min-h-16 whitespace-pre-wrap rounded-md border bg-muted/30 px-3 py-2 text-sm">
          {texto || <span className="text-muted-foreground">Sem insight registrado.</span>}
        </p>
      )}
    </div>
  );
};
