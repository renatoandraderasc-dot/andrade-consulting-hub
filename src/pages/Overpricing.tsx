import { fmtMargem } from "@/lib/formatoMargem";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Download, Info, Plus, RefreshCw, Search, ShieldAlert, Trash2, Upload, Wrench } from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { salvarWorkbook } from "@/lib/exportBranding";
import { chamarRelatorio, pick } from "@/lib/vrReport";
import {
  CHAVE_IMPORTACAO, COM_PRECO_ALTERADO, CONFIG_PADRAO, EM_ANDAMENTO, REGRAS_RETORNO, STATUS_CAMPANHA, STATUS_ITEM, TERMINANTES, TIPOS_REAJUSTE,
  CURVAS_COM_SV, SEM_VENDA, aplicarClassificacao, aplicarPorCurva, avisoFamilia, curvaEfetiva, faltandoDasFamilias, familiasDoRascunho, familiasCustoDistante, CUSTO_DISTANTE_PCT, igualarFamilias, membrosPorFamilia, percentuaisDaLoja,
  avisoItem, calcularPreco, diasDoMes, lerCodigos, lerPlanilha, numeroBr, r2, resumirSimulacao, simular, valeNoDia, type Classificacao,
  type Campanha, type ConfigOverpricing, type ItemCampanha, type ItemRascunho, type PacoteImportacao, type RegraRetorno, type TipoReajuste, type UsuarioVr,
} from "@/lib/overpricing";
import { FILTRO_VAZIO, departamentosDoRascunho, filtrarRascunho, precoPermitido, type FiltroRascunho } from "@/lib/overpricingFiltros";
import ResultadoCampanha from "@/components/overpricing/ResultadoCampanha";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// As tabelas overpricing_* ainda nao estao nos tipos gerados do banco.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const brl = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`);
const dataBr = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const dataHoraBr = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const hojeBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const somarDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const TOM: Record<string, string> = {
  ok: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
  aviso: "bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-400",
  erro: "bg-destructive/15 text-destructive border-destructive/30",
  info: "bg-primary/15 text-primary border-primary/30",
  neutro: "bg-muted text-muted-foreground border-border",
};
const Selo = ({ tom, children }: { tom: string; children: React.ReactNode }) => <Badge variant="outline" className={`whitespace-nowrap ${TOM[tom]}`}>{children}</Badge>;

const POR_PAGINA = 100;
const LOTE_CONSULTA = 150;

interface Formulario {
  id: string | null; nome: string; descricao: string; inicio: string; fim: string;
  tipo: TipoReajuste; valor: string; terminante: string; regra: RegraRetorno;
}
const formularioVazio = (): Formulario => ({
  id: null, nome: "", descricao: "", inicio: somarDias(hojeBrasilia(), 1), fim: somarDias(hojeBrasilia(), 7),
  tipo: "percentual", valor: "10", terminante: "festas", regra: "original",
});

interface Evento { id: number; campanha_id: string | null; campanha_nome: string | null; codigo: string | null; tipo: string; mensagem: string | null; usuario_nome: string | null; created_at: string }
type ResumoItens = Record<string, { total: number; porStatus: Record<string, number>; somaPct: number; alterados: number }>;

export default function Overpricing() {
  const { user, isGlobalAdmin, isSupervisor } = useAuth();
  const podeGerir = !!isGlobalAdmin || !!isSupervisor;

  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [aba, setAba] = useState("visao");
  const [carregando, setCarregando] = useState(false);
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [resumoItens, setResumoItens] = useState<ResumoItens>({});
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [config, setConfig] = useState<ConfigOverpricing>(CONFIG_PADRAO);
  const carga = useRef(0);

  // Nova programacao
  const [form, setForm] = useState<Formulario>(formularioVazio);
  const [rascunho, setRascunho] = useState<ItemRascunho[]>([]);
  const [origem, setOrigem] = useState("");
  const [codigosTexto, setCodigosTexto] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [recusados, setRecusados] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  // Familia e curva: codigos ativos de cada familia no VR, percentual por subcurva e filtro da tabela
  const [membros, setMembros] = useState<Record<string, string[]>>({});
  const [pctCurva, setPctCurva] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState<FiltroRascunho>(FILTRO_VAZIO);
  // Codigos mostrados no popup de correcao: a lista fica parada enquanto o popup esta aberto
  const [arrumar, setArrumar] = useState<string[] | null>(null);
  const [classificando, setClassificando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  // Detalhe e acoes
  const [aberta, setAberta] = useState<Campanha | null>(null);
  const [manutencaoAberta, setManutencaoAberta] = useState(false);
  const [itensAberta, setItensAberta] = useState<ItemCampanha[] | null>(null);
  const [agindo, setAgindo] = useState(false);
  const [confirmar, setConfirmar] = useState<{ acao: string; titulo: string; texto: string; campanha: Campanha } | null>(null);

  // Calendario, historico e configuracoes
  const [mes, setMes] = useState(() => hojeBrasilia().slice(0, 7));
  const [filtroEvento, setFiltroEvento] = useState("");
  const [cfgForm, setCfgForm] = useState<{ limite: string; min: string; max: string; hora: string; protegidos: string; gravacao: boolean; usuario: string; usuarioNome: string; etiqueta: boolean }>({ limite: "15", min: "", max: "", hora: "6", protegidos: "", gravacao: false, usuario: "", usuarioNome: "", etiqueta: false });
  const [usuariosVr, setUsuariosVr] = useState<UsuarioVr[] | null>(null);
  const [buscandoUsuarios, setBuscandoUsuarios] = useState(false);

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  const carregar = useCallback(async (sid: string) => {
    if (!sid) return;
    const vez = ++carga.current;
    setCarregando(true);
    const [c, cfg, ev] = await Promise.all([
      db.from("overpricing_campanhas").select("*").eq("store_id", sid).order("data_inicio", { ascending: false }).limit(300),
      db.from("overpricing_config").select("*").eq("store_id", sid).maybeSingle(),
      db.from("overpricing_eventos").select("id, campanha_id, campanha_nome, codigo, tipo, mensagem, usuario_nome, created_at").eq("store_id", sid).order("created_at", { ascending: false }).limit(500),
    ]);
    if (vez !== carga.current) return;
    if (c.error) toast.error(`Não foi possível ler as campanhas: ${c.error.message}`);
    const lista = (c.data ?? []) as Campanha[];
    setCampanhas(lista);
    setEventos((ev.data ?? []) as Evento[]);
    const conf: ConfigOverpricing = cfg.data ? {
      gravacao_habilitada: !!cfg.data.gravacao_habilitada, limite_reajuste_pct: Number(cfg.data.limite_reajuste_pct),
      margem_minima_pct: cfg.data.margem_minima_pct === null ? null : Number(cfg.data.margem_minima_pct),
      margem_maxima_pct: cfg.data.margem_maxima_pct === null ? null : Number(cfg.data.margem_maxima_pct),
      hora_programacao: Number(cfg.data.hora_programacao), produtos_protegidos: (cfg.data.produtos_protegidos ?? []).map(String),
      vr_usuario_lote: cfg.data.vr_usuario_lote === null || cfg.data.vr_usuario_lote === undefined ? null : Number(cfg.data.vr_usuario_lote),
      vr_usuario_nome: cfg.data.vr_usuario_nome ?? null, etiqueta_eletronica: cfg.data.etiqueta_eletronica === true,
      reajuste_curva: (cfg.data.reajuste_curva && typeof cfg.data.reajuste_curva === "object" ? cfg.data.reajuste_curva : {}) as Record<string, number>,
    } : CONFIG_PADRAO;
    setPctCurva(Object.fromEntries(Object.entries(percentuaisDaLoja(conf.reajuste_curva)).map(([k, v]) => [k, String(v).replace(".", ",")])));
    setConfig(conf);
    setCfgForm({
      limite: String(conf.limite_reajuste_pct), min: conf.margem_minima_pct === null ? "" : String(conf.margem_minima_pct),
      max: conf.margem_maxima_pct === null ? "" : String(conf.margem_maxima_pct), hora: String(conf.hora_programacao),
      protegidos: conf.produtos_protegidos.join(", "), gravacao: conf.gravacao_habilitada,
      usuario: conf.vr_usuario_lote === null ? "" : String(conf.vr_usuario_lote), usuarioNome: conf.vr_usuario_nome ?? "", etiqueta: conf.etiqueta_eletronica,
    });
    setUsuariosVr(null);

    // Resumo por campanha (status dos itens). Lido em paginas para nao truncar campanhas grandes.
    const resumo: ResumoItens = {};
    const ids = lista.slice(0, 60).map((x) => x.id);
    for (let de = 0; ids.length && de < 20000; de += 1000) {
      const { data } = await db.from("overpricing_itens").select("campanha_id, status, preco_original, preco_programado").in("campanha_id", ids).order("id").range(de, de + 999);
      if (vez !== carga.current) return;
      for (const i of (data ?? []) as { campanha_id: string; status: string; preco_original: number; preco_programado: number }[]) {
        const r = (resumo[i.campanha_id] ??= { total: 0, porStatus: {}, somaPct: 0, alterados: 0 });
        r.total++;
        r.porStatus[i.status] = (r.porStatus[i.status] ?? 0) + 1;
        r.somaPct += (Number(i.preco_programado) / Number(i.preco_original) - 1) * 100;
        if ((COM_PRECO_ALTERADO as string[]).includes(i.status)) r.alterados++;
      }
      if (!data || data.length < 1000) break;
    }
    setResumoItens(resumo);
    setCarregando(false);
  }, []);

  useEffect(() => { if (storeId) carregar(storeId); }, [storeId, carregar]);

  // Produtos enviados pela Oportunidade de Festas.
  useEffect(() => {
    if (!storeId) return;
    let pacote: PacoteImportacao | null = null;
    try { pacote = JSON.parse(sessionStorage.getItem(CHAVE_IMPORTACAO) ?? "null"); } catch { pacote = null; }
    if (!pacote || pacote.storeId !== storeId || !Array.isArray(pacote.itens) || !pacote.itens.length) return;
    sessionStorage.removeItem(CHAVE_IMPORTACAO);
    const base = formularioVazio();
    setForm({
      ...base, nome: pacote.nome ?? "Oportunidades Festas", tipo: "sugestao", valor: "", terminante: "nenhum",
      inicio: pacote.inicio && pacote.inicio >= hojeBrasilia() ? pacote.inicio : base.inicio,
      fim: pacote.fim && pacote.fim >= (pacote.inicio ?? "") && pacote.fim >= hojeBrasilia() ? pacote.fim : base.fim,
    });
    setRascunho(pacote.itens);
    setMembros({});
    void classificar(pacote.itens, storeId);
    setOrigem(pacote.origem);
    setRecusados([]);
    setPagina(1);
    setAba("nova");
    toast.success(`${pacote.itens.length} produto(s) trazidos de ${pacote.origem}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda uma vez por loja; classificar muda a cada render
  }, [storeId]);

  const chamar = async (body: Record<string, unknown>) => {
    type Resposta = { ok?: boolean; erro?: string; aviso?: string; recusados?: string[]; campanha_id?: string; status?: string; gravados?: number; usuarios?: UsuarioVr[] };
    const { data, error } = await supabase.functions.invoke("overpricing", { body });
    if (error) return { erro: error.message } as Resposta;
    return (data ?? {}) as Resposta;
  };

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const centavos = TERMINANTES.find((t) => t.valor === form.terminante)?.centavos ?? [];

  // ---------- Nova programacao ----------
  /** Preco, custo e cadastro dos codigos pedidos, direto do ERP da loja. */
  const consultarPrecos = async (loja: string, pedidos: { codigo: string; preco: number | null; retorno: number | null }[]) => {
    const achados = new Map<string, ItemRascunho>();
    for (let k = 0; k < pedidos.length; k += LOTE_CONSULTA) {
      const lote = pedidos.slice(k, k + LOTE_CONSULTA);
      const r = await chamarRelatorio(loja, "overpricing_precos", { itens: lote.map((p) => p.codigo).join(",") }, { forcar: true });
      if (r.indisponivel) return { achados, falha: "A ponte desta loja ainda não tem a consulta overpricing_precos instalada." };
      if (r.erro || r.offline) return { achados, falha: r.erro ?? "Loja sem conexão com o ERP agora." };
      for (const l of r.dados) {
        const codigo = String(pick(l, "codigo") ?? "").trim();
        const precoAtual = numeroBr(pick(l, "precovenda"));
        if (!codigo || precoAtual === null || !(precoAtual > 0)) continue;
        const custo = numeroBr(pick(l, "custo"));
        const pedido = lote.find((p) => p.codigo === codigo);
        const base = { precoAtual, custo: custo !== null && custo > 0 ? custo : null };
        const tipoCalculo = form.tipo === "sugestao" || form.tipo === "curva" ? "percentual" : form.tipo;
        const calculado = pedido?.preco ?? calcularPreco(tipoCalculo, form.tipo === "curva" ? 0 : numeroBr(form.valor) ?? 0, base, centavos);
        achados.set(codigo, {
          codigo, ean: String(pick(l, "ean") ?? ""), descricao: String(pick(l, "descricao") ?? ""),
          m1: String(pick(l, "m1") ?? ""), m2: String(pick(l, "m2") ?? ""), m3: String(pick(l, "m3") ?? ""),
          custo: base.custo, precoAtual: r2(precoAtual), precoProgramado: r2(calculado ?? precoAtual), precoRetorno: pedido?.retorno ?? null,
          emOferta: !!pick(l, "oferta_termino"),
        });
      }
    }
    return { achados, falha: null as string | null };
  };

  /**
   * Busca na loja a familia e a subcurva de cada produto, inclui os outros produtos das familias
   * e deixa cada familia com um preco so. Sem a consulta na ponte, a campanha segue sem familia e curva.
   */
  const classificar = async (lista: ItemRascunho[], loja: string) => {
    if (!lista.length || !loja) return;
    setClassificando(true);
    const linhas: Classificacao[] = [];
    let falha: string | null = null;
    for (let k = 0; k < lista.length; k += LOTE_CONSULTA) {
      const r = await chamarRelatorio(loja, "overpricing_classificar", { dias: 90, itens: lista.slice(k, k + LOTE_CONSULTA).map((i) => i.codigo).join(",") }, { forcar: true });
      if (r.indisponivel) { falha = "A ponte desta loja ainda não tem a consulta overpricing_classificar: a campanha fica sem família e sem curva."; break; }
      if (r.erro || r.offline) { falha = `Não consegui ler família e curva na loja: ${r.erro ?? "sem conexão"}.`; break; }
      for (const l of r.dados) {
        const codigo = String(pick(l, "codigo") ?? "").trim();
        if (!codigo) continue;
        const idFamilia = String(pick(l, "id_familia") ?? "").trim();
        linhas.push({
          codigo, pedido: pick(l, "pedido") === true || pick(l, "pedido") === "t", idFamilia: idFamilia && idFamilia !== "0" ? idFamilia : "",
          familia: String(pick(l, "familia") ?? ""), curva: String(pick(l, "curva") ?? SEM_VENDA).toUpperCase(),
          precovenda: numeroBr(pick(l, "precovenda")), custo: numeroBr(pick(l, "custo")),
        });
      }
    }
    if (falha) { setClassificando(false); toast.warning(falha); return; }
    const faltando = faltandoDasFamilias(lista, linhas);
    const extras = faltando.length ? await consultarPrecos(loja, faltando.map((codigo) => ({ codigo, preco: null, retorno: null }))) : { achados: new Map<string, ItemRascunho>(), falha: null };
    setClassificando(false);
    if (extras.falha) toast.warning(`Não consegui incluir os outros produtos das famílias: ${extras.falha}`);
    setMembros((m) => ({ ...m, ...membrosPorFamilia(linhas) }));
    setRascunho((atual) => {
      const tenho = new Set(atual.map((i) => i.codigo));
      const novos = [...extras.achados.values()].filter((i) => !tenho.has(i.codigo)).map((i) => ({ ...i, precoProgramado: i.precoAtual, pelaFamilia: true }));
      return igualarFamilias(aplicarClassificacao([...atual, ...novos], linhas));
    });
    const incluidos = [...extras.achados.keys()].length;
    if (incluidos) toast.info(`${incluidos} produto(s) incluídos por serem da mesma família de um produto escolhido.`);
  };

  const buscarProdutos = async (pedidos: { codigo: string; preco: number | null; retorno: number | null }[], rotulo: string) => {
    if (!pedidos.length) { toast.error("Nenhum código de produto válido encontrado."); return; }
    setBuscando(true);
    const { achados, falha } = await consultarPrecos(storeId, pedidos);
    setBuscando(false);
    if (falha) { toast.error(falha); return; }
    const faltaram = pedidos.filter((p) => !achados.has(p.codigo)).length;
    const m = new Map(rascunho.map((i) => [i.codigo, i]));
    for (const [k, v] of achados) m.set(k, v);
    const lista = [...m.values()];
    setRascunho(lista);
    setOrigem(rotulo);
    setRecusados([]);
    toast[faltaram ? "warning" : "success"](`${achados.size} produto(s) incluídos${faltaram ? `; ${faltaram} código(s) não existem nesta loja` : ""}.`);
    await classificar(lista, storeId);
  };

  const importarArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    try {
      const wb = XLSX.read(await arquivo.arrayBuffer(), { type: "array" });
      const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      await buscarProdutos(lerPlanilha(linhas), `planilha ${arquivo.name}`);
    } catch {
      toast.error("Não consegui ler o arquivo. Use Excel (.xlsx) ou CSV com uma coluna Código e, se quiser, Preço programado.");
    } finally {
      if (arquivoRef.current) arquivoRef.current.value = "";
    }
  };

  const pctNumeros = () => Object.fromEntries(CURVAS_COM_SV.map((c) => [c, Math.max(0, numeroBr(pctCurva[c] ?? "") ?? 0)]));

  const aplicarReajuste = () => {
    if (form.tipo === "curva") { setRascunho((atual) => aplicarPorCurva(atual, pctNumeros(), centavos)); return; }
    if (form.tipo === "manual" || form.tipo === "sugestao") {
      // Sem regra de calculo: so ajusta o terminante dos precos ja informados.
      setRascunho((atual) => igualarFamilias(atual.map((i) => ({ ...i, precoProgramado: calcularPreco("manual", i.precoProgramado, i, centavos) ?? i.precoProgramado }))));
      return;
    }
    const valor = numeroBr(form.valor);
    if (valor === null) { toast.error("Informe o valor do reajuste."); return; }
    let semCusto = 0;
    setRascunho((atual) => igualarFamilias(atual.map((i) => {
      const p = calcularPreco(form.tipo, valor, i, centavos);
      if (p === null) { semCusto++; return i; }
      return { ...i, precoProgramado: p };
    })));
    if (semCusto) toast.warning(`${semCusto} produto(s) sem custo: o preço não foi recalculado.`);
  };

  const familias = useMemo(() => new Map(familiasDoRascunho(rascunho, membros).map((f) => [f.id, f])), [rascunho, membros]);
  const mesmaFamilia = (a: ItemRascunho, b: ItemRascunho) => a.codigo === b.codigo || (!!a.idFamilia && a.idFamilia === b.idFamilia && !!familias.get(a.idFamilia)?.consistente);

  /** Editar o preco de um produto muda a familia inteira (quando o cadastro dela e consistente). */
  const editarItem = (codigo: string, campo: "precoProgramado" | "precoRetorno", texto: string) => {
    const n = numeroBr(texto);
    const alvo = rascunho.find((i) => i.codigo === codigo);
    if (!alvo) return;
    setRascunho((atual) => atual.map((i) => (mesmaFamilia(alvo, i) ? { ...i, [campo]: n !== null && n > 0 ? r2(n) : campo === "precoRetorno" ? null : i.precoProgramado } : i)));
  };
  /** Remover um produto tira a familia inteira: familia nao entra pela metade. */
  const removerItem = (alvo: ItemRascunho) => setRascunho((atual) => atual.filter((i) => !mesmaFamilia(alvo, i)));
  const comAviso = (i: ItemRascunho) => avisoItem(i, config, form.regra) ?? avisoFamilia(i, familias);
  const removerComAviso = () => setRascunho((atual) => {
    const ruins = atual.filter((i) => comAviso(i));
    return atual.filter((i) => !ruins.some((r) => mesmaFamilia(r, i)));
  });

  const salvarPctPadrao = async () => {
    setAgindo(true);
    const r = await chamar({ acao: "config", store_id: storeId, config: { reajuste_curva: pctNumeros() } });
    setAgindo(false);
    if (r.erro) toast.error(r.erro); else { toast.success("Percentuais por subcurva salvos como padrão da loja."); setConfig((c) => ({ ...c, reajuste_curva: pctNumeros() })); }
  };

  const resumo = useMemo(() => resumirSimulacao(rascunho, config, form.regra, familias), [rascunho, config, form.regra, familias]);
  const famRuins = useMemo(() => [...familias.values()].filter((f) => f.itens.some((i) => i.familiaInconsistente) || (!f.consistente && f.itens.length > 1)), [familias]);
  const famCusto = useMemo(() => familiasCustoDistante(rascunho), [rascunho]);
  const departamentos = useMemo(() => departamentosDoRascunho(rascunho), [rascunho]);
  const filtrados = useMemo(
    () => filtrarRascunho(rascunho, familias, filtro, (i) => avisoItem(i, config, form.regra) ?? avisoFamilia(i, familias)),
    [rascunho, familias, filtro, config, form.regra],
  );
  const filtroAtivo = !!(filtro.busca.trim() || filtro.departamento || filtro.classes.length || filtro.subcurva || filtro.soComAviso);
  const mudarFiltro = (parte: Partial<FiltroRascunho>) => { setFiltro((f) => ({ ...f, ...parte })); setPagina(1); };
  const alternarClasse = (c: string) => mudarFiltro({ classes: filtro.classes.includes(c) ? filtro.classes.filter((x) => x !== c) : [...filtro.classes, c] });

  // ---------- Arrumar os produtos com aviso ----------
  const itensArrumar = useMemo(() => (arrumar ? rascunho.filter((i) => arrumar.includes(i.codigo)) : []), [arrumar, rascunho]);
  const abrirArrumar = () => setArrumar(rascunho.filter((i) => comAviso(i)).map((i) => i.codigo));
  const usarPrecoPermitido = (i: ItemRascunho) => {
    const p = precoPermitido(i, config);
    if (p !== null) editarItem(i.codigo, "precoProgramado", String(p));
  };
  /** Ajusta de uma vez todo preco que tem conserto pelas regras da loja e iguala as familias. */
  const arrumarTodos = () => {
    let ajustados = 0;
    const novos = igualarFamilias(rascunho.map((i) => {
      const p = precoPermitido(i, config);
      if (p === null) return i;
      ajustados++;
      return { ...i, precoProgramado: p };
    }));
    setRascunho(novos);
    const fams = new Map(familiasDoRascunho(novos, membros).map((f) => [f.id, f]));
    const restam = novos.filter((i) => avisoItem(i, config, form.regra) ?? avisoFamilia(i, fams)).length;
    toast[restam ? "warning" : "success"](`${ajustados} preço(s) ajustado(s)${restam ? `; ${restam} produto(s) ainda com aviso` : "; nenhum produto com aviso"}.`);
  };
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = filtrados.slice((Math.min(pagina, paginas) - 1) * POR_PAGINA, Math.min(pagina, paginas) * POR_PAGINA);
  const datasValidas = form.inicio >= hojeBrasilia() && form.fim >= form.inicio;

  const salvar = async (enviar: boolean) => {
    if (!form.nome.trim()) { toast.error("Informe o nome da campanha."); return; }
    if (!datasValidas) { toast.error("O início não pode ser antes de hoje e o término não pode ser antes do início."); return; }
    if (!rascunho.length) { toast.error("Inclua pelo menos um produto."); return; }
    if (classificando) { toast.error("Aguarde a leitura de família e curva terminar."); return; }
    if (resumo.comAviso) { toast.error(`${resumo.comAviso} produto(s) com aviso. Corrija ou remova antes de salvar.`); return; }
    setSalvando(true);
    const r = await chamar({
      acao: "salvar",
      campanha: { id: form.id, store_id: storeId, nome: form.nome, descricao: form.descricao, data_inicio: form.inicio, data_fim: form.fim, tipo_reajuste: form.tipo, regra_retorno: form.regra },
      itens: rascunho.map((i) => ({
        codigo: i.codigo, ean: i.ean, descricao: i.descricao, m1: i.m1, m2: i.m2, m3: i.m3, custo: i.custo,
        preco_original: i.precoAtual, preco_programado: i.precoProgramado, preco_retorno_definido: i.precoRetorno,
        id_familia: i.idFamilia && !i.familiaInconsistente ? i.idFamilia : null, familia: i.familia || null, curva: i.curva || null,
      })),
    });
    if (r.erro || !r.campanha_id) {
      setSalvando(false);
      setRecusados(r.recusados ?? []);
      toast.error(r.erro ?? "Não foi possível salvar.");
      return;
    }
    if (enviar) {
      const e = await chamar({ acao: "enviar_aprovacao", campanha_id: r.campanha_id });
      if (e.erro) toast.error(`Rascunho salvo, mas não foi enviado para aprovação: ${e.erro}`);
    }
    setSalvando(false);
    toast.success(enviar ? "Campanha enviada para aprovação." : "Rascunho salvo.");
    setForm(formularioVazio());
    setRascunho([]);
    setOrigem("");
    setRecusados([]);
    setAba("campanhas");
    carregar(storeId);
  };

  // ---------- Campanhas ----------
  const lerItens = async (id: string): Promise<ItemCampanha[]> => {
    const todos: ItemCampanha[] = [];
    for (let de = 0; de < 5000; de += 1000) {
      const { data } = await db.from("overpricing_itens").select("*").eq("campanha_id", id).order("descricao").range(de, de + 999);
      todos.push(...((data ?? []) as ItemCampanha[]));
      if (!data || data.length < 1000) break;
    }
    return todos;
  };

  const abrir = async (c: Campanha) => {
    setAberta(c);
    setItensAberta(null);
    setItensAberta(await lerItens(c.id));
  };

  const editar = async (c: Campanha) => {
    const itens = itensAberta && aberta?.id === c.id ? itensAberta : await lerItens(c.id);
    setForm({ id: c.id, nome: c.nome, descricao: c.descricao ?? "", inicio: c.data_inicio, fim: c.data_fim, tipo: c.tipo_reajuste, valor: "", terminante: "nenhum", regra: c.regra_retorno });
    setRascunho(itens.map((i) => ({
      codigo: i.codigo, ean: i.ean ?? "", descricao: i.descricao ?? "", m1: i.m1 ?? "", m2: i.m2 ?? "", m3: i.m3 ?? "",
      custo: i.custo === null ? null : Number(i.custo), precoAtual: Number(i.preco_original), precoProgramado: Number(i.preco_programado),
      precoRetorno: i.preco_retorno_definido === null ? null : Number(i.preco_retorno_definido),
      idFamilia: i.id_familia ?? "", familia: i.familia ?? "", curva: i.curva ?? "",
    })));
    setMembros({});
    setOrigem(`campanha ${c.nome}`);
    setRecusados([]);
    setPagina(1);
    setAberta(null);
    setAba("nova");
  };

  const reaproveitar = async (c: Campanha) => {
    await editar(c);
    setForm((f) => ({ ...f, id: null, nome: `${c.nome} (cópia)`, inicio: somarDias(hojeBrasilia(), 1), fim: somarDias(hojeBrasilia(), 7) }));
    toast.info("Produtos copiados. Os preços atuais são os da campanha anterior: confira antes de salvar.");
  };

  const agir = async (acao: string, c: Campanha) => {
    setAgindo(true);
    const r = await chamar({ acao, campanha_id: c.id });
    setAgindo(false);
    setConfirmar(null);
    if (r.erro) {
      toast.error(r.erro, { description: r.recusados?.slice(0, 8).join(" · ") });
    } else {
      const feito: Record<string, string> = {
        enviar_aprovacao: "Campanha enviada para aprovação.", aprovar: "Campanha aprovada e programada.", devolver: "Campanha devolvida para rascunho.",
        excluir: "Rascunho excluído.", cancelar: "Cancelamento registrado.", tentar_de_novo: "Itens recolocados na fila.", conferir: "Preços e lote conferidos no ERP.",
      };
      if (r.aviso) toast.warning(r.aviso); else toast.success(feito[acao] ?? "Feito.");
    }
    await carregar(storeId);
    if (aberta?.id === c.id) {
      if (acao === "excluir" && !r.erro) setAberta(null);
      else {
        const { data } = await db.from("overpricing_campanhas").select("*").eq("id", c.id).maybeSingle();
        if (data) { setAberta(data as Campanha); setItensAberta(await lerItens(c.id)); }
      }
    }
  };

  const exportarCampanha = () => {
    if (!aberta || !itensAberta?.length) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(itensAberta.map((i) => {
      const s = simular({ precoAtual: Number(i.preco_original), precoProgramado: Number(i.preco_programado), custo: i.custo === null ? null : Number(i.custo) });
      return {
        "Código": i.codigo, "EAN": i.ean ?? "", "Descrição": i.descricao ?? "", "Merc. 1": i.m1 ?? "", "Merc. 2": i.m2 ?? "", "Merc. 3": i.m3 ?? "",
        "Custo": i.custo, "Preço original": Number(i.preco_original), "Preço programado": Number(i.preco_programado),
        "Aumento R$": s.aumentoReais, "Aumento %": r2(s.aumentoPct), "Margem original %": s.margemOriginal === null ? null : r2(s.margemOriginal),
        "Margem programada %": s.margemProgramada === null ? null : r2(s.margemProgramada),
        "Preço no ERP antes": i.preco_erp_antes, "Último preço lido no ERP": i.preco_erp_ultimo, "Preço de retorno": i.preco_retorno_aplicado ?? i.preco_retorno_definido,
        "Status": STATUS_ITEM[i.status].rotulo, "Observação": i.observacao ?? "",
      };
    }));
    ws["!cols"] = [{ wch: 10 }, { wch: 16 }, { wch: 44 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, "Produtos");
    salvarWorkbook(wb, `Overpricing ${aberta.nome} ${nomeLoja}`, [["Loja", nomeLoja], ["Vigência", `${dataBr(aberta.data_inicio)} a ${dataBr(aberta.data_fim)}`], ["Status", STATUS_CAMPANHA[aberta.status].rotulo]]);
  };

  // ---------- Configuracoes ----------
  const salvarConfig = async () => {
    setAgindo(true);
    const r = await chamar({
      acao: "config", store_id: storeId,
      config: {
        limite_reajuste_pct: numeroBr(cfgForm.limite), margem_minima_pct: cfgForm.min.trim() ? numeroBr(cfgForm.min) : null,
        margem_maxima_pct: cfgForm.max.trim() ? numeroBr(cfgForm.max) : null, hora_programacao: Number(cfgForm.hora),
        produtos_protegidos: lerCodigos(cfgForm.protegidos), gravacao_habilitada: cfgForm.gravacao, etiqueta_eletronica: cfgForm.etiqueta,
        reajuste_curva: pctNumeros(),
        ...(isGlobalAdmin ? { vr_usuario_lote: /^\d{1,9}$/.test(cfgForm.usuario.trim()) && Number(cfgForm.usuario) > 0 ? Number(cfgForm.usuario) : null, vr_usuario_nome: cfgForm.usuarioNome } : {}),
      },
    });
    setAgindo(false);
    if (r.erro) toast.error(r.erro); else { toast.success("Configurações salvas."); carregar(storeId); }
  };

  const buscarUsuariosVr = async () => {
    setBuscandoUsuarios(true);
    const r = await chamar({ acao: "usuarios_vr", store_id: storeId });
    setBuscandoUsuarios(false);
    if (r.erro || !r.usuarios) { toast.error(r.erro ?? "Não foi possível ler os usuários do VR."); return; }
    setUsuariosVr(r.usuarios);
  };

  // ---------- Indicadores ----------
  const kpis = useMemo(() => {
    const conta = (lista: string[]) => campanhas.filter((c) => lista.includes(c.status)).length;
    let alterados = 0, somaPct = 0, nPct = 0, divergentes = 0;
    for (const c of campanhas) {
      const r = resumoItens[c.id];
      if (!r || !(EM_ANDAMENTO as string[]).includes(c.status)) continue;
      alterados += r.alterados;
      divergentes += (r.porStatus.divergente ?? 0) + (r.porStatus.conflito ?? 0);
      somaPct += r.somaPct; nPct += r.total;
    }
    return {
      ativas: conta(["ativa", "encerrando"]), programadas: conta(["programada", "em_execucao"]), aguardando: conta(["aguardando_aprovacao"]),
      encerradas: conta(["encerrada", "executada_parcialmente"]), alterados, reajusteMedio: nPct ? somaPct / nPct : null, divergentes,
      falhas: campanhas.filter((c) => c.ultimo_erro || ["erro_integracao", "erro_retorno"].includes(c.status)).length,
    };
  }, [campanhas, resumoItens]);
  const comProblema = campanhas.filter((c) => c.ultimo_erro || ["erro_integracao", "erro_retorno", "executada_parcialmente"].includes(c.status));
  const campanhasManutencao = campanhas.filter((c) => comProblema.includes(c) || (resumoItens[c.id]?.porStatus.erro ?? 0) > 0 || (resumoItens[c.id]?.porStatus.erro_retorno ?? 0) > 0);

  const dias = useMemo(() => diasDoMes(Number(mes.slice(0, 4)), Number(mes.slice(5, 7))), [mes]);
  const noCalendario = campanhas.filter((c) => !["cancelada", "rascunho"].includes(c.status));
  const mudarMes = (n: number) => { const d = new Date(`${mes}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); setMes(d.toISOString().slice(0, 7)); };
  const eventosFiltrados = useMemo(() => {
    const t = filtroEvento.trim().toLowerCase();
    return t ? eventos.filter((e) => `${e.campanha_nome ?? ""} ${e.codigo ?? ""} ${e.tipo} ${e.mensagem ?? ""} ${e.usuario_nome ?? ""}`.toLowerCase().includes(t)) : eventos;
  }, [eventos, filtroEvento]);

  const cartao = (titulo: string, valor: string, tom = "") => (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className={`mt-1 text-2xl font-semibold ${tom}`}>{valor}</p>
    </Card>
  );

  return (
    <ClientLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Overpricing</h1>
            <p className="text-sm text-muted-foreground">Reajustes temporários de preço programados no VR Master, com retorno automático ao fim da vigência.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Loja</Label>
              <Select value={storeId} onValueChange={(v) => { setStoreId(v); saveSelectedStore(v); setRascunho([]); setForm(formularioVazio()); }}>
                <SelectTrigger className="h-9 w-[240px]" aria-label="Loja"><SelectValue placeholder="Selecione a loja" /></SelectTrigger>
                <SelectContent>{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => carregar(storeId)} disabled={carregando || !storeId}>
              <RefreshCw className={`mr-2 h-4 w-4 ${carregando ? "animate-spin" : ""}`} /> Atualizar
            </Button>
            <Button variant="outline" onClick={() => setManutencaoAberta(true)} disabled={carregando || !storeId}>
              <AlertTriangle className="mr-2 h-4 w-4" /> Manutenção dos produtos que deram erro
            </Button>
          </div>
        </div>

        {(!config.gravacao_habilitada || !config.vr_usuario_lote) && (
          <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>
              {!config.vr_usuario_lote ? <>Falta escolher o <strong>usuário do VR que recebe o lote</strong> desta loja. </> : <>O envio de lote ao VR está <strong>desligado</strong> para esta loja. </>}
              Dá para montar e simular campanhas, mas nenhuma pode ser aprovada até o administrador concluir a aba Configurações, depois do teste com 1 produto.
            </span>
          </Card>
        )}

        <Tabs value={aba} onValueChange={setAba}>
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="visao">Visão Geral</TabsTrigger>
            <TabsTrigger value="campanhas">Campanhas</TabsTrigger>
            <TabsTrigger value="nova">Nova Programação</TabsTrigger>
            <TabsTrigger value="calendario">Calendário de Vigências</TabsTrigger>
            <TabsTrigger value="historico">Histórico e Auditoria</TabsTrigger>
            <TabsTrigger value="config">Configurações</TabsTrigger>
          </TabsList>

          {/* ---------------- Visao geral ---------------- */}
          <TabsContent value="visao" className="space-y-4">
            {carregando && !campanhas.length ? <Skeleton className="h-40 w-full" /> : (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {cartao("Campanhas ativas", String(kpis.ativas), "text-emerald-600 dark:text-emerald-400")}
                  {cartao("Campanhas programadas", String(kpis.programadas), "text-primary")}
                  {cartao("Aguardando aprovação", String(kpis.aguardando))}
                  {cartao("Campanhas encerradas", String(kpis.encerradas))}
                  {cartao("Produtos com preço alterado", kpis.alterados.toLocaleString("pt-BR"))}
                  {cartao("Reajuste médio programado", pct(kpis.reajusteMedio))}
                  {cartao("Divergências e conflitos", String(kpis.divergentes), kpis.divergentes ? "text-amber-600 dark:text-amber-400" : "")}
                  {cartao("Campanhas com falha", String(kpis.falhas), kpis.falhas ? "text-destructive" : "")}
                </div>
                {comProblema.length > 0 && (
                  <Card className="p-4">
                    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4 text-amber-500" /> Precisa de atenção</h2>
                    <ul className="space-y-2 text-sm">
                      {comProblema.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-2">
                          <button className="font-medium underline-offset-2 hover:underline" onClick={() => abrir(c)}>{c.nome}</button>
                          <Selo tom={STATUS_CAMPANHA[c.status].tom}>{STATUS_CAMPANHA[c.status].rotulo}</Selo>
                          <span className="text-muted-foreground">{c.ultimo_erro ?? "há produtos que não foram aplicados ou não retornaram"}{c.falhas_seguidas > 1 ? ` (${c.falhas_seguidas} tentativas)` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
                <Card className="flex items-start gap-2 p-3 text-sm text-muted-foreground">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    O Hub envia os preços para a Administração de Preço em Lote do VR{config.vr_usuario_nome ? ` (usuário ${config.vr_usuario_nome})` : ""} às {config.hora_programacao}h do dia de início e às {config.hora_programacao}h do dia seguinte ao término. O preço só muda quando alguém efetiva o lote no VR Master; o Hub confere a cada hora e avisa aqui se o lote ficar parado.
                    Faturamento, margem realizada e ganho incremental entram na Análise de Resultados, na próxima etapa. Para escolher produtos, use a{" "}
                    <Link to="/precificacao/festas" className="font-medium text-primary underline-offset-2 hover:underline">Oportunidade de Festas</Link> ou{" "}
                    <Link to="/precificacao/margens" className="font-medium text-primary underline-offset-2 hover:underline">Margens › Fim de semana</Link>.
                  </span>
                </Card>
              </>
            )}
          </TabsContent>

          {/* ---------------- Campanhas ---------------- */}
          <TabsContent value="campanhas">
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border p-3">
                <p className="text-sm text-muted-foreground">{campanhas.length} campanha(s) em {nomeLoja || "—"}</p>
                <Button size="sm" onClick={() => { setForm(formularioVazio()); setRascunho([]); setOrigem(""); setAba("nova"); }}><Plus className="mr-2 h-4 w-4" /> Nova campanha</Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="p-2 text-left">Campanha</th><th className="p-2 text-left">Vigência</th><th className="p-2 text-left">Status</th>
                      <th className="p-2 text-right">Produtos</th><th className="p-2 text-right">Aplicados</th><th className="p-2 text-right">Reajuste médio</th>
                      <th className="p-2 text-left">Responsável</th><th className="p-2 text-left">Última execução</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campanhas.map((c) => {
                      const r = resumoItens[c.id];
                      return (
                        <tr key={c.id} className="cursor-pointer border-t border-border hover:bg-muted/40" onClick={() => abrir(c)}>
                          <td className="p-2 font-medium">{c.nome}{c.cancelado_em && c.status !== "cancelada" ? <span className="ml-2 text-xs text-amber-600">cancelamento em andamento</span> : null}</td>
                          <td className="whitespace-nowrap p-2">{dataBr(c.data_inicio)} a {dataBr(c.data_fim)}</td>
                          <td className="p-2"><Selo tom={STATUS_CAMPANHA[c.status].tom}>{STATUS_CAMPANHA[c.status].rotulo}</Selo></td>
                          <td className="p-2 text-right">{r?.total.toLocaleString("pt-BR") ?? "—"}</td>
                          <td className="p-2 text-right">{r ? r.alterados.toLocaleString("pt-BR") : "—"}</td>
                          <td className="p-2 text-right">{r?.total ? pct(r.somaPct / r.total) : "—"}</td>
                          <td className="p-2">{c.responsavel_nome ?? "—"}</td>
                          <td className="whitespace-nowrap p-2 text-muted-foreground">{dataHoraBr(c.ultima_execucao)}</td>
                        </tr>
                      );
                    })}
                    {!campanhas.length && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">{carregando ? "Carregando…" : "Nenhuma campanha nesta loja ainda."}</td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* ---------------- Nova programacao ---------------- */}
          <TabsContent value="nova" className="space-y-4">
            <Card className="space-y-4 p-4">
              <h2 className="text-sm font-semibold">{form.id ? "Editar campanha" : "Nova campanha"} · {nomeLoja}</h2>
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1 md:col-span-2">
                  <Label className="text-xs text-muted-foreground">Nome da campanha</Label>
                  <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Oportunidades Festas, Réveillon, Carnaval" maxLength={120} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Primeiro dia com o preço novo</Label>
                  <Input type="date" value={form.inicio} min={hojeBrasilia()} onChange={(e) => setForm({ ...form, inicio: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Último dia com o preço novo</Label>
                  <Input type="date" value={form.fim} min={form.inicio} onChange={(e) => setForm({ ...form, fim: e.target.value })} />
                </div>
                <div className="space-y-1 md:col-span-4">
                  <Label className="text-xs text-muted-foreground">Descrição</Label>
                  <Input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} maxLength={1000} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Tipo de reajuste</Label>
                  <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v as TipoReajuste })}>
                    <SelectTrigger aria-label="Tipo de reajuste"><SelectValue /></SelectTrigger>
                    <SelectContent>{TIPOS_REAJUSTE.map((t) => <SelectItem key={t.valor} value={t.valor}>{t.rotulo}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{form.tipo === "valor_fixo" ? "Acréscimo (R$)" : form.tipo === "margem" ? "Margem desejada (%)" : form.tipo === "curva" ? "Percentual: ver subcurvas abaixo" : "Percentual (%)"}</Label>
                  <Input value={form.tipo === "curva" ? "" : form.valor} disabled={form.tipo === "manual" || form.tipo === "sugestao" || form.tipo === "curva"} onChange={(e) => setForm({ ...form, valor: e.target.value })} inputMode="decimal" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Terminante do preço</Label>
                  <Select value={form.terminante} onValueChange={(v) => setForm({ ...form, terminante: v })}>
                    <SelectTrigger aria-label="Terminante"><SelectValue /></SelectTrigger>
                    <SelectContent>{TERMINANTES.map((t) => <SelectItem key={t.valor} value={t.valor}>{t.rotulo}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Regra de retorno</Label>
                  <Select value={form.regra} onValueChange={(v) => setForm({ ...form, regra: v as RegraRetorno })}>
                    <SelectTrigger aria-label="Regra de retorno"><SelectValue /></SelectTrigger>
                    <SelectContent>{REGRAS_RETORNO.map((t) => <SelectItem key={t.valor} value={t.valor}>{t.rotulo}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{REGRAS_RETORNO.find((x) => x.valor === form.regra)?.ajuda}</p>
              {form.tipo === "curva" && (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Percentual de aumento por subcurva</p>
                    <Button variant="outline" size="sm" onClick={salvarPctPadrao} disabled={agindo || !podeGerir}>Salvar como padrão da loja</Button>
                  </div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-9">
                    {CURVAS_COM_SV.map((c) => (
                      <div key={c} className="space-y-1">
                        <Label className="text-xs text-muted-foreground">{c === SEM_VENDA ? "Sem venda" : c}</Label>
                        <Input value={pctCurva[c] ?? ""} onChange={(e) => setPctCurva({ ...pctCurva, [c]: e.target.value })} className="h-8 text-right text-xs" inputMode="decimal" aria-label={`Percentual da curva ${c}`} />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    A curva é a da loja nos últimos 90 dias (A1 vende mais, D4 vende menos). Percentual 0 mantém o preço, e o produto fica fora da campanha.
                    Em uma família, vale a curva do produto que mais vende, para todos saírem com o mesmo preço. Depois de mudar os percentuais, clique em "Aplicar reajuste a todos".
                  </p>
                </div>
              )}
              {datasValidas ? (
                <p className="text-xs text-muted-foreground">
                  O Hub envia o lote ao VR em {dataBr(form.inicio)} às {config.hora_programacao}h e o lote de retorno em {dataBr(somarDias(form.fim, 1))} às {config.hora_programacao}h. Em cada um, o preço muda quando o lote for efetivado na Administração de Preço em Lote do VR.
                </p>
              ) : <p className="text-xs text-destructive">O início não pode ser antes de hoje e o término não pode ser antes do início.</p>}
              <p className={`text-xs ${config.etiqueta_eletronica ? "text-muted-foreground" : "text-amber-600"}`}>
                {config.etiqueta_eletronica
                  ? "Loja com etiqueta eletrônica: o preço na gôndola acompanha o VR quando o lote é efetivado."
                  : "Esta loja não está marcada com etiqueta eletrônica: as etiquetas de papel precisam ser trocadas quando o lote for efetivado, no início e no retorno. Use o Excel da campanha como lista de troca."}
              </p>
            </Card>

            <Card className="space-y-3 p-4">
              <h2 className="text-sm font-semibold">Produtos{classificando ? " · lendo família e curva na loja…" : ""}</h2>
              <div className="flex flex-wrap items-end gap-2">
                <Button variant="outline" asChild><Link to="/precificacao/festas">Escolher na Oportunidade de Festas</Link></Button>
                <Button variant="outline" asChild><Link to="/precificacao/margens">Escolher em Margens › Fim de semana</Link></Button>
                <input ref={arquivoRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => importarArquivo(e.target.files?.[0])} />
                <Button variant="outline" disabled={buscando || !storeId} onClick={() => arquivoRef.current?.click()}><Upload className="mr-2 h-4 w-4" /> Importar Excel ou CSV</Button>
                <div className="flex min-w-[260px] flex-1 items-end gap-2">
                  <div className="flex-1 space-y-1">
                    <Label className="text-xs text-muted-foreground">Códigos internos (separados por vírgula ou espaço)</Label>
                    <Input value={codigosTexto} onChange={(e) => setCodigosTexto(e.target.value)} placeholder="1234, 5678, 9012" />
                  </div>
                  <Button disabled={buscando || !codigosTexto.trim() || !storeId} onClick={async () => { await buscarProdutos(lerCodigos(codigosTexto).map((codigo) => ({ codigo, preco: null, retorno: null })), "códigos digitados"); setCodigosTexto(""); }}>
                    {buscando ? "Consultando o ERP…" : "Incluir"}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">A planilha precisa de uma coluna <strong>Código</strong>; <strong>Preço programado</strong> e <strong>Preço de retorno</strong> são opcionais. Custo e preço atual vêm do ERP.</p>
            </Card>

            {rascunho.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                  {cartao("Produtos", resumo.produtos.toLocaleString("pt-BR"))}
                  {cartao("Reajuste médio", pct(resumo.reajusteMedio))}
                  {cartao("Margem original (média)", fmtMargem(resumo.margemOriginal))}
                  {cartao("Margem programada (média)", fmtMargem(resumo.margemProgramada))}
                  {cartao("Com aviso", String(resumo.comAviso), resumo.comAviso ? "text-destructive" : "")}
                </div>
                {famRuins.length > 0 && (
                  <Card className="border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    <p className="mb-1 font-medium">{famRuins.length} família(s) com preço de venda diferente no cadastro do VR</p>
                    <p className="mb-2 text-muted-foreground">Produtos da mesma família deveriam ter o mesmo preço de venda. Nestas, cada produto segue sozinho na campanha, e os outros produtos da família não foram incluídos. Vale corrigir o cadastro no VR (ou separar a família, se forem pesos ou volumes diferentes).</p>
                    <ul className="list-disc pl-5">
                      {famRuins.slice(0, 12).map((f) => (
                        <li key={f.id}>{f.nome}: {f.itens.map((i) => `${i.codigo} ${brl(i.precoAtual)}`).join(" · ")}</li>
                      ))}
                    </ul>
                    {famRuins.length > 12 && <p className="mt-1 text-muted-foreground">e mais {famRuins.length - 12}.</p>}
                  </Card>
                )}
                {famCusto.length > 0 && (
                  <Card className="border-border bg-muted/40 p-3 text-sm">
                    <p className="mb-1 font-medium">{famCusto.length} família(s) com custo muito distante entre os produtos</p>
                    <p className="mb-2 text-muted-foreground">O preço é igual e a família segue junta na campanha. O custo destes produtos está mais de {CUSTO_DISTANTE_PCT}% longe da mediana da família, o que costuma indicar produto na família errada ou custo errado no cadastro do VR.</p>
                    <ul className="list-disc pl-5">
                      {famCusto.slice(0, 12).map((f) => (
                        <li key={f.id}>{f.nome} (custo mediano {brl(f.mediana)}): {f.fora.map((i) => `${i.codigo} ${i.custo === null ? "" : brl(i.custo)}`).join(" · ")}</li>
                      ))}
                    </ul>
                    {famCusto.length > 12 && <p className="mt-1 text-muted-foreground">e mais {famCusto.length - 12}.</p>}
                  </Card>
                )}
                <Card className="p-0">
                  <div className="grid grid-cols-1 gap-4 border-b border-border p-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_auto_auto_auto]">
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="op-busca" className="text-xs text-muted-foreground">Buscar</label>
                      <div className="relative">
                        <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input id="op-busca" className="h-8 pl-8 text-xs" placeholder="Código, descrição ou barras" value={filtro.busca} onChange={(e) => mudarFiltro({ busca: e.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs text-muted-foreground">Departamento</div>
                      <Select value={filtro.departamento || "__all__"} onValueChange={(v) => mudarFiltro({ departamento: v === "__all__" ? "" : v })}>
                        <SelectTrigger aria-label="Departamento" className="h-8 w-full text-xs xl:w-[220px]"><SelectValue /></SelectTrigger>
                        <SelectContent className="bg-popover">
                          <SelectItem value="__all__">Todos os departamentos</SelectItem>
                          {departamentos.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs text-muted-foreground">Classificação ABC</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap gap-1">
                          {["A", "B", "C", "D"].map((c) => (
                            <Button key={c} size="sm" variant={filtro.classes.includes(c) ? "default" : "secondary"} aria-pressed={filtro.classes.includes(c)} aria-label={`Curva ${c}`}
                              className="h-7 w-8 text-[11px]" onClick={() => alternarClasse(c)}>{c}</Button>
                          ))}
                        </div>
                        <Select value={filtro.subcurva || "__all__"} onValueChange={(v) => mudarFiltro({ subcurva: v === "__all__" ? "" : v })}>
                          <SelectTrigger aria-label="Subclasse" className="h-7 w-[140px] text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent className="bg-popover">
                            <SelectItem value="__all__">Subclasse: todas</SelectItem>
                            {CURVAS_COM_SV.map((c) => <SelectItem key={c} value={c}>{c === SEM_VENDA ? "Sem venda" : c}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="op-so-aviso" className="text-xs text-muted-foreground">Somente com aviso</label>
                      <div className="flex h-7 items-center">
                        <Switch id="op-so-aviso" checked={filtro.soComAviso} onCheckedChange={(v) => mudarFiltro({ soComAviso: v })} />
                      </div>
                    </div>
                  </div>
                  {filtroAtivo && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
                      <span>Mostrando {filtrados.length.toLocaleString("pt-BR")} de {rascunho.length.toLocaleString("pt-BR")} produto(s). Os filtros só mudam o que aparece: a campanha continua com todos.</span>
                      <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => { setFiltro(FILTRO_VAZIO); setPagina(1); }}>Limpar filtros</Button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
                    <p className="text-sm text-muted-foreground">Simulação{origem ? ` · origem: ${origem}` : ""} · limite de reajuste {pct(config.limite_reajuste_pct)}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={aplicarReajuste}>{form.tipo === "manual" || form.tipo === "sugestao" ? "Aplicar terminante a todos" : "Aplicar reajuste a todos"}</Button>
                      <Button variant="outline" size="sm" onClick={abrirArrumar} disabled={!resumo.comAviso}><Wrench className="mr-2 h-4 w-4" /> Arrumar os com aviso{resumo.comAviso ? ` (${resumo.comAviso})` : ""}</Button>
                      <Button variant="outline" size="sm" onClick={removerComAviso} disabled={!resumo.comAviso}>Remover os com aviso</Button>
                      <Button variant="outline" size="sm" onClick={() => classificar(rascunho, storeId)} disabled={classificando}>{classificando ? "Lendo…" : "Reler família e curva"}</Button>
                      <Button variant="outline" size="sm" onClick={() => { setRascunho([]); setOrigem(""); setMembros({}); setFiltro(FILTRO_VAZIO); }}>Limpar</Button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="p-2 text-left">Código</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-left">Merc. 1</th><th className="p-2 text-left">Família</th><th className="p-2 text-left">Curva</th>
                          <th className="p-2 text-right">Custo</th><th className="p-2 text-right">Preço atual</th><th className="p-2 text-right">Preço programado</th>
                          <th className="p-2 text-right">Aumento R$</th><th className="p-2 text-right">Aumento %</th><th className="p-2 text-right">Margem atual</th><th className="p-2 text-right">Margem programada</th>
                          {form.regra === "definido" && <th className="p-2 text-right">Preço de retorno</th>}
                          <th className="p-2 text-left">Situação</th><th className="p-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {visiveis.map((i) => {
                          const s = simular(i);
                          const aviso = comAviso(i);
                          const fam = i.idFamilia ? familias.get(i.idFamilia) : undefined;
                          const curvaItem = curvaEfetiva(i, familias);
                          return (
                            <tr key={i.codigo} className="border-t border-border">
                              <td className="p-2">{i.codigo}</td>
                              <td className="max-w-[280px] truncate p-2" title={i.descricao}>{i.descricao}</td>
                              <td className="p-2">{i.m1}</td>
                              <td className="max-w-[160px] truncate p-2" title={fam ? `${fam.nome}: ${fam.itens.length} produto(s) na campanha` : ""}>
                                {fam ? <span className={fam.consistente ? "" : "text-amber-600"}>{fam.nome}{fam.consistente ? "" : " (cadastro diferente)"}</span> : <span className="text-muted-foreground">—</span>}
                                {i.pelaFamilia ? <span className="ml-1 text-muted-foreground">· incluído</span> : null}
                              </td>
                              <td className="whitespace-nowrap p-2" title={i.curva && i.curva !== curvaItem ? `curva do produto: ${i.curva}; vale a da família` : ""}>{curvaItem === SEM_VENDA ? "sem venda" : curvaItem || "—"}</td>
                              <td className="p-2 text-right">{brl(i.custo)}</td>
                              <td className="p-2 text-right">{brl(i.precoAtual)}</td>
                              <td className="p-2 text-right">
                                <Input key={`${i.codigo}-${i.precoProgramado}`} defaultValue={i.precoProgramado.toFixed(2).replace(".", ",")} onBlur={(e) => editarItem(i.codigo, "precoProgramado", e.target.value)}
                                  className="ml-auto h-7 w-24 text-right text-xs" inputMode="decimal" aria-label={`Preço programado de ${i.descricao}`} />
                              </td>
                              <td className="p-2 text-right">{brl(s.aumentoReais)}</td>
                              <td className="p-2 text-right">{pct(s.aumentoPct)}</td>
                              <td className="p-2 text-right">{fmtMargem(s.margemOriginal)}</td>
                              <td className="p-2 text-right font-medium">{fmtMargem(s.margemProgramada)}</td>
                              {form.regra === "definido" && (
                                <td className="p-2 text-right">
                                  <Input key={`${i.codigo}-r-${i.precoRetorno}`} defaultValue={i.precoRetorno === null ? "" : i.precoRetorno.toFixed(2).replace(".", ",")} onBlur={(e) => editarItem(i.codigo, "precoRetorno", e.target.value)}
                                    className="ml-auto h-7 w-24 text-right text-xs" inputMode="decimal" aria-label={`Preço de retorno de ${i.descricao}`} />
                                </td>
                              )}
                              <td className="p-2">{aviso ? <span className="text-destructive">{aviso}</span> : i.emOferta ? <span className="text-amber-600">em oferta no ERP: conferir datas</span> : <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-label="ok" />}</td>
                              <td className="p-2"><Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Remover ${i.descricao}${fam?.consistente && fam.itens.length > 1 ? " e a família" : ""}`} title={fam?.consistente && fam.itens.length > 1 ? "Remove a família inteira" : "Remover"} onClick={() => removerItem(i)}><Trash2 className="h-4 w-4" /></Button></td>
                            </tr>
                          );
                        })}
                        {!visiveis.length && <tr><td colSpan={form.regra === "definido" ? 15 : 14} className="p-8 text-center text-muted-foreground">Nenhum produto com os filtros escolhidos.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  {paginas > 1 && (
                    <div className="flex items-center justify-end gap-2 border-t border-border p-2 text-sm">
                      <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => setPagina(Math.min(pagina, paginas) - 1)}>Anterior</Button>
                      <span>Página {Math.min(pagina, paginas)} de {paginas}</span>
                      <Button variant="outline" size="sm" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</Button>
                    </div>
                  )}
                </Card>
                {recusados.length > 0 && (
                  <Card className="border-destructive/40 bg-destructive/10 p-3 text-sm">
                    <p className="mb-1 font-medium">Produtos recusados pelas regras da loja:</p>
                    <ul className="list-disc pl-5">{recusados.slice(0, 30).map((t) => <li key={t}>{t}</li>)}</ul>
                  </Card>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" disabled={salvando} onClick={() => salvar(false)}>Salvar rascunho</Button>
                  <Button disabled={salvando} onClick={() => salvar(true)}>{salvando ? "Salvando…" : "Salvar e enviar para aprovação"}</Button>
                </div>
              </>
            )}
          </TabsContent>

          {/* ---------------- Calendario ---------------- */}
          <TabsContent value="calendario">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarDays className="h-4 w-4" /> {new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
                <div className="flex gap-1">
                  <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => mudarMes(-1)}><ChevronLeft className="h-4 w-4" /></Button>
                  <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => mudarMes(1)}><ChevronRight className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 text-xs">
                {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => <div key={d} className="p-1 text-center font-medium text-muted-foreground">{d}</div>)}
                {Array.from({ length: new Date(`${dias[0]}T12:00:00Z`).getUTCDay() }, (_, k) => <div key={`v${k}`} />)}
                {dias.map((dia) => {
                  const doDia = noCalendario.filter((c) => valeNoDia(c, dia));
                  return (
                    <div key={dia} className={`min-h-[76px] rounded-md border p-1 ${dia === hojeBrasilia() ? "border-primary" : "border-border"}`}>
                      <div className="text-right text-muted-foreground">{Number(dia.slice(8))}</div>
                      <div className="space-y-0.5">
                        {doDia.slice(0, 3).map((c) => (
                          <button key={c.id} onClick={() => abrir(c)} title={`${c.nome} · ${STATUS_CAMPANHA[c.status].rotulo}`}
                            className={`block w-full truncate rounded border px-1 text-left ${TOM[STATUS_CAMPANHA[c.status].tom]}`}>{c.nome}</button>
                        ))}
                        {doDia.length > 3 && <div className="text-muted-foreground">+{doDia.length - 3}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </TabsContent>

          {/* ---------------- Historico ---------------- */}
          <TabsContent value="historico">
            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
                <p className="text-sm text-muted-foreground">{eventosFiltrados.length} registro(s){eventos.length >= 500 ? " (últimos 500)" : ""}</p>
                <Input value={filtroEvento} onChange={(e) => setFiltroEvento(e.target.value)} placeholder="Filtrar por campanha, produto, usuário…" className="h-8 w-[280px]" />
              </div>
              <div className="max-h-[560px] overflow-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted text-muted-foreground">
                    <tr><th className="p-2 text-left">Quando</th><th className="p-2 text-left">Campanha</th><th className="p-2 text-left">Produto</th><th className="p-2 text-left">Evento</th><th className="p-2 text-left">Detalhe</th><th className="p-2 text-left">Quem</th></tr>
                  </thead>
                  <tbody>
                    {eventosFiltrados.map((e) => (
                      <tr key={e.id} className="border-t border-border">
                        <td className="whitespace-nowrap p-2">{dataHoraBr(e.created_at)}</td>
                        <td className="p-2">{e.campanha_nome ?? "—"}</td>
                        <td className="p-2">{e.codigo ?? "—"}</td>
                        <td className="p-2"><Selo tom={/erro|falha/.test(e.tipo) ? "erro" : /conflito|divergente|cancel/.test(e.tipo) ? "aviso" : "neutro"}>{e.tipo.replace(/_/g, " ")}</Selo></td>
                        <td className="p-2">{e.mensagem}</td>
                        <td className="p-2">{e.usuario_nome ?? "—"}</td>
                      </tr>
                    ))}
                    {!eventosFiltrados.length && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Nenhum registro.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* ---------------- Configuracoes ---------------- */}
          <TabsContent value="config">
            <Card className="space-y-4 p-4">
              <h2 className="text-sm font-semibold">Regras de segurança · {nomeLoja}</h2>
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1"><Label className="text-xs text-muted-foreground">Limite máximo de reajuste (%)</Label><Input value={cfgForm.limite} onChange={(e) => setCfgForm({ ...cfgForm, limite: e.target.value })} inputMode="decimal" disabled={!podeGerir} /></div>
                <div className="space-y-1"><Label className="text-xs text-muted-foreground">Margem mínima (%)</Label><Input value={cfgForm.min} onChange={(e) => setCfgForm({ ...cfgForm, min: e.target.value })} placeholder="sem mínimo" inputMode="decimal" disabled={!podeGerir} /></div>
                <div className="space-y-1"><Label className="text-xs text-muted-foreground">Margem máxima (%)</Label><Input value={cfgForm.max} onChange={(e) => setCfgForm({ ...cfgForm, max: e.target.value })} placeholder="sem máximo" inputMode="decimal" disabled={!podeGerir} /></div>
                <div className="space-y-1"><Label className="text-xs text-muted-foreground">Hora do envio do lote ao VR (0 a 23)</Label><Input type="number" min={0} max={23} value={cfgForm.hora} onChange={(e) => setCfgForm({ ...cfgForm, hora: e.target.value })} disabled={!podeGerir} /></div>
              </div>
              <div className="space-y-3 rounded-md border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Reajuste padrão por subcurva</p>
                  <p className="text-sm text-muted-foreground">Percentual de aumento usado nas campanhas por subcurva, de A1 (maior venda) a D4 (menor venda). Percentual 0 mantém o preço.</p>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-9">
                  {CURVAS_COM_SV.map((c) => (
                    <div key={c} className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{c === SEM_VENDA ? "Sem venda" : c}</Label>
                      <Input value={pctCurva[c] ?? ""} onChange={(e) => setPctCurva({ ...pctCurva, [c]: e.target.value })} className="h-8 text-right text-xs" inputMode="decimal" disabled={!podeGerir} aria-label={`Percentual padrão da curva ${c}`} />
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Produtos protegidos (códigos que nunca entram em campanha)</Label>
                <Textarea value={cfgForm.protegidos} onChange={(e) => setCfgForm({ ...cfgForm, protegidos: e.target.value })} rows={3} placeholder="1234, 5678" disabled={!podeGerir} />
              </div>
              <div className="flex items-start gap-3 rounded-md border border-border p-3">
                <Switch checked={cfgForm.etiqueta} onCheckedChange={(v) => setCfgForm({ ...cfgForm, etiqueta: v })} disabled={!podeGerir} aria-label="Loja com etiqueta eletrônica" />
                <div className="text-sm">
                  <p className="font-medium">Loja inteira com etiqueta eletrônica</p>
                  <p className="text-muted-foreground">Ligado, o Hub trata todos os produtos da loja como de etiqueta eletrônica: a gôndola acompanha o preço do VR e não há troca de etiqueta de papel. Desligado, a campanha avisa que as etiquetas precisam ser trocadas no início e no retorno.</p>
                </div>
              </div>
              <div className="space-y-3 rounded-md border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Usuário do VR que recebe o lote do Overpricing</p>
                  <p className="text-sm text-muted-foreground">
                    Os produtos da campanha entram na fila da Administração de Preço em Lote deste usuário do VR Master, separados da fila de quem já trabalha preço na loja. Cada cliente tem o seu código: escolha a loja no topo e busque os usuários no VR dela. Só o administrador altera.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Código do usuário no VR</Label>
                    <Input value={cfgForm.usuario} onChange={(e) => setCfgForm({ ...cfgForm, usuario: e.target.value.replace(/\D/g, ""), usuarioNome: usuariosVr?.find((u) => String(u.codigo) === e.target.value.replace(/\D/g, ""))?.nome ?? "" })}
                      className="w-[140px]" inputMode="numeric" placeholder="ex.: 40" disabled={!isGlobalAdmin} aria-label="Código do usuário no VR" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Nome (para aparecer nos avisos)</Label>
                    <Input value={cfgForm.usuarioNome} onChange={(e) => setCfgForm({ ...cfgForm, usuarioNome: e.target.value })} className="w-[220px]" maxLength={80} disabled={!isGlobalAdmin} aria-label="Nome do usuário no VR" />
                  </div>
                  <Button variant="outline" onClick={buscarUsuariosVr} disabled={buscandoUsuarios || !isGlobalAdmin || !storeId}>
                    <RefreshCw className={`mr-2 h-4 w-4 ${buscandoUsuarios ? "animate-spin" : ""}`} /> {buscandoUsuarios ? "Consultando o VR…" : "Buscar usuários no VR"}
                  </Button>
                </div>
                {usuariosVr && (
                  <div className="max-h-[260px] overflow-auto rounded-md border border-border">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted text-muted-foreground">
                        <tr><th className="p-2 text-left">Código</th><th className="p-2 text-left">Usuário</th><th className="p-2 text-left">Nome</th><th className="p-2 text-right">Produtos na fila do lote</th><th className="p-2" /></tr>
                      </thead>
                      <tbody>
                        {usuariosVr.map((u) => (
                          <tr key={u.codigo} className={`border-t border-border ${String(u.codigo) === cfgForm.usuario ? "bg-primary/10" : ""}`}>
                            <td className="p-2">{u.codigo}</td><td className="p-2 font-medium">{u.nome}</td><td className="p-2">{u.nome_completo}</td>
                            <td className={`p-2 text-right ${u.na_fila ? "text-amber-600" : ""}`}>{u.na_fila.toLocaleString("pt-BR")}</td>
                            <td className="p-2 text-right"><Button variant="outline" size="sm" className="h-7" onClick={() => setCfgForm({ ...cfgForm, usuario: String(u.codigo), usuarioNome: u.nome })}>Usar este</Button></td>
                          </tr>
                        ))}
                        {!usuariosVr.length && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Nenhum usuário devolvido pelo VR.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
                {usuariosVr?.some((u) => String(u.codigo) === cfgForm.usuario && u.na_fila > 0) && (
                  <p className="text-xs text-amber-600">Este usuário já tem produtos na fila do lote. Prefira um usuário só do Overpricing: quem efetivar o lote aplica tudo o que estiver na fila dele.</p>
                )}
              </div>
              <div className="flex items-start gap-3 rounded-md border border-border p-3">
                <Switch checked={cfgForm.gravacao} onCheckedChange={(v) => setCfgForm({ ...cfgForm, gravacao: v })} disabled={!isGlobalAdmin} aria-label="Envio de lote ao VR habilitado" />
                <div className="text-sm">
                  <p className="font-medium">Envio de lote ao VR habilitado</p>
                  <p className="text-muted-foreground">Só o administrador altera. Ligue depois de instalar as consultas do Overpricing na ponte da loja, escolher o usuário acima e validar com 1 produto que o lote aparece e é efetivado na tela do VR. Desligado, nenhuma campanha é aprovada e nada é enviado.</p>
                </div>
              </div>
              <div className="flex justify-end"><Button onClick={salvarConfig} disabled={agindo || !podeGerir}>Salvar configurações</Button></div>
              {!podeGerir && <p className="text-xs text-muted-foreground">Somente o gestor da loja altera as configurações.</p>}
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* ---------------- Detalhe da campanha ---------------- */}
      {/* Arrumar os produtos com aviso da Nova Programacao */}
      <Dialog open={arrumar !== null} onOpenChange={(v) => { if (!v) setArrumar(null); }}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Arrumar os produtos com aviso</DialogTitle>
            <DialogDescription>
              Corrija o preço de cada produto ou tire-o da campanha. O ajuste automático leva o preço para o mais próximo que as regras da loja aceitam
              (acima do atual, até {pct(config.limite_reajuste_pct)} de reajuste e dentro da margem configurada). Depois dele, vale aplicar o terminante de novo.
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const pendentes = itensArrumar.filter((i) => comAviso(i));
            const comConserto = pendentes.filter((i) => precoPermitido(i, config) !== null).length;
            const faltaFamilia = pendentes.some((i) => !avisoItem(i, config, form.regra) && (avisoFamilia(i, familias) ?? "").startsWith("faltam"));
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    {pendentes.length ? `${pendentes.length} produto(s) ainda com aviso` : "Nenhum produto com aviso nesta lista."}
                    {itensArrumar.length > pendentes.length ? ` · ${itensArrumar.length - pendentes.length} arrumado(s)` : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={arrumarTodos} disabled={!comConserto}>Ajustar preços automaticamente{comConserto ? ` (${comConserto})` : ""}</Button>
                    {faltaFamilia && <Button variant="outline" size="sm" onClick={() => classificar(rascunho, storeId)} disabled={classificando}>{classificando ? "Lendo a loja…" : "Incluir os produtos que faltam das famílias"}</Button>}
                    <Button variant="outline" size="sm" disabled={!pendentes.length} onClick={() => { const ruins = pendentes; setRascunho((atual) => atual.filter((i) => !ruins.some((r) => mesmaFamilia(r, i)))); }}>Remover os que restam</Button>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="p-2 text-left">Código</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Custo</th><th className="p-2 text-right">Preço atual</th>
                        <th className="p-2 text-right">Preço programado</th>
                        {form.regra === "definido" && <th className="p-2 text-right">Preço de retorno</th>}
                        <th className="p-2 text-right">Aumento %</th><th className="p-2 text-left">Aviso</th><th className="p-2 text-left">Sugestão</th><th className="p-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {itensArrumar.slice(0, 300).map((i) => {
                        const aviso = comAviso(i);
                        const sugerido = aviso ? precoPermitido(i, config) : null;
                        return (
                          <tr key={i.codigo} className="border-t border-border">
                            <td className="p-2">{i.codigo}</td>
                            <td className="max-w-[240px] truncate p-2" title={i.descricao}>{i.descricao}</td>
                            <td className="p-2 text-right">{brl(i.custo)}</td>
                            <td className="p-2 text-right">{brl(i.precoAtual)}</td>
                            <td className="p-2 text-right">
                              <Input key={`a-${i.codigo}-${i.precoProgramado}`} defaultValue={i.precoProgramado.toFixed(2).replace(".", ",")} onBlur={(e) => editarItem(i.codigo, "precoProgramado", e.target.value)}
                                className="ml-auto h-7 w-24 text-right text-xs" inputMode="decimal" aria-label={`Corrigir preço programado de ${i.descricao}`} />
                            </td>
                            {form.regra === "definido" && (
                              <td className="p-2 text-right">
                                <Input key={`a-${i.codigo}-r-${i.precoRetorno}`} defaultValue={i.precoRetorno === null ? "" : i.precoRetorno.toFixed(2).replace(".", ",")} onBlur={(e) => editarItem(i.codigo, "precoRetorno", e.target.value)}
                                  className="ml-auto h-7 w-24 text-right text-xs" inputMode="decimal" aria-label={`Corrigir preço de retorno de ${i.descricao}`} />
                              </td>
                            )}
                            <td className="p-2 text-right">{pct(simular(i).aumentoPct)}</td>
                            <td className="p-2">{aviso ? <span className="text-destructive">{aviso}</span> : <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-4 w-4" /> arrumado</span>}</td>
                            <td className="p-2">
                              {sugerido !== null
                                ? <Button variant="outline" size="sm" className="h-7 whitespace-nowrap text-xs" onClick={() => usarPrecoPermitido(i)}>Usar {brl(sugerido)}</Button>
                                : aviso ? <span className="text-muted-foreground">{avisoItem(i, config, form.regra) ? (avisoItem(i, config, "original") ? "sem preço possível: remover" : "informar o retorno") : "ver família"}</span> : null}
                            </td>
                            <td className="p-2"><Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Tirar ${i.descricao} da campanha`} title="Tirar da campanha (a família sai junto)" onClick={() => removerItem(i)}><Trash2 className="h-4 w-4" /></Button></td>
                          </tr>
                        );
                      })}
                      {!itensArrumar.length && <tr><td colSpan={form.regra === "definido" ? 10 : 9} className="p-6 text-center text-muted-foreground">Os produtos com aviso foram retirados da campanha.</td></tr>}
                    </tbody>
                  </table>
                </div>
                {itensArrumar.length > 300 && <p className="text-xs text-muted-foreground">Mostrando os 300 primeiros de {itensArrumar.length}. O ajuste automático vale para todos.</p>}
                <div className="flex justify-end"><Button variant="outline" onClick={() => setArrumar(null)}>Fechar</Button></div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={manutencaoAberta} onOpenChange={setManutencaoAberta}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manutenção dos produtos que deram erro</DialogTitle>
            <DialogDescription>Selecione a campanha para consultar os produtos, o motivo do erro e as ações disponíveis.</DialogDescription>
          </DialogHeader>
          {campanhasManutencao.map((c) => (
            <Card key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{c.nome}</p>
                <p className="text-sm text-muted-foreground">{c.ultimo_erro ?? "Há produtos com falha na aplicação ou no retorno do preço."}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => { setManutencaoAberta(false); void abrir(c); }}>Ver produtos</Button>
            </Card>
          ))}
          {!campanhasManutencao.length && (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma campanha com produtos em erro na leitura atual desta loja.</p>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!aberta} onOpenChange={(v) => { if (!v) setAberta(null); }}>
        <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
          {aberta && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">{aberta.nome} <Selo tom={STATUS_CAMPANHA[aberta.status].tom}>{STATUS_CAMPANHA[aberta.status].rotulo}</Selo></DialogTitle>
                <DialogDescription>
                  {dataBr(aberta.data_inicio)} a {dataBr(aberta.data_fim)} · {REGRAS_RETORNO.find((x) => x.valor === aberta.regra_retorno)?.rotulo} · responsável {aberta.responsavel_nome ?? "—"}
                  {aberta.aprovado_nome ? ` · aprovada por ${aberta.aprovado_nome} em ${dataHoraBr(aberta.aprovado_em)}` : ""}
                </DialogDescription>
              </DialogHeader>
              {aberta.descricao && <p className="text-sm text-muted-foreground">{aberta.descricao}</p>}
              {aberta.ultimo_erro && (
                <Card className="flex items-start gap-2 border-destructive/40 bg-destructive/10 p-3 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><span>{aberta.ultimo_erro}. O Hub confere de novo a cada hora.</span>
                </Card>
              )}
              <div className="flex flex-wrap gap-2">
                {["rascunho", "aguardando_aprovacao"].includes(aberta.status) && <Button variant="outline" size="sm" disabled={agindo} onClick={() => editar(aberta)}>Editar</Button>}
                {aberta.status === "rascunho" && <Button size="sm" disabled={agindo} onClick={() => agir("enviar_aprovacao", aberta)}>Enviar para aprovação</Button>}
                {aberta.status === "rascunho" && <Button variant="outline" size="sm" disabled={agindo} onClick={() => setConfirmar({ acao: "excluir", campanha: aberta, titulo: "Excluir rascunho?", texto: "O rascunho e seus produtos serão apagados." })}>Excluir</Button>}
                {aberta.status === "aguardando_aprovacao" && podeGerir && (
                  <Button size="sm" disabled={agindo} onClick={() => setConfirmar({
                    acao: "aprovar", campanha: aberta, titulo: "Aprovar e programar a campanha?",
                    texto: `O Hub vai enviar os preços para a Administração de Preço em Lote do VR${config.vr_usuario_nome ? ` (usuário ${config.vr_usuario_nome})` : ""} em ${dataBr(aberta.data_inicio)} às ${config.hora_programacao}h e o lote de retorno em ${dataBr(somarDias(aberta.data_fim, 1))}. O preço muda quando o lote for efetivado no VR.${config.etiqueta_eletronica ? "" : " Esta loja não tem etiqueta eletrônica: as etiquetas de papel precisam ser trocadas no início e no retorno."}`,
                  })}>Aprovar</Button>
                )}
                {aberta.status === "aguardando_aprovacao" && podeGerir && <Button variant="outline" size="sm" disabled={agindo} onClick={() => agir("devolver", aberta)}>Devolver para ajuste</Button>}
                {(EM_ANDAMENTO as string[]).includes(aberta.status) && <Button variant="outline" size="sm" disabled={agindo} onClick={() => agir("conferir", aberta)}><RefreshCw className={`mr-2 h-4 w-4 ${agindo ? "animate-spin" : ""}`} /> Conferir lote e preços no VR agora</Button>}
                {["rascunho", "aguardando_aprovacao", ...EM_ANDAMENTO].includes(aberta.status) && !aberta.cancelado_em && podeGerir && (
                  <Button variant="destructive" size="sm" disabled={agindo} onClick={() => setConfirmar({
                    acao: "cancelar", campanha: aberta, titulo: "Cancelar a campanha e retornar os preços?",
                    texto: "O que ainda não foi efetivado é retirado do lote agora. Para o que já está valendo, o Hub envia agora o lote de retorno: o preço volta assim que alguém efetivar esse lote no VR.",
                  })}>Reversão emergencial / cancelar</Button>
                )}
                {["erro_integracao", "erro_retorno", "executada_parcialmente", ...EM_ANDAMENTO].includes(aberta.status) && podeGerir && itensAberta?.some((i) => i.status === "erro" || i.status === "erro_retorno") && (
                  <Button variant="outline" size="sm" disabled={agindo} onClick={() => agir("tentar_de_novo", aberta)}>Tentar de novo os itens com erro</Button>
                )}
                <Button variant="outline" size="sm" onClick={() => reaproveitar(aberta)}>Reaproveitar produtos</Button>
                <Button variant="outline" size="sm" onClick={exportarCampanha} disabled={!itensAberta?.length}><Download className="mr-2 h-4 w-4" /> Excel</Button>
              </div>
              {itensAberta && !["rascunho", "aguardando_aprovacao"].includes(aberta.status) && (
                <ResultadoCampanha storeId={aberta.store_id} nome={aberta.nome} inicio={aberta.data_inicio} fim={aberta.data_fim} itens={itensAberta} />
              )}
              {!itensAberta ? <Skeleton className="h-40 w-full" /> : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="p-2 text-left">Código</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Custo</th>
                        <th className="p-2 text-right">Preço original</th><th className="p-2 text-right">Programado</th><th className="p-2 text-right">Aumento %</th>
                        <th className="p-2 text-right">Margem orig.</th><th className="p-2 text-right">Margem prog.</th><th className="p-2 text-right">Último no ERP</th>
                        <th className="p-2 text-right">Retorno</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Observação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itensAberta.map((i) => {
                        const s = simular({ precoAtual: Number(i.preco_original), precoProgramado: Number(i.preco_programado), custo: i.custo === null ? null : Number(i.custo) });
                        return (
                          <tr key={i.id} className="border-t border-border">
                            <td className="p-2">{i.codigo}</td>
                            <td className="max-w-[260px] truncate p-2" title={i.descricao ?? ""}>{i.descricao}</td>
                            <td className="p-2 text-right">{brl(i.custo)}</td>
                            <td className="p-2 text-right">{brl(Number(i.preco_original))}</td>
                            <td className="p-2 text-right font-medium">{brl(Number(i.preco_programado))}</td>
                            <td className="p-2 text-right">{pct(s.aumentoPct)}</td>
                            <td className="p-2 text-right">{fmtMargem(s.margemOriginal)}</td>
                            <td className="p-2 text-right">{fmtMargem(s.margemProgramada)}</td>
                            <td className="p-2 text-right" title={i.conferido_em ? `lido em ${dataHoraBr(i.conferido_em)}` : ""}>{brl(i.preco_erp_ultimo)}</td>
                            <td className="p-2 text-right">{brl(i.preco_retorno_aplicado ?? i.preco_retorno_definido ?? i.preco_erp_antes)}</td>
                            <td className="p-2"><Selo tom={STATUS_ITEM[i.status].tom}>{STATUS_ITEM[i.status].rotulo}</Selo></td>
                            <td className="max-w-[260px] p-2 text-muted-foreground">{i.observacao}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmar} onOpenChange={(v) => { if (!v) setConfirmar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmar?.titulo}</AlertDialogTitle>
            <AlertDialogDescription>{confirmar?.texto}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={agindo}>Voltar</AlertDialogCancel>
            <AlertDialogAction disabled={agindo} onClick={(e) => { e.preventDefault(); if (confirmar) agir(confirmar.acao, confirmar.campanha); }}>{agindo ? "Aguarde…" : "Confirmar"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ClientLayout>
  );
}
