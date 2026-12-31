import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, FileText, Info, RefreshCw, Search } from "lucide-react";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { supabase } from "@/integrations/supabase/client";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { salvarWorkbook } from "@/lib/exportBranding";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { NOME_REGIME_HOJE, lerApoio, lerConfig, type ApoioFiscal } from "@/lib/pricingTributario";
import { gerarBlocoH } from "@/lib/blocoH";
import { DESC_EST, gerarF150, linhasF150 } from "@/lib/f150";
import { PERIODOS_DINAMICO, PERIODO_DINAMICO_PADRAO, carregarEstoqueDinamicoInventario, periodoValido, type ResultadoDinamico } from "@/lib/estoqueDinamicoInventario";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ALIQUOTA_CREDITO, BASES_QUANTIDADE, CUSTOS, DATAS_INVENTARIO, NOME_SITUACAO, dataDeInventarioPara, dataInicialDaTela, ehDataDeInventario, PARCELAS, REGIMES_CREDITO, TODOS,
  creditoPorDepartamento, filtrarInventario, filtrosInventarioIniciais, lerNotas, linhasLivro, linhasMemoria, linhasMemoriaNotas, linhasPendencias, montarInventario, montarUnidades, resumirInventario,
  type BaseQuantidade, type CustoBase, type EstoqueDinamico, type FiltrosInventario, type ItemInventario, type NotasPorProduto, type RegimeCredito, type Situacao,
} from "@/lib/inventarioAbertura";
import { linhasControle, linhasDepartamento, linhasEmpresa, controleVazio, type ControleCredito, type LojaEmpresa } from "@/lib/inventarioFechamento";
import { carregarControle, lerInventarioSalvo, lojasDoMesmoGrupo, salvarControle, type ControleLido, type LeituraSalva } from "@/lib/inventarioFechamentoDados";
import EmpresaCard from "@/components/inventario/EmpresaCard";
import ControleCreditoCard from "@/components/inventario/ControleCreditoCard";
import EstudoPdfDialog from "@/components/inventario/EstudoPdfDialog";
import InventarioAbas from "@/components/inventario/InventarioAbas";
import { montarEstudo } from "@/lib/inventarioEstudo";
import { baixarEstudoPdf } from "@/lib/inventarioEstudoPdf";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const RELATORIO = "inventario_abertura";
const brl = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const hojeBrasilia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const fmtNcm = (n: string) => (n.length === 8 ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : n || "—");
const chaveLocal = (storeId: string) => `inventario_abertura:${storeId}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabelaConfig = () => (supabase as any).from("pricing_tributario_config");

const corSituacao: Record<Situacao, string> = {
  ELEGIVEL: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  CONFERIR: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  FORA: "bg-muted text-muted-foreground border-border",
};
const POR_PAGINA = 100;

export default function InventarioAbertura() {
  const { user, isGlobalAdmin } = useAuth();
  const { permiteDept } = useDepartamentosPermitidos();
  const hoje = useMemo(() => hojeBrasilia(), []);

  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  // Antes de 31/12 a tela serve de preparação: mostra a posição de hoje. Depois, abre no último inventário vencido.
  const [data, setData] = useState(dataInicialDaTela(hoje));
  const [regime, setRegime] = useState<RegimeCredito>("PRESUMIDO");
  const [custoBase, setCustoBase] = useState<CustoBase>("SEM_IMPOSTO");
  // Itens "Confirmar" (pontos em disputa) entram ou não no registro F150.
  const [incluirConferir, setIncluirConferir] = useState(false);

  const [bruto, setBruto] = useState<unknown[] | null>(null);
  const [apoio, setApoio] = useState<Partial<ApoioFiscal>>({});
  const [unidades, setUnidades] = useState<Map<string, Record<string, unknown>> | undefined>(undefined);
  // Notas de compra que cobrem o estoque; null enquanto a consulta inventario_notas não tiver sido lida.
  const [notas, setNotas] = useState<NotasPorProduto | null>(null);
  const [semConsultaNotas, setSemConsultaNotas] = useState(false);
  // Motivo devolvido pela loja quando a consulta das notas existe mas falha (demora, erro no banco).
  const [erroNotas, setErroNotas] = useState<string | null>(null);
  // Outras lojas da mesma empresa somadas no total, com a leitura salva de cada uma (null = sem leitura).
  const [empresaIds, setEmpresaIds] = useState<string[]>([]);
  const [leiturasEmpresa, setLeiturasEmpresa] = useState<Map<string, LeituraSalva | null>>(new Map());
  const [carregandoEmpresa, setCarregandoEmpresa] = useState(false);
  const cargaEmpresa = useRef(0);
  const lojaAtual = useRef("");
  // Controle mensal do uso das 12 parcelas do crédito.
  const [controle, setControle] = useState<ControleCredito>(controleVazio);
  const [infoControle, setInfoControle] = useState<Omit<ControleLido, "controle"> & { erro?: string }>({ origem: "novo", salvoEm: null });
  const [controlePendente, setControlePendente] = useState(false);
  const [salvandoControle, setSalvandoControle] = useState(false);
  const [codCta, setCodCta] = useState("");
  const [baseQtd, setBaseQtd] = useState<BaseQuantidade>("SISTEMA");
  const [diasDinamico, setDiasDinamico] = useState<number>(PERIODO_DINAMICO_PADRAO);
  const [dinamico, setDinamico] = useState<EstoqueDinamico | null>(null);
  const [infoDinamico, setInfoDinamico] = useState<{ r?: ResultadoDinamico; erro?: string } | null>(null);
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null);
  const [carregandoDinamico, setCarregandoDinamico] = useState(false);
  const cargaDinamico = useRef(0);
  const [comCadastro, setComCadastro] = useState(true);
  const [consultado, setConsultado] = useState<{ data: string; em: string | null; salvo: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const carga = useRef(0);
  const [filtros, setFiltros] = useState<FiltrosInventario>(filtrosInventarioIniciais);
  const [pagina, setPagina] = useState(1);
  const [estudoAberto, setEstudoAberto] = useState(false);

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  // A loja só é consultada pelo botão Atualizar. Ao abrir, mostra apenas o que já estiver salvo.
  const carregar = async (sid: string, dia: string, naLoja: boolean) => {
    if (!sid || !dia) return;
    const id = ++carga.current;
    setLoading(true); setAviso(null);
    try {
      const { data: c } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", sid).maybeSingle();
      if (id !== carga.current) return;
      const modo = naLoja ? { forcar: true } : { apenasSalvos: true };
      const parametros = { loja: (c as { codigo_loja?: string | null } | null)?.codigo_loja || 0, data: dia };
      const r = await chamarRelatorio(sid, RELATORIO, parametros, modo);
      if (id !== carga.current) return;
      const msg = avisoRelatorio(r);
      if (msg) {
        if (naLoja) setAviso(r.indisponivel ? "A consulta inventario_abertura ainda não foi instalada na ponte desta loja." : msg);
        return;
      }
      const novoApoio: Partial<ApoioFiscal> = {};
      const pc = await chamarRelatorio(sid, "pricing_tributario_piscofins", {}, modo);
      if (!avisoRelatorio(pc) && pc.dados.length) novoApoio.pisCofins = lerApoio(pc.dados);
      // NCM em tabela à parte (WebSac, ou VR com id_ncm): opcional.
      const amostra = r.dados.slice(0, 200).map((l) => {
        const f = (l as { fiscal?: unknown })?.fiscal;
        try { return (typeof f === "string" ? JSON.parse(f) : f) as Record<string, unknown> | null; } catch { return null; }
      });
      if (amostra.some((f) => f && (f.id_ncm != null || f.codncm != null) && f.ncm1 == null && f.ncm == null)) {
        const n = await chamarRelatorio(sid, "pricing_tributario_ncm", {}, modo);
        if (!avisoRelatorio(n) && n.dados.length) novoApoio.ncm = lerApoio(n.dados);
      }
      // Unidades do ERP (opcional): sem elas o Bloco H sai com UN.
      const un = await chamarRelatorio(sid, "inventario_abertura_unidades", {}, modo);
      const temUn = !avisoRelatorio(un) && un.dados.length > 0;
      // No WebSac a embalagem aponta para a unidade, que fica em outra tabela.
      const apontaUnidade = temUn && un.dados.slice(0, 20).some((l) => /codunidade/.test(JSON.stringify(l)));
      const ub = apontaUnidade ? await chamarRelatorio(sid, "inventario_abertura_unidades_base", {}, modo) : null;
      // Notas que cobrem o estoque (opcional): sem a consulta, vale só a última nota de cada item.
      const nt = await chamarRelatorio(sid, "inventario_notas", parametros, modo);
      const erroNotas = avisoRelatorio(nt);
      if (id !== carga.current) return;
      setNotas(erroNotas ? null : lerNotas(nt.dados, novoApoio.pisCofins));
      setSemConsultaNotas(naLoja && !!erroNotas && nt.indisponivel);
      setErroNotas(naLoja && erroNotas && !nt.indisponivel ? (nt.offline ? "a loja não respondeu" : erroNotas) : null);
      setUnidades(montarUnidades(temUn ? lerApoio(un.dados) : undefined, ub && !avisoRelatorio(ub) && ub.dados.length ? lerApoio(ub.dados) : undefined));
      setApoio(novoApoio);
      setBruto(r.dados);
      setConsultado({ data: dia, em: r.atualizadoEm ?? null, salvo: !!r.doCache });
      setPagina(1);
    } finally {
      if (id === carga.current) setLoading(false);
    }
  };

  // Regime: o que foi escolhido nesta tela; sem escolha, o regime salvo no Pricing Tributário.
  const carregarOpcoes = async (sid: string) => {
    let local: { regime?: RegimeCredito; custoBase?: CustoBase; codCta?: string; baseQtd?: BaseQuantidade; diasDinamico?: number; empresa?: string[] } = {};
    try { local = JSON.parse(localStorage.getItem(chaveLocal(sid)) ?? "{}") ?? {}; } catch { local = {}; }
    // Lojas da empresa: o que foi marcado nesta tela; sem marcação, as lojas do mesmo grupo cadastrado no Hub.
    const permitidas = new Set(lojas.map((l) => l.id));
    if (Array.isArray(local.empresa)) setEmpresaIds(local.empresa.filter((id) => typeof id === "string" && id !== sid && permitidas.has(id)));
    else lojasDoMesmoGrupo(sid).then((ids) => { if (sid === lojaAtual.current) setEmpresaIds(ids.filter((id) => permitidas.has(id))); });
    carregarControle(sid).then((c) => { if (sid === lojaAtual.current) { setControle(c.controle); setInfoControle({ origem: c.origem, salvoEm: c.salvoEm }); setControlePendente(false); } });
    setCodCta(typeof local.codCta === "string" ? local.codCta : "");
    setBaseQtd(local.baseQtd === "DINAMICO" ? "DINAMICO" : "SISTEMA");
    setDiasDinamico(periodoValido(local.diasDinamico));
    if (local.custoBase && CUSTOS.some((c) => c.valor === local.custoBase)) setCustoBase(local.custoBase);
    if (local.regime && REGIMES_CREDITO.some((r) => r.valor === local.regime)) { setRegime(local.regime); return; }
    const { data: cfg } = await tabelaConfig().select("config").eq("store_id", sid).maybeSingle();
    setRegime(lerConfig(cfg?.config ?? null).regime);
  };
  const guardar = (parte: { regime?: RegimeCredito; custoBase?: CustoBase; codCta?: string; baseQtd?: BaseQuantidade; diasDinamico?: number; empresa?: string[] }) => {
    const novo = { regime, custoBase, codCta, baseQtd, diasDinamico, empresa: empresaIds, ...parte };
    if (parte.empresa) setEmpresaIds(parte.empresa);
    if (parte.diasDinamico) setDiasDinamico(parte.diasDinamico);
    if (parte.baseQtd) setBaseQtd(parte.baseQtd);
    if (parte.codCta !== undefined) setCodCta(parte.codCta);
    if (parte.regime) setRegime(parte.regime);
    if (parte.custoBase) setCustoBase(parte.custoBase);
    try { if (storeId) localStorage.setItem(chaveLocal(storeId), JSON.stringify(novo)); } catch { /* navegador sem armazenamento */ }
  };

  useEffect(() => {
    lojaAtual.current = storeId;
    setBruto(null); setConsultado(null); setAviso(null); setFiltros(filtrosInventarioIniciais); setApoio({}); setUnidades(undefined); setNotas(null); setSemConsultaNotas(false); setErroNotas(null); setDinamico(null); setInfoDinamico(null); setProgresso(null);
    setEmpresaIds([]); setLeiturasEmpresa(new Map()); setControle(controleVazio()); setInfoControle({ origem: "novo", salvoEm: null }); setControlePendente(false);
    cargaDinamico.current += 1; setCarregandoDinamico(false);
    if (storeId) { carregarOpcoes(storeId); carregar(storeId, data, false); }
    return () => { carga.current += 1; };
    // Só a troca de loja relê o que está salvo; mudar a data espera o Atualizar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // Estoque dinâmico: compras do período menos as vendas desde a primeira entrada do período, até ontem.
  // Só carrega quando a opção é escolhida; os dias de venda que faltam no Hub são buscados na loja.
  useEffect(() => {
    if (baseQtd !== "DINAMICO" || !storeId || !bruto || dinamico) return;
    const id = ++cargaDinamico.current;
    setCarregandoDinamico(true); setProgresso(null); setInfoDinamico(null);
    carregarEstoqueDinamicoInventario(storeId, {
      dias: diasDinamico,
      continua: () => id === cargaDinamico.current,
      aoProgredir: (feitos, total) => { if (id === cargaDinamico.current) setProgresso({ feitos, total }); },
    })
      .then((r) => { if (id === cargaDinamico.current) { setInfoDinamico({ r }); setDinamico(r.estoque); setCarregandoDinamico(false); } })
      .catch((e) => { if (id === cargaDinamico.current) { setInfoDinamico({ erro: e instanceof Error ? e.message : String(e) }); setDinamico(new Map()); setCarregandoDinamico(false); } });
    // Sem limpeza aqui: gravar o resultado refaz este efeito, e cancelar nesse momento deixaria a
    // tela presa em "calculando". Quem cancela é a troca de loja ou de opção.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trocar o período zera `dinamico`, o que já refaz a carga
  }, [baseQtd, storeId, bruto, dinamico]);

  // Total da empresa: lê só o que já está salvo no Hub das outras lojas marcadas, uma por vez.
  const chaveEmpresa = empresaIds.join(",");
  const dataConsultada = consultado?.data ?? "";
  useEffect(() => {
    const id = ++cargaEmpresa.current;
    if (!storeId || !dataConsultada || !empresaIds.length) { setLeiturasEmpresa(new Map()); setCarregandoEmpresa(false); return; }
    setCarregandoEmpresa(true);
    (async () => {
      const lidas = new Map<string, LeituraSalva | null>();
      for (const sid of empresaIds) {
        const l = await lerInventarioSalvo(sid, dataConsultada).catch(() => null);
        if (id !== cargaEmpresa.current) return;
        lidas.set(sid, l);
      }
      setLeiturasEmpresa(lidas); setCarregandoEmpresa(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chaveEmpresa resume empresaIds
  }, [storeId, chaveEmpresa, dataConsultada]);

  const usaDinamico = baseQtd === "DINAMICO" && !!dinamico;
  const itens = useMemo(
    () => montarInventario(bruto ?? [], regime, custoBase, apoio, usaDinamico ? dinamico! : undefined, notas ?? undefined).filter((i) => permiteDept(i.m1)),
    [bruto, regime, custoBase, apoio, permiteDept, usaDinamico, dinamico, notas],
  );
  const resumo = useMemo(() => resumirInventario(itens), [itens]);
  const filtrados = useMemo(() => filtrarInventario(itens, filtros).sort((a, b) => b.credito - a.credito || b.valor - a.valor), [itens, filtros]);
  const grafico = useMemo(() => creditoPorDepartamento(itens).slice(0, 20), [itens]);
  const departamentos = useMemo(() => [...new Set(itens.map((i) => i.m1))].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);
  const setF = (parte: Partial<FiltrosInventario>) => { setFiltros((f) => ({ ...f, ...parte })); setPagina(1); };
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const nomeRegime = REGIMES_CREDITO.find((r) => r.valor === regime)?.nome ?? "";
  const ehPrevia = !!consultado && !ehDataDeInventario(consultado.data);
  const dataOficial = dataDeInventarioPara(consultado?.data ?? data);
  const semCredito = regime === "SIMPLES";
  const outrasLojas = useMemo(() => lojas.filter((l) => l.id !== storeId), [lojas, storeId]);
  const lojasEmpresa = useMemo<LojaEmpresa[]>(() => [
    { storeId, nome: nomeLoja, resumo, lidoEm: consultado?.em ?? null, semNotas: !notas },
    ...empresaIds.map((sid) => {
      const l = leiturasEmpresa.get(sid);
      const r = l ? resumirInventario(montarInventario(l.bruto, regime, custoBase, l.apoio, undefined, l.notas ?? undefined).filter((i) => permiteDept(i.m1))) : null;
      return { storeId: sid, nome: lojas.find((x) => x.id === sid)?.name ?? sid, resumo: r, lidoEm: l?.lidoEm ?? null, semNotas: !l?.notas };
    }),
  ], [storeId, nomeLoja, resumo, consultado, notas, empresaIds, leiturasEmpresa, regime, custoBase, permiteDept, lojas]);
  const gravarControle = async () => {
    if (!storeId) return;
    setSalvandoControle(true);
    const r = await salvarControle(storeId, controle, user?.id);
    setInfoControle(r); setControlePendente(false); setSalvandoControle(false);
  };

  // O arquivo é montado com TODOS os itens da loja, não só com os filtrados na tela.
  const blocoH = useMemo(
    () => (consultado ? gerarBlocoH(itens, { data: consultado.data, codCta, incluirCadastro: comCadastro, unidades }) : null),
    [itens, consultado, codCta, comCadastro, unidades],
  );
  const baixarBlocoH = () => {
    if (!blocoH || !consultado) return;
    const url = URL.createObjectURL(new Blob([blocoH.texto], { type: "text/plain;charset=us-ascii" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `BlocoH_${consultado.data.replace(/-/g, "")}_${nomeLoja.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_")}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  // Registro F150 da EFD-Contribuições: montado com TODOS os itens da loja, como o Bloco H.
  const f150 = useMemo(
    () => (consultado && !semCredito ? gerarF150(itens, { regime, incluirConferir, codCta }) : null),
    [itens, consultado, semCredito, regime, incluirConferir, codCta],
  );
  const baixarF150 = () => {
    if (!f150 || !consultado) return;
    const url = URL.createObjectURL(new Blob([f150.texto], { type: "text/plain;charset=us-ascii" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `F150_estoque_abertura_${nomeLoja.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_")}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const cobertura = useMemo(() => {
    const c = { total: 0, parcial: 0, semNota: 0, semChave: 0 };
    for (const i of itens) {
      if (i.qtdCoberta === null || i.quantidade <= 0) continue;
      if (i.qtdCoberta >= i.quantidade) c.total += 1; else if (i.qtdCoberta > 0) c.parcial += 1; else c.semNota += 1;
      if (i.notas.some((u) => !u.chave)) c.semChave += 1;
    }
    return c;
  }, [itens]);

  const exportar = () => {
    if (!itens.length || !consultado) return;
    const wb = XLSX.utils.book_new();
    const aba = (nome: string, linhas: Record<string, unknown>[], larguras: number[]) => {
      const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ "Sem itens": "" }]);
      ws["!cols"] = larguras.map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    aba("Inventário", linhasLivro(itens), [10, 15, 44, 11, 14, 12, 14, 14, 20, 26]);
    aba("Por departamento", linhasDepartamento(itens), [30, 16, 18, 20, 16, 14, 18, 18, 18]);
    if (empresaIds.length) aba("Empresa", linhasEmpresa(lojasEmpresa), [34, 16, 18, 20, 16, 14, 18, 60]);
    aba("Memória do crédito", linhasMemoria(itens), [10, 44, 11, 16, 14, 50, 12, 14, 14, 14, 14, 12, 12, 34]);
    if (notas) aba("Notas do estoque", linhasMemoriaNotas(itens), [10, 15, 44, 11, 14, 50, 13, 13, 12, 7, 48, 12, 34, 16, 12, 12, 12, 14, 14, 14]);
    aba("Pendências", linhasPendencias(itens), [10, 15, 44, 20, 12, 12, 11, 70]);
    if (f150 && f150.linhas.length) aba("F150", linhasF150(f150), [6, 12, 14, 14, 14, 14, 8, 9, 12, 10, 11, 14, 9, 44, 8, 14, 20, 22]);
    if (controle.creditoApropriado > 0) aba("Controle mensal", linhasControle(controle), [10, 12, 16, 14, 14, 16, 50]);
    salvarWorkbook(wb, `Inventário ${dataBr(consultado.data)} ${nomeLoja}`, [
      ["Data do inventário", dataBr(consultado.data)],
      ["Regime", nomeRegime],
      ["Custo usado", CUSTOS.find((c) => c.valor === custoBase)?.nome ?? ""],
      ["Quantidade", usaDinamico ? `Estoque dinâmico (compras dos últimos ${diasDinamico} dias) em ${resumo.comDinamico} itens; estoque do sistema nos demais` : "Estoque do sistema"],
      ["Notas de compra", notas ? `Estoque coberto pelas notas da mais recente para a mais antiga: ${cobertura.total} itens cobertos, ${cobertura.parcial} em parte, ${cobertura.semNota} sem nota (aba Notas do estoque)` : "Só a última nota de cada item"],
      ["Valor do inventário", brl(resumo.valorInventario)],
      ["Crédito de CBS (itens confirmados)", brl(resumo.creditoElegivel)],
      ["Crédito a confirmar", brl(resumo.creditoConferir)],
      ...(f150 && f150.linhas.length ? [["Registro F150", `${incluirConferir ? "Com" : "Sem"} os itens a confirmar: base ${brl(f150.base)}, parcela mensal ${brl(f150.parcela)}, crédito ${brl(f150.credito)} (aba F150)`] as [string, string]] : []),
    ]);
  };

  // Estudo em PDF: só apresenta os itens e o resumo já calculados acima, sem outra regra de crédito.
  const gerarEstudo = (contar: ItemInventario[], negativos: ItemInventario[], logo: string | null) => {
    if (!itens.length || !consultado) return;
    baixarEstudoPdf(montarEstudo(itens, resumo, {
      loja: nomeLoja, data: consultado.data, dataInventario: dataOficial, consultadoEm: consultado.em,
      regimeNome: nomeRegime, criterioValor: CUSTOS.find((c) => c.valor === custoBase)?.nome ?? "",
      quantidadeNome: usaDinamico ? `estoque dinâmico em ${resumo.comDinamico.toLocaleString("pt-BR")} itens, estoque do sistema nos demais` : "estoque do sistema",
      semCredito, contar, negativos,
    }), logo);
    setEstudoAberto(false);
  };

  return (
    <ClientLayout storeName={nomeLoja}>
      <EstudoPdfDialog open={estudoAberto} onOpenChange={setEstudoAberto} itens={itens} onGerar={gerarEstudo} />
      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Inventário de 31/12</h1>
          <p className="text-sm text-muted-foreground">
            Posição de estoque para o Bloco H e para o crédito presumido de CBS sobre o estoque de abertura: o que acertar antes da contagem, quanto vale o inventário e quanto dele vira crédito.
          </p>
        </div>
        <InventarioAbas />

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
              <Label className="text-xs text-muted-foreground">Regime em 2027</Label>
              <Select value={regime} onValueChange={(v) => guardar({ regime: v as RegimeCredito })}>
                <SelectTrigger className="h-9 w-[290px]" aria-label="Regime em 2027"><SelectValue /></SelectTrigger>
                <SelectContent>{REGIMES_CREDITO.map((r) => <SelectItem key={r.valor} value={r.valor}>{r.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Valor do item</Label>
              <Select value={custoBase} onValueChange={(v) => guardar({ custoBase: v as CustoBase })}>
                <SelectTrigger className="h-9 w-[330px]" aria-label="Valor do item"><SelectValue /></SelectTrigger>
                <SelectContent>{CUSTOS.map((c) => <SelectItem key={c.valor} value={c.valor}>{c.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Quantidade</Label>
              <Select value={baseQtd} onValueChange={(v) => { cargaDinamico.current += 1; setCarregandoDinamico(false); if (v === "DINAMICO") setDinamico(null); guardar({ baseQtd: v as BaseQuantidade }); }}>
                <SelectTrigger className="h-9 w-[280px]" aria-label="Quantidade"><SelectValue /></SelectTrigger>
                <SelectContent>{BASES_QUANTIDADE.map((b) => <SelectItem key={b.valor} value={b.valor}>{b.nome}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {baseQtd === "DINAMICO" && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Compras consideradas</Label>
                <Select value={String(diasDinamico)} onValueChange={(v) => { cargaDinamico.current += 1; setCarregandoDinamico(false); setDinamico(null); guardar({ diasDinamico: Number(v) }); }}>
                  <SelectTrigger className="h-9 w-[170px]" aria-label="Compras consideradas no estoque dinâmico"><SelectValue /></SelectTrigger>
                  <SelectContent>{PERIODOS_DINAMICO.map((d) => <SelectItem key={d} value={String(d)}>Últimos {d} dias</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="inv-data" className="text-xs text-muted-foreground">Posição em</Label>
              <Input id="inv-data" type="date" className="h-9 w-[150px]" value={data} max={hoje} onChange={(e) => setData(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Inventários que valem</Label>
              <div className="flex gap-1">
                {DATAS_INVENTARIO.map((d) => (
                  <Button key={d} type="button" size="sm" className="h-9" variant={data === d ? "default" : "outline"} disabled={d > hoje}
                    title={d > hoje ? `Disponível a partir de ${dataBr(d)}` : undefined} onClick={() => setData(d)}>
                    {dataBr(d)}
                  </Button>
                ))}
              </div>
            </div>
            <Button onClick={() => carregar(storeId, data, true)} disabled={loading || !storeId || !data}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Consultando…" : "Atualizar"}
            </Button>
            <Button variant="outline" onClick={exportar} disabled={!itens.length}>
              <Download className="mr-2 h-4 w-4" /> Exportar (.xlsx)
            </Button>
            <Button variant="outline" onClick={() => setEstudoAberto(true)} disabled={!itens.length || !consultado}>
              <FileText className="mr-2 h-4 w-4" /> Exportar estudo (PDF)
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Valem dois inventários, cada um contado no próprio dia: {dataBr(DATAS_INVENTARIO[0])}, exigido pelo regulamento, e {dataBr(DATAS_INVENTARIO[1])}, último dia de PIS e Cofins depois que a CBS foi adiada para 01/03/2027. Gere e guarde os dois.
            {consultado && ` · Posição de ${dataBr(consultado.data)}`}
            {consultado?.em ? ` · ${consultado.salvo ? "leitura salva em" : "consultado em"} ${dataHoraBr(consultado.em)}` : ""}
            {consultado && consultado.data !== data && <span className="ml-1 font-medium text-foreground">· A data mudou: clique em Atualizar.</span>}
          </p>
        </Card>

        {aviso && (
          <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><span>{aviso}</span>
          </Card>
        )}
        {loading && !bruto && <Skeleton className="h-64 w-full" />}
        {!loading && !bruto && !aviso && (
          <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Info className="h-4 w-4 shrink-0" /> Escolha a loja e o regime e clique em Atualizar para consultar o sistema da loja.
          </Card>
        )}

        {bruto && consultado && (
          <>
            {ehPrevia && (
              <Card className="flex items-start gap-2 border-sky-500/40 bg-sky-500/10 p-3 text-sm">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                <span>Prévia com a posição de {dataBr(consultado.data)}. Serve para acertar o cadastro e planejar a contagem; os números finais são os de {dataBr(dataOficial)}.</span>
              </Card>
            )}
            {baseQtd === "DINAMICO" && (
              <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>
                  {carregandoDinamico || !dinamico
                    ? progresso && progresso.total > 0
                      ? `Calculando o estoque dinâmico: buscando na loja as vendas de ${progresso.feitos.toLocaleString("pt-BR")} de ${progresso.total.toLocaleString("pt-BR")} dias que ainda não estavam salvos no Hub…`
                      : "Calculando o estoque dinâmico…"
                    : infoDinamico?.erro
                      ? `Não foi possível calcular o estoque dinâmico (${infoDinamico.erro}). Todos os itens seguem com o estoque do sistema.`
                      : `Estoque dinâmico em ${resumo.comDinamico.toLocaleString("pt-BR")} de ${resumo.itens.toLocaleString("pt-BR")} itens: compras de ${dataBr(infoDinamico?.r?.inicio ?? "")} a ${dataBr(infoDinamico?.r?.fim ?? "")} menos as vendas desde a primeira entrada do período, até ontem. Os demais, sem compra nesse período, seguem com o estoque do sistema.`}
                  {!carregandoDinamico && infoDinamico?.r?.desdeUltimaEntrada &&
                    " ATENÇÃO: esta loja ainda não informa a primeira entrada do período, então as vendas foram contadas só desde a ÚLTIMA entrada e o que vendeu entre uma entrada e outra não foi abatido. Publique a consulta vendas_desde_entrada na ponte para a conta sair certa."}
                  {!carregandoDinamico && infoDinamico?.r && !infoDinamico.r.consultaUnica && !infoDinamico.erro &&
                    " As vendas foram buscadas na loja dia a dia, porque a ponte desta loja ainda não tem a consulta vendas_desde_entrada, que traz tudo de uma vez."}
                  {!carregandoDinamico && infoDinamico?.r?.consultaUnica && (infoDinamico.r.semVendaLida ?? 0) > 0 &&
                    ` Em ${(infoDinamico.r.semVendaLida ?? 0).toLocaleString("pt-BR")} produtos a loja não devolveu as vendas desde a entrada; eles seguem com o estoque do sistema.`}
                  {!carregandoDinamico && infoDinamico?.r && infoDinamico.r.diasSemLeitura.length > 0 &&
                    ` A loja não devolveu as vendas de ${infoDinamico.r.diasSemLeitura.length.toLocaleString("pt-BR")} dias (o mais recente, ${dataBr(infoDinamico.r.diasSemLeitura[infoDinamico.r.diasSemLeitura.length - 1])}); produtos com entrada até esse dia ficaram sem cálculo. Para tentar de novo, troque para "Estoque do sistema" e volte para "Estoque dinâmico".`}
                  {" "}É uma estimativa: não enxerga o estoque que já existia antes da primeira entrada do período (as vendas dele são abatidas das compras, o que puxa a quantidade para baixo), nem perdas, quebras e trocas. O inventário que vale para o fisco é a contagem física de {dataBr(dataOficial)}.
                </span>
              </Card>
            )}
            {resumo.comSaldoDeAgora > 0 && consultado.data < hoje && (
              <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>{resumo.comSaldoDeAgora.toLocaleString("pt-BR")} itens não têm a posição de {dataBr(consultado.data)} gravada no sistema da loja e aparecem com o saldo de agora, que já inclui as vendas e compras posteriores.</span>
              </Card>
            )}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              {([
                ["Itens com estoque", resumo.itens.toLocaleString("pt-BR"), ""],
                ["Valor do inventário", brl(resumo.valorInventario), ""],
                ["Base que gera crédito", semCredito ? "—" : brl(resumo.baseElegivel), ""],
                [`Crédito de CBS (${ALIQUOTA_CREDITO.toLocaleString("pt-BR")}%)`, semCredito ? "—" : brl(resumo.creditoElegivel), "text-emerald-600 dark:text-emerald-400"],
                [`Parcela mensal (1/${PARCELAS})`, semCredito ? "—" : brl(resumo.parcela), ""],
                ["Crédito a confirmar", semCredito ? "—" : brl(resumo.creditoConferir), "text-amber-600 dark:text-amber-400"],
              ] as [string, string, string][]).map(([rotulo, valor, cor]) => (
                <Card key={rotulo} className="p-4">
                  <p className="text-xs text-muted-foreground">{rotulo}</p>
                  <p className={`mt-1 text-lg font-bold tabular-nums ${cor}`}>{valor}</p>
                </Card>
              ))}
            </div>
            {semCredito && (
              <p className="text-xs text-muted-foreground">Loja no Simples com a CBS dentro do DAS não tem crédito sobre o estoque. O inventário continua valendo para o Livro de Inventário e para o balanço.</p>
            )}

            {notas && (
              <p className="text-xs text-muted-foreground">
                Notas de compra: {cobertura.total.toLocaleString("pt-BR")} itens com o estoque todo coberto, {cobertura.parcial.toLocaleString("pt-BR")} cobertos em parte e {cobertura.semNota.toLocaleString("pt-BR")} sem nota nos últimos 24 meses
                {cobertura.semChave > 0 ? `; ${cobertura.semChave.toLocaleString("pt-BR")} com nota sem chave de acesso gravada` : ""}. O crédito vale só para a quantidade que tem nota. Número, série e chave de cada nota saem na aba Notas do estoque do Excel.
              </p>
            )}
            {erroNotas && (
              <p className="text-xs text-destructive">A loja não devolveu as notas de compra ({erroNotas}): a tela mostra só a última nota de cada item, sem conferir se ela cobre o estoque. Clique em Atualizar para tentar de novo.</p>
            )}
            {semConsultaNotas && (
              <p className="text-xs text-destructive">A consulta inventario_notas ainda não está na ponte desta loja: a tela mostra só a última nota de cada item, sem conferir se ela cobre o estoque.</p>
            )}

            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Acertar antes da contagem</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {([
                  ["Estoque negativo", resumo.negativos], ["Sem custo", resumo.semCusto], ["Sem NCM completo", resumo.semNcm], ["Com estoque e sem nota de compra", resumo.semNota],
                ] as [string, number][]).map(([rotulo, n]) => (
                  <div key={rotulo} className="rounded-md border border-border p-3">
                    <p className="text-xs text-muted-foreground">{rotulo}</p>
                    <p className={`mt-1 text-lg font-bold tabular-nums ${n > 0 ? "text-destructive" : ""}`}>{n.toLocaleString("pt-BR")}</p>
                  </div>
                ))}
              </div>
            </Card>

            {blocoH && (
              <Card className="p-4">
                <h2 className="text-sm font-semibold">Bloco H (arquivo para a EFD ICMS/IPI)</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Registros H001, H005, H010 e H990 com a data de {dataBr(consultado.data)} e motivo 01 (final do período). O bloco entra na escrituração de fevereiro, feita pela contabilidade; sozinho ele não é uma EFD.
                  {consultado.data === DATAS_INVENTARIO[1] && " O Bloco H da EFD ICMS/IPI é o de 31/12/2026: o arquivo desta data serve de memória do crédito de CBS."}
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="inv-cta" className="text-xs text-muted-foreground">Conta contábil do estoque (COD_CTA)</Label>
                    <Input id="inv-cta" className="h-9 w-[230px]" placeholder="Ex.: 1.1.03.01" value={codCta} onChange={(e) => guardar({ codCta: e.target.value })} />
                  </div>
                  <label className="flex h-9 items-center gap-2 text-sm">
                    <Checkbox checked={comCadastro} onCheckedChange={(v) => setComCadastro(v === true)} aria-label="Incluir o cadastro dos itens" />
                    Incluir o cadastro dos itens (0190 e 0200)
                  </label>
                  <Button onClick={baixarBlocoH} disabled={blocoH.itens === 0 || (baseQtd === "DINAMICO" && !dinamico)}>
                    <FileText className="mr-2 h-4 w-4" /> Baixar Bloco H (.txt)
                  </Button>
                </div>
                <p className="mt-3 text-sm">
                  <span className="font-semibold tabular-nums">{blocoH.itens.toLocaleString("pt-BR")}</span> itens no arquivo ({usaDinamico ? "quantidade pelo estoque dinâmico" : "quantidade pelo estoque do sistema"}), valor total <span className="font-semibold tabular-nums">{brl(blocoH.valor)}</span>.
                </p>
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {blocoH.fora.negativos + blocoH.fora.semCusto > 0 && (
                    <li className="text-destructive">Ficaram fora: {blocoH.fora.negativos.toLocaleString("pt-BR")} com estoque negativo e {blocoH.fora.semCusto.toLocaleString("pt-BR")} sem custo.</li>
                  )}
                  {blocoH.unidadePadrao > 0 && <li className="text-amber-600 dark:text-amber-400">{blocoH.unidadePadrao.toLocaleString("pt-BR")} itens saem com a unidade UN porque a unidade do cadastro não foi reconhecida.</li>}
                  {comCadastro && blocoH.semNcm > 0 && <li className="text-amber-600 dark:text-amber-400">{blocoH.semNcm.toLocaleString("pt-BR")} itens sem NCM completo no registro 0200.</li>}
                  {!codCta.trim() && <li>Sem conta contábil: o campo COD_CTA é obrigatório nos perfis A e B da EFD.</li>}
                  {ehPrevia && <li>Arquivo de prévia: a data do inventário no arquivo é {dataBr(consultado.data)}, não {dataBr(dataOficial)}.</li>}
                </ul>
              </Card>
            )}

            {f150 && (
              <Card className="p-4">
                <h2 className="text-sm font-semibold">Registro F150 (crédito de CBS na EFD-Contribuições)</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Linha pronta do registro F150, natureza 18, com o crédito do estoque de abertura dividido em 12 parcelas. Entra em uma única escrituração, de janeiro a junho de 2027. O Hub monta o registro; a transmissão da EFD é feita com o certificado digital da empresa.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <label className="flex h-9 items-center gap-2 text-sm">
                    <Switch checked={incluirConferir} onCheckedChange={setIncluirConferir} aria-label="Incluir os itens a confirmar no crédito" />
                    Incluir os itens a confirmar no crédito
                  </label>
                  <Button onClick={baixarF150} disabled={f150.linhas.length === 0}>
                    <FileText className="mr-2 h-4 w-4" /> Baixar F150 (.txt)
                  </Button>
                </div>
                {f150.linhas.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">Nenhum item gera crédito com as opções escolhidas.</p>
                ) : (
                  <>
                    <p className="mt-3 text-sm">
                      Base <span className="font-semibold tabular-nums">{brl(f150.base)}</span>, parcela mensal <span className="font-semibold tabular-nums">{brl(f150.parcela)}</span>, crédito em 12 parcelas <span className="font-semibold tabular-nums">{brl(f150.credito)}</span>.
                    </p>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="py-1 pr-3 font-medium">Descrição do estoque (DESC_EST)</th>
                            <th className="py-1 pr-3 text-right font-medium">Estoque (VL_TOT_EST)</th>
                            <th className="py-1 pr-3 text-right font-medium">Sem crédito (EST_IMP)</th>
                            <th className="py-1 pr-3 text-right font-medium">Base (VL_BC_EST)</th>
                            <th className="py-1 pr-3 text-right font-medium">Base mensal</th>
                            <th className="py-1 pr-3 text-right font-medium">PIS 1,65%</th>
                            <th className="py-1 text-right font-medium">Cofins 7,6%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {f150.linhas.map((l) => (
                            <tr key={l.descEst} className="border-b last:border-0">
                              <td className="py-1 pr-3">{l.descEst} · {DESC_EST[l.descEst] ?? ""}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{brl(l.vlTotEst)}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{brl(l.estImp)}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{brl(l.vlBcEst)}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{brl(l.vlBcMenEst)}</td>
                              <td className="py-1 pr-3 text-right tabular-nums">{brl(l.vlCredPis)}</td>
                              <td className="py-1 text-right tabular-nums">{brl(l.vlCredCofins)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                  {!incluirConferir && f150.creditoFora > 0 && <li className="text-amber-600 dark:text-amber-400">{brl(f150.creditoFora)} de crédito ficaram fora por estarem em itens a confirmar (compra com alíquota zero, bebidas frias e outros pontos em disputa).</li>}
                  {incluirConferir && resumo.creditoConferir > 0 && <li className="text-amber-600 dark:text-amber-400">O registro inclui {brl(resumo.creditoConferir)} de crédito em itens a confirmar: são pontos em disputa, com risco de glosa.</li>}
                  <li>Todo o estoque sai como nacional: o Hub não separa produtos importados, que têm cálculo próprio.</li>
                  <li>A Receita ainda não definiu se a base do crédito é o estoque de {dataBr(DATAS_INVENTARIO[0])} ou o de {dataBr(DATAS_INVENTARIO[1])}: gere o registro nas duas datas e escriture um só.</li>
                  {ehPrevia && <li>Prévia: o registro vale com o inventário de {dataBr(dataOficial)}.</li>}
                </ul>
              </Card>
            )}

            {!semCredito && grafico.length > 0 && (
              <Card className="p-4">
                <h2 className="mb-2 text-sm font-semibold">Crédito de CBS por departamento</h2>
                <div style={{ height: Math.max(140, grafico.length * 36 + 50) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={grafico} layout="vertical" margin={{ top: 4, right: 110, bottom: 4, left: 8 }}>
                      <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="nome" width={170} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval={0} />
                      <ChartTooltip cursor={{ fill: "hsl(var(--muted) / 0.4)" }} formatter={(v: number, nome: string) => [brl(v), nome]}
                        contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--popover-foreground))" }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="elegivel" name="Gera crédito" stackId="c" fill="hsl(var(--primary))" isAnimationActive={false} />
                      <Bar dataKey="conferir" name="A confirmar" stackId="c" fill="#f59e0b" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                        <LabelList position="right" valueAccessor={(d: { elegivel: number; conferir: number }) => d.elegivel + d.conferir}
                          formatter={(v: number) => brl(v)} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            )}

            {outrasLojas.length > 0 && (
              <EmpresaCard outras={outrasLojas} selecionadas={empresaIds} aoMudar={(ids) => guardar({ empresa: ids })} linhas={lojasEmpresa}
                carregando={carregandoEmpresa} dataBr={dataBr(consultado.data)} semCredito={semCredito} />
            )}

            {!semCredito && (
              <ControleCreditoCard controle={controle} aoMudar={(c) => { setControle(c); setControlePendente(true); }} aoSalvar={gravarControle}
                salvando={salvandoControle} pendente={controlePendente} info={infoControle} creditoF150={f150 && f150.linhas.length ? f150.credito : null}
                dataInventario={consultado.data} ehPrevia={ehPrevia} />
            )}

            <Card className="p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Departamento</Label>
                  <Select value={filtros.m1} onValueChange={(v) => setF({ m1: v })}>
                    <SelectTrigger className="h-9 w-[200px]" aria-label="Departamento"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value={TODOS}>Todos</SelectItem>
                      {departamentos.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Crédito</Label>
                  <Select value={filtros.situacao} onValueChange={(v) => setF({ situacao: v })}>
                    <SelectTrigger className="h-9 w-[160px]" aria-label="Crédito"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODOS}>Todos</SelectItem>
                      {Object.entries(NOME_SITUACAO).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="inv-busca" className="text-xs text-muted-foreground">Busca</Label>
                  <div className="relative">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input id="inv-busca" className="h-9 w-[230px] pl-8" placeholder="Descrição, código, EAN ou NCM" value={filtros.busca} onChange={(e) => setF({ busca: e.target.value })} />
                  </div>
                </div>
                <label className="flex h-9 items-center gap-2 text-sm"><Switch checked={filtros.soPendencias} onCheckedChange={(v) => setF({ soPendencias: v })} /> Só com pendência</label>
              </div>
            </Card>

            <Card className="p-0">
              <p className="border-b border-border p-3 text-sm text-muted-foreground">{filtrados.length.toLocaleString("pt-BR")} de {itens.length.toLocaleString("pt-BR")} itens, do maior crédito para o menor</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-left">
                      {["Código", "Descrição", "Departamento", "NCM", "PIS/Cofins hoje"].map((c) => <th key={c} className="px-2 py-2 font-semibold whitespace-nowrap">{c}</th>)}
                      {["Quantidade", "Valor unitário", "Valor total"].map((c) => <th key={c} className="px-2 py-2 text-right font-semibold whitespace-nowrap">{c}</th>)}
                      <th className="px-2 py-2 font-semibold whitespace-nowrap">Crédito</th>
                      <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Valor do crédito</th>
                      <th className="px-2 py-2 font-semibold whitespace-nowrap">{notas ? "Notas que cobrem o estoque" : "Última nota"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.length === 0 && (
                      <tr><td colSpan={11} className="p-6 text-center text-sm text-muted-foreground">{itens.length === 0 ? "A loja não devolveu produtos com estoque." : "Nenhum item nos filtros escolhidos."}</td></tr>
                    )}
                    {visiveis.map((i: ItemInventario) => (
                      <tr key={i.uid} className="border-b border-border/60 hover:bg-muted/40">
                        <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{i.codigo}</td>
                        <td className="px-2 py-1.5 min-w-[240px]">
                          <span className="font-medium">{i.descricao}</span>
                          {i.pendencias.map((p) => (
                            <span key={p} className="mt-0.5 flex items-start gap-1 text-[11px] text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{p}</span>
                          ))}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{i.m1}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{fmtNcm(i.ncm)}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {NOME_REGIME_HOJE[i.regimeHoje]}
                          {i.origemHoje !== "erp" && <span className="ml-1 text-[10px] text-muted-foreground">{i.origemHoje === "ncm" ? "pelo NCM" : "sem cadastro"}</span>}
                        </td>
                        <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${i.quantidade < 0 ? "text-destructive font-semibold" : ""}`}>
                          {qtd(i.quantidade)}{i.dinamico && <span className="ml-1 text-[10px] text-muted-foreground">dinâmico</span>}{i.saldoDeAgora && consultado.data < hoje && <span className="ml-1 text-[10px] text-muted-foreground">hoje</span>}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.custo)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.valor)}</td>
                        <td className="px-2 py-1.5 min-w-[200px]">
                          <Badge variant="outline" className={corSituacao[i.situacao]}>{NOME_SITUACAO[i.situacao]}</Badge>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">{i.motivo}</span>
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap font-semibold">{i.credito > 0 ? brl(i.credito) : "—"}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {i.qtdCoberta !== null && i.quantidade > 0 ? (
                            <>
                              {i.notas.slice(0, 3).map((u) => (
                                <span key={`${u.idNota}-${u.numero}`} className="block" title={u.chave ? `Chave ${u.chave}` : "Nota sem chave de acesso gravada"}>
                                  {u.numero || u.idNota}<span className="ml-1 text-muted-foreground">{dataBr(u.data)} · {u.qtdUsada.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} de {u.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}</span>
                                </span>
                              ))}
                              {i.notas.length > 3 && <span className="block text-muted-foreground">mais {i.notas.length - 3} notas</span>}
                              {i.qtdCoberta < i.quantidade && <span className="block text-destructive">{(i.quantidade - i.qtdCoberta).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} sem nota</span>}
                            </>
                          ) : i.ultimaNota ? <>{i.ultimaNota}<span className="ml-1 text-muted-foreground">{dataBr(i.ultimaEntrada)}</span></> : "—"}
                        </td>
                      </tr>
                    ))}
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
              Apoio para a contagem e para a memória de cálculo. O arquivo do Bloco H precisa usar os mesmos códigos de item e unidades da EFD da loja, e o crédito é escriturado pela contabilidade; itens importados, autopeças e os marcados como "Confirmar" precisam da decisão do contador.
            </p>
          </>
        )}
      </div>
    </ClientLayout>
  );
}
