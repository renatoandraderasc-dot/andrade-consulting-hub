import { Fragment, useEffect, useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowUp, ArrowDown, Minus, Search, Download, ChevronUp, ChevronDown } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { salvarWorkbook } from "@/lib/exportBranding";
import { carregarMargens, indexarMargens, resolverMargem, type MargemPadrao } from "@/lib/margensPadrao";
import AplicarPrecosDialog, { type ItemAplicar } from "@/components/pricing/AplicarPrecosDialog";
import type { RepricingRow, RepricingAvaliada, ConcorrenteMeta } from "./repricingTypes";
import { sugerirPreco, type Sugestao } from "@/lib/repricingPrecos";

const lerPreco = (v: string | undefined) => {
  if (v == null || v.trim() === "") return null;
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

interface Props {
  rows: RepricingRow[];
  concorrentesMeta: ConcorrenteMeta[];
  storeId?: string;
}

const fmt = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? "" : `R$ ${v.toFixed(2)}`;

const fmtData = (v: string | null) => {
  if (!v) return "sem data";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "sem data" : d.toLocaleDateString("pt-BR");
};

const statusConfig = {
  acima: { label: "ACIMA", icon: ArrowUp, className: "bg-destructive/10 text-destructive border-destructive/20" },
  abaixo: { label: "ABAIXO", icon: ArrowDown, className: "bg-green-500/10 text-green-700 border-green-500/20" },
  igual: { label: "IGUAL", icon: Minus, className: "bg-muted text-muted-foreground border-border" },
  sem_ref: { label: "—", icon: Minus, className: "bg-muted text-muted-foreground border-border" },
};

type SortKey = "descricao" | "precoAtual" | "diferenca" | "status";

const RepricingResultTable = ({ rows, concorrentesMeta, storeId = "" }: Props) => {
  const [search, setSearch] = useState("");
  const [mercFilter, setMercFilter] = useState("todos");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [baseRef, setBaseRef] = useState("geral");
  const [sortKey, setSortKey] = useState<SortKey>("diferenca");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const perPage = 15;
  const [marcados, setMarcados] = useState<string[]>([]);
  const [propagar, setPropagar] = useState(true);
  const [aplicarAberto, setAplicarAberto] = useState(false);
  const [margens, setMargens] = useState<MargemPadrao[]>([]);
  const [codigoLoja, setCodigoLoja] = useState<string | null>(null);
  /** null = ainda consultando qual é o sistema da loja */
  const [sistema, setSistema] = useState<string | null>(null);
  /** preços digitados no campo Sugestão, por linha */
  const [editados, setEditados] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!storeId) return;
    setMarcados([]);
    setEditados({});
    setSistema(null);
    (supabase as any).rpc("store_sistema", { _store_id: storeId })
      .then(({ data }: { data: string | null }) => setSistema(String(data ?? "").toUpperCase() || "OUTRO"));
    carregarMargens(storeId).then(setMargens);
    supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle()
      .then(({ data }) => setCodigoLoja(data?.codigo_loja ?? null));
  }, [storeId]);

  const mapaMargens = useMemo(() => indexarMargens(margens), [margens]);

  const refNome =
    baseRef === "geral"
      ? "menor preço entre concorrentes e base interna da rede"
      : baseRef === "menor"
        ? "menor preço entre todos os concorrentes"
        : baseRef === "maior"
          ? "maior preço entre todas as pesquisas"
          : baseRef === "interna"
            ? "menor preço da base interna da rede"
            : concorrentesMeta.find((c) => c.id === baseRef)?.nome ?? "concorrente";

  const avaliadas = useMemo<(RepricingAvaliada & { maiorPesquisa: number | null; sugestao: Sugestao | null; margemPadrao: number | null })[]>(() => {
    return rows.map((r) => {
      const precosConc = Object.values(r.concorrentes).map((c) => c.preco).filter((p) => p > 0);
      const precoInterna = r.interna && r.interna.min > 0 ? r.interna.min : null;
      const internaMax = r.interna && r.interna.max > 0 ? r.interna.max : null;
      const todosPrecos = [...precosConc, ...(internaMax != null ? [internaMax] : [])];
      const maiorPesquisa = todosPrecos.length ? Math.max(...todosPrecos) : null;
      let precoRef: number | null = null;
      if (baseRef === "geral") {
        const todos = [...precosConc, ...(precoInterna != null ? [precoInterna] : [])];
        precoRef = todos.length ? Math.min(...todos) : null;
      } else if (baseRef === "menor") {
        precoRef = precosConc.length ? Math.min(...precosConc) : null;
      } else if (baseRef === "maior") {
        precoRef = maiorPesquisa;
      } else if (baseRef === "interna") {
        precoRef = precoInterna;
      } else {
        precoRef = r.concorrentes[baseRef]?.preco ?? null;
      }

      const regra = resolverMargem(mapaMargens, { produto: r.codigoReduzido });
      const margemPadrao = regra ? Number(regra.margem_pct) : null;
      const sugestao = sugerirPreco({ custo: r.custo, precoRef, margemMinPct: margemPadrao });
      if (precoRef == null) {
        return { ...r, sugestao, margemPadrao, maiorPesquisa, precoRef: null, refNome, diferenca: 0, diferencaPct: 0, status: "sem_ref" as const, novoPreco: null, novaMargem: null };
      }
      const diferenca = r.precoAtual - precoRef;
      const diferencaPct = r.precoAtual > 0 ? (diferenca / r.precoAtual) * 100 : 0;
      const novoPreco = Math.max(precoRef - 0.01, 0);
      const novaMargem = novoPreco > 0 ? ((novoPreco - r.custo) / novoPreco) * 100 : null;
      return {
        ...r,
        sugestao,
        margemPadrao,
        maiorPesquisa,
        precoRef,
        refNome,
        diferenca,
        diferencaPct,
        status: diferenca > 0.005 ? ("acima" as const) : diferenca < -0.005 ? ("abaixo" as const) : ("igual" as const),
        novoPreco,
        novaMargem,
      };
    });
  }, [rows, baseRef, refNome, mapaMargens]);

  const mercadologicos = useMemo(
    () => [...new Set(rows.map((r) => r.mercadologico))].filter(Boolean).sort(),
    [rows],
  );

  const filtered = avaliadas.filter((r) => {
    if (search) {
      const q = search.toLowerCase();
      if (!r.descricao.toLowerCase().includes(q) && !r.ean.includes(q)) return false;
    }
    if (mercFilter !== "todos" && r.mercadologico !== mercFilter) return false;
    if (statusFilter !== "todos" && r.status !== statusFilter) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortKey === "descricao") cmp = a.descricao.localeCompare(b.descricao);
    else if (sortKey === "precoAtual") cmp = a.precoAtual - b.precoAtual;
    else if (sortKey === "diferenca") cmp = a.diferenca - b.diferenca;
    else cmp = a.status.localeCompare(b.status);
    return sortDir === "asc" ? cmp : -cmp;
  });

  const totalPages = Math.ceil(sorted.length / perPage);
  const paged = sorted.slice(page * perPage, (page + 1) * perPage);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("desc"); }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return null;
    return sortDir === "asc" ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />;
  };

  const total = filtered.length;
  const acima = filtered.filter((r) => r.status === "acima").length;
  const abaixo = filtered.filter((r) => r.status === "abaixo").length;
  const igual = filtered.filter((r) => r.status === "igual").length;
  const semRef = filtered.filter((r) => r.status === "sem_ref").length;


  /** preço que vai ser aplicado: o digitado no campo ou a sugestão do sistema */
  const precoFinal = (r: { id: string; sugestao: Sugestao | null }) =>
    r.id in editados ? lerPreco(editados[r.id]) : (r.sugestao?.preco ?? null);

  const handleExport = () => {
    const data = filtered.map((r) => {
      const linha: Record<string, unknown> = {
        Produto: r.descricao,
        "Cód. reduzido": r.codigoReduzido ?? "",
        EAN: r.ean,
        Mercadológico: r.mercadologico,
        Custo: r.custo,
        "Preço Atual": r.precoAtual,
        "Rede — Menor": r.interna?.min ?? "",
        "Rede — Maior": r.interna?.max ?? "",
        "Rede — Médio": r.interna ? Number(r.interna.media.toFixed(2)) : "",
        "Rede — Lojas": r.interna?.lojas ?? "",
        "Maior preço (todas pesquisas)": r.maiorPesquisa ?? "",
        "Sugestão": precoFinal(r) ?? "",
      };
      for (const c of concorrentesMeta) {
        const cell = r.concorrentes[c.id];
        linha[`${c.nome} — Preço`] = cell?.preco ?? "";
        linha[`${c.nome} — Dif R$`] = cell ? Number((r.precoAtual - cell.preco).toFixed(2)) : "";
        linha[`${c.nome} — Dif %`] =
          cell && r.precoAtual > 0 ? Number((((r.precoAtual - cell.preco) / r.precoAtual) * 100).toFixed(1)) : "";
      }
      linha["Base de comparação"] = refNome;
      linha["Status"] = r.status === "sem_ref" ? "" : r.status.toUpperCase();
      return linha;
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Repricing");
    salvarWorkbook(wb, "Repricing");
  };

  const colCount = 6 + 4 + concorrentesMeta.length * 3 + 1 + (storeId ? 1 : 0);

  // Em lote: os produtos marcados ou, sem nenhum marcado, todos os filtrados
  // cuja sugestão é diferente do preço de hoje.
  const itensAplicar: ItemAplicar[] = useMemo(
    () =>
      filtered
        .filter((r) => (marcados.length ? marcados.includes(r.id) : true))
        .map((r) => ({ r, final: precoFinal(r) }))
        .filter((x) => x.final != null && Math.abs(x.final - x.r.precoAtual) >= 0.005)
        .map(({ r, final }) => ({
          idProduto: parseInt(String(r.codigoReduzido).replace(/\D/g, ""), 10) || 0,
          descricao: r.descricao,
          ean: r.ean,
          precoAtual: r.precoAtual,
          precoMeta: Number(final),
          margemMeta: r.margemPadrao,
          custo: r.custo,
          precoPesquisa: r.precoRef,
          pesquisaOrigem: r.precoRef != null ? r.refNome : null,
          precoSugerido: r.sugestao?.preco ?? null,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, marcados, editados],
  );
  const aplicaNoSistema = sistema === "VR";

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-4">
        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Total Cruzados", value: total, color: "text-primary" },
            { label: "Acima", value: acima, color: "text-destructive" },
            { label: "Abaixo", value: abaixo, color: "text-green-600" },
            { label: "Igual", value: igual, color: "text-muted-foreground" },
            { label: "Sem referência", value: semRef, color: "text-muted-foreground" },
          ].map((k) => (
            <div key={k.label} className="bg-card border border-border rounded-lg p-3">
              <p className="text-[11px] text-muted-foreground uppercase tracking-wide">{k.label}</p>
              <p className={`text-2xl font-bold ${k.color}`}>{k.value}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">vs. {refNome}</p>
            </div>
          ))}
        </div>

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Buscar por produto ou código de barras..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} className="pl-9" />
          </div>
          <Select value={baseRef} onValueChange={(v) => { setBaseRef(v); setPage(0); }}>
            <SelectTrigger className="w-[290px]"><SelectValue placeholder="Base de comparação" /></SelectTrigger>
            <SelectContent className="bg-popover z-50">
              <SelectItem value="geral">Menor preço (concorrentes + base interna)</SelectItem>
              <SelectItem value="menor">Menor preço entre concorrentes</SelectItem>
              <SelectItem value="maior">Maior preço entre todas as pesquisas</SelectItem>
              <SelectItem value="interna">Menor preço da base interna da rede</SelectItem>
              {concorrentesMeta.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={mercFilter} onValueChange={(v) => { setMercFilter(v); setPage(0); }}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Mercadológico" /></SelectTrigger>
            <SelectContent className="bg-popover z-50">
              <SelectItem value="todos">Todos</SelectItem>
              {mercadologicos.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(0); }}>
            <SelectTrigger className="w-[130px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent className="bg-popover z-50">
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="acima">Acima</SelectItem>
              <SelectItem value="abaixo">Abaixo</SelectItem>
              <SelectItem value="igual">Igual</SelectItem>
              <SelectItem value="sem_ref">Sem referência</SelectItem>

            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="w-4 h-4 mr-1" /> Exportar Excel
          </Button>
          {storeId && (
            <Button size="sm" disabled={sistema == null || itensAplicar.length === 0} onClick={() => setAplicarAberto(true)}>
              Aplicar preços em lote ({itensAplicar.length})
            </Button>
          )}
        </div>
        {storeId && sistema != null && (
          <p className="text-xs text-muted-foreground">
            {aplicaNoSistema
              ? "O lote envia a Sugestão direto para o sistema da loja."
              : "Esta loja não recebe preço direto do Hub: o lote registra a Sugestão e ela passa a valer aqui a partir de amanhã."}{" "}
            {marcados.length ? "Vale para os produtos marcados." : "Sem nenhum produto marcado, vale para todos os filtrados com sugestão diferente do preço atual."}
          </p>
        )}

        {/* Tabela */}
        <div className="border border-border rounded-lg overflow-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead colSpan={storeId ? 7 : 6} className="text-[11px] uppercase tracking-wide">Loja</TableHead>
                <TableHead colSpan={4} className="text-center text-[11px] uppercase tracking-wide border-l border-border">
                  Base interna da rede
                </TableHead>
                {concorrentesMeta.map((c) => (
                  <TableHead key={c.id} colSpan={3} className="text-center text-[11px] uppercase tracking-wide border-l border-border">
                    {c.nome}
                    <span className="block normal-case text-[10px] text-muted-foreground font-normal">
                      coleta {fmtData(c.coletadoEm)}
                    </span>
                  </TableHead>
                ))}
                <TableHead className="border-l border-border" />
              </TableRow>
              <TableRow className="bg-muted/20">
                {storeId && (
                  <TableHead className="w-[36px]">
                    <Checkbox
                      checked={marcados.length > 0 && paged.every((r) => marcados.includes(r.id))}
                      onCheckedChange={(v) => setMarcados(v ? paged.map((r) => r.id) : [])}
                      aria-label="Selecionar página"
                    />
                  </TableHead>
                )}
                <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("descricao")}>Produto <SortIcon col="descricao" /></TableHead>
                <TableHead className="w-[110px]">Código de barras</TableHead>
                <TableHead className="text-right w-[85px]">Custo</TableHead>
                <TableHead className="text-right w-[95px] cursor-pointer select-none" onClick={() => toggleSort("precoAtual")}>Preço <SortIcon col="precoAtual" /></TableHead>
                <TableHead className="text-right w-[110px]">Maior pesquisa</TableHead>
                <TableHead className="text-right w-[120px]">Sugestão</TableHead>
                <TableHead className="text-right w-[85px] border-l border-border">Menor</TableHead>
                <TableHead className="text-right w-[85px]">Maior</TableHead>
                <TableHead className="text-right w-[85px]">Médio</TableHead>
                <TableHead className="text-right w-[60px]">Lojas</TableHead>
                {concorrentesMeta.map((c) => (
                  <Fragment key={c.id}>
                    <TableHead className="text-right w-[85px] border-l border-border">Preço</TableHead>
                    <TableHead className="text-right w-[85px]">Dif R$</TableHead>
                    <TableHead className="text-right w-[75px]">Dif %</TableHead>
                  </Fragment>
                ))}
                <TableHead className="w-[90px] text-center cursor-pointer select-none border-l border-border" onClick={() => toggleSort("status")}>
                  Status <SortIcon col="status" />
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.map((r) => {
                const sc = statusConfig[r.status];
                const Icon = sc.icon;
                return (
                  <TableRow key={r.id}>
                    {storeId && (
                      <TableCell>
                        <Checkbox
                          checked={marcados.includes(r.id)}
                          onCheckedChange={(v) =>
                            setMarcados((p) => (v ? [...new Set([...p, r.id])] : p.filter((x) => x !== r.id)))
                          }
                          aria-label="Selecionar produto"
                        />
                      </TableCell>
                    )}
                    <TableCell className="font-medium text-sm">{r.descricao}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{r.ean}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{fmt(r.custo)}</TableCell>
                    <TableCell className="text-right text-sm font-semibold tabular-nums">{fmt(r.precoAtual)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{r.maiorPesquisa != null ? fmt(r.maiorPesquisa) : ""}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        aria-label={`Sugestão de preço de ${r.descricao}`}
                        inputMode="decimal"
                        className="h-8 w-[100px] ml-auto text-right tabular-nums"
                        placeholder="—"
                        title={r.id in editados ? "Preço digitado por você" : r.sugestao?.motivo}
                        value={r.id in editados ? editados[r.id] : r.sugestao ? r.sugestao.preco.toFixed(2).replace(".", ",") : ""}
                        onChange={(e) => setEditados((p) => ({ ...p, [r.id]: e.target.value.replace(/[^\d.,]/g, "") }))}
                      />
                    </TableCell>

                    {r.interna ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <TableCell className="text-right text-sm tabular-nums border-l border-border cursor-help">{fmt(r.interna.min)}</TableCell>
                        </TooltipTrigger>
                        <TooltipContent className="bg-popover z-50 max-h-72 overflow-auto">
                          <p className="text-xs font-semibold mb-1">Preços nas outras lojas</p>
                          {r.interna.detalhe.map((d) => (
                            <p key={d.loja} className="text-xs tabular-nums">{d.loja} · {fmt(d.preco)}</p>
                          ))}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <TableCell className="border-l border-border" />
                    )}
                    <TableCell className="text-right text-sm tabular-nums">{r.interna ? fmt(r.interna.max) : ""}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{r.interna ? fmt(r.interna.media) : ""}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-muted-foreground">{r.interna ? r.interna.lojas : ""}</TableCell>

                    {concorrentesMeta.map((c) => {
                      const cell = r.concorrentes[c.id];
                      const dif = cell ? r.precoAtual - cell.preco : null;
                      const difPct = cell && r.precoAtual > 0 ? (dif! / r.precoAtual) * 100 : null;
                      const cor = dif == null ? "" : dif > 0 ? "text-destructive" : dif < 0 ? "text-green-600" : "text-muted-foreground";
                      return (
                        <Fragment key={`${r.id}-${c.id}`}>
                          <TableCell className="text-right text-sm tabular-nums border-l border-border">
                            {cell ? fmt(cell.preco) : ""}
                          </TableCell>
                          <TableCell className={`text-right text-sm tabular-nums font-semibold ${cor}`}>
                            {dif == null ? "" : `${dif > 0 ? "+" : ""}${fmt(dif)}`}
                          </TableCell>
                          <TableCell className={`text-right text-sm tabular-nums ${cor}`}>
                            {difPct == null ? "" : `${difPct > 0 ? "+" : ""}${difPct.toFixed(1)}%`}
                          </TableCell>
                        </Fragment>
                      );
                    })}

                    <TableCell className="text-center border-l border-border">
                      {r.status === "sem_ref" ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <Badge variant="outline" className={`text-[10px] gap-1 ${sc.className}`}>
                          <Icon className="w-3 h-3" /> {sc.label}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {paged.length === 0 && (
                <TableRow>
                  <TableCell colSpan={colCount} className="text-center py-8 text-muted-foreground">
                    Nenhum produto encontrado com os filtros aplicados.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {storeId && marcados.length > 0 && (
          <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card shadow-lg p-3">
            <span className="text-sm font-medium">{marcados.length} produto(s) selecionado(s)</span>
            <span className="text-xs text-muted-foreground">{itensAplicar.length} com preço a alterar</span>
            {aplicaNoSistema && (
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={propagar} onCheckedChange={setPropagar} aria-label="Propagar para a família" />
                Propagar para a família
              </label>
            )}
            <Button variant="ghost" size="sm" onClick={() => setMarcados([])}>Limpar seleção</Button>
            <Button className="ml-auto" disabled={sistema == null || itensAplicar.length === 0} onClick={() => setAplicarAberto(true)}>
              Aplicar preços
            </Button>
          </div>
        )}

        <AplicarPrecosDialog
          open={aplicarAberto}
          onOpenChange={setAplicarAberto}
          storeId={storeId}
          codigoLoja={codigoLoja}
          itens={itensAplicar}
          propagarInicial={propagar}
          aplicaNoSistema={aplicaNoSistema}
          onAplicado={() => setMarcados([])}
        />


        {totalPages > 1 && (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{filtered.length} produtos • Página {page + 1} de {totalPages}</span>
            <div className="flex gap-1">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};

export default RepricingResultTable;
