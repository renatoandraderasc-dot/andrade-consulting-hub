import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, Check, Download, Info, RefreshCw, Search, Undo2 } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import InventarioAbas from "@/components/inventario/InventarioAbas";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { supabase } from "@/integrations/supabase/client";
import { carregarLojasPermitidas } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { salvarWorkbook } from "@/lib/exportBranding";
import { NOME_REGIME_HOJE, lerConfig } from "@/lib/pricingTributario";
import { CUSTOS, NOME_SITUACAO, REGIMES_CREDITO, montarInventario, type CustoBase, type ItemInventario, type RegimeCredito, type Situacao } from "@/lib/inventarioAbertura";
import { lerInventarioSalvo } from "@/lib/inventarioFechamentoDados";
import {
  NOME_SITUACAO_NCM, SITUACOES_NCM, TODOS, aplicarDigitado, aprovarSugeridos, filtrarConferencia, indexarReferencias, montarConferencia, ordenarConferencia, planilhaAjustes,
  type AjusteNcm, type ColunaOrdem, type LinhaConferencia, type SituacaoNcm,
} from "@/lib/conferenciaCadastro";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const POR_PAGINA = 100;
const brl = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const fmtNcm = (n: string) => (n.length === 8 ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : n || "—");
// Mesma chave do Inventário de 31/12: as duas telas usam o mesmo regime e o mesmo valor do item.
const chaveLocal = (storeId: string) => `inventario_abertura:${storeId}`;
const chaveAjustes = (storeId: string) => `conferencia_cadastro_ajustes:${storeId}`;
const lerLocal = (storeId: string): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem(chaveLocal(storeId)) ?? "{}") ?? {}; } catch { return {}; } };

const corNcm: Record<SituacaoNcm, string> = {
  CERTO: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  PARTE: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  DIVERGENTE: "border-destructive/40 bg-destructive/10 text-destructive",
  SEM_REFERENCIA: "bg-muted text-muted-foreground border-border",
  INVALIDO: "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
};
const corCredito: Record<Situacao, string> = {
  ELEGIVEL: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  CONFERIR: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  FORA: "bg-muted text-muted-foreground border-border",
};
const COLUNAS: { id: ColunaOrdem; nome: string; direita?: boolean }[] = [
  { id: "codigo", nome: "Código" }, { id: "ean", nome: "Código de barras" }, { id: "descricao", nome: "Descrição" }, { id: "m1", nome: "Departamento" },
  { id: "ncm", nome: "NCM" }, { id: "sugerido", nome: "NCM sugerido" }, { id: "concordam", nome: "Cadastros que concordam" }, { id: "situacao", nome: "Situação" },
  { id: "regime", nome: "PIS/Cofins hoje" }, { id: "quantidade", nome: "Quantidade", direita: true }, { id: "custo", nome: "Valor unitário", direita: true },
  { id: "valor", nome: "Valor total", direita: true }, { id: "credito_situacao", nome: "Crédito" }, { id: "credito", nome: "Valor do crédito", direita: true }, { id: "nota", nome: "Última nota" },
];

interface RespostaReferencia { atualizada_em: string | null; loja_na_referencia: boolean; referencias: unknown[] }

export default function ConferenciaCadastro() {
  const { user, isGlobalAdmin } = useAuth();
  const { permiteDept } = useDepartamentosPermitidos();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();

  const { data: lojas = [] } = useQuery({
    queryKey: ["conferencia-cadastro-lojas", user?.id, !!isGlobalAdmin],
    queryFn: () => carregarLojasPermitidas(user?.id, !!isGlobalAdmin),
    enabled: !!user?.id,
  });
  const [storeId, setStoreId] = useState("");
  useEffect(() => {
    if (storeId || !lojas.length) return;
    const sid = sessionStorage.getItem("selectedStoreId");
    setStoreId(sid && lojas.some((l) => l.id === sid) ? sid : lojas[0].id);
  }, [lojas, storeId]);

  // Regime e valor do item: o que foi escolhido no Inventário de 31/12; sem escolha, o regime do Pricing Tributário.
  const [regimeEscolhido, setRegimeEscolhido] = useState<RegimeCredito | null>(null);
  const [custoBase, setCustoBase] = useState<CustoBase>("SEM_IMPOSTO");
  useEffect(() => {
    const local = storeId ? lerLocal(storeId) : {};
    setRegimeEscolhido(REGIMES_CREDITO.some((r) => r.valor === local.regime) ? (local.regime as RegimeCredito) : null);
    setCustoBase(CUSTOS.some((c) => c.valor === local.custoBase) ? (local.custoBase as CustoBase) : "SEM_IMPOSTO");
    setMarcados(new Set());
    let salvos: AjusteNcm[] = [];
    try { const v = JSON.parse(sessionStorage.getItem(chaveAjustes(storeId)) ?? "[]"); if (Array.isArray(v)) salvos = v; } catch { salvos = []; }
    setAjustes(new Map(salvos.map((a) => [a.uid, a])));
  }, [storeId]);
  const { data: regimeSalvo } = useQuery({
    queryKey: ["conferencia-cadastro-regime", storeId],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any).from("pricing_tributario_config").select("config").eq("store_id", storeId).maybeSingle();
      return lerConfig(data?.config ?? null).regime as RegimeCredito;
    },
    enabled: !!storeId,
  });
  const regime: RegimeCredito = regimeEscolhido ?? regimeSalvo ?? "PRESUMIDO";
  const trocarRegime = (v: RegimeCredito) => {
    setRegimeEscolhido(v);
    try { localStorage.setItem(chaveLocal(storeId), JSON.stringify({ ...lerLocal(storeId), regime: v })); } catch { /* navegador sem armazenamento */ }
  };

  // Leitura mais recente do inventário salva no Hub (a mesma que alimenta a referência). Nunca consulta a loja.
  const leitura = useQuery({
    queryKey: ["conferencia-cadastro-leitura", storeId],
    queryFn: async () => {
      const { data, error } = await supabase.from("relatorio_cache").select("params, atualizado_em")
        .eq("store_id", storeId).eq("relatorio", "inventario_abertura").gt("linhas", 0)
        .order("atualizado_em", { ascending: false }).limit(1);
      if (error) throw new Error(error.message);
      const dia = String((data?.[0]?.params as { data?: unknown } | null)?.data ?? "");
      if (!dia) return null;
      const l = await lerInventarioSalvo(storeId, dia);
      return l ? { ...l, dia } : null;
    },
    enabled: !!storeId,
    staleTime: 5 * 60_000,
  });
  const referencia = useQuery({
    queryKey: ["conferencia-cadastro-referencia", storeId],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("ncm_referencia_consultar", { p_store_id: storeId });
      if (error) throw new Error(error.message);
      return data as RespostaReferencia;
    },
    enabled: !!storeId,
    staleTime: 5 * 60_000,
  });
  const [atualizando, setAtualizando] = useState(false);
  const atualizarReferencia = async () => {
    setAtualizando(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("ncm_referencia_atualizar");
    setAtualizando(false);
    if (error) { toast.error(`Não foi possível atualizar a referência: ${error.message}`); return; }
    toast.success(`Referência atualizada: ${Number(data?.cadastros ?? 0)} cadastros e ${Number(data?.codigos_de_barras ?? 0).toLocaleString("pt-BR")} códigos de barras.`);
    qc.invalidateQueries({ queryKey: ["conferencia-cadastro-referencia"] });
  };

  const refs = useMemo(() => indexarReferencias(referencia.data?.referencias), [referencia.data]);
  const itens = useMemo(
    () => (leitura.data ? montarInventario(leitura.data.bruto, regime, custoBase, leitura.data.apoio, undefined, leitura.data.notas ?? undefined).filter((i) => permiteDept(i.m1)) : []),
    [leitura.data, regime, custoBase, permiteDept],
  );
  const linhas = useMemo(() => montarConferencia(itens, refs), [itens, refs]);
  const totais = useMemo(() => {
    const t = Object.fromEntries(SITUACOES_NCM.map((s) => [s, 0])) as Record<SituacaoNcm, number>;
    for (const l of linhas) t[l.situacao] += 1;
    return t;
  }, [linhas]);
  const departamentos = useMemo(() => [...new Set(itens.map((i) => i.m1))].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);

  // Filtros, ordenação e página ficam no endereço da tela.
  const busca = sp.get("busca") ?? "";
  const m1 = sp.get("dep") ?? TODOS;
  const situacao = SITUACOES_NCM.includes(sp.get("sit") as SituacaoNcm) ? (sp.get("sit") as string) : TODOS;
  const coluna = (COLUNAS.some((c) => c.id === sp.get("ord")) ? sp.get("ord") : "situacao") as ColunaOrdem;
  const crescente = sp.get("dir") ? sp.get("dir") === "asc" : coluna === "situacao";
  const pagina = Math.max(1, Number(sp.get("pag")) || 1);
  const mudar = (parte: Record<string, string | null>, manterPagina = false) => setSp((ant) => {
    const n = new URLSearchParams(ant);
    if (!manterPagina) n.delete("pag");
    for (const [k, v] of Object.entries(parte)) { if (v === null || v === "" || v === TODOS) n.delete(k); else n.set(k, v); }
    return n;
  }, { replace: true });
  const ordenarPor = (c: ColunaOrdem) => mudar({ ord: c, dir: coluna === c ? (crescente ? "desc" : "asc") : "asc" });

  const filtradas = useMemo(
    () => ordenarConferencia(filtrarConferencia(linhas, { busca, m1, situacao }), coluna, crescente),
    [linhas, busca, m1, situacao, coluna, crescente],
  );
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  // Ajuste em massa: nada vem marcado. Os aprovados ficam na lista de revisão desta sessão.
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ajustes, setAjustes] = useState<Map<string, AjusteNcm>>(new Map());
  const [outroNcm, setOutroNcm] = useState("");
  const guardarAjustes = (m: Map<string, AjusteNcm>) => {
    setAjustes(m);
    try { sessionStorage.setItem(chaveAjustes(storeId), JSON.stringify([...m.values()])); } catch { /* navegador sem armazenamento */ }
  };
  const marcar = (uid: string, v: boolean) => setMarcados((ant) => { const n = new Set(ant); if (v) n.add(uid); else n.delete(uid); return n; });
  const paginaMarcada = visiveis.length > 0 && visiveis.every((l) => marcados.has(l.item.uid));
  const marcarPagina = (v: boolean) => setMarcados((ant) => { const n = new Set(ant); for (const l of visiveis) { if (v) n.add(l.item.uid); else n.delete(l.item.uid); } return n; });
  const linhasMarcadas = useMemo(() => linhas.filter((l) => marcados.has(l.item.uid)), [linhas, marcados]);
  const somar = (novos: AjusteNcm[]) => { const n = new Map(ajustes); for (const a of novos) n.set(a.uid, a); guardarAjustes(n); setMarcados(new Set()); };
  const aprovar = () => {
    const r = aprovarSugeridos(linhasMarcadas, refs);
    if (r.ajustes.length) somar(r.ajustes);
    const fora = [r.semSugestao ? `${r.semSugestao} sem sugestão (sem referência ou empate)` : "", r.jaIguais ? `${r.jaIguais} já com o NCM sugerido` : ""].filter(Boolean).join("; ");
    if (r.ajustes.length) toast.success(`${r.ajustes.length} ${r.ajustes.length === 1 ? "item foi" : "itens foram"} para a lista de revisão.${fora ? ` Ficaram de fora: ${fora}.` : ""}`);
    else toast.info(`Nenhum item aprovado: ${fora || "nenhum item marcado"}.`);
  };
  const aplicarOutro = () => {
    const r = aplicarDigitado(linhasMarcadas, outroNcm, refs);
    if (!r) { toast.error("Informe um NCM com 8 dígitos."); return; }
    if (r.ajustes.length) { somar(r.ajustes); setOutroNcm(""); }
    toast[r.ajustes.length ? "success" : "info"](`${r.ajustes.length} ${r.ajustes.length === 1 ? "item foi" : "itens foram"} para a lista de revisão${r.jaIguais ? `; ${r.jaIguais} já estavam com esse NCM` : ""}.`);
  };
  const desfazer = (uid: string) => { const n = new Map(ajustes); n.delete(uid); guardarAjustes(n); };
  const listaAjustes = useMemo(() => [...ajustes.values()], [ajustes]);

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const exportarAjustes = () => {
    if (!listaAjustes.length) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, planilhaAjustes(listaAjustes), "Ajustes de NCM");
    salvarWorkbook(wb, `Ajustes de NCM ${nomeLoja}`, [
      ["Loja", nomeLoja],
      ["Leitura do inventário", leitura.data ? `Posição de ${dataBr(leitura.data.dia)}${leitura.data.lidoEm ? `, lida em ${dataHoraBr(leitura.data.lidoEm)}` : ""}` : ""],
      ["Referência de NCM", referencia.data?.atualizada_em ? `Atualizada em ${dataHoraBr(referencia.data.atualizada_em)}` : ""],
      ["Itens ajustados", String(listaAjustes.length)],
      ["Aviso", "O NCM sugerido vem da comparação entre cadastros e pode estar errado. Confirme com a contabilidade antes de alterar. Esta tela não altera o sistema da loja."],
    ]);
  };

  const carregando = leitura.isLoading || referencia.isLoading;
  const erro = (leitura.error as Error | null)?.message ?? (referencia.error as Error | null)?.message ?? null;

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Conferência de cadastro</h1>
          <p className="text-sm text-muted-foreground">Compara o NCM de cada produto com o NCM que outros cadastros do Hub usam para o mesmo código de barras.</p>
        </div>
        <InventarioAbas />

        <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="note">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>O NCM sugerido vem da comparação entre cadastros e pode estar errado. Confirme com a contabilidade antes de alterar. Esta tela não altera o sistema da loja.</span>
        </Card>

        <Card className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Loja</Label>
              <Select value={storeId} onValueChange={(v) => { setStoreId(v); saveSelectedStore(v); mudar({}); }}>
                <SelectTrigger className="h-9 w-[230px]" aria-label="Loja"><SelectValue placeholder="Selecione a loja" /></SelectTrigger>
                <SelectContent className="max-h-72">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Regime em 2027</Label>
              <Select value={regime} onValueChange={(v) => trocarRegime(v as RegimeCredito)}>
                <SelectTrigger className="h-9 w-[290px]" aria-label="Regime em 2027"><SelectValue /></SelectTrigger>
                <SelectContent>{REGIMES_CREDITO.map((r) => <SelectItem key={r.valor} value={r.valor}>{r.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {isGlobalAdmin && (
              <Button variant="outline" onClick={atualizarReferencia} disabled={atualizando}>
                <RefreshCw className={`mr-2 h-4 w-4 ${atualizando ? "animate-spin" : ""}`} />
                {atualizando ? "Atualizando…" : "Atualizar referência"}
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {leitura.data
              ? <>Leitura usada: inventário com posição de <strong className="text-foreground">{dataBr(leitura.data.dia)}</strong>{leitura.data.lidoEm ? <>, lida em <strong className="text-foreground">{dataHoraBr(leitura.data.lidoEm)}</strong></> : null}.</>
              : "Leitura usada: nenhuma."}
            {referencia.data?.atualizada_em ? ` Referência de NCM montada em ${dataHoraBr(referencia.data.atualizada_em)}.` : ""}
            {` Valor do item: ${CUSTOS.find((c) => c.valor === custoBase)?.nome ?? ""} (o escolhido no Inventário de 31/12).`}
          </p>
        </Card>

        {erro && (
          <Card className="flex items-start gap-2 border-destructive/40 bg-destructive/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><span>Não foi possível carregar: {erro}</span>
          </Card>
        )}
        {carregando && <Skeleton className="h-64 w-full" />}
        {!carregando && !erro && storeId && !leitura.data && (
          <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Info className="h-4 w-4 shrink-0" /> Esta loja ainda não tem inventário salvo no Hub. Abra a aba Inventário e clique em Atualizar.
          </Card>
        )}
        {!carregando && leitura.data && referencia.data && !referencia.data.loja_na_referencia && (
          <Card className="flex items-start gap-2 border-sky-500/40 bg-sky-500/10 p-3 text-sm">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
            <span>Esta loja ainda não entrou na referência de NCM, por isso os itens aparecem sem referência. {isGlobalAdmin ? "Clique em Atualizar referência." : "Peça ao administrador para atualizar a referência."}</span>
          </Card>
        )}

        {!carregando && leitura.data && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {SITUACOES_NCM.map((s) => (
                <button key={s} type="button" aria-pressed={situacao === s} onClick={() => mudar({ sit: situacao === s ? null : s })}
                  className={`rounded-lg border p-3 text-left transition-colors hover:bg-muted/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${situacao === s ? "border-primary ring-1 ring-primary" : "border-border bg-card"}`}>
                  <span className="block text-xs text-muted-foreground">{NOME_SITUACAO_NCM[s]}</span>
                  <span className="block text-2xl font-bold tabular-nums text-foreground">{totais[s].toLocaleString("pt-BR")}</span>
                </button>
              ))}
            </div>

            <Card className="p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="cc-busca" className="text-xs text-muted-foreground">Buscar</Label>
                  <div className="relative">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input id="cc-busca" className="h-9 w-[280px] pl-8" placeholder="Código, código de barras, descrição ou NCM" value={busca} onChange={(e) => mudar({ busca: e.target.value })} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Departamento</Label>
                  <Select value={m1} onValueChange={(v) => mudar({ dep: v })}>
                    <SelectTrigger className="h-9 w-[220px]" aria-label="Departamento"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-72"><SelectItem value={TODOS}>Todos</SelectItem>{departamentos.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Situação</Label>
                  <Select value={situacao} onValueChange={(v) => mudar({ sit: v })}>
                    <SelectTrigger className="h-9 w-[190px]" aria-label="Situação"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={TODOS}>Todas</SelectItem>{SITUACOES_NCM.map((s) => <SelectItem key={s} value={s}>{NOME_SITUACAO_NCM[s]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <p className="mr-auto self-center text-sm" aria-live="polite">
                  <strong>{marcados.size.toLocaleString("pt-BR")}</strong> {marcados.size === 1 ? "item marcado" : "itens marcados"}
                </p>
                <Button variant="outline" size="sm" className="h-9" disabled={!filtradas.length} onClick={() => setMarcados(new Set(filtradas.map((l) => l.item.uid)))}>
                  Selecionar todos os filtrados ({filtradas.length.toLocaleString("pt-BR")})
                </Button>
                <Button variant="ghost" size="sm" className="h-9" disabled={!marcados.size} onClick={() => setMarcados(new Set())}>Limpar seleção</Button>
                <Button size="sm" className="h-9" disabled={!marcados.size} onClick={aprovar}><Check className="mr-2 h-4 w-4" /> Aprovar NCM sugerido</Button>
                <div className="flex items-end gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="cc-outro" className="text-xs text-muted-foreground">Outro NCM (8 dígitos)</Label>
                    <Input id="cc-outro" inputMode="numeric" maxLength={8} className="h-9 w-[150px] tabular-nums" placeholder="00000000" value={outroNcm} onChange={(e) => setOutroNcm(e.target.value.replace(/\D/g, "").slice(0, 8))} />
                  </div>
                  <Button variant="outline" size="sm" className="h-9" disabled={!marcados.size || outroNcm.length !== 8} onClick={aplicarOutro}>Aplicar aos marcados</Button>
                </div>
              </div>
            </Card>

            <Card className="p-0">
              <p className="border-b border-border p-3 text-sm text-muted-foreground">{filtradas.length.toLocaleString("pt-BR")} de {linhas.length.toLocaleString("pt-BR")} itens</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-left">
                      <th className="px-2 py-2"><Checkbox aria-label="Marcar os itens desta página" checked={paginaMarcada} onCheckedChange={(v) => marcarPagina(v === true)} /></th>
                      {COLUNAS.map((c) => (
                        <th key={c.id} className={`px-2 py-2 font-semibold whitespace-nowrap ${c.direita ? "text-right" : ""}`} aria-sort={coluna === c.id ? (crescente ? "ascending" : "descending") : "none"}>
                          <button type="button" className="inline-flex items-center gap-1 hover:text-primary" onClick={() => ordenarPor(c.id)}>
                            {c.nome}{coluna === c.id && (crescente ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.length === 0 && (
                      <tr><td colSpan={COLUNAS.length + 1} className="p-6 text-center text-sm text-muted-foreground">{linhas.length === 0 ? "A leitura salva não tem produtos." : "Nenhum item nos filtros escolhidos."}</td></tr>
                    )}
                    {visiveis.map((l) => <Linha key={l.item.uid} l={l} marcado={marcados.has(l.item.uid)} aoMarcar={marcar} ajuste={ajustes.get(l.item.uid)} />)}
                  </tbody>
                </table>
              </div>
              {totalPaginas > 1 && (
                <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-sm">
                  <Button variant="outline" size="sm" disabled={paginaAtual <= 1} onClick={() => mudar({ pag: String(paginaAtual - 1) }, true)}>Anterior</Button>
                  <span className="text-muted-foreground">Página {paginaAtual} de {totalPaginas}</span>
                  <Button variant="outline" size="sm" disabled={paginaAtual >= totalPaginas} onClick={() => mudar({ pag: String(paginaAtual + 1) }, true)}>Próxima</Button>
                </div>
              )}
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="mr-auto">
                  <h2 className="text-base font-semibold text-foreground">Lista de revisão ({listaAjustes.length.toLocaleString("pt-BR")})</h2>
                  <p className="text-xs text-muted-foreground">Ajustes aprovados nesta sessão. Nada é enviado à loja: exporte a planilha e confirme com a contabilidade.</p>
                </div>
                <Button variant="ghost" size="sm" disabled={!listaAjustes.length} onClick={() => guardarAjustes(new Map())}><Undo2 className="mr-2 h-4 w-4" /> Desfazer todos</Button>
                <Button variant="outline" size="sm" disabled={!listaAjustes.length} onClick={exportarAjustes}><Download className="mr-2 h-4 w-4" /> Exportar ajustes (.xlsx)</Button>
              </div>
              {listaAjustes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum ajuste aprovado. Marque os itens na tabela e use Aprovar NCM sugerido ou informe outro NCM.</p>
              ) : (
                <div className="max-h-80 overflow-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="text-left">
                        {["Código", "Código de barras", "Descrição", "NCM antigo", "NCM novo", "Cadastros que concordam", "Origem", ""].map((c) => <th key={c} className="px-2 py-2 font-semibold whitespace-nowrap">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {listaAjustes.slice(0, 300).map((a) => (
                        <tr key={a.uid} className="border-t border-border/60">
                          <td className="px-2 py-1.5 tabular-nums">{a.codigo}</td>
                          <td className="px-2 py-1.5 tabular-nums">{a.ean || "—"}</td>
                          <td className="px-2 py-1.5 min-w-[220px]">{a.descricao}</td>
                          <td className="px-2 py-1.5 tabular-nums whitespace-nowrap">{fmtNcm(a.ncmAntigo)}</td>
                          <td className="px-2 py-1.5 tabular-nums whitespace-nowrap font-semibold">{fmtNcm(a.ncmNovo)}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{a.outros > 0 ? `${a.concordam} de ${a.outros}` : "Sem referência"}</td>
                          <td className="px-2 py-1.5">{a.origem === "sugerido" ? "Sugerido" : "Digitado"}</td>
                          <td className="px-2 py-1.5 text-right"><Button variant="ghost" size="sm" className="h-7" onClick={() => desfazer(a.uid)} aria-label={`Desfazer ajuste do código ${a.codigo}`}>Desfazer</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {listaAjustes.length > 300 && <p className="border-t border-border p-2 text-xs text-muted-foreground">Mostrando os 300 primeiros de {listaAjustes.length.toLocaleString("pt-BR")}. A planilha leva todos.</p>}
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </ClientLayout>
  );
}

function Linha({ l, marcado, aoMarcar, ajuste }: { l: LinhaConferencia; marcado: boolean; aoMarcar: (uid: string, v: boolean) => void; ajuste?: AjusteNcm }) {
  const i: ItemInventario = l.item;
  return (
    <tr className={`border-b border-border/60 hover:bg-muted/40 ${marcado ? "bg-primary/5" : ""}`}>
      <td className="px-2 py-1.5"><Checkbox aria-label={`Marcar o código ${i.codigo}`} checked={marcado} onCheckedChange={(v) => aoMarcar(i.uid, v === true)} /></td>
      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{i.codigo}</td>
      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
        {i.ean || "—"}{i.ean && !l.eanValido && <span className="ml-1 text-[10px] text-muted-foreground">não comparável</span>}
      </td>
      <td className="px-2 py-1.5 min-w-[240px] font-medium">{i.descricao}</td>
      <td className="px-2 py-1.5 whitespace-nowrap">{i.m1}</td>
      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
        {fmtNcm(l.ncm || i.ncm)}
        {ajuste && <span className="mt-0.5 block text-[11px] font-semibold text-primary">novo: {fmtNcm(ajuste.ncmNovo)}</span>}
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
        {l.sugerido ? (
          <>{fmtNcm(l.sugerido)} <Badge variant="outline" className={l.selo === "Forte" ? corNcm.CERTO : corNcm.SEM_REFERENCIA}>{l.selo}</Badge></>
        ) : l.empate.length ? (
          <><Badge variant="outline" className={corNcm.PARTE}>Empate</Badge><span className="mt-0.5 block text-[11px] text-muted-foreground">{l.empate.map(fmtNcm).join(" ou ")}</span></>
        ) : "—"}
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{l.outros > 0 ? `${l.concordam} de ${l.outros}` : "—"}</td>
      <td className="px-2 py-1.5 whitespace-nowrap"><Badge variant="outline" className={corNcm[l.situacao]}>{NOME_SITUACAO_NCM[l.situacao]}</Badge></td>
      <td className="px-2 py-1.5 whitespace-nowrap">
        {NOME_REGIME_HOJE[i.regimeHoje]}
        {i.origemHoje !== "erp" && <span className="ml-1 text-[10px] text-muted-foreground">{i.origemHoje === "ncm" ? "pelo NCM" : "sem cadastro"}</span>}
      </td>
      <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${i.quantidade < 0 ? "text-destructive font-semibold" : ""}`}>{qtd(i.quantidade)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.custo)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.valor)}</td>
      <td className="px-2 py-1.5 min-w-[200px]">
        <Badge variant="outline" className={corCredito[i.situacao]}>{NOME_SITUACAO[i.situacao]}</Badge>
        <span className="mt-0.5 block text-[11px] text-muted-foreground">{i.motivo}</span>
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold">{i.credito > 0 ? brl(i.credito) : "—"}</td>
      <td className="px-2 py-1.5 whitespace-nowrap">
        {i.ultimaNota ? <>{i.ultimaNota}<span className="ml-1 text-muted-foreground">{dataBr(i.ultimaEntrada)}</span></> : "—"}
      </td>
    </tr>
  );
}
