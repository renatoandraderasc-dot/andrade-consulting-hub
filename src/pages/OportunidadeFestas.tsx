import { fmtMargem } from "@/lib/formatoMargem";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, Download, Info, RefreshCw, Search, TrendingUp } from "lucide-react";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { supabase } from "@/integrations/supabase/client";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { salvarWorkbook } from "@/lib/exportBranding";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { CHAVE_IMPORTACAO, type PacoteImportacao } from "@/lib/overpricing";
import {
  CENARIOS, PRIORIDADES, TODOS, agruparPorFamilia, alternarSelecao, filtrarItens, filtrosIniciais,
  ganhoPorMercadologico, linhasExportacao, normalizarItens, ordenarPadrao, ordenarPor, periodosPadrao, resumir, selecionadosNoFiltro,
  type Cenario, type ColunaOrdem, type FiltrosFesta, type ItemFesta,
} from "@/lib/oportunidadeFestas";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const brl = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const qtd = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
const dias = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const diaMes = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso);
const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const anoBrasilia = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));

const seloPrioridade = (p: string) =>
  p === "ALTA" ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-400"
    : p === "MEDIA" ? "bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-400"
      : "bg-muted text-muted-foreground border-border";

const COLUNAS: { key: ColunaOrdem; label: string; num?: boolean }[] = [
  { key: "codigo", label: "Código" }, { key: "ean", label: "EAN" }, { key: "descricao", label: "Descrição" },
  { key: "m1", label: "Merc. 1" }, { key: "m2", label: "Merc. 2" }, { key: "m3", label: "Merc. 3" },
  { key: "familia", label: "Família" }, { key: "prioridade", label: "Prioridade" }, { key: "classificacao", label: "Classificação" },
  { key: "statusHistorico", label: "Histórico" },
  { key: "qtdBase", label: "Qtd base", num: true }, { key: "qtdFestas", label: "Qtd festas", num: true },
  { key: "crescimentoVolume", label: "Cresc. %", num: true }, { key: "estoque", label: "Estoque", num: true },
  { key: "cobertura", label: "Cobertura (dias)", num: true }, { key: "custo", label: "Custo", num: true },
  { key: "precoAtual", label: "Preço atual", num: true }, { key: "margemAtual", label: "Margem atual", num: true },
  { key: "preco", label: "Preço sugerido", num: true }, { key: "aumentoReal", label: "Aumento real %", num: true },
  { key: "margemProjetada", label: "Margem projetada", num: true }, { key: "ganhoBruto", label: "Ganho bruto", num: true },
];
const TOTAL_COLUNAS = COLUNAS.length + 1;
const POR_PAGINA = 100;

type Entrada =
  | { tipo: "grupo"; id: string; nome: string; itens: ItemFesta[]; ganho: number; precosDiferentes: boolean }
  | { tipo: "item"; item: ItemFesta };

export default function OportunidadeFestas() {
  const { user, isGlobalAdmin } = useAuth();
  const navigate = useNavigate();
  const { permiteDept, restrito } = useDepartamentosPermitidos();
  const padrao = useMemo(() => periodosPadrao(anoBrasilia()), []);

  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [periodo, setPeriodo] = useState(padrao);
  const [cenario, setCenario] = useState<Cenario>(5);

  const [bruto, setBruto] = useState<ItemFesta[] | null>(null);
  const [consultado, setConsultado] = useState<{ periodo: typeof padrao; em: string | null; salvo: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const carga = useRef(0);

  const [filtros, setFiltros] = useState<FiltrosFesta>(filtrosIniciais);
  const [ordem, setOrdem] = useState<{ col: ColunaOrdem; dir: "asc" | "desc" } | null>(null);
  const [agrupar, setAgrupar] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  const periodoValido = periodo.inicioBase && periodo.fimBase && periodo.inicioFestivo && periodo.fimFestivo
    && periodo.inicioBase <= periodo.fimBase && periodo.inicioFestivo <= periodo.fimFestivo;

  // A loja só é consultada pelo botão Atualizar. Ao abrir, mostra apenas o que
  // já estiver salvo para a mesma loja e os mesmos períodos.
  const carregar = async (sid: string, p: typeof padrao, naLoja: boolean) => {
    if (!sid) return;
    const id = ++carga.current;
    setLoading(true); setAviso(null);
    try {
      const { data: cfg } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", sid).maybeSingle();
      const params = {
        inicio_base: p.inicioBase, fim_base: p.fimBase, inicio_festivo: p.inicioFestivo, fim_festivo: p.fimFestivo,
        loja: (cfg as { codigo_loja?: string | null } | null)?.codigo_loja || 0,
      };
      const r = await chamarRelatorio(sid, "oportunidade_festas", params, naLoja ? { forcar: true } : { apenasSalvos: true });
      if (id !== carga.current) return;
      const msg = avisoRelatorio(r);
      if (msg) {
        // Sem leitura salva não é erro: a tela apenas espera o Atualizar.
        if (naLoja) setAviso(msg);
        return;
      }
      setBruto(normalizarItens(r.dados));
      setConsultado({ periodo: p, em: r.atualizadoEm ?? null, salvo: !!r.doCache });
      setSelecionados(new Set());
      setPagina(1);
    } finally {
      if (id === carga.current) setLoading(false);
    }
  };

  useEffect(() => {
    setBruto(null); setConsultado(null); setAviso(null); setSelecionados(new Set()); setFiltros(filtrosIniciais);
    if (storeId) carregar(storeId, periodo, false);
    return () => { carga.current += 1; };
    // Só a troca de loja relê o que está salvo; mudar datas espera o Atualizar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const itens = useMemo(() => (bruto ?? []).filter((i) => permiteDept(i.m1)), [bruto, permiteDept, restrito]);

  const opcoes = useMemo(() => {
    const unicos = (lista: string[]) => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const emM1 = filtros.m1 === TODOS ? itens : itens.filter((i) => i.m1 === filtros.m1);
    const emM2 = filtros.m2 === TODOS ? emM1 : emM1.filter((i) => i.m2 === filtros.m2);
    const familias = new Map<string, string>();
    for (const i of itens) if (i.idFamilia) familias.set(i.idFamilia, i.familia);
    return {
      classificacoes: unicos(itens.map((i) => i.classificacao)),
      m1: unicos(itens.map((i) => i.m1)),
      m2: unicos(emM1.map((i) => i.m2)),
      m3: unicos(emM2.map((i) => i.m3)),
      familias: [...familias.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
    };
  }, [itens, filtros.m1, filtros.m2]);

  const filtrados = useMemo(() => filtrarItens(itens, filtros), [itens, filtros]);
  // Só conta como selecionado o que está marcado no mercadológico deixado no filtro.
  const paraEnvio = useMemo(() => selecionadosNoFiltro(itens, selecionados, filtros), [itens, selecionados, filtros.m1, filtros.m2, filtros.m3]);
  const resumo = useMemo(() => resumir(filtrados, cenario), [filtrados, cenario]);
  const grafico = useMemo(() => ganhoPorMercadologico(filtrados, cenario), [filtrados, cenario]);
  const ordenados = useMemo(
    () => (ordem ? ordenarPor(filtrados, ordem.col, ordem.dir, cenario) : ordenarPadrao(filtrados, cenario)),
    [filtrados, ordem, cenario],
  );

  const entradas = useMemo<Entrada[]>(() => {
    if (!agrupar) return ordenados.map((item) => ({ tipo: "item", item }));
    const { grupos, avulsos } = agruparPorFamilia(ordenados, cenario);
    return [
      ...grupos.map<Entrada>((g) => ({ tipo: "grupo", id: g.idFamilia, nome: g.nome, itens: g.itens, ganho: g.ganhoBruto, precosDiferentes: g.precosDiferentes })),
      ...avulsos.map<Entrada>((item) => ({ tipo: "item", item })),
    ];
  }, [ordenados, agrupar, cenario]);

  // A paginação conta produtos; uma família nunca é cortada entre páginas.
  const paginas = useMemo(() => {
    const ps: Entrada[][] = [[]];
    let n = 0;
    for (const e of entradas) {
      const peso = e.tipo === "grupo" ? e.itens.length : 1;
      if (n > 0 && n + peso > POR_PAGINA) { ps.push([]); n = 0; }
      ps[ps.length - 1].push(e); n += peso;
    }
    return ps;
  }, [entradas]);
  const paginaAtual = Math.min(pagina, paginas.length);
  useEffect(() => { setPagina(1); }, [filtros, ordem, agrupar]);

  const setF = (parcial: Partial<FiltrosFesta>) => setFiltros((f) => ({ ...f, ...parcial }));
  const alternarOrdem = (col: ColunaOrdem, num?: boolean) =>
    setOrdem((o) => (o?.col === col ? { col, dir: o.dir === "asc" ? "desc" : "asc" } : { col, dir: num ? "desc" : "asc" }));

  const marcarItem = (item: ItemFesta, marcar: boolean) => setSelecionados((s) => alternarSelecao(s, item, itens, marcar));
  const todosMarcados = filtrados.length > 0 && filtrados.every((i) => selecionados.has(i.uid));
  const marcarTodos = (marcar: boolean) => setSelecionados((s) => {
    let novo = s;
    for (const i of filtrados) novo = alternarSelecao(novo, i, itens, marcar);
    return novo;
  });

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const periodoMudou = !!consultado && JSON.stringify(consultado.periodo) !== JSON.stringify(periodo);

  // Leva os selecionados, com o preco do cenario escolhido, para a Nova Programacao do Overpricing.
  const programar = () => {
    const escolhidos = ordenarPadrao(paraEnvio, cenario)
      .filter((i) => i.precoAtual !== null && i.precoAtual > 0 && (i.cenarios[cenario].preco ?? 0) > 0);
    if (!escolhidos.length) return;
    const pacote: PacoteImportacao = {
      storeId, nome: "Oportunidades Festas", origem: `Oportunidade de Festas, cenário ${cenario}%`,
      itens: escolhidos.map((i) => ({
        codigo: i.codigo, ean: i.ean, descricao: i.descricao, m1: i.m1, m2: i.m2, m3: i.m3, custo: i.custo,
        precoAtual: i.precoAtual as number, precoProgramado: i.cenarios[cenario].preco as number, precoRetorno: null, emOferta: i.emOferta,
      })),
    };
    sessionStorage.setItem(CHAVE_IMPORTACAO, JSON.stringify(pacote));
    saveSelectedStore(storeId);
    navigate("/precificacao/overpricing");
  };

  const exportar = () => {
    const escolhidos = ordenarPadrao(paraEnvio, cenario);
    if (!escolhidos.length) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhasExportacao(escolhidos, cenario));
    ws["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 48 }, { wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, "Preços de festas");
    salvarWorkbook(wb, `Oportunidade de Festas ${nomeLoja}`, [
      ["Cenário", `${cenario}%`],
      ["Período base", `${dataBr(consultado?.periodo.inicioBase ?? "")} a ${dataBr(consultado?.periodo.fimBase ?? "")}`],
      ["Período de festas", `${dataBr(consultado?.periodo.inicioFestivo ?? "")} a ${dataBr(consultado?.periodo.fimFestivo ?? "")}`],
    ]);
  };

  const celulas = (i: ItemFesta) => {
    const c = i.cenarios[cenario];
    return (
      <>
        <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{i.codigo}</td>
        <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-muted-foreground">{i.ean || "—"}</td>
        <td className="px-2 py-1.5 min-w-[220px]">
          <span className="font-medium">{i.descricao}</span>
          {i.emOferta && (
            <Badge variant="outline" className="ml-2 border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400 whitespace-nowrap">
              em oferta{i.ofertaAte ? ` até ${diaMes(i.ofertaAte)}` : ""}{i.precoOferta !== null ? ` · ${brl(i.precoOferta)}` : ""}
            </Badge>
          )}
        </td>
        <td className="px-2 py-1.5 whitespace-nowrap">{i.m1}</td>
        <td className="px-2 py-1.5 whitespace-nowrap">{i.m2 || "—"}</td>
        <td className="px-2 py-1.5 whitespace-nowrap">{i.m3 || "—"}</td>
        <td className="px-2 py-1.5 whitespace-nowrap">{i.familia || "—"}</td>
        <td className="px-2 py-1.5"><Badge variant="outline" className={seloPrioridade(i.prioridade)}>{i.prioridade || "—"}</Badge></td>
        <td className="px-2 py-1.5 whitespace-nowrap">{i.classificacao || "—"}</td>
        <td className="px-2 py-1.5 whitespace-nowrap">
          {i.statusHistorico && i.statusHistorico !== "COMPARAVEL"
            ? <Badge variant="outline" className="border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400">{i.statusHistorico}</Badge>
            : <span className="text-muted-foreground">{i.statusHistorico || "—"}</span>}
        </td>
        <td className="px-2 py-1.5 text-right tabular-nums">{qtd(i.qtdBase)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{qtd(i.qtdFestas)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{pct(i.crescimentoVolume)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{qtd(i.estoque)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{dias(i.cobertura)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.custo)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.precoAtual)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{fmtMargem(i.margemAtual)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold">{brl(c.preco)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums">{pct(c.aumentoReal)}</td>
        <td className={`px-2 py-1.5 text-right tabular-nums ${c.margemProjetada !== null && c.margemProjetada < 0 ? "text-destructive font-semibold" : ""}`}>{fmtMargem(c.margemProjetada)}</td>
        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold">{brl(c.ganhoBruto)}</td>
      </>
    );
  };

  const linhaItem = (i: ItemFesta, recuo = false) => (
    <tr key={i.uid} className="border-b border-border/60 hover:bg-muted/40">
      <td className={`px-2 py-1.5 ${recuo ? "pl-5" : ""}`}>
        <Checkbox checked={selecionados.has(i.uid)} onCheckedChange={(v) => marcarItem(i, v === true)} aria-label={`Selecionar ${i.descricao}`} />
      </td>
      {celulas(i)}
    </tr>
  );

  const seletor = (rotulo: string, valor: string, aoMudar: (v: string) => void, lista: [string, string][], todos: string, largura = "w-[170px]") => (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{rotulo}</Label>
      <Select value={valor} onValueChange={aoMudar}>
        <SelectTrigger className={`h-9 ${largura}`} aria-label={rotulo}><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value={TODOS}>{todos}</SelectItem>
          {lista.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
  const campoData = (rotulo: string, chave: keyof typeof padrao) => (
    <div className="space-y-1">
      <Label htmlFor={`festas-${chave}`} className="text-xs text-muted-foreground">{rotulo}</Label>
      <Input id={`festas-${chave}`} type="date" className="h-9 w-[150px]" value={periodo[chave]} onChange={(e) => setPeriodo((p) => ({ ...p, [chave]: e.target.value }))} />
    </div>
  );

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Oportunidade de Festas</h1>
          <p className="text-sm text-muted-foreground">
            Produtos que vendem mais nas festas e o ganho de cada cenário de reajuste. Somente consulta: nenhum preço é alterado no sistema da loja.
          </p>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Loja</Label>
              <Select value={storeId} onValueChange={(v) => { setStoreId(v); saveSelectedStore(v); }}>
                <SelectTrigger className="h-9 w-[230px]" aria-label="Loja"><SelectValue placeholder="Selecione a loja" /></SelectTrigger>
                <SelectContent className="max-h-72">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {campoData("Base — início", "inicioBase")}
            {campoData("Base — fim", "fimBase")}
            {campoData("Festas — início", "inicioFestivo")}
            {campoData("Festas — fim", "fimFestivo")}
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Cenário</Label>
              <Select value={String(cenario)} onValueChange={(v) => setCenario(Number(v) as Cenario)}>
                <SelectTrigger className="h-9 w-[100px]" aria-label="Cenário"><SelectValue /></SelectTrigger>
                <SelectContent>{CENARIOS.map((c) => <SelectItem key={c} value={String(c)}>{c}%</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button onClick={() => carregar(storeId, periodo, true)} disabled={loading || !storeId || !periodoValido}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Consultando…" : "Atualizar"}
            </Button>
          </div>
          {!periodoValido && <p className="mt-2 text-xs text-destructive">Confira as datas: o início de cada período precisa ser anterior ou igual ao fim.</p>}
          {consultado && (
            <p className="mt-2 text-xs text-muted-foreground">
              Base {dataBr(consultado.periodo.inicioBase)} a {dataBr(consultado.periodo.fimBase)} · Festas {dataBr(consultado.periodo.inicioFestivo)} a {dataBr(consultado.periodo.fimFestivo)}
              {consultado.em ? ` · ${consultado.salvo ? "leitura salva em" : "consultado em"} ${dataHoraBr(consultado.em)}` : ""}
              {periodoMudou && <span className="ml-1 font-medium text-foreground">· As datas mudaram: clique em Atualizar para consultar o novo período.</span>}
            </p>
          )}
        </Card>

        {aviso && (
          <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>{aviso}</span>
          </Card>
        )}

        {loading && !bruto && <Skeleton className="h-64 w-full" />}

        {!loading && !bruto && !aviso && (
          <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Info className="h-4 w-4 shrink-0" />
            Escolha a loja e os períodos e clique em Atualizar para consultar o sistema da loja.
          </Card>
        )}

        {bruto && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[
                ["Itens", resumo.itens.toLocaleString("pt-BR")],
                ["Prioridade ALTA", resumo.alta.toLocaleString("pt-BR")],
                [`Ganho bruto potencial (${cenario}%)`, brl(resumo.ganhoBruto)],
                ["Margem atual média", fmtMargem(resumo.margemAtualMedia)],
                [`Margem projetada média (${cenario}%)`, fmtMargem(resumo.margemProjetadaMedia)],
              ].map(([rotulo, valor]) => (
                <Card key={rotulo} className="p-4">
                  <p className="text-xs text-muted-foreground">{rotulo}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{valor}</p>
                </Card>
              ))}
            </div>

            <Card className="p-4">
              <div className="flex flex-wrap items-end gap-3">
                {seletor("Prioridade", filtros.prioridade, (v) => setF({ prioridade: v }), PRIORIDADES.map((p) => [p, p]), "Todas", "w-[130px]")}
                {seletor("Classificação", filtros.classificacao, (v) => setF({ classificacao: v }), opcoes.classificacoes.map((c) => [c, c]), "Todas")}
                {seletor("Mercadológico 1", filtros.m1, (v) => setF({ m1: v, m2: TODOS, m3: TODOS }), opcoes.m1.map((c) => [c, c]), "Todos")}
                {seletor("Mercadológico 2", filtros.m2, (v) => setF({ m2: v, m3: TODOS }), opcoes.m2.map((c) => [c, c]), "Todos")}
                {seletor("Mercadológico 3", filtros.m3, (v) => setF({ m3: v }), opcoes.m3.map((c) => [c, c]), "Todos")}
                {seletor("Família", filtros.familia, (v) => setF({ familia: v }), opcoes.familias, "Todas")}
                <div className="space-y-1">
                  <Label htmlFor="festas-busca" className="text-xs text-muted-foreground">Busca</Label>
                  <div className="relative">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input id="festas-busca" className="h-9 w-[230px] pl-8" placeholder="Descrição, código ou EAN" value={filtros.busca} onChange={(e) => setF({ busca: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <label className="flex items-center gap-2"><Switch checked={filtros.esconderOferta} onCheckedChange={(v) => setF({ esconderOferta: v })} /> Esconder itens em oferta hoje</label>
                <label className="flex items-center gap-2"><Switch checked={filtros.soComEstoque} onCheckedChange={(v) => setF({ soComEstoque: v })} /> Só com estoque</label>
                <label className="flex items-center gap-2"><Switch checked={agrupar} onCheckedChange={setAgrupar} /> Agrupar por família</label>
              </div>
            </Card>

            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Ganho bruto do cenário de {cenario}% por mercadológico 1</h2>
              {grafico.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum item nos filtros escolhidos.</p>
              ) : (
                <div style={{ height: Math.max(120, grafico.length * 34 + 30) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={grafico} layout="vertical" margin={{ top: 4, right: 110, bottom: 4, left: 8 }}>
                      <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="nome" width={170} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval={0} />
                      <ChartTooltip
                        cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
                        formatter={(v: number) => [brl(v), "Ganho bruto"]}
                        contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--popover-foreground))" }}
                      />
                      <Bar dataKey="ganho" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                        <LabelList dataKey="ganho" position="right" formatter={(v: number) => brl(v)} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
                <p className="text-sm text-muted-foreground">
                  {filtrados.length.toLocaleString("pt-BR")} de {itens.length.toLocaleString("pt-BR")} itens · {paraEnvio.length.toLocaleString("pt-BR")} selecionados
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={exportar} disabled={paraEnvio.length === 0}>
                    <Download className="mr-2 h-4 w-4" /> Exportar selecionados (.xlsx)
                  </Button>
                  <Button size="sm" onClick={programar} disabled={paraEnvio.length === 0}>
                    <TrendingUp className="mr-2 h-4 w-4" /> Programar no Overpricing ({paraEnvio.length.toLocaleString("pt-BR")})
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-left">
                      <th className="px-2 py-2">
                        <Checkbox checked={todosMarcados} onCheckedChange={(v) => marcarTodos(v === true)} aria-label="Selecionar todos os itens filtrados" />
                      </th>
                      {COLUNAS.map((c) => (
                        <th key={c.key} className={`px-2 py-2 font-semibold whitespace-nowrap ${c.num ? "text-right" : ""}`}>
                          <button type="button" className="inline-flex items-center gap-1 hover:text-primary" onClick={() => alternarOrdem(c.key, c.num)}>
                            {c.label}
                            {ordem?.col === c.key && (ordem.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.length === 0 && (
                      <tr><td colSpan={TOTAL_COLUNAS} className="p-6 text-center text-sm text-muted-foreground">
                        {itens.length === 0 ? "O relatório não devolveu itens para estes períodos." : "Nenhum item nos filtros escolhidos."}
                      </td></tr>
                    )}
                    {paginas[paginaAtual - 1].map((e) => {
                      if (e.tipo === "item") return linhaItem(e.item);
                      const marcados = e.itens.filter((i) => selecionados.has(i.uid)).length;
                      return (
                        <Fragment key={`fam-${e.id}`}>
                          <tr className="border-b border-border bg-muted/60">
                            <td className="px-2 py-2">
                              <Checkbox
                                checked={marcados === e.itens.length ? true : marcados > 0 ? "indeterminate" : false}
                                onCheckedChange={(v) => marcarItem(e.itens[0], v === true)}
                                aria-label={`Selecionar família ${e.nome}`}
                              />
                            </td>
                            <td colSpan={COLUNAS.length - 1} className="px-2 py-2">
                              <span className="font-semibold">{e.nome}</span>
                              <span className="ml-2 text-muted-foreground">{e.itens.length} {e.itens.length === 1 ? "item" : "itens"}</span>
                              {e.precosDiferentes && (
                                <Badge variant="outline" className="ml-2 border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                  <AlertTriangle className="mr-1 h-3 w-3" /> preços diferentes dentro da família
                                </Badge>
                              )}
                            </td>
                            <td className="px-2 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{brl(e.ganho)}</td>
                          </tr>
                          {e.itens.map((i) => linhaItem(i, true))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {paginas.length > 1 && (
                <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-sm">
                  <Button variant="outline" size="sm" disabled={paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</Button>
                  <span className="text-muted-foreground">Página {paginaAtual} de {paginas.length}</span>
                  <Button variant="outline" size="sm" disabled={paginaAtual >= paginas.length} onClick={() => setPagina(paginaAtual + 1)}>Próxima</Button>
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </ClientLayout>
  );
}
