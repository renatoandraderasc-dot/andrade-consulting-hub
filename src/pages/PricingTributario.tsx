import { fmtMargem } from "@/lib/formatoMargem";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Download, Info, RefreshCw, Search, Send, Settings } from "lucide-react";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import ClientLayout from "@/components/ClientLayout";
import { ConfiguracaoTela, useAbrirConfiguracao } from "@/components/ConfiguracaoTela";
import AplicarPrecosDialog, { type ItemAplicar } from "@/components/pricing/AplicarPrecosDialog";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { supabase } from "@/integrations/supabase/client";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { salvarWorkbook } from "@/lib/exportBranding";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import {
  CONFIG_PADRAO, CURVAS, NOME_REGIME_HOJE, NOME_TRATAMENTO, PIS_COFINS_PADRAO, REGIMES, TODOS,
  alternarSelecao, calcularTodos, camposFiscais, ehMonofasico, filtrar, filtrosIniciais, impactoPorDepartamento, lerApoio, lerConfig,
  linhasExportacao, mudaPreco, normalizarItens, ordenarPor, periodoPadrao, resumir,
  type ApoioFiscal, type ColunaOrdem, type ConfigTributaria, type Filtros, type ItemTributario, type LinhaTributaria, type Regime,
} from "@/lib/pricingTributario";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

const RELATORIO = "pricing_tributario";
const brl = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null | undefined, casas = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`);
const sinal = (v: number | null | undefined, f: (n: number) => string) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : ""}${f(v)}`);
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const hojeBrasilia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const diasEntre = (inicio: string, fim: string) => Math.max(1, Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000) + 1);
const fmtNcm = (n: string) => (n.length === 8 ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : n || "—");
// A tabela é nova e ainda não está nos tipos gerados do banco.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabelaConfig = () => (supabase as any).from("pricing_tributario_config");
const chaveLocal = (storeId: string) => `pricing_tributario_config:${storeId}`;

const corHoje = (l: ItemTributario) =>
  ehMonofasico(l) ? "border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400"
    : l.regimeHoje === "TRIBUTADO" ? "bg-muted text-muted-foreground border-border"
      : "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400";
const cor2027 = (t: string) =>
  t === "ZERO" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
    : t === "RED60" ? "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400"
      : "bg-muted text-muted-foreground border-border";

const COLUNAS: { key: ColunaOrdem; label: string; num?: boolean }[] = [
  { key: "codigo", label: "Código" }, { key: "descricao", label: "Descrição" }, { key: "m1", label: "Departamento" },
  { key: "curva", label: "Curva" }, { key: "ncm", label: "NCM" }, { key: "regimeHoje", label: "PIS/Cofins hoje" }, { key: "tratamento", label: "2027" },
  { key: "custo", label: "Custo", num: true }, { key: "preco", label: "Preço atual", num: true },
  { key: "margemHojePct", label: "Margem hoje", num: true }, { key: "margem2027Pct", label: "Margem 2027", num: true },
  { key: "diferenca", label: "Dif. R$/un", num: true }, { key: "impactoMes", label: "Impacto no mês", num: true },
  { key: "precoSugerido", label: "Preço sugerido", num: true }, { key: "variacaoPct", label: "Variação", num: true },
  { key: "margemSugeridoPct", label: "Margem c/ sugerido", num: true }, { key: "qtdPeriodo", label: "Qtd período", num: true },
];
const POR_PAGINA = 100;

export default function PricingTributario() {
  const { user, isGlobalAdmin } = useAuth();
  const { permiteDept } = useDepartamentosPermitidos();
  const abrirConfig = useAbrirConfiguracao();
  const padrao = useMemo(() => periodoPadrao(hojeBrasilia()), []);

  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [conexao, setConexao] = useState<{ codigoLoja: string | null; sistema: string }>({ codigoLoja: null, sistema: "VR" });
  const [periodo, setPeriodo] = useState({ inicio: padrao.inicio, fim: padrao.fim });
  const [cfg, setCfg] = useState<ConfigTributaria>(CONFIG_PADRAO);
  const [cfgSalvaNoHub, setCfgSalvaNoHub] = useState(true);

  const [bruto, setBruto] = useState<unknown[] | null>(null);
  const [apoio, setApoio] = useState<Partial<ApoioFiscal>>({});
  const [consultado, setConsultado] = useState<{ inicio: string; fim: string; em: string | null; salvo: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const carga = useRef(0);

  const [filtros, setFiltros] = useState<Filtros>(filtrosIniciais);
  const [ordem, setOrdem] = useState<{ col: ColunaOrdem; dir: "asc" | "desc" }>({ col: "impactoMes", dir: "asc" });
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [pagina, setPagina] = useState(1);
  const [enviar, setEnviar] = useState(false);

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  const periodoValido = !!periodo.inicio && !!periodo.fim && periodo.inicio <= periodo.fim;

  // A loja só é consultada pelo botão Atualizar. Ao abrir, mostra apenas o que já estiver salvo.
  const carregar = async (sid: string, p: { inicio: string; fim: string }, naLoja: boolean) => {
    if (!sid) return;
    const id = ++carga.current;
    setLoading(true); setAviso(null);
    try {
      const { data: c } = await supabase.from("store_vr_config").select("codigo_loja, sistema").eq("store_id", sid).maybeSingle();
      const con = c as { codigo_loja?: string | null; sistema?: string | null } | null;
      if (id !== carga.current) return;
      setConexao({ codigoLoja: con?.codigo_loja ?? null, sistema: String(con?.sistema ?? "VR").toUpperCase() });
      const modo = naLoja ? { forcar: true } : { apenasSalvos: true };
      const r = await chamarRelatorio(sid, RELATORIO, { inicio: p.inicio, fim: p.fim, loja: con?.codigo_loja || 0 }, modo);
      if (id !== carga.current) return;
      const msg = avisoRelatorio(r);
      if (msg) {
        // Sem leitura salva não é erro: a tela apenas espera o Atualizar.
        if (naLoja) setAviso(r.indisponivel ? "A consulta pricing_tributario ainda não foi instalada na ponte desta loja." : msg);
        return;
      }
      // Tabelas de apoio do cadastro fiscal: opcionais. Sem elas, a tela usa o NCM.
      const novoApoio: Partial<ApoioFiscal> = {};
      const pc = await chamarRelatorio(sid, "pricing_tributario_piscofins", {}, modo);
      if (!avisoRelatorio(pc) && pc.dados.length) novoApoio.pisCofins = lerApoio(pc.dados);
      const usaIdNcm = r.dados.slice(0, 200).some((l) => {
        const f = (l as { fiscal?: Record<string, unknown> })?.fiscal;
        return f && typeof f === "object" && f.id_ncm != null && f.ncm1 == null && f.ncm == null;
      });
      if (usaIdNcm) {
        const n = await chamarRelatorio(sid, "pricing_tributario_ncm", {}, modo);
        if (!avisoRelatorio(n) && n.dados.length) novoApoio.ncm = lerApoio(n.dados);
      }
      if (id !== carga.current) return;
      setApoio(novoApoio);
      setBruto(r.dados);
      setConsultado({ ...p, em: r.atualizadoEm ?? null, salvo: !!r.doCache });
      setSelecionados(new Set());
      setPagina(1);
    } finally {
      if (id === carga.current) setLoading(false);
    }
  };

  // Regime e alíquotas: salvos por loja no Hub; sem a tabela, ficam neste navegador.
  const carregarConfig = async (sid: string) => {
    let lido: unknown = null;
    let noHub = true;
    const { data, error } = await tabelaConfig().select("config").eq("store_id", sid).maybeSingle();
    if (error) noHub = false; else lido = data?.config ?? null;
    if (!lido) { try { lido = JSON.parse(localStorage.getItem(chaveLocal(sid)) ?? "null"); } catch { lido = null; } }
    setCfgSalvaNoHub(noHub);
    setCfg(lerConfig(lido));
  };

  const salvarConfig = async (nova: ConfigTributaria) => {
    setCfg(nova);
    if (!storeId) return;
    try { localStorage.setItem(chaveLocal(storeId), JSON.stringify(nova)); } catch { /* navegador sem armazenamento */ }
    const { error } = await tabelaConfig()
      .upsert({ store_id: storeId, config: nova, updated_at: new Date().toISOString(), updated_by: user?.id ?? null }, { onConflict: "store_id" });
    setCfgSalvaNoHub(!error);
  };
  const mudar = (parte: Partial<ConfigTributaria>) => salvarConfig(lerConfig({ ...cfg, ...parte }));

  useEffect(() => {
    setBruto(null); setConsultado(null); setAviso(null); setSelecionados(new Set()); setFiltros(filtrosIniciais); setApoio({});
    if (storeId) { carregarConfig(storeId); carregar(storeId, periodo, false); }
    return () => { carga.current += 1; };
    // Só a troca de loja relê o que está salvo; mudar datas espera o Atualizar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const dias = consultado ? diasEntre(consultado.inicio, consultado.fim) : padrao.dias;
  const itens = useMemo(() => normalizarItens(bruto ?? [], apoio).filter((i) => permiteDept(i.m1)), [bruto, apoio, permiteDept]);
  const linhas = useMemo(() => calcularTodos(itens, cfg, dias), [itens, cfg, dias]);
  const filtrados = useMemo(() => ordenarPor(filtrar(linhas, filtros), ordem.col, ordem.dir), [linhas, filtros, ordem]);
  const resumo = useMemo(() => resumir(filtrados, dias), [filtrados, dias]);
  const grafico = useMemo(() => impactoPorDepartamento(filtrados).slice(0, 25), [filtrados]);
  const campos = useMemo(() => camposFiscais(bruto ?? []), [bruto]);
  const semErp = itens.length > 0 && !itens.some((i) => i.origemHoje === "erp");

  const opcoes = useMemo(() => {
    const unicos = (lista: string[]) => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const emM1 = filtros.m1 === TODOS ? linhas : linhas.filter((l) => l.m1 === filtros.m1);
    return { m1: unicos(linhas.map((l) => l.m1)), m2: unicos(emM1.map((l) => l.m2)) };
  }, [linhas, filtros.m1]);

  const setF = (parte: Partial<Filtros>) => { setFiltros((f) => ({ ...f, ...parte })); setPagina(1); };
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  const marcaveis = useMemo(() => filtrados.filter(mudaPreco), [filtrados]);
  const paraEnvio = useMemo(() => linhas.filter((l) => selecionados.has(l.uid) && mudaPreco(l)), [linhas, selecionados]);
  const todosMarcados = marcaveis.length > 0 && marcaveis.every((l) => selecionados.has(l.uid));
  const marcarItem = (l: LinhaTributaria, marcar: boolean) => setSelecionados((s) => alternarSelecao(s, l, linhas.filter(mudaPreco), marcar));
  const marcarTodos = (marcar: boolean) => setSelecionados(() => {
    if (!marcar) return new Set();
    let s = new Set<string>();
    const base = linhas.filter(mudaPreco);
    for (const l of marcaveis) s = alternarSelecao(s, l, base, true);
    return s;
  });
  const alternarOrdem = (col: ColunaOrdem, num?: boolean) =>
    setOrdem((o) => (o.col === col ? { col, dir: o.dir === "asc" ? "desc" : "asc" } : { col, dir: num ? "desc" : "asc" }));

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const nomeRegime = REGIMES.find((r) => r.valor === cfg.regime)?.nome ?? "";
  const periodoMudou = !!consultado && (consultado.inicio !== periodo.inicio || consultado.fim !== periodo.fim);
  const enviaAoSistema = conexao.sistema === "VR";

  const exportar = () => {
    const base = paraEnvio.length ? paraEnvio : filtrados;
    if (!base.length) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhasExportacao(base));
    ws["!cols"] = [{ wch: 10 }, { wch: 15 }, { wch: 44 }, { wch: 20 }, { wch: 7 }, { wch: 11 }, { wch: 16 }, { wch: 16 }, { wch: 22 }, { wch: 34 }];
    XLSX.utils.book_append_sheet(wb, ws, "Pricing tributário");
    salvarWorkbook(wb, `Pricing Tributário ${nomeLoja}`, [
      ["Regime", nomeRegime],
      ["CBS + IBS em 2027", pct(cfg.aliquota2027, 2)],
      ["Vendas de", `${dataBr(consultado?.inicio ?? "")} a ${dataBr(consultado?.fim ?? "")}`],
    ]);
  };

  const itensAplicar: ItemAplicar[] = paraEnvio.map((l) => ({
    idProduto: Number(l.codigo), descricao: l.descricao, ean: l.ean,
    precoAtual: l.preco ?? 0, precoMeta: l.calc!.precoSugerido, margemMeta: l.calc!.margemSugeridoPct, custo: l.calc!.custo2027,
    precoSugerido: l.calc!.precoEquilibrio,
  })).filter((i) => Number.isFinite(i.idProduto) && i.idProduto > 0);

  const numero = (rotulo: string, valor: number, aoMudar: (n: number) => void, ajuda?: string, passo = 0.01) => (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{rotulo}</Label>
      <Input type="number" step={passo} className="h-9" value={Number.isFinite(valor) ? valor : 0} onChange={(e) => aoMudar(parseFloat(e.target.value))} aria-label={rotulo} />
      {ajuda && <p className="text-[11px] leading-snug text-muted-foreground">{ajuda}</p>}
    </div>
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
  const trocarRegime = (v: string) => mudar({ regime: v as Regime, pisCofinsHoje: PIS_COFINS_PADRAO[v as Regime] });

  return (
    <ClientLayout storeName={nomeLoja}>
      <ConfiguracaoTela titulo="Regime e premissas da simulação">
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label className="text-xs text-muted-foreground">Regime tributário da loja</Label>
            <Select value={cfg.regime} onValueChange={trocarRegime}>
              <SelectTrigger className="h-9" aria-label="Regime tributário da loja"><SelectValue /></SelectTrigger>
              <SelectContent>{REGIMES.map((r) => <SelectItem key={r.valor} value={r.valor}>{r.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {cfg.regime === "SIMPLES" ? (
            <>
              {numero("Alíquota efetiva do DAS (%)", cfg.simplesAliquota, (n) => mudar({ simplesAliquota: n }), "O percentual que a loja paga de Simples sobre a venda.")}
              {numero("Fatia de PIS + Cofins no DAS (%)", cfg.simplesFatiaPisCofins, (n) => mudar({ simplesFatiaPisCofins: n }), "Anexo I, faixas 1 a 5: 15,5. É o que o monofásico deixa de pagar hoje.")}
            </>
          ) : (
            <>
              {numero("PIS + Cofins hoje (%)", cfg.pisCofinsHoje, (n) => mudar({ pisCofinsHoje: n }), cfg.regime === "REAL" ? "9,25 no Lucro Real, com crédito na compra." : "3,65 no Lucro Presumido, sem crédito.")}
              {numero("CBS + IBS em 2027 (%)", cfg.aliquota2027, (n) => mudar({ aliquota2027: n }), "Alíquota cheia. Referência do Senado para 2027: 10,5.")}
              {numero("ICMS fora da base da CBS (%)", cfg.icmsForaDaBase, (n) => mudar({ icmsForaDaBase: n }), "Parte do preço que é ICMS destacado. Deixe 0 para o cálculo mais conservador.")}
            </>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {numero("Custo: monofásicos (%)", cfg.varCusto.monofasico, (n) => mudar({ varCusto: { ...cfg.varCusto, monofasico: n } }), undefined, 0.1)}
          {numero("Custo: Seletivo (%)", cfg.varCusto.seletivo, (n) => mudar({ varCusto: { ...cfg.varCusto, seletivo: n } }), undefined, 0.1)}
          {numero("Custo: demais (%)", cfg.varCusto.demais, (n) => mudar({ varCusto: { ...cfg.varCusto, demais: n } }), undefined, 0.1)}
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Variação esperada no custo de compra em 2027. Com 0, a simulação mantém o custo de nota de hoje; ajuste quando o fornecedor informar a nova tabela.
        </p>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Terminações de preço (centavos, separadas por vírgula)</Label>
          <Input className="h-9" defaultValue={cfg.centavos.join(", ")} key={cfg.centavos.join(",")} aria-label="Terminações de preço"
            onBlur={(e) => mudar({ centavos: e.target.value.split(/[^0-9]+/).filter(Boolean).map(Number) })} />
        </div>
        {!cfgSalvaNoHub && <p className="text-[11px] text-amber-600 dark:text-amber-400">Estas opções estão guardadas só neste navegador: a tabela de configuração ainda não foi criada no Hub.</p>}
      </ConfiguracaoTela>

      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Pricing Tributário</h1>
          <p className="text-sm text-muted-foreground">
            O que a troca de PIS/Cofins pela CBS em 2027 faz com a margem de cada produto, com destaque para os monofásicos, e o preço que mantém a margem em reais.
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
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Regime da loja</Label>
              <Select value={cfg.regime} onValueChange={trocarRegime}>
                <SelectTrigger className="h-9 w-[170px]" aria-label="Regime da loja"><SelectValue /></SelectTrigger>
                <SelectContent>{REGIMES.map((r) => <SelectItem key={r.valor} value={r.valor}>{r.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pt-inicio" className="text-xs text-muted-foreground">Vendas de</Label>
              <Input id="pt-inicio" type="date" className="h-9 w-[150px]" value={periodo.inicio} onChange={(e) => setPeriodo((p) => ({ ...p, inicio: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pt-fim" className="text-xs text-muted-foreground">até</Label>
              <Input id="pt-fim" type="date" className="h-9 w-[150px]" value={periodo.fim} onChange={(e) => setPeriodo((p) => ({ ...p, fim: e.target.value }))} />
            </div>
            <Button onClick={() => carregar(storeId, periodo, true)} disabled={loading || !storeId || !periodoValido}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Consultando…" : "Atualizar"}
            </Button>
            <Button variant="outline" onClick={abrirConfig}><Settings className="mr-2 h-4 w-4" /> Premissas</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {cfg.regime === "SIMPLES"
              ? `Simples Nacional: DAS de ${pct(cfg.simplesAliquota, 2)}; em 2027 o monofásico deixa de ser segregado e não há crédito de CBS.`
              : `${nomeRegime}: PIS/Cofins de ${pct(cfg.pisCofinsHoje, 2)} hoje; CBS + IBS de ${pct(cfg.aliquota2027, 2)} em 2027, por fora, com crédito na compra.`}
            {" "}ICMS e ST não mudam em 2027 e ficam fora da comparação.
            {consultado && ` · Vendas de ${dataBr(consultado.inicio)} a ${dataBr(consultado.fim)}`}
            {consultado?.em ? ` · ${consultado.salvo ? "leitura salva em" : "consultado em"} ${dataHoraBr(consultado.em)}` : ""}
            {periodoMudou && <span className="ml-1 font-medium text-foreground">· As datas mudaram: clique em Atualizar.</span>}
          </p>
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
            Escolha a loja e o regime e clique em Atualizar para consultar o sistema da loja.
          </Card>
        )}

        {bruto && (
          <>
            {semErp && (
              <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  O PIS/Cofins de hoje está sendo estimado pelo NCM: a situação cadastrada no sistema da loja não foi reconhecida.
                  {campos.length > 0 ? ` Campos fiscais recebidos: ${campos.join(", ")}.` : " A loja não enviou campos fiscais do produto."}
                </span>
              </Card>
            )}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              {([
                ["Itens", resumo.itens.toLocaleString("pt-BR"), ""],
                ["Monofásicos e ST", resumo.monofasicos.toLocaleString("pt-BR"), ""],
                ["Impacto na margem por mês", sinal(resumo.impactoMes, brl), resumo.impactoMes < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"],
                ["Só dos monofásicos", sinal(resumo.impactoMonofasicos, brl), resumo.impactoMonofasicos < 0 ? "text-destructive" : ""],
                ["Margem hoje → 2027", `${fmtMargem(resumo.margemHojePct)} → ${fmtMargem(resumo.margem2027Pct)}`, ""],
                ["Reajuste médio sugerido", sinal(resumo.reajusteMedioPct, (n) => pct(n, 2)), ""],
              ] as [string, string, string][]).map(([rotulo, valor, cor]) => (
                <Card key={rotulo} className="p-4">
                  <p className="text-xs text-muted-foreground">{rotulo}</p>
                  <p className={`mt-1 text-lg font-bold tabular-nums ${cor}`}>{valor}</p>
                </Card>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Impacto = diferença de margem por unidade, mantendo o preço de hoje, vezes a venda do período levada a 30 dias.
              {resumo.perdem > 0 && ` ${resumo.perdem.toLocaleString("pt-BR")} itens perdem margem.`}
              {resumo.semCalculo > 0 && ` ${resumo.semCalculo.toLocaleString("pt-BR")} sem preço ou custo ficaram fora do cálculo.`}
            </p>

            <Card className="p-4">
              <div className="flex flex-wrap items-end gap-3">
                {seletor("Departamento", filtros.m1, (v) => setF({ m1: v, m2: TODOS }), opcoes.m1.map((c) => [c, c]), "Todos")}
                {seletor("Grupo", filtros.m2, (v) => setF({ m2: v }), opcoes.m2.map((c) => [c, c]), "Todos")}
                {seletor("Curva", filtros.curva, (v) => setF({ curva: v }), [["A", "A (todas)"], ["B", "B (todas)"], ["C", "C (todas)"], ["D", "D (todas)"], ...CURVAS.map((c) => [c, c] as [string, string]), ["SV", "Sem venda"]], "Todas", "w-[130px]")}
                {seletor("PIS/Cofins hoje", filtros.hoje, (v) => setF({ hoje: v }), Object.entries(NOME_REGIME_HOJE), "Todos", "w-[150px]")}
                {seletor("Tratamento em 2027", filtros.tratamento, (v) => setF({ tratamento: v }), [...Object.entries(NOME_TRATAMENTO), ["SELETIVO", "Com Imposto Seletivo"]], "Todos")}
                <div className="space-y-1">
                  <Label htmlFor="pt-busca" className="text-xs text-muted-foreground">Busca</Label>
                  <div className="relative">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input id="pt-busca" className="h-9 w-[230px] pl-8" placeholder="Descrição, código, EAN ou NCM" value={filtros.busca} onChange={(e) => setF({ busca: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <label className="flex items-center gap-2"><Switch checked={filtros.soMonofasicos} onCheckedChange={(v) => setF({ soMonofasicos: v })} /> Só monofásicos</label>
                <label className="flex items-center gap-2"><Switch checked={filtros.soPerde} onCheckedChange={(v) => setF({ soPerde: v })} /> Só quem perde margem</label>
                <label className="flex items-center gap-2"><Switch checked={filtros.soAlertas} onCheckedChange={(v) => setF({ soAlertas: v })} /> Só com alerta de cadastro</label>
                <label className="flex items-center gap-2"><Switch checked={filtros.esconderOferta} onCheckedChange={(v) => setF({ esconderOferta: v })} /> Esconder itens em oferta hoje</label>
              </div>
            </Card>

            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Impacto na margem por mês, por departamento (mantendo o preço de hoje)</h2>
              {grafico.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum impacto nos filtros escolhidos.</p>
              ) : (
                <div style={{ height: Math.max(120, grafico.length * 34 + 30) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={grafico} layout="vertical" margin={{ top: 4, right: 120, bottom: 4, left: 8 }}>
                      <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="nome" width={170} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval={0} />
                      <ChartTooltip
                        cursor={{ fill: "hsl(var(--muted) / 0.4)" }}
                        formatter={(v: number) => [sinal(v, brl), "Impacto por mês"]}
                        contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--popover-foreground))" }}
                      />
                      <Bar dataKey="impacto" radius={4} isAnimationActive={false}>
                        {grafico.map((d) => <Cell key={d.nome} fill={d.impacto < 0 ? "hsl(var(--destructive))" : "hsl(var(--primary))"} />)}
                        <LabelList dataKey="impacto" position="right" formatter={(v: number) => sinal(v, brl)} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
                <p className="text-sm text-muted-foreground">
                  {filtrados.length.toLocaleString("pt-BR")} de {linhas.length.toLocaleString("pt-BR")} itens · {paraEnvio.length.toLocaleString("pt-BR")} selecionados
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={exportar} disabled={filtrados.length === 0}>
                    <Download className="mr-2 h-4 w-4" /> Exportar {paraEnvio.length ? "selecionados" : "a lista"} (.xlsx)
                  </Button>
                  <Button size="sm" onClick={() => setEnviar(true)} disabled={itensAplicar.length === 0 || !enviaAoSistema}
                    title={enviaAoSistema ? "" : "O envio ao lote de preços existe só para lojas com VR"}>
                    <Send className="mr-2 h-4 w-4" /> Enviar ao lote do VR ({itensAplicar.length.toLocaleString("pt-BR")})
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-left">
                      <th className="px-2 py-2">
                        <Checkbox checked={todosMarcados} onCheckedChange={(v) => marcarTodos(v === true)} aria-label="Selecionar todos os itens filtrados com preço novo" />
                      </th>
                      {COLUNAS.map((c) => (
                        <th key={c.key} className={`px-2 py-2 font-semibold whitespace-nowrap ${c.num ? "text-right" : ""}`}>
                          <button type="button" className="inline-flex items-center gap-1 hover:text-primary" onClick={() => alternarOrdem(c.key, c.num)}>
                            {c.label}
                            {ordem.col === c.key && (ordem.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.length === 0 && (
                      <tr><td colSpan={COLUNAS.length + 1} className="p-6 text-center text-sm text-muted-foreground">
                        {linhas.length === 0 ? "A loja não devolveu produtos com venda neste período." : "Nenhum item nos filtros escolhidos."}
                      </td></tr>
                    )}
                    {visiveis.map((l) => {
                      const c = l.calc;
                      return (
                        <tr key={l.uid} className="border-b border-border/60 hover:bg-muted/40">
                          <td className="px-2 py-1.5">
                            <Checkbox checked={selecionados.has(l.uid)} disabled={!mudaPreco(l)} onCheckedChange={(v) => marcarItem(l, v === true)} aria-label={`Selecionar ${l.descricao}`} />
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{l.codigo}</td>
                          <td className="px-2 py-1.5 min-w-[240px]">
                            <span className="font-medium">{l.descricao}</span>
                            {l.familia && <span className="ml-2 text-muted-foreground">{l.familia}</span>}
                            {l.emOferta && <Badge variant="outline" className="ml-2 border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400">em oferta</Badge>}
                            {l.alertas.map((a) => (
                              <span key={a} className="mt-0.5 flex items-start gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{a}
                              </span>
                            ))}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{l.m1}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{l.curva}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{fmtNcm(l.ncm)}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <Badge variant="outline" className={corHoje(l)} title={l.cadastroErp || undefined}>{NOME_REGIME_HOJE[l.regimeHoje]}</Badge>
                            {l.origemHoje !== "erp" && <span className="ml-1 text-[10px] text-muted-foreground">{l.origemHoje === "ncm" ? "pelo NCM" : "sem cadastro"}</span>}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <Badge variant="outline" className={cor2027(l.tratamento)} title={l.baseLegal}>{NOME_TRATAMENTO[l.tratamento]}</Badge>
                            {l.seletivo && <Badge variant="outline" className="ml-1 border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-400" title={`Imposto Seletivo: ${l.seletivo}`}>IS</Badge>}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.custo)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.preco)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{fmtMargem(c?.margemHojePct)}</td>
                          <td className={`px-2 py-1.5 text-right tabular-nums ${c && c.margem2027 < 0 ? "text-destructive font-semibold" : ""}`}>{fmtMargem(c?.margem2027Pct)}</td>
                          <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${c && c.diferenca < -0.005 ? "text-destructive" : ""}`}>{sinal(c?.diferenca, brl)}</td>
                          <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold ${c && c.impactoMes < -0.005 ? "text-destructive" : ""}`}>{sinal(c?.impactoMes, brl)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold">{brl(c?.precoSugerido)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{sinal(c?.variacaoPct, (n) => pct(n))}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{fmtMargem(c?.margemSugeridoPct)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{l.qtdPeriodo.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {totalPaginas > 1 && (
                <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-sm">
                  <Button variant="outline" size="sm" disabled={paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</Button>
                  <span className="text-muted-foreground">Página {paginaAtual} de {totalPaginas}</span>
                  <Button variant="outline" size="sm" disabled={paginaAtual >= totalPaginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</Button>
                </div>
              )}
            </Card>
            <p className="text-xs text-muted-foreground">
              Simulação gerencial para decidir preço. O enquadramento por NCM segue os anexos da LC 214/2025; produtos com alerta dependem da descrição e devem ser conferidos com a contabilidade antes do envio.
            </p>
          </>
        )}
      </div>

      <AplicarPrecosDialog
        open={enviar} onOpenChange={setEnviar} storeId={storeId} codigoLoja={conexao.codigoLoja}
        itens={itensAplicar} propagarInicial={false} aplicaNoSistema={enviaAoSistema}
        onAplicado={() => { setSelecionados(new Set()); toast({ title: "Preços enviados ao lote do VR", description: "Eles só mudam quando o lote for efetivado na Administração de Preço do VR." }); }}
      />
    </ClientLayout>
  );
}
