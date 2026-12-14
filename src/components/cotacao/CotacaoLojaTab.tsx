import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import * as XLSX from "xlsx";
import { ArrowDown, ArrowUp, CalendarDays, Camera, CheckCheck, ClipboardList, Download, Info, PackageSearch, Search, Settings, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import BarcodeScanner from "@/components/consulta/BarcodeScanner";
import { CartProgressOverlay } from "@/components/CartProgress";
import { useAbrirConfiguracao } from "@/components/ConfiguracaoTela";
import { useParametrosCompra } from "@/components/cotacao/ParametrosCompraForm";
import { supabase } from "@/integrations/supabase/client";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { estaForaMix, useForaMix } from "@/lib/foraMix";
import { salvarWorkbook } from "@/lib/exportBranding";
import { estoqueDoCalculo, sugerirReposicao, type BaseEstoqueCalculo, type LinhaCompra, type Reposicao } from "@/lib/cotacao/compraLoja";
import { consultarLojaAoVivo } from "@/lib/cotacao/compraLojaDados";
import { brl, dataBR, dataHoraBR, hojeSaoPaulo, lerPreco, numero } from "@/lib/cotacao/util";
import type { ItemNovo } from "@/lib/cotacao/tipos";

interface Analise { situacao: string; quantidade: number; explicacao: string }
interface Linha extends LinhaCompra { usado: number | null; rep: Reposicao; cobertura: number | null; sugestao: number; quantidade: number; digitada: boolean; valorPedido: number }
type SortKey = "codigo" | "descricao" | "departamento" | "ultimaCompra" | "qtdCompra" | "valorCompra" | "qtdVenda" | "vendaDia" | "estoqueSistema" | "estoqueDinamico" | "cobertura" | "sugestao" | "quantidade";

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
const reais = (v: number) => Math.round(v * 100) / 100;
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const diasEntre = (de: string | null | undefined, ate: string) => (de ? Math.max(0, Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000)) : null);

export default function CotacaoLojaTab({ storeId, criadoPor, userId, onCriarCotacao }: {
  storeId: string; criadoPor: string; userId: string | undefined; onCriarCotacao: (itens: ItemNovo[]) => void;
}) {
  const qc = useQueryClient();
  const abrirConfiguracao = useAbrirConfiguracao();
  const { permiteDept } = useDepartamentosPermitidos();
  const foraMix = useForaMix(storeId).indice;
  const { parametros: p } = useParametrosCompra(storeId);
  const [range, setRange] = useState<DateRange | undefined>({ from: subDays(new Date(), 29), to: new Date() });
  const [calOpen, setCalOpen] = useState(false);
  const [etapa, setEtapa] = useState({ pct: 0, status: "" });
  const [base, setBase] = useState<BaseEstoqueCalculo>("dinamico");
  const [busca, setBusca] = useState("");
  const [fDep, setFDep] = useState("__all__");
  const [soSugestao, setSoSugestao] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "sugestao", dir: "desc" });
  const [page, setPage] = useState(1);
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [scanner, setScanner] = useState(false);
  const [limpar, setLimpar] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [analises, setAnalises] = useState<Map<string, Analise>>(new Map());
  const [resumoIa, setResumoIa] = useState("");
  const hoje = hojeSaoPaulo();

  // Consulta só pelo botão Aplicar, sempre no sistema da loja; o resultado fica apenas na memória da tela.
  const consulta = useQuery({
    queryKey: ["cotacao-loja-ao-vivo", storeId], enabled: false, retry: false, staleTime: Infinity, gcTime: 30 * 60 * 1000,
    queryFn: () => consultarLojaAoVivo(storeId, iso(range!.from!), iso(range!.to!), (pc, status) => setEtapa({ pct: pc, status })),
  });
  useEffect(() => { setSelecao(new Set()); setAnalises(new Map()); setResumoIa(""); setPage(1); }, [consulta.dataUpdatedAt]);

  // Quantidades digitadas pelo usuário (diferentes da sugestão) ficam salvas por loja.
  const chaveDigitadas = ["cotacao-loja-itens", storeId];
  const digitadas = useQuery({
    queryKey: chaveDigitadas, enabled: !!storeId,
    queryFn: async () => {
      const mapa = new Map<string, number>();
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("cotacao_loja_itens").select("codigo, quantidade, sugestao").eq("store_id", storeId).order("id").range(de, de + 999);
        if (error) throw error;
        for (const i of data ?? []) if (i.sugestao === null || i.quantidade !== i.sugestao) mapa.set(i.codigo, i.quantidade);
        if ((data?.length ?? 0) < 1000) return mapa;
      }
    },
  });

  const linhas = useMemo<Linha[]>(() => (consulta.data?.linhas ?? []).map((l) => {
    const usado = estoqueDoCalculo(base, l.estoqueDinamico, l.estoqueSistema);
    const rep = sugerirReposicao(l.vendaDia, usado, p, l.caixa);
    const manual = digitadas.data?.get(l.codigo);
    const quantidade = manual ?? rep.sugestao;
    return { ...l, usado, rep, cobertura: rep.coberturaAtual, sugestao: rep.sugestao, quantidade, digitada: manual !== undefined, valorPedido: quantidade * (l.ultimoCusto ?? 0) };
  }), [consulta.data, base, p, digitadas.data]);

  const departamentos = useMemo(() => [...new Set(linhas.map((l) => l.departamento))].filter((d) => permiteDept(d)).sort(), [linhas, permiteDept]);
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas.filter((l) => {
      if (!permiteDept(l.departamento)) return false;
      if (estaForaMix(foraMix, { codigo: l.codigo, ean: l.ean })) return false;
      if (fDep !== "__all__" && l.departamento !== fDep) return false;
      if (soSugestao && l.sugestao <= 0) return false;
      if (q && ![l.codigo, l.descricao, l.ean].some((v) => v.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [linhas, busca, fDep, soSugestao, foraMix, permiteDept]);
  const ordenadas = useMemo(() => {
    const { key, dir } = sort;
    return [...filtradas].sort((a, b) => {
      const va = a[key], vb = b[key];
      const cmp = typeof va === "string" || typeof vb === "string" ? String(va ?? "").localeCompare(String(vb ?? ""), "pt-BR", { numeric: true }) : (va ?? -Infinity) - (vb ?? -Infinity);
      return dir === "asc" ? cmp : -cmp;
    });
  }, [filtradas, sort]);
  useEffect(() => { setPage(1); }, [busca, fDep, soSugestao]);
  const totalPages = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const pagina = ordenadas.slice((page - 1) * POR_PAGINA, page * POR_PAGINA);
  const totais = useMemo(() => filtradas.reduce((s, l) => ({
    qtdCompra: s.qtdCompra + l.qtdCompra, valorCompra: s.valorCompra + l.valorCompra, qtdVenda: s.qtdVenda + l.qtdVenda, valorVenda: s.valorVenda + l.valorVenda,
    comSugestao: s.comSugestao + (l.sugestao > 0 ? 1 : 0), quantidade: s.quantidade + l.quantidade, valorPedido: s.valorPedido + l.valorPedido,
  }), { qtdCompra: 0, valorCompra: 0, qtdVenda: 0, valorVenda: 0, comSugestao: 0, quantidade: 0, valorPedido: 0 }), [filtradas]);

  const selecionadas = filtradas.filter((l) => selecao.has(l.codigo));
  const paginaToda = pagina.length > 0 && pagina.every((l) => selecao.has(l.codigo));
  const paginaParcial = pagina.some((l) => selecao.has(l.codigo));
  const marcar = (itens: Linha[], valor: boolean) => setSelecao((s) => { const x = new Set(s); for (const l of itens) { if (valor) x.add(l.codigo); else x.delete(l.codigo); } return x; });

  const aplicarAtalho = (tipo: string) => {
    const h = new Date();
    if (tipo === "7") setRange({ from: subDays(h, 6), to: h });
    else if (tipo === "30") setRange({ from: subDays(h, 29), to: h });
    else if (tipo === "mes") setRange({ from: startOfMonth(h), to: h });
    else if (tipo === "mespassado") { const m = subMonths(h, 1); setRange({ from: startOfMonth(m), to: endOfMonth(m) }); }
    else if (tipo === "90") setRange({ from: subDays(h, 89), to: h });
  };

  async function mudarQuantidade(l: Linha, valor: number) {
    if (valor === l.quantidade) return;
    // Igual à sugestão: deixa de ser quantidade digitada e volta a acompanhar o cálculo.
    const { error } = valor === l.sugestao
      ? await supabase.from("cotacao_loja_itens").delete().eq("store_id", storeId).eq("codigo", l.codigo)
      : await supabase.from("cotacao_loja_itens").upsert({ store_id: storeId, codigo: l.codigo, ean: l.ean, descricao: l.descricao, categoria: l.departamento, quantidade: valor, sugestao: l.sugestao === valor ? null : l.sugestao, created_by: userId ?? null, created_nome: criadoPor }, { onConflict: "store_id,codigo" });
    if (error) { toast.error("Não foi possível salvar a quantidade."); return; }
    await qc.invalidateQueries({ queryKey: chaveDigitadas });
  }

  function criarCotacao() {
    const itens = selecionadas.filter((l) => l.quantidade > 0);
    if (!itens.length) { toast.error("Nenhum produto selecionado tem quantidade para comprar."); return; }
    onCriarCotacao(itens.map((l) => ({ codigo: l.codigo, ean: l.ean, descricao: l.descricao, categoria: l.departamento, quantidade: l.quantidade, unidade: "UN" })));
  }

  async function analisarIa() {
    const alvo = selecionadas.filter((l) => l.vendaDia > 0).slice(0, MAX_IA).map((l) => ({
      codigo: l.codigo, descricao: l.descricao, categoria: l.departamento, venda_dia: Math.round(l.vendaDia * 1000) / 1000, tendencia_pct: l.tendencia === null ? null : Math.round(l.tendencia * 100),
      estoque: l.usado, cobertura_dias: l.cobertura === null ? null : Math.round(l.cobertura * 10) / 10, sugestao: l.sugestao, caixa: l.caixa, dias_desde_ultima_compra: diasEntre(l.ultimaCompra || null, hoje),
    }));
    if (!alvo.length) { toast.error("Selecione produtos com venda no período para a I.A. analisar."); return; }
    if (selecionadas.length > MAX_IA) toast.info(`A I.A. analisa até ${MAX_IA} produtos por vez; os primeiros ${MAX_IA} selecionados foram enviados.`);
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

  function exportar() {
    const rows = ordenadas.map((l) => ({
      "Cód.": l.codigo, "Descrição": l.descricao, "Barras": l.ean, "Departamento": l.departamento, "Qtd. por caixa": l.caixa ?? "",
      "Última compra": l.ultimaCompra ? dataBR(l.ultimaCompra) : "", "Qtd. última compra": l.ultimaCompra ? l.ultimaCompraQtd : "", "Custo última compra": l.ultimoCusto ?? "", "Fornecedor": l.fornecedor,
      "Qtd. compra": l.qtdCompra, "Valor compra": l.valorCompra, "Qtd. venda": l.qtdVenda, "Valor venda": l.valorVenda, "Venda por dia": Math.round(l.vendaDia * 1000) / 1000,
      "Estoque sistema": l.estoqueSistema ?? "", "Estoque dinâmico": l.estoqueDinamico ?? "", "Cobertura (dias)": l.cobertura === null ? "" : Math.round(l.cobertura * 10) / 10,
      "Sugestão": l.sugestao, "Quantidade": l.quantidade,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Cotação da loja");
    salvarWorkbook(wb, "Cotação da loja");
  }

  const th = (key: SortKey, label: string, align = "left") => (
    <th className={`px-3 py-2 font-medium whitespace-nowrap cursor-pointer select-none text-${align}`} onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}>
      <span className="inline-flex items-center gap-1">{label}{sort.key === key && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}</span>
    </th>
  );
  const rotuloRange = range?.from && range?.to ? `${format(range.from, "dd/MM/yyyy")} — ${format(range.to, "dd/MM/yyyy")}` : "Selecione o intervalo";
  const d = consulta.data;
  const nDigitadas = digitadas.data?.size ?? 0;
  const usaDin = base === "dinamico";

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[auto_auto_minmax(240px,1fr)_auto_auto_auto] xl:items-end">
          <div className="min-w-0 space-y-1">
            <label className="text-xs text-muted-foreground">Intervalo</label>
            <Popover open={calOpen} onOpenChange={setCalOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start gap-2 xl:w-[260px]"><CalendarDays className="w-4 h-4 shrink-0" /> <span className="truncate">{rotuloRange}</span></Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0 bg-popover" align="start">
                <div className="flex flex-wrap gap-1 p-2 border-b border-border">
                  {[["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["mes", "Este mês"], ["mespassado", "Mês passado"], ["90", "Últimos 90 dias"]].map(([k, l]) => (
                    <Button key={k} size="sm" variant="secondary" className="h-7 text-[11px]" onClick={() => aplicarAtalho(k)}>{l}</Button>
                  ))}
                </div>
                <Calendar mode="range" numberOfMonths={1} locale={ptBR} selected={range} onSelect={setRange} className="pointer-events-auto" />
              </PopoverContent>
            </Popover>
          </div>
          <Button className="w-full sm:w-auto" disabled={!storeId || !range?.from || !range?.to || consulta.isFetching} onClick={() => { setCalOpen(false); setEtapa({ pct: 0, status: "Iniciando a consulta na loja…" }); void consulta.refetch(); }}>Aplicar</Button>
          <div className="min-w-0 space-y-1">
            <label htmlFor="cl-busca" className="text-xs text-muted-foreground">Buscar</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input id="cl-busca" className="pl-8" placeholder="Código, descrição ou barras" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
          <Button variant="outline" className="w-full gap-2 sm:w-auto" onClick={() => setScanner(true)}><Camera className="w-4 h-4" /> Ler pela câmera</Button>
          <Button variant="outline" className="w-full gap-2 sm:w-auto" disabled={!ordenadas.length} onClick={exportar}><Download className="w-4 h-4" /> Exportar Excel</Button>
          <Button variant="outline" className="w-full gap-2 sm:w-auto" onClick={abrirConfiguracao}><Settings className="w-4 h-4" /> Parametrização</Button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[auto_auto_auto_1fr]">
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Departamento</div>
            <Select value={fDep} onValueChange={setFDep}>
              <SelectTrigger className="h-8 w-full text-xs xl:w-[220px]" aria-label="Departamento"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-popover">
                <SelectItem value="__all__">Todos os departamentos</SelectItem>
                {departamentos.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Estoque usado no cálculo</div>
            <Select value={base} onValueChange={(v) => setBase(v as BaseEstoqueCalculo)}>
              <SelectTrigger className="h-8 w-full text-xs xl:w-[200px]" aria-label="Estoque usado no cálculo"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-popover"><SelectItem value="dinamico">Estoque dinâmico</SelectItem><SelectItem value="sistema">Estoque do sistema</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Somente com sugestão de compra</div>
            <div className="h-8 flex items-center"><Switch aria-label="Somente com sugestão de compra" checked={soSugestao} onCheckedChange={setSoSugestao} /></div>
          </div>
          <p className="self-end text-xs text-muted-foreground">
            Parâmetros: cobertura {p.coberturaDias} dias · lead time {p.leadTimeDias} dias · segurança {p.segurancaDias} dias.
            {usaDin ? " Sem estoque dinâmico calculado, a sugestão usa o estoque do sistema." : ""}
          </p>
        </div>
      </Card>

      {consulta.isError && (
        <Card className="p-4 text-sm text-muted-foreground flex items-center gap-2" role="alert">
          <Info className="w-4 h-4 shrink-0" /> {consulta.error instanceof Error ? consulta.error.message : "Não foi possível consultar a loja."}{d ? " Mantivemos a última consulta exibida." : ""}
        </Card>
      )}
      {d && (
        <p className="text-xs text-muted-foreground">
          Consultado na loja em {dataHoraBR(d.consultadoEm)} · período {dataBR(d.inicio)} a {dataBR(d.fim)} · venda por dia sobre {d.diasVenda} {d.diasVenda === 1 ? "dia" : "dias"}.
          {d.avisos.map((a) => ` ${a}`)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Produtos", valor: numero(filtradas.length) },
          { label: "Valor comprado", valor: brl(reais(totais.valorCompra)) },
          { label: "Valor vendido", valor: brl(reais(totais.valorVenda)) },
          { label: "Com sugestão de compra", valor: numero(totais.comSugestao) },
          { label: "Valor do pedido", valor: brl(reais(totais.valorPedido)) },
        ].map((c) => (
          <Card key={c.label} className="p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{c.label}</div>
            <div className="mt-1 break-words text-lg font-bold text-foreground md:text-xl">{c.valor}</div>
          </Card>
        ))}
      </div>

      {d && filtradas.length > 0 && !consulta.isFetching && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Seleção de produtos">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox aria-label="Selecionar produtos da página" checked={paginaToda ? true : paginaParcial ? "indeterminate" : false} onCheckedChange={(v) => marcar(pagina, v === true)} />
            Página ({pagina.length})
          </label>
          <Button variant="outline" size="sm" onClick={() => marcar(filtradas, true)}><CheckCheck className="mr-2 h-4 w-4" />Selecionar todos ({filtradas.length})</Button>
          <span className="text-sm text-muted-foreground" role="status">{selecionadas.length} selecionados</span>
          {selecionadas.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelecao(new Set())}>Limpar seleção</Button>}
          <Button size="sm" disabled={!selecionadas.length} onClick={criarCotacao}><ClipboardList className="mr-2 h-4 w-4" />Criar cotação com selecionados</Button>
          <Button size="sm" variant="outline" disabled={!selecionadas.length || !!ocupado} onClick={() => void analisarIa()}><Sparkles className="mr-2 h-4 w-4" />Analisar com I.A.</Button>
          {nDigitadas > 0 && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setLimpar(true)}><Trash2 className="mr-2 h-4 w-4" />Limpar {nDigitadas} quantidades digitadas</Button>}
          {ocupado && <span className="w-full text-sm text-muted-foreground" role="status">{ocupado}</span>}
        </div>
      )}
      {resumoIa && <Card className="p-3 text-xs"><span className="font-semibold">Análise da I.A.: </span>{resumoIa}</Card>}

      <Card className="overflow-hidden">
        {consulta.isFetching ? (
          <div className="p-4 space-y-2">
            <CartProgressOverlay label="Consultando a loja agora..." value={etapa.pct} detail={etapa.status} />
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : !d ? (
          <div className="p-10 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
            <PackageSearch className="w-6 h-6" />
            Selecione um intervalo e clique em Aplicar. A consulta é feita na hora no sistema da loja.
          </div>
        ) : ordenadas.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground text-sm">Nenhum produto encontrado.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2"><Checkbox aria-label="Selecionar página" checked={paginaToda ? true : paginaParcial ? "indeterminate" : false} onCheckedChange={(v) => marcar(pagina, v === true)} /></th>
                  {th("codigo", "Cód.")}
                  {th("descricao", "Descrição")}
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Barras</th>
                  {th("departamento", "Departamento")}
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Cx</th>
                  {th("ultimaCompra", "Última compra")}
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Qtd. últ.</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Custo últ.</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Fornecedor</th>
                  {th("qtdCompra", "Qtd. compra", "right")}
                  {th("valorCompra", "Valor compra", "right")}
                  {th("qtdVenda", "Qtd. venda", "right")}
                  {th("vendaDia", "Venda/dia", "right")}
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Tend.</th>
                  {th("estoqueSistema", "Estoque atual", "right")}
                  {th("estoqueDinamico", "Estoque dinâmico", "right")}
                  {th("cobertura", "Cobertura", "right")}
                  {th("sugestao", "Sugestão", "right")}
                  {th("quantidade", "Quantidade", "right")}
                  <th className="px-3 py-2 font-medium whitespace-nowrap text-left">I.A.</th>
                </tr>
              </thead>
              <tbody>
                {pagina.map((l) => {
                  const a = analises.get(l.codigo); const s = a ? SITUACAO[a.situacao] ?? SITUACAO.conferir : null;
                  const din = usaDin && l.estoqueDinamico !== null;
                  return (
                    <tr key={l.codigo} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2"><Checkbox aria-label={`Selecionar ${l.codigo}`} checked={selecao.has(l.codigo)} onCheckedChange={(v) => marcar([l], v === true)} /></td>
                      <td className="px-3 py-2 whitespace-nowrap">{l.codigo}</td>
                      <td className="px-3 py-2 min-w-[220px] font-medium">{l.descricao || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{l.ean}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{l.departamento}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{l.caixa ? numero(l.caixa) : "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{l.ultimaCompra ? dataBR(l.ultimaCompra) : "—"}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{l.ultimaCompra ? qtd(l.ultimaCompraQtd) : "—"}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{l.ultimoCusto ? brl(l.ultimoCusto) : "—"}</td>
                      <td className="px-3 py-2 max-w-[180px] truncate text-muted-foreground" title={l.fornecedor}>{l.fornecedor || "—"}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{qtd(l.qtdCompra)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{brl(reais(l.valorCompra))}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{qtd(l.qtdVenda)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{qtd(l.vendaDia)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{pct(l.tendencia)}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${din ? "text-muted-foreground" : "font-medium"}`}>{qtd(l.estoqueSistema)}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap ${din ? "font-medium" : "text-muted-foreground"}`}>{qtd(l.estoqueDinamico)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{l.cobertura === null ? "—" : `${l.cobertura.toFixed(0)} d`}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap font-medium">{qtd(l.sugestao)}{l.rep.caixas ? <span className="text-muted-foreground"> ({l.rep.caixas} cx)</span> : null}</td>
                      <td className="px-3 py-1.5 text-right"><Input key={`${l.codigo}-${l.quantidade}`} className={`ml-auto h-8 w-24 text-right text-xs ${l.digitada ? "border-primary" : ""}`} inputMode="decimal" aria-label={`Quantidade de ${l.descricao || l.codigo}`} defaultValue={String(l.quantidade).replace(".", ",")} onBlur={(e) => { const t = e.target.value.trim(); const v = t === "" || /^0+([.,]0+)?$/.test(t) ? 0 : lerPreco(t); if (v !== null) void mudarQuantidade(l, v); }} /></td>
                      <td className="px-3 py-2 min-w-[200px]">{a && s ? <div className="space-y-1"><Badge variant="outline" className={s.classe}>{s.texto}</Badge><p className="text-muted-foreground">{a.explicacao}</p>{a.quantidade !== l.quantidade && a.situacao !== "ok" && a.situacao !== "conferir" && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void mudarQuantidade(l, a.quantidade)}>Usar {qtd(a.quantidade)}</Button>}</div> : <span className="text-muted-foreground">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 bg-card border-t-2 border-border font-semibold">
                <tr>
                  <td className="px-3 py-2" colSpan={10}>Totais ({filtradas.length} produtos)</td>
                  <td className="px-3 py-2 text-right">{qtd(totais.qtdCompra)}</td>
                  <td className="px-3 py-2 text-right">{brl(reais(totais.valorCompra))}</td>
                  <td className="px-3 py-2 text-right">{qtd(totais.qtdVenda)}</td>
                  <td className="px-3 py-2" colSpan={6} />
                  <td className="px-3 py-2 text-right">{qtd(totais.quantidade)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{brl(reais(totais.valorPedido))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {ordenadas.length > POR_PAGINA && !consulta.isFetching && (
          <div className="flex flex-col gap-3 border-t border-border p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <span className="text-muted-foreground">Página {page} de {totalPages} — {ordenadas.length} produtos</span>
            <div className="grid grid-cols-2 gap-2">
              <Button className="w-full" size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((n) => n - 1)}>Anterior</Button>
              <Button className="w-full" size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((n) => n + 1)}>Próxima</Button>
            </div>
          </div>
        )}
      </Card>

      {scanner && <BarcodeScanner onClose={() => setScanner(false)} onDetect={(codigo) => { setScanner(false); setBusca(codigo); }} />}

      <AlertDialog open={limpar} onOpenChange={setLimpar}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Limpar as quantidades digitadas?</AlertDialogTitle><AlertDialogDescription>As {nDigitadas} quantidades digitadas nesta loja voltam para a sugestão calculada. Cotações já criadas não mudam.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              const { error } = await supabase.from("cotacao_loja_itens").delete().eq("store_id", storeId);
              if (error) toast.error("Não foi possível limpar as quantidades."); else toast.success("Quantidades digitadas removidas.");
              void qc.invalidateQueries({ queryKey: chaveDigitadas });
            }}>Limpar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
