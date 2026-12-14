import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Link2, Lock, LockOpen, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import ParametrosCompraForm from "@/components/cotacao/ParametrosCompraForm";
import { ConfiguracaoTela } from "@/components/ConfiguracaoTela";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import AnaliseCotacao from "@/components/cotacao/AnaliseCotacao";
import PedidoCotacao from "@/components/cotacao/PedidoCotacao";
import { cotacaoDb, type Convite, type Cotacao, type Fornecedor, type ItemCotacao, type Preco } from "@/lib/cotacao/tipos";
import { dataBR, dataHoraBR, hojeSaoPaulo, linkFornecedor, linkWhatsApp, mensagemFornecedor, numero } from "@/lib/cotacao/util";

export default function CotacaoDetalhe() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [aba, setAba] = useState("fornecedores");
  const [ocupado, setOcupado] = useState(false);
  const [novoFornecedor, setNovoFornecedor] = useState("");
  const queryKey = ["cotacao-detalhe", id];

  const dados = useQuery({
    queryKey, enabled: !!id && !!user,
    queryFn: async () => {
      const [cot, itens, convites] = await Promise.all([
        cotacaoDb.from("cotacoes").select("*, stores(name)").eq("id", id).maybeSingle(),
        cotacaoDb.from("cotacao_itens").select("*").eq("cotacao_id", id).order("ordem").order("descricao").limit(5000),
        cotacaoDb.from("cotacao_convites").select("*, fornecedor:cotacao_fornecedores(*)").eq("cotacao_id", id),
      ]);
      if (cot.error || itens.error || convites.error) throw cot.error ?? itens.error ?? convites.error;
      if (!cot.data) return null;
      const listaConvites = (convites.data as Convite[]).sort((a, b) => (a.fornecedor?.nome ?? "").localeCompare(b.fornecedor?.nome ?? "", "pt-BR"));
      const precos: Preco[] = [];
      const ids = listaConvites.map((c) => c.id);
      for (let inicio = 0; ids.length; inicio += 1000) {
        const { data, error } = await cotacaoDb.from("cotacao_precos").select("convite_id, item_id, preco, observacao, updated_at").in("convite_id", ids).order("id").range(inicio, inicio + 999);
        if (error) throw error;
        precos.push(...(data as Preco[]));
        if (data.length < 1000) break;
      }
      const { data: todos } = await cotacaoDb.from("cotacao_fornecedores").select("*").eq("store_id", cot.data.store_id).eq("ativo", true).order("nome");
      return { cotacao: cot.data as Cotacao & { stores: { name: string } | null }, itens: itens.data as ItemCotacao[], convites: listaConvites, precos, fornecedoresLoja: (todos ?? []) as Fornecedor[] };
    },
  });

  const d = dados.data;
  const cotacao = d?.cotacao;
  const loja = cotacao?.stores?.name ?? "";
  const hoje = hojeSaoPaulo();
  const aprovadoPor = typeof user?.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim() ? user.user_metadata.full_name.trim() : "Usuário";
  const aberta = !!cotacao && cotacao.status === "aberta" && (!cotacao.prazo || cotacao.prazo >= hoje);
  const precosPorConvite = new Map<string, number>();
  for (const p of d?.precos ?? []) precosPorConvite.set(p.convite_id, (precosPorConvite.get(p.convite_id) ?? 0) + 1);
  const foraDaCotacao = (d?.fornecedoresLoja ?? []).filter((f) => !d?.convites.some((c) => c.fornecedor_id === f.id));

  const copiar = (texto: string, aviso: string) => { void navigator.clipboard.writeText(texto).then(() => toast.success(aviso), () => toast.error("Não foi possível copiar.")); };
  const dadosEnvio = (c: Convite) => {
    const link = linkFornecedor(window.location.origin, c.token);
    return { link, mensagem: mensagemFornecedor({ fornecedor: c.fornecedor?.nome ?? "", loja, titulo: cotacao?.titulo ?? "", link, senha: c.fornecedor?.senha ?? "", prazo: cotacao?.prazo ?? null }) };
  };

  async function executar(acao: () => PromiseLike<{ error: unknown }>, sucesso: string, falha: string) {
    if (ocupado) return false;
    setOcupado(true);
    const { error } = await acao();
    setOcupado(false);
    if (error) { toast.error(falha); return false; }
    await queryClient.invalidateQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey: ["cotacoes"] });
    toast.success(sucesso);
    return true;
  }
  const encerrar = () => executar(() => cotacaoDb.from("cotacoes").update({ status: "encerrada", encerrada_em: new Date().toISOString() }).eq("id", id), "Cotação encerrada. Os fornecedores não podem mais alterar preços.", "Não foi possível encerrar a cotação.");
  const reabrir = () => executar(() => cotacaoDb.from("cotacoes").update({ status: "aberta", encerrada_em: null, ...(cotacao?.prazo && cotacao.prazo < hoje ? { prazo: null } : {}) }).eq("id", id), "Cotação reaberta.", "Não foi possível reabrir a cotação.");
  async function excluir() {
    if (!window.confirm(`Excluir a cotação "${cotacao?.titulo}"? Os preços informados pelos fornecedores serão apagados e isso não pode ser desfeito.`)) return;
    if (await executar(() => cotacaoDb.from("cotacoes").delete().eq("id", id), "Cotação excluída.", "Não foi possível excluir a cotação.")) navigate("/cotacoes");
  }
  async function incluirFornecedor() {
    if (!novoFornecedor) return;
    if (await executar(() => cotacaoDb.from("cotacao_convites").insert({ cotacao_id: id, fornecedor_id: novoFornecedor }), "Fornecedor incluído na cotação.", "Não foi possível incluir o fornecedor.")) setNovoFornecedor("");
  }
  async function removerFornecedor(c: Convite) {
    const n = precosPorConvite.get(c.id) ?? 0;
    if (!window.confirm(n ? `Tirar ${c.fornecedor?.nome} desta cotação? Os ${n} preços que ele informou serão apagados.` : `Tirar ${c.fornecedor?.nome} desta cotação? O link dele deixa de funcionar.`)) return;
    await executar(() => cotacaoDb.from("cotacao_convites").delete().eq("id", c.id), "Fornecedor retirado da cotação.", "Não foi possível retirar o fornecedor.");
  }

  return (
    <ClientLayout storeName={loja || undefined}>
      <div className="w-full mx-auto space-y-4 p-3 sm:p-4 md:p-6">
        {cotacao && <ConfiguracaoTela titulo="Parametrização de compra da loja"><ParametrosCompraForm storeId={cotacao.store_id} userId={user?.id} prefixo="cfg" /></ConfiguracaoTela>}
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => navigate("/cotacoes")}><ArrowLeft className="w-4 h-4 mr-2" />Cotações</Button>

        {dados.isPending ? <Card className="p-6 text-sm text-muted-foreground">Carregando cotação…</Card>
          : dados.error ? <Card className="p-6 text-sm text-muted-foreground" role="alert">Não foi possível carregar a cotação. <Button variant="link" className="h-auto p-0" onClick={() => void dados.refetch()}>Tentar novamente</Button></Card>
          : !d || !cotacao ? <Card className="p-10 text-center text-sm text-muted-foreground">Cotação não encontrada ou sem acesso a esta loja.</Card>
          : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl md:text-2xl font-bold text-foreground">{cotacao.titulo}</h1>
                    <Badge variant="outline" className={aberta ? "text-success border-success/30" : "text-muted-foreground"}>{cotacao.status === "encerrada" ? "Encerrada" : aberta ? "Aberta" : "Prazo vencido"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {d.itens.length} produtos · {d.convites.filter((c) => c.respondido_em).length} de {d.convites.length} fornecedores responderam · criada em {dataHoraBR(cotacao.created_at)}{cotacao.created_nome ? ` por ${cotacao.created_nome}` : ""}{cotacao.prazo ? ` · prazo ${dataBR(cotacao.prazo)}` : ""}
                  </p>
                  {cotacao.observacao && <p className="mt-1 text-sm">{cotacao.observacao}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={ocupado} onClick={() => void dados.refetch()}><RefreshCw className="w-4 h-4 mr-2" />Atualizar</Button>
                  {cotacao.status === "aberta" && aberta
                    ? <Button variant="outline" disabled={ocupado} onClick={() => void encerrar()}><Lock className="w-4 h-4 mr-2" />Encerrar</Button>
                    : <Button variant="outline" disabled={ocupado} onClick={() => void reabrir()}><LockOpen className="w-4 h-4 mr-2" />Reabrir</Button>}
                  <Button variant="outline" className="text-destructive" disabled={ocupado} onClick={() => void excluir()}><Trash2 className="w-4 h-4 mr-2" />Excluir</Button>
                </div>
              </div>

              <Tabs value={aba} onValueChange={setAba}>
                <TabsList>
                  <TabsTrigger value="fornecedores">Fornecedores e links</TabsTrigger>
                  <TabsTrigger value="analise">Análise de fornecedores</TabsTrigger>
                  <TabsTrigger value="pedido">Pedido</TabsTrigger>
                  <TabsTrigger value="produtos">Produtos ({d.itens.length})</TabsTrigger>
                </TabsList>
              </Tabs>

              {aba === "analise" && <AnaliseCotacao titulo={cotacao.titulo} itens={d.itens} convites={d.convites} precos={d.precos} />}
              {aba === "pedido" && <PedidoCotacao cotacaoId={id} storeId={cotacao.store_id} titulo={cotacao.titulo} loja={loja} aprovadoPor={aprovadoPor} itens={d.itens} convites={d.convites} precos={d.precos} onMudou={() => { void dados.refetch(); void queryClient.invalidateQueries({ queryKey: ["cotacoes"] }); }} />}

              {aba === "produtos" && (
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/40 text-muted-foreground"><tr>{["Cód.", "EAN", "Descrição", "Categoria"].map((h) => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}<th className="px-3 py-2 text-right font-medium">Quantidade</th></tr></thead>
                      <tbody>
                        {d.itens.map((i) => (
                          <tr key={i.id} className="border-t border-border">
                            <td className="px-3 py-2 whitespace-nowrap">{i.codigo || "—"}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{i.ean || "—"}</td>
                            <td className="px-3 py-2 min-w-[220px] font-medium">{i.descricao}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{i.categoria || "—"}</td>
                            <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{numero(Number(i.quantidade))} {i.unidade}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}

              {aba === "fornecedores" && (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Envie a cada fornecedor o link e a senha dele. Só com a senha o link abre, e cada fornecedor vê apenas os próprios preços.</p>
                  <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/40 text-muted-foreground"><tr>{["Fornecedor", "Senha", "Situação", "Preços informados", "Enviar", ""].map((h) => <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                        <tbody>
                          {d.convites.map((c) => {
                            const envio = dadosEnvio(c);
                            const n = precosPorConvite.get(c.id) ?? 0;
                            return (
                              <tr key={c.id} className="border-t border-border hover:bg-muted/30">
                                <td className="px-3 py-2 min-w-[180px]"><div className="font-medium">{c.fornecedor?.nome}</div><div className="text-muted-foreground">{[c.fornecedor?.contato, c.fornecedor?.telefone].filter(Boolean).join(" · ")}</div></td>
                                <td className="px-3 py-2 whitespace-nowrap font-mono tabular-nums tracking-wider">{c.fornecedor?.senha}</td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  {c.respondido_em ? <Badge variant="outline" className="text-success border-success/30">Respondeu em {dataHoraBR(c.respondido_em)}</Badge>
                                    : c.primeiro_acesso_em ? <Badge variant="outline" className="text-warning border-warning/30">Abriu, sem preços</Badge>
                                    : <Badge variant="outline" className="text-muted-foreground">Ainda não abriu</Badge>}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{n} de {d.itens.length}</td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <div className="flex flex-wrap gap-1.5">
                                    <Button size="sm" variant="outline" onClick={() => copiar(envio.mensagem, "Mensagem com link e senha copiada.")}><Copy className="w-3.5 h-3.5 mr-1.5" />Copiar mensagem</Button>
                                    <Button size="sm" variant="outline" onClick={() => copiar(envio.link, "Link copiado.")}><Link2 className="w-3.5 h-3.5 mr-1.5" />Só o link</Button>
                                    <Button size="sm" variant="outline" asChild><a href={linkWhatsApp(c.fornecedor?.telefone ?? "", envio.mensagem)} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-3.5 h-3.5 mr-1.5" />WhatsApp</a></Button>
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-right"><Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" disabled={ocupado} aria-label={`Tirar ${c.fornecedor?.nome} da cotação`} onClick={() => void removerFornecedor(c)}><Trash2 className="w-3.5 h-3.5" /></Button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                  {foraDaCotacao.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={novoFornecedor} onValueChange={setNovoFornecedor}>
                        <SelectTrigger className="h-9 w-[260px] text-xs" aria-label="Incluir fornecedor"><SelectValue placeholder="Incluir outro fornecedor" /></SelectTrigger>
                        <SelectContent className="bg-popover">{foraDaCotacao.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button size="sm" variant="outline" disabled={!novoFornecedor || ocupado} onClick={() => void incluirFornecedor()}><Plus className="w-4 h-4 mr-2" />Incluir</Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
      </div>
    </ClientLayout>
  );
}
