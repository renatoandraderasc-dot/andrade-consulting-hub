import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ClipboardList, Plus, RefreshCw, Save, Search, Sparkles, Store, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import BarcodeScanner from "@/components/consulta/BarcodeScanner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { carregarBaseCatalogo, filtrarCatalogo, normalizarCodigo, type CatalogoItem } from "@/lib/catalogoProdutos";
import { chaveCodigo, type ParametrosCompra } from "@/lib/cotacao/sugestao";
import { PARAMETROS_PADRAO, estoqueDoCalculo, normalizarParametros, sugerirLojaToda, sugerirReposicao, type BaseEstoqueCalculo, type ParametrosLoja, type Reposicao, type SugestaoLoja } from "@/lib/cotacao/compraLoja";
import { buscarParametrosCompra, carregarDadosLoja } from "@/lib/cotacao/compraLojaDados";
import { brl, dataBR, hojeSaoPaulo, lerPreco, numero } from "@/lib/cotacao/util";
import type { ItemNovo } from "@/lib/cotacao/tipos";

type ItemLoja = Tables<"cotacao_loja_itens">;
interface Analise { situacao: string; quantidade: number; explicacao: string }
interface Linha {
  cod: string; cat: CatalogoItem | undefined; par: ParametrosCompra | undefined; caixa: number | null;
  vendaDia: number | null; tendencia: number | null; sistema: number | null; dinamico: number | null; usado: number | null; rep: Reposicao | null;
}
const POR_PAGINA = 50;
const LOTE_IA = 100;
const MAX_IA = 500;
const SITUACAO: Record<string, { texto: string; classe: string }> = {
  ok: { texto: "Coerente", classe: "text-success border-success/30" },
  exagero: { texto: "Exagero", classe: "text-destructive border-destructive/30" },
  em_queda: { texto: "Em queda", classe: "text-warning border-warning/30" },
  em_alta: { texto: "Em alta", classe: "text-primary border-primary/30" },
  conferir: { texto: "Conferir", classe: "text-warning border-warning/30" },
};
const qtd = (v: number | null | undefined) => (v === null || v === undefined ? "—" : numero(Math.round(v * 100) / 100));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(0)}%`);
const diasEntre = (de: string | null | undefined, ate: string) => (de ? Math.max(0, Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000)) : null);

export default function CotacaoLojaTab({ storeId, criadoPor, userId, onCriarCotacao }: {
  storeId: string; criadoPor: string; userId: string | undefined; onCriarCotacao: (itens: ItemNovo[]) => void;
}) {
  const qc = useQueryClient();
  const [p, setP] = useState<ParametrosLoja>(PARAMETROS_PADRAO);
  const [base, setBase] = useState<BaseEstoqueCalculo>("dinamico");
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<CatalogoItem[] | null>(null);
  const [selecionado, setSelecionado] = useState<CatalogoItem | null>(null);
  const [qtdFicha, setQtdFicha] = useState("");
  const [scanner, setScanner] = useState(false);
  const [pedirDados, setPedirDados] = useState(false);
  const [parametros, setParametros] = useState<Map<string, ParametrosCompra>>(new Map());
  const [embalagem, setEmbalagem] = useState<Map<string, number>>(new Map());
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [filtro, setFiltro] = useState("");
  const [pagina, setPagina] = useState(0);
  const [lojaToda, setLojaToda] = useState<SugestaoLoja[] | null>(null);
  const [deptos, setDeptos] = useState<Set<string>>(new Set());
  const [limpar, setLimpar] = useState(false);
  const [analises, setAnalises] = useState<Map<string, Analise>>(new Map());
  const [resumoIa, setResumoIa] = useState("");
  const hoje = hojeSaoPaulo();

  useEffect(() => {
    setSelecionado(null); setAchados(null); setTermo(""); setParametros(new Map()); setEmbalagem(new Map()); setAviso("");
    setPedirDados(false); setAnalises(new Map()); setResumoIa(""); setPagina(0); setFiltro("");
  }, [storeId]);

  const chaveItens = ["cotacao-loja-itens", storeId];
  const salvos = useQuery({
    queryKey: ["cotacao-loja-parametros", storeId], enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase.from("cotacao_loja_parametros").select("cobertura_dias, lead_time_dias, seguranca_dias").eq("store_id", storeId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!salvos.isSuccess) return;
    setP(salvos.data ? { coberturaDias: salvos.data.cobertura_dias, leadTimeDias: salvos.data.lead_time_dias, segurancaDias: salvos.data.seguranca_dias } : PARAMETROS_PADRAO);
  }, [salvos.isSuccess, salvos.data]);

  const itens = useQuery({
    queryKey: chaveItens, enabled: !!storeId,
    queryFn: async () => {
      const todos: ItemLoja[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("cotacao_loja_itens").select("*").eq("store_id", storeId).order("categoria").order("descricao").order("id").range(de, de + 999);
        if (error) throw error;
        todos.push(...(data ?? []));
        if ((data?.length ?? 0) < 1000) return todos;
      }
    },
  });
  const catalogo = useQuery({ queryKey: ["cotacao-loja-catalogo", storeId], enabled: !!storeId, staleTime: Infinity, queryFn: () => carregarBaseCatalogo(storeId) });
  const dados = useQuery({ queryKey: ["cotacao-loja-dados", storeId], enabled: !!storeId && pedirDados, staleTime: Infinity, queryFn: () => carregarDadosLoja(storeId) });
  const porCodigo = useMemo(() => new Map((catalogo.data ?? []).map((c) => [normalizarCodigo(c.codigo), c])), [catalogo.data]);

  const linha = (codigo: string): Linha => {
    const cod = chaveCodigo(codigo);
    const cat = porCodigo.get(cod), par = parametros.get(cod), caixa = embalagem.get(cod) ?? null;
    const vendaDia = par ? par.venda28d / 28 : dados.data?.vendaDia.get(cod) ?? (dados.data?.diasVenda ? 0 : null);
    const sistema = par ? par.estoque : cat?.estoque ?? null;
    const dinamico = dados.data?.dinamico.get(cod) ?? null;
    const usado = estoqueDoCalculo(base, dinamico, sistema);
    return { cod, cat, par, caixa, vendaDia, tendencia: dados.data?.tendencia.get(cod) ?? null, sistema, dinamico, usado, rep: vendaDia === null ? null : sugerirReposicao(vendaDia, usado, p, caixa) };
  };

  async function salvarParametros() {
    const n = normalizarParametros(p);
    setP(n);
    const { error } = await supabase.from("cotacao_loja_parametros").upsert({ store_id: storeId, cobertura_dias: n.coberturaDias, lead_time_dias: n.leadTimeDias, seguranca_dias: n.segurancaDias, updated_at: new Date().toISOString(), updated_by: userId ?? null });
    if (error) { toast.error("Não foi possível salvar os parâmetros."); return; }
    toast.success("Parâmetros salvos para esta loja.");
    void qc.invalidateQueries({ queryKey: ["cotacao-loja-parametros", storeId] });
  }

  async function lerDoErp(codigos: string[]) {
    setOcupado("Buscando última compra no sistema da loja…");
    const r = await buscarParametrosCompra(storeId, codigos, (f, t) => setOcupado(`Buscando última compra no sistema da loja… ${f} de ${t}`));
    setParametros((m) => new Map([...m, ...r.parametros]));
    setEmbalagem((m) => new Map([...m, ...r.embalagem]));
    setAviso(r.aviso);
    setOcupado("");
  }

  function escolher(prod: CatalogoItem) {
    setSelecionado(prod); setAchados(null); setQtdFicha(""); setPedirDados(true);
    void lerDoErp([prod.codigo]);
  }
  function buscar(texto: string) {
    const t = texto.trim();
    if (!t) return;
    if (!catalogo.data) { toast.error(catalogo.isError ? "Não foi possível carregar os produtos desta loja." : "Os produtos da loja ainda estão carregando."); return; }
    const r = filtrarCatalogo(catalogo.data, t, 30);
    if (!r.length) { setAchados([]); setSelecionado(null); return; }
    if (r.length === 1) escolher(r[0]); else { setAchados(r); setSelecionado(null); }
  }

  async function incluir(prod: CatalogoItem, quantidade: number, sugestao: number | null) {
    const { error } = await supabase.from("cotacao_loja_itens").upsert({
      store_id: storeId, codigo: chaveCodigo(prod.codigo), ean: prod.ean ?? "", descricao: prod.descricao, categoria: prod.n1 ?? "",
      quantidade, sugestao, created_by: userId ?? null, created_nome: criadoPor,
    }, { onConflict: "store_id,codigo" });
    if (error) { toast.error("Não foi possível incluir o produto."); return; }
    toast.success(`${prod.descricao} incluído na cotação da loja.`);
    setSelecionado(null); setTermo("");
    void qc.invalidateQueries({ queryKey: chaveItens });
  }
  async function mudarQuantidade(item: ItemLoja, valor: number) {
    if (valor === item.quantidade) return;
    const { error } = await supabase.from("cotacao_loja_itens").update({ quantidade: valor }).eq("id", item.id);
    if (error) { toast.error("Não foi possível salvar a quantidade."); return; }
    void qc.invalidateQueries({ queryKey: chaveItens });
  }
  async function remover(item: ItemLoja) {
    const { error } = await supabase.from("cotacao_loja_itens").delete().eq("id", item.id);
    if (error) { toast.error("Não foi possível remover o produto."); return; }
    void qc.invalidateQueries({ queryKey: chaveItens });
  }
  async function gravarLote(linhas: { codigo: string; ean: string; descricao: string; categoria: string; quantidade: number; sugestao: number | null }[], rotulo: string) {
    for (let i = 0; i < linhas.length; i += 500) {
      setOcupado(`${rotulo} ${Math.min(i + 500, linhas.length)} de ${linhas.length}`);
      const { error } = await supabase.from("cotacao_loja_itens").upsert(linhas.slice(i, i + 500).map((l) => ({ ...l, store_id: storeId, created_by: userId ?? null, created_nome: criadoPor })), { onConflict: "store_id,codigo" });
      if (error) { setOcupado(""); toast.error("A gravação parou no meio. Atualize a lista e tente de novo."); void qc.invalidateQueries({ queryKey: chaveItens }); return false; }
    }
    setOcupado("");
    await qc.invalidateQueries({ queryKey: chaveItens });
    return true;
  }

  async function calcularLojaToda() {
    setPedirDados(true);
    setOcupado("Lendo vendas e estoque da loja…");
    try {
      const [cat, d] = await Promise.all([catalogo.data ? Promise.resolve(catalogo.data) : catalogo.refetch().then((r) => r.data ?? []), qc.fetchQuery({ queryKey: ["cotacao-loja-dados", storeId], staleTime: Infinity, queryFn: () => carregarDadosLoja(storeId) })]);
      if (d.diasVenda < 7) { toast.error(`Só ${d.diasVenda} dos últimos 28 dias de venda estão salvos para esta loja. Sincronize as vendas antes de sugerir a loja toda.`); return; }
      const lista = sugerirLojaToda(cat.map((c) => ({ codigo: c.codigo, ean: c.ean ?? "", descricao: c.descricao, categoria: c.n1 || "Sem departamento", estoque: c.estoque })), d.vendaDia, d.dinamico, p, base, embalagem);
      if (!lista.length) { toast.info("Nenhum produto precisa de compra com estes parâmetros."); return; }
      setDeptos(new Set(lista.map((l) => l.categoria)));
      setLojaToda(lista);
    } catch { toast.error("Não foi possível ler as vendas e o estoque da loja."); } finally { setOcupado(""); }
  }
  async function incluirLojaToda() {
    const escolhidos = (lojaToda ?? []).filter((l) => deptos.has(l.categoria));
    setLojaToda(null);
    if (await gravarLote(escolhidos.map((l) => ({ codigo: l.codigo, ean: l.ean, descricao: l.descricao, categoria: l.categoria, quantidade: l.reposicao.sugestao, sugestao: l.reposicao.sugestao })), "Incluindo produtos…"))
      toast.success(`${escolhidos.length} produtos incluídos com a quantidade sugerida.`);
  }

  const lista = itens.data ?? [];
  const filtrados = useMemo(() => {
    const t = filtro.trim().toLowerCase();
    return t ? lista.filter((i) => i.descricao.toLowerCase().includes(t) || i.codigo.includes(t) || i.ean.includes(t) || i.categoria.toLowerCase().includes(t)) : lista;
  }, [lista, filtro]);
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = filtrados.slice(Math.min(pagina, paginas - 1) * POR_PAGINA, (Math.min(pagina, paginas - 1) + 1) * POR_PAGINA);

  async function usarSugestoes() {
    const linhas = filtrados.flatMap((i) => { const r = linha(i.codigo).rep; return r ? [{ codigo: i.codigo, ean: i.ean, descricao: i.descricao, categoria: i.categoria, quantidade: r.sugestao, sugestao: r.sugestao }] : []; });
    if (!linhas.length) { toast.error("Atualize os dados da loja para calcular as sugestões."); return; }
    if (await gravarLote(linhas, "Aplicando sugestões…")) toast.success(`Quantidade sugerida aplicada em ${linhas.length} produtos.`);
  }

  async function analisarIa() {
    const alvo = filtrados.flatMap((i) => {
      const l = linha(i.codigo);
      return l.rep ? [{ codigo: l.cod, descricao: i.descricao, categoria: i.categoria, venda_dia: Math.round(l.rep.vendaDia * 1000) / 1000, tendencia_pct: l.tendencia === null ? null : Math.round(l.tendencia * 100),
        estoque: l.usado, cobertura_dias: l.rep.coberturaAtual === null ? null : Math.round(l.rep.coberturaAtual * 10) / 10, sugestao: l.rep.sugestao, caixa: l.caixa, dias_desde_ultima_compra: diasEntre(l.par?.ultimaCompraData, hoje) }] : [];
    }).slice(0, MAX_IA);
    if (!alvo.length) { toast.error("Atualize os dados da loja antes de pedir a análise."); return; }
    const novas = new Map(analises);
    const resumos: string[] = [];
    for (let i = 0; i < alvo.length; i += LOTE_IA) {
      setOcupado(`A I.A. está analisando… ${Math.min(i + LOTE_IA, alvo.length)} de ${alvo.length}`);
      const { data, error } = await supabase.functions.invoke("analisar-compra-loja", { body: { store_id: storeId, base, parametros: { cobertura_dias: p.coberturaDias, lead_time_dias: p.leadTimeDias, seguranca_dias: p.segurancaDias }, itens: alvo.slice(i, i + LOTE_IA) } });
      if (error || !data?.analises) {
        let msg = "A I.A. não respondeu. Tente de novo.";
        try { const corpo = await (error as { context?: Response })?.context?.json(); if (typeof corpo?.error === "string") msg = corpo.error; } catch { /* mantém a mensagem padrão */ }
        toast.error(msg); break;
      }
      for (const a of data.analises as (Analise & { codigo: string })[]) novas.set(a.codigo, a);
      if (data.resumo) resumos.push(String(data.resumo));
    }
    setAnalises(novas); setResumoIa(resumos.join(" ")); setOcupado("");
  }

  const fichaLinha = selecionado ? linha(selecionado.codigo) : null;
  const naLista = selecionado ? lista.find((i) => chaveCodigo(i.codigo) === chaveCodigo(selecionado.codigo)) : undefined;
  const totalDeptos = useMemo(() => { const m = new Map<string, number>(); for (const l of lojaToda ?? []) m.set(l.categoria, (m.get(l.categoria) ?? 0) + 1); return [...m]; }, [lojaToda]);
  const campo = (rotulo: string, chave: keyof ParametrosLoja, ajuda: string) => (
    <div className="space-y-1">
      <Label htmlFor={`cl-${chave}`}>{rotulo}</Label>
      <Input id={`cl-${chave}`} type="number" min={0} className="w-32" value={p[chave]} onChange={(e) => setP({ ...p, [chave]: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
      <p className="text-[11px] text-muted-foreground">{ajuda}</p>
    </div>
  );
  const dado = (rotulo: string, valor: string) => <div><div className="text-[11px] text-muted-foreground">{rotulo}</div><div className="text-sm font-medium tabular-nums">{valor}</div></div>;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-4">
          {campo("Cobertura de estoque (dias)", "coberturaDias", "Dias de venda que a compra deve cobrir.")}
          {campo("Lead time (dias)", "leadTimeDias", "Dias entre o pedido e a entrega.")}
          {campo("Estoque de segurança (dias)", "segurancaDias", "Folga para atraso ou venda acima da média.")}
          <div className="space-y-1">
            <Label>Estoque usado no cálculo</Label>
            <Select value={base} onValueChange={(v) => setBase(v as BaseEstoqueCalculo)}>
              <SelectTrigger className="w-52" aria-label="Estoque usado no cálculo"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-popover"><SelectItem value="dinamico">Estoque dinâmico</SelectItem><SelectItem value="sistema">Estoque do sistema</SelectItem></SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">{base === "dinamico" ? "Sem dinâmico calculado, usa o do sistema." : "O dinâmico aparece só para conferência."}</p>
          </div>
          <Button variant="outline" onClick={() => void salvarParametros()}><Save className="mr-2 h-4 w-4" />Salvar parâmetros</Button>
        </div>
        <p className="text-xs text-muted-foreground">Sugestão = venda por dia × (lead time + cobertura + segurança) − estoque, arredondada para caixa fechada quando a loja informa a embalagem.</p>
      </Card>

      <Card className="space-y-3 p-4">
        <Label htmlFor="cl-busca">Buscar produto por descrição, código de barras ou código reduzido</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="cl-busca" className="min-w-52 flex-1" value={termo} placeholder={catalogo.isPending ? "Carregando produtos da loja…" : "Ex.: arroz 5kg, 7891234567890 ou 1234"} onChange={(e) => setTermo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscar(termo)} />
          <Button variant="outline" disabled={!termo.trim()} onClick={() => buscar(termo)}><Search className="mr-2 h-4 w-4" />Buscar</Button>
          <Button variant="outline" onClick={() => setScanner(true)}><Camera className="mr-2 h-4 w-4" />Ler pela câmera</Button>
        </div>
        {achados && (achados.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum produto encontrado nesta loja.</p> : (
          <div className="max-h-64 overflow-auto rounded-md border border-border">
            {achados.map((a) => (
              <button type="button" key={`${a.codigo}|${a.ean}`} className="flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left text-xs last:border-0 hover:bg-muted/40" onClick={() => escolher(a)}>
                <span><span className="font-medium">{a.descricao}</span><span className="block text-muted-foreground">Cód. {a.codigo}{a.ean ? ` · ${a.ean}` : ""}{a.n1 ? ` · ${a.n1}` : ""}</span></span>
                <span className="whitespace-nowrap text-primary">Ver produto</span>
              </button>
            ))}
          </div>
        ))}
        {selecionado && fichaLinha && (
          <div className="space-y-3 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><div className="font-semibold">{selecionado.descricao}</div><div className="text-xs text-muted-foreground">Cód. {selecionado.codigo}{selecionado.ean ? ` · ${selecionado.ean}` : ""}{selecionado.n1 ? ` · ${selecionado.n1}` : ""}</div></div>
              {naLista && <Badge variant="outline">Já na cotação: {qtd(naLista.quantidade)}</Badge>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6">
              {dado("Qtd. por caixa", fichaLinha.caixa ? numero(fichaLinha.caixa) : "—")}
              {dado("Última compra", dataBR(fichaLinha.par?.ultimaCompraData))}
              {dado("Qtd. da última compra", qtd(fichaLinha.par?.ultimaCompraQtd))}
              {dado("Custo da última compra", fichaLinha.par?.ultimoCusto ? brl(fichaLinha.par.ultimoCusto) : selecionado.custo ? brl(selecionado.custo) : "—")}
              {dado("Último fornecedor", fichaLinha.par?.ultimoFornecedor || "—")}
              {dado("Preço de venda", (fichaLinha.par?.precoVenda ?? selecionado.preco) ? brl(fichaLinha.par?.precoVenda ?? selecionado.preco) : "—")}
              {dado("Estoque do sistema", qtd(fichaLinha.sistema))}
              {dado("Estoque dinâmico", dados.isFetching ? "calculando…" : qtd(fichaLinha.dinamico))}
              {dado("Venda por dia (28 dias)", qtd(fichaLinha.vendaDia))}
              {dado("Venda nas 4 semanas", fichaLinha.par ? fichaLinha.par.vendaSemanas.map((v) => numero(v)).join(" · ") : "—")}
              {dado("Tendência (7 dias)", pct(fichaLinha.tendencia))}
              {dado("Cobertura atual", fichaLinha.rep?.coberturaAtual === null || !fichaLinha.rep ? "—" : `${fichaLinha.rep.coberturaAtual.toFixed(0)} dias`)}
              {dado("Ponto de pedido", fichaLinha.rep ? qtd(fichaLinha.rep.pontoPedido) : "—")}
              {dado("Estoque desejado", fichaLinha.rep ? qtd(fichaLinha.rep.alvo) : "—")}
              {dado("Sugestão de compra", fichaLinha.rep ? `${qtd(fichaLinha.rep.sugestao)}${fichaLinha.rep.caixas ? ` (${fichaLinha.rep.caixas} cx)` : ""}` : "—")}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1"><Label htmlFor="cl-qtd">Quantidade a comprar</Label><Input id="cl-qtd" className="w-36" inputMode="decimal" value={qtdFicha} placeholder={fichaLinha.rep ? String(fichaLinha.rep.sugestao) : "0"} onChange={(e) => setQtdFicha(e.target.value)} /></div>
              <Button onClick={() => void incluir(selecionado, qtdFicha.trim() ? lerPreco(qtdFicha) ?? 0 : fichaLinha.rep?.sugestao ?? 0, fichaLinha.rep?.sugestao ?? null)}><Plus className="mr-2 h-4 w-4" />{naLista ? "Atualizar na cotação" : "Incluir na cotação"}</Button>
              <Button variant="ghost" onClick={() => setSelecionado(null)}>Fechar</Button>
            </div>
          </div>
        )}
      </Card>

      {(aviso || ocupado || (dados.data && dados.data.diasVenda < 28)) && (
        <Card className="space-y-1 p-3 text-xs text-muted-foreground" role="status">
          {ocupado && <p className="text-foreground">{ocupado}</p>}
          {aviso && <p>{aviso}</p>}
          {dados.data && dados.data.diasVenda < 28 && <p>{dados.data.diasVenda ? `A venda por dia usa ${dados.data.diasVenda} dos últimos 28 dias, os que estão salvos para esta loja.` : "Esta loja não tem vendas por produto salvas nos últimos 28 dias; sem elas não há venda por dia nem sugestão."}</p>}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <h2 className="mr-auto text-sm font-semibold">Produtos da cotação da loja ({lista.length})</h2>
          <Input aria-label="Filtrar produtos da cotação" className="h-9 w-52" placeholder="Filtrar" value={filtro} onChange={(e) => { setFiltro(e.target.value); setPagina(0); }} />
          <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => void calcularLojaToda()}><Store className="mr-2 h-4 w-4" />Sugerir a loja toda</Button>
          <Button size="sm" variant="outline" disabled={!!ocupado || !lista.length} onClick={() => { setPedirDados(true); void dados.refetch(); void lerDoErp(filtrados.map((i) => i.codigo)); }}><RefreshCw className="mr-2 h-4 w-4" />Atualizar dados da loja</Button>
          <Button size="sm" variant="outline" disabled={!!ocupado || !lista.length} onClick={() => void usarSugestoes()}><Wand2 className="mr-2 h-4 w-4" />Usar sugestões</Button>
          <Button size="sm" variant="outline" disabled={!!ocupado || !lista.length} onClick={() => void analisarIa()}><Sparkles className="mr-2 h-4 w-4" />Analisar com I.A.</Button>
          <Button size="sm" disabled={!lista.some((i) => i.quantidade > 0)} onClick={() => onCriarCotacao(lista.filter((i) => i.quantidade > 0).map((i) => ({ codigo: i.codigo, ean: i.ean, descricao: i.descricao, categoria: i.categoria, quantidade: i.quantidade, unidade: "UN" })))}><ClipboardList className="mr-2 h-4 w-4" />Criar cotação</Button>
          <Button size="sm" variant="ghost" className="text-destructive" disabled={!lista.length} onClick={() => setLimpar(true)}><Trash2 className="mr-2 h-4 w-4" />Limpar</Button>
        </div>
        {resumoIa && <p className="border-b border-border bg-muted/30 p-3 text-xs"><span className="font-semibold">Análise da I.A.: </span>{resumoIa}</p>}
        {itens.isPending ? <div className="p-6 text-sm text-muted-foreground">Carregando…</div>
          : itens.isError ? <div className="p-6 text-sm text-muted-foreground" role="alert">Não foi possível carregar a cotação da loja.</div>
          : !lista.length ? <div className="p-10 text-center text-sm text-muted-foreground">Nenhum produto ainda. Busque um produto acima ou use “Sugerir a loja toda”.</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground"><tr>
                  {["Cód.", "Descrição", "Cx", "Últ. compra", "Qtd. últ.", "Custo últ.", "Est. sistema", "Est. dinâmico", "Venda/dia", "Tend.", "Cobertura", "Sugestão", "Quantidade", "I.A.", ""].map((h, i) => <th key={i} className={`whitespace-nowrap px-2 py-2 font-medium ${i > 1 && i < 13 ? "text-right" : "text-left"}`}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {visiveis.map((i) => {
                    const l = linha(i.codigo); const a = analises.get(l.cod); const s = a ? SITUACAO[a.situacao] ?? SITUACAO.conferir : null;
                    const usaDin = base === "dinamico" && l.dinamico !== null;
                    return (
                      <tr key={i.id} className="border-t border-border align-top">
                        <td className="whitespace-nowrap px-2 py-2">{i.codigo}</td>
                        <td className="min-w-[220px] px-2 py-2"><span className="font-medium">{i.descricao}</span><span className="block text-muted-foreground">{[i.ean, i.categoria].filter(Boolean).join(" · ")}</span></td>
                        <td className="px-2 py-2 text-right tabular-nums">{l.caixa ? numero(l.caixa) : "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right">{dataBR(l.par?.ultimaCompraData)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{qtd(l.par?.ultimaCompraQtd)}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{l.par?.ultimoCusto ? brl(l.par.ultimoCusto) : l.cat?.custo ? brl(l.cat.custo) : "—"}</td>
                        <td className={`px-2 py-2 text-right tabular-nums ${usaDin ? "text-muted-foreground" : "font-medium"}`}>{qtd(l.sistema)}</td>
                        <td className={`px-2 py-2 text-right tabular-nums ${usaDin ? "font-medium" : "text-muted-foreground"}`}>{qtd(l.dinamico)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{qtd(l.vendaDia)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{pct(l.tendencia)}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{l.rep?.coberturaAtual === null || !l.rep ? "—" : `${l.rep.coberturaAtual.toFixed(0)} d`}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums">{l.rep ? qtd(l.rep.sugestao) : "—"}</td>
                        <td className="px-2 py-1.5 text-right"><Input key={`${i.id}-${i.quantidade}`} className="ml-auto h-8 w-24 text-right text-xs" inputMode="decimal" aria-label={`Quantidade de ${i.descricao}`} defaultValue={String(i.quantidade).replace(".", ",")} onBlur={(e) => { const v = lerPreco(e.target.value); if (v !== null && v >= 0) void mudarQuantidade(i, v); }} /></td>
                        <td className="min-w-[200px] px-2 py-2">{a && s ? <div className="space-y-1"><Badge variant="outline" className={s.classe}>{s.texto}</Badge><p className="text-muted-foreground">{a.explicacao}</p>{a.quantidade !== i.quantidade && a.situacao !== "ok" && a.situacao !== "conferir" && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void mudarQuantidade(i, a.quantidade)}>Usar {qtd(a.quantidade)}</Button>}</div> : <span className="text-muted-foreground">—</span>}</td>
                        <td className="px-2 py-1.5 text-right"><Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label={`Remover ${i.descricao}`} onClick={() => void remover(i)}><Trash2 className="h-4 w-4" /></Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        {paginas > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-border p-2 text-xs">
            <span className="text-muted-foreground">{filtrados.length} produtos · página {Math.min(pagina, paginas - 1) + 1} de {paginas}</span>
            <Button size="sm" variant="outline" disabled={pagina <= 0} onClick={() => setPagina((n) => Math.max(0, n - 1))}>Anterior</Button>
            <Button size="sm" variant="outline" disabled={pagina >= paginas - 1} onClick={() => setPagina((n) => Math.min(paginas - 1, n + 1))}>Próxima</Button>
          </div>
        )}
      </Card>

      {scanner && <BarcodeScanner onClose={() => setScanner(false)} onDetect={(codigo) => { setScanner(false); setTermo(codigo); buscar(codigo); }} />}

      <Dialog open={!!lojaToda} onOpenChange={(a) => !a && setLojaToda(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Sugestão para a loja toda</DialogTitle>
            <DialogDescription>{lojaToda?.length ?? 0} produtos com venda precisam de compra para {p.coberturaDias} dias de cobertura, {p.leadTimeDias} de lead time e {p.segurancaDias} de segurança, pelo {base === "dinamico" ? "estoque dinâmico" : "estoque do sistema"}. Escolha os departamentos.</DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-1 overflow-auto rounded-md border border-border p-2">
            {totalDeptos.map(([d, n]) => (
              <label key={d} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted/40">
                <Checkbox checked={deptos.has(d)} onCheckedChange={(v) => setDeptos((s) => { const x = new Set(s); if (v) x.add(d); else x.delete(d); return x; })} />
                <span className="flex-1">{d}</span><span className="tabular-nums text-muted-foreground">{n}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Produtos que já estão na cotação têm a quantidade trocada pela sugerida.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLojaToda(null)}>Cancelar</Button>
            <Button disabled={!deptos.size} onClick={() => void incluirLojaToda()}>Incluir {(lojaToda ?? []).filter((l) => deptos.has(l.categoria)).length} produtos</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={limpar} onOpenChange={setLimpar}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Limpar a cotação da loja?</AlertDialogTitle><AlertDialogDescription>Os {lista.length} produtos e as quantidades desta loja serão removidos. Cotações já criadas não mudam.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              const { error } = await supabase.from("cotacao_loja_itens").delete().eq("store_id", storeId);
              if (error) toast.error("Não foi possível limpar a lista."); else { toast.success("Cotação da loja limpa."); setAnalises(new Map()); setResumoIa(""); }
              void qc.invalidateQueries({ queryKey: chaveItens });
            }}>Limpar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
