import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { cotacaoDb, type Cotacao, type Fornecedor } from "@/lib/cotacao/tipos";
import { dataBR, dataHoraBR, hojeSaoPaulo } from "@/lib/cotacao/util";
import FornecedoresTab from "@/components/cotacao/FornecedoresTab";
import NovaCotacaoDialog from "@/components/cotacao/NovaCotacaoDialog";
import CotacaoLojaTab from "@/components/cotacao/CotacaoLojaTab";
import ParametrosCompraForm from "@/components/cotacao/ParametrosCompraForm";
import { ConfiguracaoTela } from "@/components/ConfiguracaoTela";
import type { ItemNovo } from "@/lib/cotacao/tipos";

type CotacaoLista = Cotacao & { cotacao_itens: { count: number }[]; cotacao_convites: { id: string; respondido_em: string | null }[] };

export default function Cotacoes() {
  const { user, isGlobalAdmin } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [aba, setAba] = useState("cotacoes");
  const [nova, setNova] = useState(false);
  const [itensLoja, setItensLoja] = useState<ItemNovo[] | null>(null);
  const listaInicial = /^\d{4}-\d{2}-\d{2}$/.test(params.get("lista") ?? "") ? params.get("lista") : null;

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

  const chaveFornecedores = ["cotacao-fornecedores", storeId];
  const fornecedores = useQuery({
    queryKey: chaveFornecedores, enabled: !!storeId && !!user,
    queryFn: async () => {
      const { data, error } = await cotacaoDb.from("cotacao_fornecedores").select("*").eq("store_id", storeId).order("nome");
      if (error) throw error;
      return data as Fornecedor[];
    },
  });
  const cotacoes = useQuery({
    queryKey: ["cotacoes", storeId], enabled: !!storeId && !!user,
    queryFn: async () => {
      const { data, error } = await cotacaoDb.from("cotacoes").select("*, cotacao_itens(count), cotacao_convites(id, respondido_em)").eq("store_id", storeId).order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return data as CotacaoLista[];
    },
  });

  // Veio da Gestão de Produtos com uma lista: abre a nova cotação quando os fornecedores carregarem.
  useEffect(() => { if (listaInicial && storeId && fornecedores.isSuccess) setNova(true); }, [listaInicial, storeId, fornecedores.isSuccess]);
  const fecharNova = () => { setNova(false); setItensLoja(null); if (listaInicial) setParams({}, { replace: true }); };

  const criadoPor = typeof user?.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim() ? user.user_metadata.full_name.trim() : "Usuário";
  const hoje = hojeSaoPaulo();
  const situacao = (c: Cotacao) => c.status === "encerrada" ? { texto: "Encerrada", classe: "text-muted-foreground" } : c.prazo && c.prazo < hoje ? { texto: "Prazo vencido", classe: "text-warning border-warning/30" } : { texto: "Aberta", classe: "text-success border-success/30" };

  return (
    <ClientLayout storeName={lojas.find((l) => l.id === storeId)?.name}>
      <div className="w-full mx-auto space-y-4 p-3 sm:p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Cotação de Fornecedores</h1>
          <div className="flex flex-wrap items-center gap-2">
            {lojas.length > 1 && (
              <Select value={storeId} onValueChange={(id) => { setStoreId(id); saveSelectedStore(id); }}>
                <SelectTrigger className="w-[220px]" aria-label="Loja"><SelectValue placeholder="Loja" /></SelectTrigger>
                <SelectContent className="bg-popover">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <Button variant="outline" disabled={!storeId} onClick={() => { void cotacoes.refetch(); void fornecedores.refetch(); }}><RefreshCw className="w-4 h-4 mr-2" />Atualizar</Button>
            <Button disabled={!storeId || !fornecedores.isSuccess} onClick={() => setNova(true)}><Plus className="w-4 h-4 mr-2" />Nova cotação</Button>
          </div>
        </div>

        <Tabs value={aba} onValueChange={setAba}>
          <TabsList>
            <TabsTrigger value="cotacoes">Cotações{cotacoes.data ? ` (${cotacoes.data.length})` : ""}</TabsTrigger>
            <TabsTrigger value="fornecedores">Fornecedores{fornecedores.data ? ` (${fornecedores.data.length})` : ""}</TabsTrigger>
            <TabsTrigger value="loja">Cotação da loja</TabsTrigger>
            <TabsTrigger value="parametrizacao">Parametrização</TabsTrigger>
          </TabsList>
        </Tabs>

        {(cotacoes.error || fornecedores.error) && (
          <Card className="p-4 text-sm text-muted-foreground" role="alert">Não foi possível carregar a cotação desta loja. Tente atualizar.</Card>
        )}

        <ConfiguracaoTela titulo="Parametrização de compra da loja"><ParametrosCompraForm storeId={storeId} userId={user?.id} prefixo="cfg" /></ConfiguracaoTela>

        {aba === "parametrizacao" ? (
          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Parametrização de compra da loja</h2>
            <ParametrosCompraForm storeId={storeId} userId={user?.id} prefixo="aba" />
          </Card>
        ) : aba === "loja" ? (
          storeId ? <CotacaoLojaTab key={storeId} storeId={storeId} criadoPor={criadoPor} userId={user?.id} onCriarCotacao={(itens) => { setItensLoja(itens); setNova(true); }} /> : null
        ) : aba === "fornecedores" ? (
          <FornecedoresTab storeId={storeId} fornecedores={fornecedores.data ?? []} carregando={fornecedores.isPending} queryKey={chaveFornecedores} />
        ) : (
          <Card className="overflow-hidden">
            {cotacoes.isPending ? <div className="p-6 text-sm text-muted-foreground">Carregando cotações…</div>
              : !cotacoes.data?.length ? <div className="p-10 text-center text-sm text-muted-foreground">Nenhuma cotação nesta loja. Cadastre os fornecedores e clique em Nova cotação.</div>
              : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 text-muted-foreground">
                      <tr>{["Cotação", "Criada em", "Prazo", "Produtos", "Fornecedores que responderam", "Situação", ""].map((h) => <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {cotacoes.data.map((c) => {
                        const s = situacao(c);
                        const responderam = c.cotacao_convites.filter((v) => v.respondido_em).length;
                        return (
                          <tr key={c.id} className="cursor-pointer border-t border-border hover:bg-muted/30" onClick={() => navigate(`/cotacoes/${c.id}`)}>
                            <td className="px-3 py-2 min-w-[220px] font-medium">{c.titulo}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{dataHoraBR(c.created_at)}{c.created_nome ? ` · ${c.created_nome}` : ""}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{dataBR(c.prazo)}</td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">{c.cotacao_itens[0]?.count ?? 0}</td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">{responderam} de {c.cotacao_convites.length}</td>
                            <td className="px-3 py-2"><Badge variant="outline" className={`whitespace-nowrap ${s.classe}`}>{s.texto}</Badge></td>
                            <td className="px-3 py-2 text-right"><Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); navigate(`/cotacoes/${c.id}`); }}>Abrir</Button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
          </Card>
        )}
      </div>

      <NovaCotacaoDialog aberto={nova} storeId={storeId} fornecedores={fornecedores.data ?? []} criadoPor={criadoPor} listaInicial={listaInicial} itensIniciais={itensLoja}
        onFechar={fecharNova} onCriada={(id) => { fecharNova(); navigate(`/cotacoes/${id}`); }} />
    </ClientLayout>
  );
}
