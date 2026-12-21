import { fmtMargem } from "@/lib/formatoMargem";
import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/formatters";
import { Alternativa, pct } from "./types";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  titulo: string;
  alternativas: Alternativa[];
  onEscolher: (alt: Alternativa) => void;
  /** busca o produto no sistema da loja pelo código ou código de barras; devolve true quando achou */
  onBuscarCodigo?: (codigo: string) => Promise<boolean>;
}

const motivoTexto = (m: Record<string, number> | undefined) => {
  if (!m) return "";
  const partes: string[] = [];
  if (m.giro != null) partes.push(`giro ${(m.giro * 100).toFixed(0)}%`);
  if (m.folga_margem != null) partes.push(`folga de margem ${(m.folga_margem * 100).toFixed(0)}%`);
  if (m.competitividade != null) partes.push(`competitividade ${(m.competitividade * 100).toFixed(0)}%`);
  if (m.estoque != null) partes.push(`estoque ${(m.estoque * 100).toFixed(0)}%`);
  return partes.join(" · ");
};

const TrocaProdutoDialog = ({ open, onOpenChange, titulo, alternativas, onEscolher, onBuscarCodigo }: Props) => {
  const [codigo, setCodigo] = useState("");
  const [buscando, setBuscando] = useState(false);
  const buscar = async () => {
    const c = codigo.trim();
    if (!c || !onBuscarCodigo) return;
    setBuscando(true);
    const achou = await onBuscarCodigo(c).catch(() => false);
    setBuscando(false);
    if (achou) { setCodigo(""); onOpenChange(false); }
  };
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-4xl">
      <DialogHeader>
        <DialogTitle>Escolher produto — {titulo}</DialogTitle>
      </DialogHeader>
      {onBuscarCodigo && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); buscar(); }}
        >
          <div className="flex-1 space-y-1">
            <label htmlFor="troca-codigo" className="text-xs text-muted-foreground">
              Adicionar pelo código ou código de barras
            </label>
            <Input
              id="troca-codigo" value={codigo} inputMode="numeric" autoFocus
              placeholder="Ex.: 14464 ou 7891234567890"
              onChange={(e) => setCodigo(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={buscando || !codigo.trim()}>
            <Search className="w-4 h-4 mr-2" /> {buscando ? "Buscando…" : "Buscar e usar"}
          </Button>
        </form>
      )}
      {alternativas.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          Nenhuma alternativa sugerida para esta posição.
        </p>
      ) : (
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2">Cód</th>
                <th className="py-2 pr-2">Produto</th>
                <th className="py-2 pr-2 text-right">Venda</th>
                <th className="py-2 pr-2 text-right">Oferta</th>
                <th className="py-2 pr-2 text-right">Margem oferta</th>
                <th className="py-2 pr-2 text-right">Score</th>
                <th className="py-2 pr-2">Motivo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {alternativas.map((a) => {
                const margem = a.preco_oferta != null && a.preco_oferta > 0 ? ((a.preco_oferta - a.pmz) / a.preco_oferta) * 100 : null;
                return (
                  <tr key={a.codigo} className={`border-b border-border/50 ${a.bloqueado ? "text-muted-foreground bg-muted/40" : ""}`}>
                    <td className="py-2 pr-2 font-mono text-xs">{a.codigo}</td>
                    <td className="py-2 pr-2">
                      {a.descricao}
                      <span className="block text-xs text-muted-foreground">{a.categoria}</span>
                      {a.bloqueado && <span className="block text-xs text-destructive">Bloqueado: {a.bloqueado}</span>}
                    </td>
                    <td className="py-2 pr-2 text-right">{formatBRL(a.preco_venda)}</td>
                    <td className="py-2 pr-2 text-right">
                      {a.preco_oferta != null ? formatBRL(a.preco_oferta) : "—"}
                      {a.preco_clube != null && <span className="block text-xs text-muted-foreground">clube {formatBRL(a.preco_clube)}</span>}
                    </td>
                    <td className="py-2 pr-2 text-right">{fmtMargem(margem)}</td>
                    <td className="py-2 pr-2 text-right">{a.score.toFixed(2)}</td>
                    <td className="py-2 pr-2 text-xs text-muted-foreground">
                      {motivoTexto(a.motivo)}
                      {a.preco_concorrente
                        ? ` · ${a.concorrente ?? "concorrente"} ${formatBRL(a.preco_concorrente)}`
                        : ""}
                    </td>
                    <td className="py-2">
                      {a.bloqueado ? (
                        <Button
                          size="sm" variant="outline"
                          onClick={() => {
                            if (!window.confirm(`${a.descricao} está bloqueado (${a.bloqueado}). Usar mesmo assim?`)) return;
                            onEscolher(a); onOpenChange(false);
                          }}
                        >
                          Usar mesmo assim
                        </Button>
                      ) : (
                        <Button size="sm" onClick={() => { onEscolher(a); onOpenChange(false); }}>
                          Usar
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </DialogContent>
  </Dialog>
  );
};

export default TrocaProdutoDialog;
