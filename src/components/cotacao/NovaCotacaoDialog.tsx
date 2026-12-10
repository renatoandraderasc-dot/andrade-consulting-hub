import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardPaste, ListPlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { cotacaoDb, type Fornecedor, type ItemNovo } from "@/lib/cotacao/tipos";
import { dataBR, hojeSaoPaulo, juntarItens, lerListaColada, lerPreco } from "@/lib/cotacao/util";

interface Props {
  aberto: boolean; storeId: string; fornecedores: Fornecedor[]; criadoPor: string;
  /** Data (AAAA-MM-DD) de uma lista "Enviar para cotação" a carregar ao abrir. */
  listaInicial?: string | null;
  /** Produtos já escolhidos (Cotação da loja) para abrir a cotação preenchida. */
  itensIniciais?: ItemNovo[] | null;
  onFechar: () => void; onCriada: (id: string) => void;
}

export default function NovaCotacaoDialog({ aberto, storeId, fornecedores, criadoPor, listaInicial, itensIniciais, onFechar, onCriada }: Props) {
  const [titulo, setTitulo] = useState("");
  const [prazo, setPrazo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [itens, setItens] = useState<ItemNovo[]>([]);
  const [colado, setColado] = useState("");
  const [dataLista, setDataLista] = useState("");
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const ativos = useMemo(() => fornecedores.filter((f) => f.ativo), [fornecedores]);

  // Listas marcadas com "Enviar para cotação" na Gestão de Produtos (últimos 90 dias).
  const listas = useQuery({
    queryKey: ["cotacao-listas-gestao", storeId], enabled: aberto && !!storeId,
    queryFn: async () => {
      const desde = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
      const { data, error } = await supabase.from("produtos_gestao_cotacoes").select("data_envio, codigo, ean, descricao, categoria").eq("store_id", storeId).gte("data_envio", desde).order("data_envio", { ascending: false }).order("descricao").limit(5000);
      if (error) throw error;
      return data;
    },
  });
  const datas = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of listas.data ?? []) m.set(l.data_envio, (m.get(l.data_envio) ?? 0) + 1);
    return [...m].map(([data, quantidade]) => ({ data, quantidade }));
  }, [listas.data]);

  const carregarLista = (data: string, substituir = false) => {
    const novos = (listas.data ?? []).filter((l) => l.data_envio === data).map((l) => ({ codigo: l.codigo, ean: l.ean, descricao: l.descricao, categoria: l.categoria, quantidade: 1, unidade: "UN" }));
    if (!novos.length) return;
    setItens((atuais) => juntarItens(substituir ? [] : atuais, novos));
  };

  useEffect(() => {
    if (!aberto) return;
    setTitulo(itensIniciais?.length ? `Cotação da loja — ${dataBR(hojeSaoPaulo())}` : ""); setPrazo(""); setObservacao(""); setItens(itensIniciais ?? []); setColado(""); setDataLista(listaInicial ?? ""); setEscolhidos(new Set());
  }, [aberto, listaInicial, itensIniciais]);
  useEffect(() => {
    if (!aberto || !listaInicial || !listas.data) return;
    carregarLista(listaInicial, true);
    setTitulo((t) => t || `Produtos sem giro e em queda — ${dataBR(listaInicial)}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, listaInicial, listas.data]);

  function adicionarColados() {
    const novos = lerListaColada(colado);
    if (!novos.length) { toast.error("Não encontrei produtos no texto colado."); return; }
    setItens((atuais) => juntarItens(atuais, novos));
    setColado("");
  }

  async function criar() {
    if (salvando) return;
    if (!titulo.trim()) { toast.error("Dê um título para a cotação."); return; }
    if (!itens.length) { toast.error("Inclua pelo menos um produto."); return; }
    if (!escolhidos.size) { toast.error("Escolha pelo menos um fornecedor."); return; }
    if (prazo && prazo < hojeSaoPaulo()) { toast.error("O prazo não pode ser uma data que já passou."); return; }
    setSalvando(true);
    const { data, error } = await cotacaoDb.rpc("cotacao_criar", { p_store_id: storeId, p_titulo: titulo.trim(), p_prazo: prazo || null, p_observacao: observacao.trim(), p_criado_por: criadoPor, p_itens: itens, p_fornecedores: [...escolhidos] });
    setSalvando(false);
    if (error || !data) { toast.error("Não foi possível criar a cotação. Nada foi gravado."); return; }
    toast.success("Cotação criada. Agora envie o link e a senha para cada fornecedor.");
    onCriada(String(data));
  }

  const marcar = (id: string, v: boolean) => setEscolhidos((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });

  return (
    <Dialog open={aberto} onOpenChange={(a) => { if (!a && !salvando) onFechar(); }}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Nova cotação</DialogTitle></DialogHeader>
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
            <div className="space-y-1"><Label htmlFor="cot-titulo">Título</Label><Input id="cot-titulo" value={titulo} maxLength={120} placeholder="Ex.: Mercearia — semana 50" onChange={(e) => setTitulo(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="cot-prazo">Prazo para responder (opcional)</Label><Input id="cot-prazo" type="date" min={hojeSaoPaulo()} value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="cot-obs">Observação para os fornecedores (opcional)</Label><Input id="cot-obs" value={observacao} maxLength={300} placeholder="Ex.: preço unitário com impostos, entrega na loja" onChange={(e) => setObservacao(e.target.value)} /></div>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Produtos ({itens.length})</h3>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2 rounded-md border border-border p-3">
                <Label className="text-xs text-muted-foreground">Lista da Gestão de Produtos (Enviar para cotação)</Label>
                <div className="flex gap-2">
                  <Select value={dataLista} onValueChange={setDataLista}>
                    <SelectTrigger className="h-9 text-xs" aria-label="Lista por data"><SelectValue placeholder={listas.isPending ? "Carregando…" : datas.length ? "Escolha a data" : "Nenhuma lista enviada"} /></SelectTrigger>
                    <SelectContent className="bg-popover">{datas.map((d) => <SelectItem key={d.data} value={d.data}>{dataBR(d.data)} ({d.quantidade} produtos)</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" disabled={!dataLista} onClick={() => carregarLista(dataLista)}><ListPlus className="w-4 h-4 mr-2" />Incluir</Button>
                </div>
              </div>
              <div className="space-y-2 rounded-md border border-border p-3">
                <Label htmlFor="cot-colar" className="text-xs text-muted-foreground">Colar do Excel ou digitar: código ; descrição ; quantidade (um produto por linha)</Label>
                <Textarea id="cot-colar" rows={2} className="text-xs" value={colado} placeholder={"123;ARROZ 5KG;10\nFEIJAO 1KG"} onChange={(e) => setColado(e.target.value)} />
                <Button size="sm" variant="outline" disabled={!colado.trim()} onClick={adicionarColados}><ClipboardPaste className="w-4 h-4 mr-2" />Incluir produtos</Button>
              </div>
            </div>
            {itens.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-md border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="px-2 py-1.5 text-left font-medium">Cód.</th><th className="px-2 py-1.5 text-left font-medium">Descrição</th><th className="px-2 py-1.5 text-right font-medium">Quantidade</th><th /></tr></thead>
                  <tbody>
                    {itens.map((i, idx) => (
                      <tr key={`${i.codigo}|${i.descricao}`} className="border-t border-border">
                        <td className="px-2 py-1 whitespace-nowrap">{i.codigo || "—"}</td>
                        <td className="px-2 py-1">{i.descricao}</td>
                        <td className="px-2 py-1 text-right"><Input className="ml-auto h-7 w-24 text-right text-xs" inputMode="decimal" aria-label={`Quantidade de ${i.descricao}`} defaultValue={String(i.quantidade).replace(".", ",")} onBlur={(e) => { const q = lerPreco(e.target.value) ?? 1; e.target.value = String(q).replace(".", ","); setItens((l) => l.map((x, n) => n === idx ? { ...x, quantidade: q } : x)); }} /></td>
                        <td className="px-2 py-1 text-right"><Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label={`Remover ${i.descricao}`} onClick={() => setItens((l) => l.filter((_, n) => n !== idx))}><Trash2 className="w-3.5 h-3.5" /></Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Fornecedores ({escolhidos.size} de {ativos.length})</h3>
              {ativos.length > 1 && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setEscolhidos(escolhidos.size === ativos.length ? new Set() : new Set(ativos.map((f) => f.id)))}>{escolhidos.size === ativos.length ? "Desmarcar todos" : "Marcar todos"}</Button>}
            </div>
            {!ativos.length ? <p className="text-sm text-muted-foreground">Cadastre os fornecedores na aba Fornecedores antes de criar a cotação.</p> : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ativos.map((f) => (
                  <label key={f.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted/40">
                    <Checkbox checked={escolhidos.has(f.id)} onCheckedChange={(v) => marcar(f.id, v === true)} />
                    <span className="min-w-0 truncate">{f.nome}</span>
                  </label>
                ))}
              </div>
            )}
          </section>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button disabled={salvando} onClick={() => void criar()}>{salvando ? "Criando…" : "Criar cotação"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
