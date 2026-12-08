import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { chaveForaMix, useForaMix } from "@/lib/foraMix";
import { filtrarProdutosGestao, processarLoteGestao, selecionarProdutosGestao } from "@/lib/gestaoProdutos";
import { supabase } from "@/integrations/supabase/client";

const PAGE_SIZE = 50;

export default function ProdutosForaMix() {
  const { user, isGlobalAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { permiteDept, loading: loadingDept } = useDepartamentosPermitidos();
  const [params, setParams] = useSearchParams();
  const busca = params.get("busca") ?? "";
  const categoria = params.get("categoria") ?? "todas";
  const pagina = Math.max(1, Number(params.get("pagina")) || 1);
  const definir = (campos: Record<string, string>) => setParams((atual) => {
    const novo = new URLSearchParams(atual);
    for (const [k, v] of Object.entries({ pagina: "", ...campos })) { if (v && v !== "todas") novo.set(k, v); else novo.delete(k); }
    return novo;
  }, { replace: true });
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [chaves, setChaves] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null);
  const foraMix = useForaMix(storeId);

  useEffect(() => {
    let ativo = true;
    void carregarLojasPermitidas(user?.id, isGlobalAdmin).then((lista) => {
      if (!ativo) return;
      setLojas(lista);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(lista.find((l) => l.id === sid)?.id ?? lista[0]?.id ?? "");
    });
    return () => { ativo = false; };
  }, [user?.id, isGlobalAdmin]);
  useEffect(() => { setChaves(new Set()); }, [storeId, busca, categoria]);

  const permitidos = foraMix.registros.filter((p) => !loadingDept && permiteDept(p.categoria)).map((p) => ({ ...p, chave: p.produto_chave, produto: p.descricao, tipo: "" }));
  const categorias = [...new Set(permitidos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtrados = filtrarProdutosGestao(permitidos, categoria, "todos", busca).sort((a, b) => a.categoria.localeCompare(b.categoria, "pt-BR") || a.produto.localeCompare(b.produto, "pt-BR"));
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / PAGE_SIZE));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * PAGE_SIZE, paginaAtual * PAGE_SIZE);
  const selecionados = filtrados.filter((p) => chaves.has(p.chave));
  const paginaSelecionada = visiveis.length > 0 && visiveis.every((p) => chaves.has(p.chave));
  const paginaParcial = visiveis.some((p) => chaves.has(p.chave));
  const selecionar = (itens: { chave: string }[], valor: boolean) => setChaves((anterior) => selecionarProdutosGestao(anterior, itens, valor));
  const nomeLoja = lojas.find((l) => l.id === storeId)?.name;

  async function devolver(itens: { chave: string }[]) {
    if (!user || salvando || !itens.length) return;
    const loja = storeId;
    let feitos = 0;
    setSalvando(itens.length === 1 ? itens[0].chave : "lote");
    if (itens.length > 1) setProgresso({ feitos: 0, total: itens.length });
    try {
      await processarLoteGestao(itens, async (lote) => {
        const { error } = await supabase.from("produtos_fora_mix").delete().eq("store_id", loja).in("produto_chave", lote.map((p) => p.chave));
        if (error) throw error;
        setChaves((anterior) => selecionarProdutosGestao(anterior, lote, false));
      }, (n) => { feitos = n; if (itens.length > 1) setProgresso({ feitos: n, total: itens.length }); });
      toast.success(feitos === 1 ? "Produto devolvido ao mix. Ele volta a aparecer nos relatórios." : `${feitos} produtos devolvidos ao mix.`);
    } catch {
      toast.error(`${feitos} de ${itens.length} produtos devolvidos. Os restantes continuam fora do mix.`);
    } finally {
      await queryClient.invalidateQueries({ queryKey: chaveForaMix(loja) });
      setSalvando(null); setProgresso(null);
    }
  }

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="w-full mx-auto space-y-4 p-3 sm:p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Ban className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Produtos fora do mix</h1>
          <Button asChild variant="outline" size="sm" className="ml-auto"><Link to="/gestao-produtos"><ArrowLeft className="mr-2 h-4 w-4" />Gestão de Produtos</Link></Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Estes produtos não aparecem em Gestão de Produtos, na lista de sem giro do PIC, em Produtos sem venda, no Estoque Dinâmico, na Capilaridade nem nas listas do resumo diário do WhatsApp. Os totais de venda continuam completos. Use Voltar ao mix para o produto aparecer de novo.
        </p>

        <Card className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[auto_auto_minmax(240px,1fr)] xl:items-end">
            {lojas.length > 1 && (
              <div className="min-w-0 space-y-1">
                <label className="text-xs text-muted-foreground">Loja</label>
                <Select value={storeId} disabled={!!salvando} onValueChange={(id) => { setStoreId(id); definir({ categoria: "" }); saveSelectedStore(id); }}>
                  <SelectTrigger className="w-full xl:w-[220px]" aria-label="Loja"><SelectValue placeholder="Loja" /></SelectTrigger>
                  <SelectContent className="bg-popover">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <label className="text-xs text-muted-foreground">Departamento</label>
              <Select value={categorias.includes(categoria) ? categoria : "todas"} onValueChange={(v) => definir({ categoria: v })}>
                <SelectTrigger className="w-full xl:w-[220px]" aria-label="Departamento"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="todas">Todos</SelectItem>
                  {categorias.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="relative min-w-0">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Buscar produto" className="pl-9" placeholder="Buscar por descrição, código ou EAN" value={busca} onChange={(e) => definir({ busca: e.target.value })} />
            </div>
          </div>
        </Card>

        {foraMix.consulta.isSuccess && filtrados.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label="Seleção de produtos">
            <Button variant="outline" size="sm" disabled={!!salvando} onClick={() => selecionar(filtrados, true)}>Selecionar todos do filtro ({filtrados.length})</Button>
            <span className="text-sm text-muted-foreground" role="status">{selecionados.length} selecionados</span>
            {selecionados.length > 0 && <Button variant="ghost" size="sm" disabled={!!salvando} onClick={() => selecionar(filtrados, false)}>Limpar seleção</Button>}
            <Button size="sm" disabled={!!salvando || !selecionados.length} onClick={() => setConfirmar(true)}><Undo2 className="mr-2 h-4 w-4" />Voltar selecionados ao mix</Button>
            {progresso && <span className="w-full text-sm text-muted-foreground" role="status">Devolvendo ao mix: {progresso.feitos} de {progresso.total} produtos</span>}
          </div>
        )}
        <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Voltar produtos ao mix?</AlertDialogTitle>
              <AlertDialogDescription>{selecionados.length} produtos de {nomeLoja} voltarão a aparecer nos relatórios.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => void devolver(selecionados)}>Confirmar</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Card className="overflow-hidden">
          {foraMix.consulta.isPending || loadingDept ? (
            <div className="p-4 space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
          ) : foraMix.consulta.error ? (
            <div className="p-10 text-center text-sm text-muted-foreground">Não foi possível carregar os produtos fora do mix. <Button variant="link" className="h-auto p-0" onClick={() => void foraMix.consulta.refetch()}>Tentar novamente</Button></div>
          ) : !filtrados.length ? (
            <div className="p-10 text-center text-sm text-muted-foreground">{permitidos.length ? "Nenhum produto fora do mix neste filtro." : "Nenhum produto fora do mix nesta loja. Marque produtos pelo botão Fora do mix na Gestão de Produtos."}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2"><Checkbox aria-label="Selecionar página" checked={paginaSelecionada ? true : paginaParcial ? "indeterminate" : false} disabled={!!salvando} onCheckedChange={(v) => selecionar(visiveis, v === true)} /></th>
                    {["Cód.", "Descrição", "EAN", "Departamento", "Fora do mix desde", "Marcado por"].map((t) => <th key={t} className="px-3 py-2 text-left font-medium whitespace-nowrap">{t}</th>)}
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((p) => (
                    <tr key={p.id} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2"><Checkbox aria-label={`Selecionar ${p.codigo || p.produto}`} checked={chaves.has(p.chave)} disabled={!!salvando} onCheckedChange={(v) => selecionar([p], v === true)} /></td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.codigo || "—"}</td>
                      <td className="px-3 py-2 min-w-[220px] font-medium">{p.produto}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{p.ean || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.categoria || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{new Date(p.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.user_nome || "Usuário"}</td>
                      <td className="px-3 py-2 text-right"><Button size="sm" variant="outline" disabled={!!salvando} onClick={() => void devolver([p])}><Undo2 className="mr-2 h-4 w-4" />{salvando === p.chave ? "Voltando…" : "Voltar ao mix"}</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {totalPaginas > 1 && (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>Página {paginaAtual} de {totalPaginas} — {filtrados.length} produtos</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={paginaAtual <= 1} onClick={() => definir({ pagina: String(paginaAtual - 1) })}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={paginaAtual >= totalPaginas} onClick={() => definir({ pagina: String(paginaAtual + 1) })}>Próxima</Button>
            </div>
          </div>
        )}
      </div>
    </ClientLayout>
  );
}
