import { useEffect, useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type ItemInventario } from "@/lib/inventarioAbertura";
import { candidatosContar, candidatosNegativos, listaComEscolha, valorNegativo, LIMITE_LISTA } from "@/lib/inventarioEstudo";
import { carregarLogoEstudo } from "@/lib/inventarioEstudoPdf";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

interface Props {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  itens: ItemInventario[];
  onGerar: (contar: ItemInventario[], negativos: ItemInventario[], logo: string | null) => void;
}

export default function EstudoPdfDialog({ open, onOpenChange, itens, onGerar }: Props) {
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  // O logo é lido ao abrir, para o clique em Gerar PDF baixar o arquivo na hora.
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    setOcultos(new Set());
    let vivo = true;
    carregarLogoEstudo().then((l) => { if (vivo) setLogo(l); });
    return () => { vivo = false; };
  }, [open]);

  const contar = useMemo(() => listaComEscolha(candidatosContar(itens), ocultos), [itens, ocultos]);
  const negativos = useMemo(() => listaComEscolha(candidatosNegativos(itens), ocultos), [itens, ocultos]);
  const alternar = (uid: string, marcado: boolean) => setOcultos((s) => { const n = new Set(s); if (marcado) n.delete(uid); else n.add(uid); return n; });

  const lista = (titulo: string, explicacao: string, l: typeof contar, valor: (i: ItemInventario) => number) => (
    <section aria-label={titulo}>
      <h3 className="text-sm font-semibold">{titulo}</h3>
      <p className="mb-2 text-xs text-muted-foreground">{explicacao}</p>
      {l.linhas.length === 0 ? (
        <p className="rounded-md border border-border p-3 text-xs text-muted-foreground">Nenhum item nesta lista.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {l.linhas.map(({ item, marcado }) => (
            <li key={item.uid}>
              <label className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${marcado ? "" : "text-muted-foreground"}`}>
                <Checkbox checked={marcado} onCheckedChange={(v) => alternar(item.uid, v === true)} aria-label={`${titulo}: ${item.descricao}`} />
                <span className="min-w-0 flex-1 truncate">{item.descricao}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{qtd(item.quantidade)}</span>
                <span className="w-28 shrink-0 text-right tabular-nums">{brl(valor(item))}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Exportar estudo (PDF)</DialogTitle>
          <DialogDescription>
            Escolha os produtos que aparecem nas duas listas do estudo. Ao desmarcar um produto, o próximo da ordem entra no lugar. Isso só esconde a linha: os totais continuam iguais aos da tela.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {lista("Contar primeiro", `Os ${LIMITE_LISTA} itens com saldo positivo de maior valor.`, contar, (i) => i.valor)}
          {lista("Maiores negativos", `Os ${LIMITE_LISTA} itens com saldo negativo de maior valor em módulo.`, negativos, valorNegativo)}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={logo === undefined || !itens.length} onClick={() => onGerar(contar.visiveis, negativos.visiveis, logo ?? null)}>
            <FileText className="mr-2 h-4 w-4" /> Gerar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
