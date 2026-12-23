import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pedidoExclusao, nomeRelatorio, type PreviaExclusao } from "@/lib/dadosCliente";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";

interface Props {
  loja: { store_id: string; name: string };
  relatorios: string[];
  de: string;
  ate: string;
  bloqueado: boolean;
}

export default function ApagarLeituras({ loja, relatorios, de, ate, bloqueado }: Props) {
  const cliente = useQueryClient();
  const [relatorio, setRelatorio] = useState("");
  const [previa, setPrevia] = useState<(PreviaExclusao & { inicio: string; fim: string; relatorio: string }) | null>(null);
  const [confirmacao, setConfirmacao] = useState("");
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const consultar = useMutation({
    mutationFn: async () => {
      const pedido = pedidoExclusao(de, ate, relatorio);
      const { data, error } = await supabase.rpc("admin_apagar_leituras_cliente", { p_store: loja.store_id, ...pedido });
      if (error) throw new Error(error.message);
      return { ...(data as unknown as PreviaExclusao), inicio: pedido.p_inicio, fim: pedido.p_fim, relatorio };
    },
    onMutate: () => { setErro(""); setAviso(""); },
    onSuccess: (p) => { if (!p.leituras) setAviso("Nenhuma leitura inteiramente contida neste período. Nada será apagado."); else { setConfirmacao(""); setPrevia(p); } },
    onError: (e: Error) => setErro(e.message),
  });
  const apagar = useMutation({
    mutationFn: async () => {
      if (!previa || confirmacao !== loja.name || bloqueado) throw new Error("Confira o cliente e aguarde a carga terminar.");
      const { data, error } = await supabase.rpc("admin_apagar_leituras_cliente", {
        p_store: loja.store_id, p_relatorio: previa.relatorio, p_inicio: previa.inicio, p_fim: previa.fim,
        p_token: previa.token, p_confirmacao: confirmacao,
      });
      if (error) throw new Error(error.message);
      return data as unknown as PreviaExclusao;
    },
    onSuccess: async (p) => {
      setPrevia(null); setErro(""); setAviso(`${p.leituras} leituras apagadas do Hub. Nenhum dado foi alterado no sistema da loja.`);
      // All consumers must reread; copies already imported into other tables are explicitly not erased.
      await cliente.invalidateQueries();
    },
    onError: (e: Error) => setErro(e.message),
  });
  const ocupado = consultar.isPending || apagar.isPending;
  return <section aria-label="Apagar leituras" className="rounded-lg border border-destructive/30 p-4 space-y-3">
    <h3 className="font-heading font-semibold flex items-center gap-2"><Trash2 className="w-4 h-4" /> Apagar leituras do Hub</h3>
    <p className="text-xs text-muted-foreground">Usa o período De/Até acima. Apaga apenas leituras do relatório escolhido inteiramente dentro dele, incluindo suas versões. Cadastros sem data, metas, realizado importado, compras importadas, Book e lançamentos não são apagados.</p>
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-64 flex-1"><Label>Relatório a apagar</Label><Select value={relatorio} onValueChange={setRelatorio} disabled={ocupado}>
        <SelectTrigger aria-label="Relatório a apagar"><SelectValue placeholder="Escolha um relatório" /></SelectTrigger>
        <SelectContent>{relatorios.map((r) => <SelectItem key={r} value={r}>{nomeRelatorio(r).nome}</SelectItem>)}</SelectContent>
      </Select></div>
      <Button variant="destructive" disabled={bloqueado || ocupado || !relatorio} onClick={() => consultar.mutate()}>Conferir o que será apagado</Button>
    </div>
    <p className="text-xs text-muted-foreground">A exclusão não pode ser desfeita aqui. Leituras podem voltar em uma nova carga ou sincronização; telas já abertas podem manter dados até serem atualizadas.</p>
    {bloqueado && <p className="text-xs text-warning">Aguarde a carga deste cliente terminar antes de apagar.</p>}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    {aviso && <p role="status" className="text-sm">{aviso}</p>}
    <AlertDialog open={!!previa} onOpenChange={(v) => { if (!v && !apagar.isPending) setPrevia(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Apagar leituras de {loja.name}?</AlertDialogTitle>
          <AlertDialogDescription>{previa && `${nomeRelatorio(previa.relatorio).nome}: ${previa.inicio} a ${previa.fim}. Serão apagadas ${previa.leituras} leituras (${previa.linhas} linhas, contando versões). Metas, realizado importado, compras importadas, Book e lançamentos permanecem intactos.`}</AlertDialogDescription>
        </AlertDialogHeader>
        <Label htmlFor="confirmar-cliente">Digite o nome completo do cliente para confirmar</Label>
        <Input id="confirmar-cliente" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} disabled={apagar.isPending} />
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={apagar.isPending}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" disabled={confirmacao !== loja.name || bloqueado || apagar.isPending} onClick={() => apagar.mutate()}>{apagar.isPending ? "Apagando…" : "Apagar definitivamente"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}