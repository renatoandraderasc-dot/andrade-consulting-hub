import {  } from "@/lib/formatoMargem";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, MessageCircle, RefreshCw, Send, Sparkles, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { analisarCotacao } from "@/lib/cotacao/analise";
import { chaveCodigo, coberturaAposPedido, lerParametros, margemPrevista, sugerirCompra, variacaoCusto, type ParametrosCompra } from "@/lib/cotacao/sugestao";
import { cotacaoDb, type Convite, type ItemCotacao, type Pedido, type PedidoItem, type Preco } from "@/lib/cotacao/tipos";
import { brl, dataBR, dataHoraBR, hojeSaoPaulo, lerPreco, linkWhatsApp, mensagemPedido, numero } from "@/lib/cotacao/util";
import { chamarRelatorio } from "@/lib/vrReport";

interface Props { cotacaoId: string; storeId: string; titulo: string; loja: string; aprovadoPor: string; itens: ItemCotacao[]; convites: Convite[]; precos: Preco[]; onMudou: () => void }
interface Rascunho { dias: number; escolha: Record<string, string>; qtd: Record<string, string> }

const pct = (v: number | null, casas = 1) => (v === null ? "—" : `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas })}%`);
const diasTxt = (v: number | null) => (v === null ? "—" : `${v >= 100 ? Math.round(v) : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} d`);
const lerRascunho = (chave: string): Rascunho | null => { try { const t = localStorage.getItem(chave); return t ? (JSON.parse(t) as Rascunho) : null; } catch { return null; } };
const gravarRascunho = (chave: string, r: Rascunho) => { try { localStorage.setItem(chave, JSON.stringify(r)); } catch { /* armazenamento indisponível: o rascunho fica só na tela */ } };

export default function PedidoCotacao({ cotacaoId, storeId, titulo, loja, aprovadoPor, itens, convites, precos, onMudou }: Props) {
  const queryClient = useQueryClient();
  const chaveRascunho = `cotacao-pedido:${cotacaoId}`;
  const [dias, setDias] = useState(30);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [qtd, setQtd] = useState<Record<string, string>>({});
  const [pronto, setPronto] = useState(false);
  const [parametros, setParametros] = useState<Map<string, ParametrosCompra> | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [avisoErp, setAvisoErp] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Criação do pedido no VR Master: data de entrega + códigos de comprador e usuário (lembrados por loja neste navegador).
  const chaveVr = `cotacao-vr:${storeId}`;
  const [envioVr, setEnvioVr] = useState<{ pedido: Pedido; entrega: string; comprador: string; usuario: string; situacao: "1" | "2" } | null>(null);
  const [enviandoVr, setEnviandoVr] = useState(false);
  const sistema = useQuery({
    queryKey: ["cotacao-sistema-loja", storeId], staleTime: Infinity,
    queryFn: async () => { const { data } = await supabase.rpc("store_sistema", { _store_id: storeId }); return String(data ?? "").toUpperCase(); },
  });
  const lojaVr = sistema.data === "VR";

  const nomeConvite = useMemo(() => new Map(convites.map((c) => [c.id, c.fornecedor?.nome ?? "Fornecedor"])), [convites]);
  const precoDe = useMemo(() => { const m = new Map<string, number>(); for (const p of precos) m.set(`${p.item_id}|${p.convite_id}`, Number(p.preco)); return m; }, [precos]);
  const analise = useMemo(() => analisarCotacao(itens.map((i) => ({ id: i.id, descricao: i.descricao, quantidade: Number(i.quantidade) })), convites.map((c) => ({ convite_id: c.id, nome: c.fornecedor?.nome ?? "" })), precos.map((p) => ({ ...p, preco: Number(p.preco) }))), [itens, convites, precos]);
  const resultado = useMemo(() => new Map(analise.porItem.map((r) => [r.item_id, r])), [analise]);

  const chavePedidos = ["cotacao-pedidos", cotacaoId];
  const pedidos = useQuery({
    queryKey: chavePedidos,
    queryFn: async () => {
      const { data, error } = await cotacaoDb.from("cotacao_pedidos").select("*, itens:cotacao_pedido_itens(*)").eq("cotacao_id", cotacaoId);
      if (error) throw error;
      return data as Pedido[];
    },
  });
  const aprovado = (pedidos.data?.length ?? 0) > 0;
  const noErp = (pedidos.data ?? []).some((p) => p.erp_pedido);

  // Ponto de partida: pedido aprovado > rascunho deste navegador > vencedor de cada produto com a quantidade da cotação.
  useEffect(() => {
    if (pronto || !pedidos.isSuccess) return;
    const e: Record<string, string> = {}; const q: Record<string, string> = {};
    for (const i of itens) { const r = resultado.get(i.id); if (r?.vencedores[0]) e[i.id] = r.vencedores[0]; q[i.id] = String(Number(i.quantidade)).replace(".", ","); }
    const rasc = lerRascunho(chaveRascunho);
    if (pedidos.data.length) {
      for (const i of itens) q[i.id] = "";
      for (const p of pedidos.data) for (const it of p.itens) { e[it.item_id] = p.convite_id; q[it.item_id] = String(Number(it.quantidade)).replace(".", ","); }
      if (pedidos.data[0].dias_cobertura) setDias(pedidos.data[0].dias_cobertura);
    } else if (rasc) {
      for (const [id, c] of Object.entries(rasc.escolha ?? {})) if (precoDe.has(`${id}|${c}`)) e[id] = c;
      for (const [id, v] of Object.entries(rasc.qtd ?? {})) if (id in q) q[id] = v;
      if (rasc.dias >= 1) setDias(rasc.dias);
    }
    setEscolha(e); setQtd(q); setPronto(true);
  }, [pronto, pedidos.isSuccess, pedidos.data, itens, resultado, precoDe, chaveRascunho]);
  useEffect(() => { if (pronto && !aprovado) gravarRascunho(chaveRascunho, { dias, escolha, qtd }); }, [pronto, aprovado, chaveRascunho, dias, escolha, qtd]);

  async function buscarParametros() {
    if (buscando) return;
    const codigos = [...new Set(itens.map((i) => chaveCodigo(i.codigo)).filter((c) => /^\d{1,9}$/.test(c)))];
    if (!codigos.length) { setAvisoErp("Nenhum produto desta cotação tem código do ERP; não há como buscar os parâmetros."); return; }
    setBuscando(true); setAvisoErp("");
    const mapa = new Map<string, ParametrosCompra>();
    for (let i = 0; i < codigos.length; i += 150) {
      const r = await chamarRelatorio(storeId, "compra_parametros", { produtos: codigos.slice(i, i + 150).join(",") }, { forcar: true });
      if (r.indisponivel) { setAvisoErp("A ponte desta loja ainda não tem a consulta compra_parametros instalada."); setBuscando(false); return; }
      if (r.offline || r.erro) { setAvisoErp(`Não foi possível buscar os parâmetros no ERP${r.erro ? `: ${r.erro}` : " (loja sem conexão)"}. As colunas de venda, compra e estoque ficam vazias.`); setBuscando(false); return; }
      for (const l of r.dados as Record<string, unknown>[]) { const p = lerParametros(l); if (p.codigo) mapa.set(p.codigo, p); }
    }
    setParametros(mapa); setBuscando(false);
    const sem = codigos.filter((c) => !mapa.has(c)).length;
    if (sem) setAvisoErp(`${sem} ${sem === 1 ? "produto não foi encontrado" : "produtos não foram encontrados"} no ERP desta loja.`);
  }

  const linhas = itens.map((item) => {
    const p = parametros?.get(chaveCodigo(item.codigo)) ?? null;
    const s = p ? sugerirCompra(p, dias) : null;
    const convite = escolha[item.id] ?? "";
    const custo = convite ? precoDe.get(`${item.id}|${convite}`) ?? null : null;
    const quantidade = lerPreco(qtd[item.id] ?? "") ?? 0;
    const opcoes = convites.filter((c) => precoDe.has(`${item.id}|${c.id}`)).sort((a, b) => precoDe.get(`${item.id}|${a.id}`)! - precoDe.get(`${item.id}|${b.id}`)!);
    return { item, p, s, convite, custo, quantidade, opcoes, total: custo ? quantidade * custo : 0, menor: resultado.get(item.id)?.menor ?? null };
  });
  const validas = linhas.filter((l) => l.quantidade > 0 && l.custo);
  const semFornecedor = linhas.filter((l) => l.quantidade > 0 && !l.custo).length;
  const total = validas.reduce((s, l) => s + l.total, 0);
  const porFornecedor = [...validas.reduce((m, l) => m.set(l.convite, { itens: (m.get(l.convite)?.itens ?? 0) + 1, total: (m.get(l.convite)?.total ?? 0) + l.total }), new Map<string, { itens: number; total: number }>())].sort((a, b) => b[1].total - a[1].total);

  const usarSugestao = () => {
    if (!parametros) return;
    setQtd((q) => { const n = { ...q }; for (const l of linhas) if (l.s) n[l.item.id] = String(l.s.sugestao); return n; });
    toast.success("Quantidades trocadas pela sugestão. Produtos sem venda ou com estoque suficiente ficaram com zero.");
  };

  async function aprovar() {
    if (ocupado || !validas.length) return;
    if (semFornecedor && !window.confirm(`${semFornecedor} ${semFornecedor === 1 ? "produto tem" : "produtos têm"} quantidade mas nenhum fornecedor com preço e ${semFornecedor === 1 ? "ficará" : "ficarão"} fora do pedido. Aprovar mesmo assim?`)) return;
    if (!window.confirm(`Aprovar o pedido de ${validas.length} produtos em ${porFornecedor.length} ${porFornecedor.length === 1 ? "fornecedor" : "fornecedores"}, total ${brl(total)}? A cotação será encerrada.`)) return;
    setOcupado(true);
    const p_itens = validas.map((l) => ({
      item_id: l.item.id, convite_id: l.convite, quantidade: l.quantidade, sugestao: l.s?.sugestao ?? null,
      parametros: l.p && l.s ? { ...l.p, dias_cobertura: dias, venda_dia: l.s.vendaDia, cobertura_atual: l.s.coberturaAtual, cobertura_apos: coberturaAposPedido(l.p.estoque, l.quantidade, l.s.vendaDia) } : {},
    }));
    const { data, error } = await cotacaoDb.rpc("cotacao_aprovar_pedido", { p_cotacao_id: cotacaoId, p_dias_cobertura: dias, p_aprovado_nome: aprovadoPor, p_itens });
    setOcupado(false);
    if (error || !data?.ok) { toast.error(error?.message && /fornecedor que não informou|gravado no ERP|pelo menos um/.test(error.message) ? error.message : "Não foi possível aprovar o pedido. Nada foi gravado."); return; }
    try { localStorage.removeItem(chaveRascunho); } catch { /* sem armazenamento */ }
    await queryClient.invalidateQueries({ queryKey: chavePedidos });
    onMudou();
    toast.success(`Pedido aprovado: ${data.pedidos} ${data.pedidos === 1 ? "fornecedor" : "fornecedores"}, ${brl(Number(data.total))}.`);
  }

  async function desfazer() {
    if (ocupado || !window.confirm("Desfazer a aprovação? Os pedidos aprovados desta cotação serão apagados no Hub. A cotação continua encerrada até você reabrir.")) return;
    setOcupado(true);
    const { error } = await cotacaoDb.rpc("cotacao_desfazer_aprovacao", { p_cotacao_id: cotacaoId });
    setOcupado(false);
    if (error) { toast.error(/gravado no ERP/.test(error.message) ? error.message : "Não foi possível desfazer a aprovação."); return; }
    await queryClient.invalidateQueries({ queryKey: chavePedidos });
    toast.success("Aprovação desfeita.");
  }

  function abrirEnvioVr(pedido: Pedido) {
    let salvo: { comprador?: string; usuario?: string; situacao?: string } = {};
    try { salvo = JSON.parse(localStorage.getItem(chaveVr) ?? "{}"); } catch { salvo = {}; }
    const amanha = hojeSaoPaulo(new Date(Date.now() + 86400000));
    setEnvioVr({ pedido, entrega: amanha, comprador: salvo.comprador ?? "", usuario: salvo.usuario ?? "", situacao: salvo.situacao === "2" ? "2" : "1" });
  }
  async function criarNoVr() {
    if (!envioVr || enviandoVr) return;
    const { pedido, entrega, comprador, usuario, situacao } = envioVr;
    if (!/^\d{1,9}$/.test(comprador.trim()) || !/^\d{1,9}$/.test(usuario.trim()) || Number(comprador) < 1 || Number(usuario) < 1) { toast.error("Informe o código do comprador e do usuário no VR (só números)."); return; }
    if (!entrega || entrega < hojeSaoPaulo()) { toast.error("A data de entrega precisa ser de hoje em diante."); return; }
    setEnviandoVr(true);
    try {
      const { data, error } = await supabase.functions.invoke("criar-pedido-vr", { body: { pedido_id: pedido.id, entrega, comprador: comprador.trim(), usuario: usuario.trim(), situacao: Number(situacao) } });
      if (error || !data?.ok) { toast.error(data?.erro ? `Pedido NÃO criado no VR: ${data.erro}` : "Não foi possível criar o pedido no VR. Nada foi confirmado."); await queryClient.invalidateQueries({ queryKey: chavePedidos }); return; }
      try { localStorage.setItem(chaveVr, JSON.stringify({ comprador: comprador.trim(), usuario: usuario.trim(), situacao })); } catch { /* sem armazenamento */ }
      await queryClient.invalidateQueries({ queryKey: chavePedidos });
      setEnvioVr(null);
      if (data.aviso) toast.warning(data.aviso);
      else toast.success(data.ja_existia ? `Este pedido já estava no VR com o número ${data.pedido}.` : `Pedido ${data.pedido} criado no VR Master para ${nomeConvite.get(pedido.convite_id)}.`);
    } catch { toast.error("Não foi possível criar o pedido no VR. Nada foi confirmado."); }
    finally { setEnviandoVr(false); }
  }

  const itemPorId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);
  const itensDoPedido = (p: Pedido) => p.itens.map((it: PedidoItem) => ({ ...it, item: itemPorId.get(it.item_id) })).filter((x) => x.item).sort((a, b) => a.item!.descricao.localeCompare(b.item!.descricao, "pt-BR"));
  const textoPedido = (p: Pedido) => mensagemPedido({ fornecedor: nomeConvite.get(p.convite_id) ?? "", loja, titulo, itens: itensDoPedido(p).map((x) => ({ descricao: x.item!.descricao, quantidade: Number(x.quantidade), unidade: x.item!.unidade, preco: Number(x.preco) })) });
  const copiar = (t: string) => { void navigator.clipboard.writeText(t).then(() => toast.success("Pedido copiado."), () => toast.error("Não foi possível copiar.")); };

  async function baixarPedidos() {
    const XLSX = await import("xlsx");
    const livro = XLSX.utils.book_new();
    const usados = new Set<string>();
    for (const p of [...(pedidos.data ?? [])].sort((a, b) => (nomeConvite.get(a.convite_id) ?? "").localeCompare(nomeConvite.get(b.convite_id) ?? "", "pt-BR"))) {
      const linhasPlanilha = itensDoPedido(p).map((x) => {
        const par = x.parametros as Record<string, unknown>;
        return { "Código": x.item!.codigo, "EAN": x.item!.ean, "Descrição": x.item!.descricao, "Quantidade": Number(x.quantidade), "Unidade": x.item!.unidade, "Custo unitário": Number(x.preco), "Total": Math.round(Number(x.quantidade) * Number(x.preco) * 100) / 100, "Sugestão": x.sugestao === null ? null : Number(x.sugestao), "Estoque": par.estoque ?? null, "Venda/dia": par.venda_dia ?? null, "Comprado 30 dias": par.qtdComprada30d ?? null, "Último custo": par.ultimoCusto ?? null, "Cobertura após (dias)": par.cobertura_apos ?? null };
      });
      let aba = (nomeConvite.get(p.convite_id) ?? "Fornecedor").replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Fornecedor";
      for (let n = 2; usados.has(aba); n++) aba = `${aba.slice(0, 26)} ${n}`;
      usados.add(aba);
      XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(linhasPlanilha), aba);
    }
    XLSX.writeFile(livro, `pedido-${titulo.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60)}.xlsx`);
  }

  if (!precos.length) return <Card className="p-10 text-center text-sm text-muted-foreground">O pedido é montado a partir dos preços dos fornecedores. Nenhum preço foi informado ainda.</Card>;
  if (pedidos.error) return <Card className="p-6 text-sm text-muted-foreground" role="alert">Não foi possível carregar o pedido desta cotação. <Button variant="link" className="h-auto p-0" onClick={() => void pedidos.refetch()}>Tentar novamente</Button></Card>;
  if (!pronto) return <Card className="p-6 text-sm text-muted-foreground">Carregando pedido…</Card>;

  const th = "px-2 py-2 font-medium whitespace-nowrap";
  return (
    <div className="space-y-4">
      {aprovado && (
        <Card className="space-y-3 border-success/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />Pedido aprovado em {dataHoraBR(pedidos.data![0].aprovado_em)}{pedidos.data![0].aprovado_nome ? ` por ${pedidos.data![0].aprovado_nome}` : ""}</div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void baixarPedidos()}><Download className="w-4 h-4 mr-2" />Baixar pedidos (.xlsx)</Button>
              {!noErp && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void desfazer()}><Undo2 className="w-4 h-4 mr-2" />Desfazer aprovação</Button>}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {[...pedidos.data!].sort((a, b) => Number(b.total) - Number(a.total)).map((p) => {
              const convite = convites.find((c) => c.id === p.convite_id);
              return (
                <div key={p.id} className="rounded-md border border-border p-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><div className="text-sm font-semibold">{nomeConvite.get(p.convite_id)}</div><div className="text-muted-foreground">{p.itens.length} {p.itens.length === 1 ? "produto" : "produtos"} · <strong className="text-foreground tabular-nums">{brl(Number(p.total))}</strong></div></div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => copiar(textoPedido(p))}><Copy className="w-3.5 h-3.5 mr-1.5" />Copiar</Button>
                      <Button size="sm" variant="outline" asChild><a href={linkWhatsApp(convite?.fornecedor?.telefone ?? "", textoPedido(p))} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-3.5 h-3.5 mr-1.5" />WhatsApp</a></Button>
                    </div>
                  </div>
                  <div className="mt-2">
                    {p.erp_pedido ? <Badge variant="outline" className="text-success border-success/30">Pedido {p.erp_pedido} no sistema da loja · {dataHoraBR(p.erp_enviado_em)}</Badge>
                      : p.erp_erro ? <Badge variant="outline" className="text-destructive border-destructive/30">Erro ao gravar no sistema: {p.erp_erro}</Badge>
                      : <Badge variant="outline" className="text-muted-foreground">Ainda não gravado no sistema da loja</Badge>}
                  </div>
                  {lojaVr && !p.erp_pedido && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button size="sm" disabled={!convite?.fornecedor?.codigo_erp || enviandoVr} onClick={() => abrirEnvioVr(p)}><Send className="w-3.5 h-3.5 mr-1.5" />Criar pedido no VR</Button>
                      {!convite?.fornecedor?.codigo_erp && <span className="text-muted-foreground">Cadastre o código deste fornecedor no ERP (Cotação → Fornecedores).</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="dias-cobertura" className="text-xs text-muted-foreground">Dias de cobertura</Label>
            <Input id="dias-cobertura" type="number" min={1} max={180} className="h-9 w-24" value={dias} disabled={noErp} onChange={(e) => setDias(Math.min(180, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
          </div>
          <Button variant="outline" disabled={buscando} onClick={() => void buscarParametros()}><RefreshCw className={`w-4 h-4 mr-2 ${buscando ? "animate-spin" : ""}`} />{buscando ? "Buscando no ERP…" : parametros ? "Atualizar parâmetros do ERP" : "Buscar parâmetros no ERP"}</Button>
          <Button variant="outline" disabled={!parametros || noErp} onClick={usarSugestao}><Sparkles className="w-4 h-4 mr-2" />Usar sugestão em todos</Button>
          <p className="min-w-[240px] flex-1 text-xs text-muted-foreground">Sugestão = venda média por dia (últimas 4 semanas) × dias de cobertura − estoque atual. Estoque negativo conta como zero.</p>
        </div>
        {avisoErp && <p className="text-sm text-warning" role="alert">{avisoErp}</p>}
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className={`${th} text-left`}>Produto</th>
                <th className={`${th} text-left`}>Fornecedor</th>
                <th className={`${th} text-right`}>Custo unit.</th>
                <th className={`${th} text-right`} title="Último custo de entrada e variação do custo cotado contra ele">Último custo</th>
                <th className={`${th} text-left`}>Último fornecedor</th>
                <th className={`${th} text-right`} title="Quantidade comprada nos últimos 30 dias (entradas)">Comprado 30 d</th>
                <th className={`${th} text-right`} title="Quatro semanas fechadas, da mais antiga para a mais recente">Venda por semana</th>
                <th className={`${th} text-right`}>Venda/dia</th>
                <th className={`${th} text-right`}>Estoque</th>
                <th className={`${th} text-right`} title="Dias que o estoque atual cobre">Cobertura</th>
                <th className={`${th} text-right`}>Sugestão</th>
                <th className={`${th} text-right`}>Qtd. a pedir</th>
                <th className={`${th} text-right`}>Total</th>
                <th className={`${th} text-right`} title="Dias cobertos por estoque atual + quantidade pedida">Cobertura após</th>
                <th className={`${th} text-right`} title="Margem sobre a venda comprando pelo custo cotado">Margem</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(({ item, p, s, convite, custo, quantidade, opcoes, total: totalLinha, menor }) => {
                const varCusto = variacaoCusto(custo, p?.ultimoCusto);
                const apos = p && s ? coberturaAposPedido(p.estoque, quantidade, s.vendaDia) : null;
                return (
                  <tr key={item.id} className="border-t border-border hover:bg-muted/30">
                    <td className="px-2 py-1.5 min-w-[200px]"><div className="font-medium">{item.descricao}</div><div className="text-muted-foreground">{[item.codigo, item.ean].filter(Boolean).join(" · ")}</div></td>
                    <td className="px-2 py-1.5">
                      {!opcoes.length ? <Badge variant="outline" className="text-destructive border-destructive/30 whitespace-nowrap">Sem cotação</Badge> : (
                        <select aria-label={`Fornecedor de ${item.descricao}`} disabled={noErp} className="h-8 max-w-[200px] rounded-md border border-input bg-background px-2 text-xs" value={convite} onChange={(e) => setEscolha((v) => ({ ...v, [item.id]: e.target.value }))}>
                          {opcoes.map((c) => <option key={c.id} value={c.id}>{nomeConvite.get(c.id)} — {brl(precoDe.get(`${item.id}|${c.id}`))}</option>)}
                        </select>
                      )}
                    </td>
                    <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${custo !== null && custo === menor ? "font-bold text-success" : ""}`} title={custo !== null && menor !== null && custo > menor ? `Menor preço cotado: ${brl(menor)}` : undefined}>{brl(custo)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{p?.ultimoCusto ? <>{brl(p.ultimoCusto)}{varCusto !== null && <span className={`ml-1 ${varCusto > 0.005 ? "text-destructive" : varCusto < -0.005 ? "text-success" : "text-muted-foreground"}`}>{varCusto > 0 ? "+" : ""}{pct(varCusto)}</span>}</> : "—"}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap"><div className="max-w-[150px] truncate" title={p?.ultimoFornecedor ?? undefined}>{p?.ultimoFornecedor ?? "—"}</div>{p?.ultimaCompraData && <div className="text-muted-foreground">{dataBR(p.ultimaCompraData)}</div>}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{p ? <>{numero(p.qtdComprada30d)}{p.entradas30d > 0 && <span className="ml-1 text-muted-foreground">({p.entradas30d} {p.entradas30d === 1 ? "entrada" : "entradas"})</span>}</> : "—"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{p && s ? <>{p.vendaSemanas.map((v) => numero(Math.round(v * 10) / 10)).join(" · ")}{s.tendencia !== null && Math.abs(s.tendencia) >= 0.1 && <span className={`ml-1 ${s.tendencia > 0 ? "text-success" : "text-destructive"}`}>{s.tendencia > 0 ? "▲" : "▼"}{pct(Math.abs(s.tendencia), 0)}</span>}</> : "—"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{s ? numero(Math.round(s.vendaDia * 100) / 100) : "—"}</td>
                    <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${p && p.estoque < 0 ? "text-destructive" : ""}`}>{p ? numero(p.estoque) : "—"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{s ? (s.motivo === "sem_venda" ? <span className="text-muted-foreground">sem venda</span> : diasTxt(s.coberturaAtual)) : "—"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums font-semibold">{s ? numero(s.sugestao) : "—"}</td>
                    <td className="px-2 py-1.5 text-right"><Input inputMode="decimal" aria-label={`Quantidade a pedir de ${item.descricao}`} disabled={noErp || !opcoes.length} className="ml-auto h-8 w-20 text-right text-xs tabular-nums" value={qtd[item.id] ?? ""} onChange={(e) => setQtd((v) => ({ ...v, [item.id]: e.target.value }))} /></td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{totalLinha ? brl(totalLinha) : "—"}</td>
                    <td className={`px-2 py-1.5 text-right whitespace-nowrap tabular-nums ${apos !== null && apos > dias * 1.5 ? "text-warning" : ""}`}>{diasTxt(apos)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{pct(margemPrevista(custo, p?.precoVenda), 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={!!envioVr} onOpenChange={(a) => { if (!a && !enviandoVr) setEnvioVr(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Criar pedido de compra no VR Master</DialogTitle></DialogHeader>
          {envioVr && (
            <div className="space-y-3 text-sm">
              <p><strong>{nomeConvite.get(envioVr.pedido.convite_id)}</strong> · {envioVr.pedido.itens.length} {envioVr.pedido.itens.length === 1 ? "produto" : "produtos"} · <strong className="tabular-nums">{brl(Number(envioVr.pedido.total))}</strong></p>
              <p className="text-xs text-muted-foreground">O pedido entra no VR com frete CIF, quantidade em unidades e o custo unitário cotado. Depois de criado, não pode mais ser alterado nem desfeito pelo Hub.</p>
              <div className="space-y-1">
                <Label htmlFor="vr-situacao">Situação no VR</Label>
                <select id="vr-situacao" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={envioVr.situacao} onChange={(e) => setEnvioVr({ ...envioVr, situacao: e.target.value === "2" ? "2" : "1" })}>
                  <option value="1">Digitado — o comprador confere e finaliza no VR</option>
                  <option value="2">Finalizado — já entra fechado, sem vencimentos</option>
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1"><Label htmlFor="vr-entrega">Data de entrega</Label><Input id="vr-entrega" type="date" min={hojeSaoPaulo()} value={envioVr.entrega} onChange={(e) => setEnvioVr({ ...envioVr, entrega: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="vr-comprador">Comprador (cód. VR)</Label><Input id="vr-comprador" inputMode="numeric" placeholder="Ex.: 1" value={envioVr.comprador} onChange={(e) => setEnvioVr({ ...envioVr, comprador: e.target.value.replace(/\D/g, "") })} /></div>
                <div className="space-y-1"><Label htmlFor="vr-usuario">Usuário (cód. VR)</Label><Input id="vr-usuario" inputMode="numeric" placeholder="Ex.: 23" value={envioVr.usuario} onChange={(e) => setEnvioVr({ ...envioVr, usuario: e.target.value.replace(/\D/g, "") })} /></div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={enviandoVr} onClick={() => setEnvioVr(null)}>Cancelar</Button>
            <Button disabled={enviandoVr} onClick={() => void criarNoVr()}>{enviandoVr ? "Criando no VR…" : "Criar pedido no VR"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 space-y-1 text-sm">
          <div><strong className="tabular-nums">{validas.length}</strong> de {itens.length} produtos no pedido · total <strong className="tabular-nums">{brl(total)}</strong></div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{porFornecedor.map(([c, v]) => <span key={c}>{nomeConvite.get(c)}: {v.itens} {v.itens === 1 ? "item" : "itens"} · {brl(v.total)}</span>)}</div>
          {semFornecedor > 0 && <div className="text-xs text-destructive">{semFornecedor} {semFornecedor === 1 ? "produto com quantidade não tem" : "produtos com quantidade não têm"} fornecedor com preço.</div>}
          {noErp && <div className="text-xs text-muted-foreground">Este pedido já foi gravado no sistema da loja e não pode mais ser alterado pelo Hub.</div>}
        </div>
        {!noErp && <Button size="lg" disabled={ocupado || !validas.length} onClick={() => void aprovar()}><CheckCircle2 className="w-4 h-4 mr-2" />{ocupado ? "Gravando…" : aprovado ? "Reaprovar pedido" : "Aprovar pedido"}</Button>}
      </Card>
    </div>
  );
}
