import { fmtMargem } from "@/lib/formatoMargem";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { saveSelectedStore } from "@/lib/selectedStore";
import { chamarRelatorio, avisoRelatorio, pick as col, num } from "@/lib/vrReport";
import { comprasAgrupadas, detalharComprasVendas, consultarProdutosCompras } from "@/lib/comprasDetalhe";
import { completarDepartamentos } from "@/lib/comprasDepartamentos";
import { totalizarHistoricoCompras } from "@/lib/comprasHistorico";
import { descontarComprasPorDepartamento, descontarComprasPorProduto, lerTransferencias, notaTransferencias } from "@/lib/transferencias";
import { useNavigate } from "react-router-dom";
import {
  ShoppingCart, TrendingUp, TrendingDown, Wallet, Target, Download, Wand2, Save, RefreshCw, Info,
  ChevronRight, ChevronDown,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
  LabelList, LineChart, Line, Legend, CartesianGrid,
} from "recharts";
import * as XLSX from "xlsx";
import { salvarWorkbook } from "@/lib/exportBranding";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import ClientLayout from "@/components/ClientLayout";
import { useToast } from "@/hooks/use-toast";
import BotaoFotoTela from "@/components/BotaoFotoTela";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { carregarBaseCatalogo } from "@/lib/catalogoProdutos";
import { CartProgressOverlay } from "@/components/CartProgress";
import { useAutoRefresh } from "@/hooks/useSaasConfig";
import { mercadologicoNivel1, mercadologicoNivel2, mercadologicoNivel3 } from "@/lib/mercadologico";


interface Store { id: string; name: string }

/** Linha do relatorio compras_vendas_produto (abertura ate produto). */
interface ProdLinha {
  departamento: string;
  secao: string;
  subgrupo: string;
  codigo: string;
  descricao: string;
  ean: string;
  venda: number;
  cmv: number;
  compra: number;
}

const MONTHS = ["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const NIVEL_LABEL: Record<string, string> = {
  nivel1: "Nível 1 (Departamento)",
  nivel2: "Nível 2 (Grupo)",
  nivel3: "Nível 3 (Subgrupo)",
  produto: "Produto",
};

const fmtBRL = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtPct = (v: number, d = 1) => `${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
const fmtNum = (v: number, d = 0) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

const mercadologico1 = mercadologicoNivel1;

// Chave de comparacao de departamento: sem acento, sem caixa e sem espacos duplos.
// O ERP devolve "Acougue"/"Pereciveis" e as metas podem estar como "AÇOUGUE".
const chaveDep = (s: string) =>
  (s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();



const monthRange = (year: number, month: number) => {
  const inicio = `${year}-${String(month).padStart(2, "0")}-01`;
  const last = new Date(year, month, 0).getDate();
  const fim = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  return { inicio, fim };
};

/** Janela dos 6 meses fechados anteriores ao mês da meta. */
const janela6Meses = (year: number, month: number) => {
  const fimRef = new Date(year, month - 2, 1); // mês anterior
  const iniRef = new Date(year, month - 7, 1); // 6 meses antes
  const { inicio } = monthRange(iniRef.getFullYear(), iniRef.getMonth() + 1);
  const { fim } = monthRange(fimRef.getFullYear(), fimRef.getMonth() + 1);
  return { inicio, fim };
};


const Compras = () => {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const { restrito, permiteDept } = useDepartamentosPermitidos();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);

  // Aba 1
  const [metas, setMetas] = useState<any[]>([]);
  const [realizadoDep, setRealizadoDep] = useState<Record<string, { compra: number; venda: number; cmv: number }>>({});
  const [loadingPainel, setLoadingPainel] = useState(false);

  // Aba 2
  const [cvInicio, setCvInicio] = useState("");
  const [cvFim, setCvFim] = useState("");
  const [cvLinhas, setCvLinhas] = useState<any[]>([]);
  const [cvLoading, setCvLoading] = useState(false);
  const [cvAviso, setCvAviso] = useState<string | null>(null);
  const [transfNota, setTransfNota] = useState<string | null>(null);
  const [fN1, setFN1] = useState("__all__");
  // Departamentos retirados da apuracao: definidos na Configuracao
  // (departamento desmarcado como "ativo").
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const [fornecedores, setFornecedores] = useState<any[]>([]);
  const [fornLoading, setFornLoading] = useState(false);

  // Abertura ate produto (relatorio compras_vendas_produto), carregada
  // apenas quando o usuario expande uma secao e mantida em cache por periodo.
  const [produtosCache, setProdutosCache] = useState<Record<string, ProdLinha[]>>({});
  const [produtosLoading, setProdutosLoading] = useState<string | null>(null);
  const [produtosAviso, setProdutosAviso] = useState<string | null>(null);
  const [produtosProgresso, setProdutosProgresso] = useState("");
  const consultaProdutos = useRef(false);
  const [painelExp, setPainelExp] = useState<Record<string, boolean>>({});
  const [metaDashboard, setMetaDashboard] = useState(0);

  // Aba 3
  const [cfg, setCfg] = useState<any>({
    meta_venda_mes: 0, parcelas_excesso: 3, hist_inicio: "", hist_fim: "",
  });
  const [deptos, setDeptos] = useState<any[]>([]);
  const [mercadologicos1, setMercadologicos1] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, any>>({});
  const [salvandoDeptos, setSalvandoDeptos] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [importando, setImportando] = useState(false);
  const [gerando, setGerando] = useState(false);

  // Aba 4
  const [historico, setHistorico] = useState<any[]>([]);
  const [historicoDep, setHistoricoDep] = useState<string>("__all__");

  useEffect(() => {
    if (!authLoading && !user) navigate("/login");
    if (user) fetchStores();
  }, [user, authLoading]);

  useEffect(() => {
    if (!storeId) return;
    fetchMetas();
    fetchConfig();
    fetchDeptos();
    fetchMercadologicos1();
    fetchHistorico();
    fetchRealizadoMesAtual();
  }, [storeId, year, month]);

  useEffect(() => {
    // Período de Compras x Vendas acompanha o mês escolhido no topo.
    const { inicio, fim } = monthRange(year, month);
    setCvInicio(inicio);
    setCvFim(fim);
    setCvLinhas([]);
  }, [year, month]);

  const fetchStores = async () => {
    const sid = sessionStorage.getItem("selectedStoreId");
    if (isAdmin) {
      const { data } = await supabase.from("stores").select("id, name").order("name");
      if (data && data.length) {
        setStores(data);
        const pick = data.find((s) => s.id === sid) || data[0];
        setStoreId(pick.id); setStoreName(pick.name);
      }
    } else {
      const { data } = await supabase.from("user_store_access").select("stores(id, name)").eq("user_id", user!.id).eq("approved", true);
      const lojas = (data || []).map((r: any) => r.stores).filter(Boolean);
      setStores(lojas);
      if (lojas.length) {
        const pick = lojas.find((s: Store) => s.id === sid) || lojas[0];
        setStoreId(pick.id); setStoreName(pick.name);
      }
    }
  };

  const fetchMetas = async () => {
    const { data } = await supabase.from("compras_meta")
      .select("*").eq("store_id", storeId).eq("ano", year).eq("mes", month);
    setMetas(data || []);
  };

  const fetchConfig = async () => {
    const { data } = await supabase.from("compras_config")
      .select("*").eq("store_id", storeId).eq("ano", year).eq("mes", month).maybeSingle();
    if (data) setCfg(data);
    else {
      // padrao (mesmo da Araújo Bocaína): histórico = os 6 meses fechados
      // anteriores ao mês da meta e excesso diluído em 6 parcelas.
      const { inicio, fim } = janela6Meses(year, month);
      setCfg({ meta_venda_mes: 0, parcelas_excesso: 6, hist_inicio: inicio, hist_fim: fim });
    }
    // A meta de venda do mes e sempre a do Dashboard de Vendas (depto LOJA).
    const { data: metaDash } = await (supabase as any).rpc("meta_venda_mes_dashboard", {
      p_store_id: storeId, p_ano: year, p_mes: month,
    });
    setMetaDashboard(Number(metaDash) || 0);
  };


  const fetchDeptos = async () => {
    const { data } = await supabase.from("compras_departamento")
      .select("*").eq("store_id", storeId).order("departamento");
    setDeptos(data || []);
    return data || [];
  };

  const fetchMercadologicos1 = async () => {
    setMercadologicos1([]);
    try {
      const itens = await carregarBaseCatalogo(storeId);
      const nomes = [...new Set(itens.map((produto) => produto.n1.trim().toUpperCase()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
      setMercadologicos1(nomes);
      await semearDepartamentos(nomes);
    } catch {
      setMercadologicos1([]);
    }
  };

  // Cria automaticamente os departamentos que existem no mercadológico 1 da loja,
  // no mesmo padrão da Araújo Bocaína (sem perdas, recuperação 1, ativos).
  const semearDepartamentos = async (nomes: string[]) => {
    if (!isAdmin || !storeId || nomes.length === 0) return;
    const atuais = await fetchDeptos();
    const existentes = new Set((atuais as any[]).map((d) => chaveDep(d.departamento)));
    const faltando = nomes.filter((n) => !existentes.has(chaveDep(n)));
    if (faltando.length === 0) return;
    const { error } = await supabase.from("compras_departamento").insert(
      faltando.map((departamento) => ({
        store_id: storeId, departamento, tx_perdas: 0, tx_recuperacao: 1, ativo: true,
      })),
    );
    if (!error) await fetchDeptos();
  };


  const fetchHistorico = async () => {
    const { data } = await supabase.from("compras_historico")
      .select("*").eq("store_id", storeId).order("ano").order("mes").order("departamento");
    setHistorico(data || []);
  };

  const fetchRealizadoMesAtual = async () => {
    if (!storeId) return;
    setLoadingPainel(true);
    try {
      const { inicio, fim } = monthRange(year, month);
      const r = await chamarRelatorio(storeId, "compras_vendas_periodo", { inicio, fim });
      const aviso = avisoRelatorio(r);
      setCvAviso(aviso);
      // Pontes que devolvem tudo em "OUTROS": remonta a abertura completa.
      let linhas = r.dados;
      if (comprasAgrupadas(linhas)) {
        const detalhe = await detalharComprasVendas(storeId, inicio, fim, linhas);
        if (detalhe) linhas = detalhe as any[];
      }
      // agrupa por departamento via vr_secao_departamento
      const { data: mapas } = await supabase.from("vr_secao_departamento")
        .select("secao_vr, department").eq("store_id", storeId);
      const norm = (s: string) => (s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      const mapa = new Map<string, string>();
      for (const m of mapas ?? []) mapa.set(norm(m.secao_vr), m.department);
      const depDe = (l: any) => mercadologico1(l) || mapa.get(norm(String(col(l, "secao") ?? ""))) || "SEM DEPARTAMENTO";
      // Saídas por transferência entre lojas saem da compra do departamento.
      const transf = await lerTransferencias(storeId, inicio, fim);
      setTransfNota(notaTransferencias(transf.disponivel));
      linhas = descontarComprasPorDepartamento(linhas, transf.saidas.map(t => ({ ...t, departamento: t.departamento || "SEM DEPARTAMENTO" })), depDe);
      const acc: Record<string, { compra: number; venda: number; cmv: number }> = {};
      for (const l of linhas) {
        // Mercadológico 1: no VR o nível 1 é a própria "secao" do relatório;
        // no WebSac/Oracle vem em "nivel1"/"departamento".
        const dep = depDe(l);

        // Usuario restrito a departamentos: ignora os demais.
        if (restrito && !permiteDept(dep)) continue;

        const cur = acc[dep] || { compra: 0, venda: 0, cmv: 0 };
        cur.compra += num(col(l, "total_compra", "compra", "compras"));
        cur.venda += num(col(l, "total_venda", "venda", "vendas", "total_vendido"));
        cur.cmv += num(col(l, "cmv", "custo"));
        acc[dep] = cur;
      }

      setRealizadoDep(acc);
    } catch (err: any) {
      setCvAviso(err.message);
      setRealizadoDep({});
    } finally { setLoadingPainel(false); }
  };

  const buscarComprasVendas = async () => {
    if (!storeId || !cvInicio || !cvFim) return;
    setCvLoading(true);
    try {
      const r = await chamarRelatorio(storeId, "compras_vendas_periodo", { inicio: cvInicio, fim: cvFim });
      setCvAviso(avisoRelatorio(r));
      let linhas = r.dados;
      if (comprasAgrupadas(linhas)) {
        const detalhe = await detalharComprasVendas(storeId, cvInicio, cvFim, linhas);
        if (detalhe) linhas = detalhe as any[];
      }
      const transf = await lerTransferencias(storeId, cvInicio, cvFim);
      setTransfNota(notaTransferencias(transf.disponivel));
      linhas = descontarComprasPorDepartamento(linhas, transf.saidas, mercadologico1);
      setCvLinhas(linhas);
    } catch (err: any) {
      setCvAviso(err.message);
      setCvLinhas([]);
    } finally { setCvLoading(false); }
  };

  const buscarFornecedores = async () => {
    if (!storeId || !cvInicio || !cvFim) return;
    setFornLoading(true);
    try {
      const r = await chamarRelatorio(storeId, "compras_por_fornecedor", { inicio: cvInicio, fim: cvFim });
      const linhas = [...r.dados].sort(
        (a, b) => num(col(b, "total_compra", "compra")) - num(col(a, "total_compra", "compra")),
      );
      setFornecedores(linhas.slice(0, 20));
    } catch {
      setFornecedores([]);
    } finally { setFornLoading(false); }
  };

  // Atualização automática parametrizável (Parametrizações Gerais)
  useAutoRefresh("refresh_compras_segundos", () => {
    if (!storeId) return;
    fetchMetas();
    fetchHistorico();
    fetchRealizadoMesAtual();
  });

  const salvarConfig = async () => {
    if (!isAdmin) return;
    setSavingCfg(true);
    try {
      const payload = {
        store_id: storeId, ano: year, mes: month,
        meta_venda_mes: Number(cfg.meta_venda_mes) || 0,
        parcelas_excesso: Number(cfg.parcelas_excesso) || 1,
        hist_inicio: cfg.hist_inicio, hist_fim: cfg.hist_fim,
      };
      const { error } = await supabase.from("compras_config").upsert(payload, { onConflict: "store_id,ano,mes" });
      if (error) throw error;
      toast({ title: "Configuração salva" });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally { setSavingCfg(false); }
  };

  // As taxas sao digitadas em % e guardadas como fracao (10 % -> 0,10).
  const fracaoDoPct = (texto: any, padrao: number) => {
    if (texto === undefined || texto === null || String(texto).trim() === "") return padrao;
    const n = Number(String(texto).replace(",", "."));
    // Taxas limitadas a 0–100 %.
    return Number.isFinite(n) ? Math.min(Math.max(n, 0), 100) / 100 : padrao;
  };

  const pctInput = (d: any, campo: "tx_perdas" | "tx_recuperacao", padrao: number) => {
    const bruto = d[`${campo}_pct`];
    if (bruto !== undefined && bruto !== null) return String(bruto);
    const valor = d[campo] == null ? padrao : Number(d[campo]);
    const pct = (Number.isFinite(valor) ? valor : padrao) * 100;
    return String(Number(pct.toFixed(3)));
  };

  const salvarDepto = async (row: any, silencioso = false) => {
    if (!isAdmin) return;
    try {
      const valores = {
        tx_perdas: fracaoDoPct(row.tx_perdas_pct, Number(row.tx_perdas) || 0),
        tx_recuperacao: fracaoDoPct(row.tx_recuperacao_pct, row.tx_recuperacao == null ? 1 : Number(row.tx_recuperacao)),
        ativo: !!row.ativo,
      };
      if (row.id) {
        const { error } = await supabase.from("compras_departamento").update(valores).eq("id", row.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("compras_departamento").insert({
          store_id: storeId, departamento: row.departamento, ...valores,
        });
        if (error) throw error;
      }
      if (!silencioso) {
        setEdits((e) => {
          const c = { ...e };
          delete c[row.departamento];
          return c;
        });
        toast({ title: "Salvo" });
        fetchDeptos();
      }
    } catch (err: any) {
      if (silencioso) throw err;
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    }
  };


  const aplicar6Meses = () => {
    const { inicio, fim } = janela6Meses(year, month);
    setCfg((c: any) => ({ ...c, hist_inicio: inicio, hist_fim: fim }));
  };

  const importarHistorico = async (janela?: { inicio: string; fim: string }) => {
    if (!isAdmin) return;
    const periodo = janela ?? { inicio: cfg.hist_inicio, fim: cfg.hist_fim };
    if (!periodo.inicio || !periodo.fim) return;
    setImportando(true);
    try {
      // grava a janela usada, para que a geração de metas respeite o mesmo histórico
      await supabase.from("compras_config").upsert({
        store_id: storeId, ano: year, mes: month,
        meta_venda_mes: Number(cfg.meta_venda_mes) || 0,
        parcelas_excesso: Number(cfg.parcelas_excesso) || 1,
        hist_inicio: periodo.inicio, hist_fim: periodo.fim,
      }, { onConflict: "store_id,ano,mes" });
      setCfg((c: any) => ({ ...c, hist_inicio: periodo.inicio, hist_fim: periodo.fim }));

      // Um mês por chamada: lojas lentas estouram o tempo limite com 6 meses de uma vez.
      const meses: { ini: string; fim: string }[] = [];
      let cur = new Date(periodo.inicio.slice(0, 7) + "-01T12:00:00");
      const ult = new Date(periodo.fim.slice(0, 7) + "-01T12:00:00");
      while (cur <= ult) {
        const y = cur.getFullYear(), m = cur.getMonth() + 1;
        const last = new Date(y, m, 0).getDate();
        const mm = String(m).padStart(2, "0");
        meses.push({ ini: `${y}-${mm}-01`, fim: `${y}-${mm}-${last}` });
        cur = new Date(y, m, 1, 12);
      }
      let gravadas = 0;
      for (const [i, mes] of meses.entries()) {
        toast({ title: `Importando histórico ${i + 1}/${meses.length}`, description: mes.ini.slice(0, 7) });
        const { data, error } = await supabase.functions.invoke("importar-compras-vr", {
          body: { store_id: storeId, inicio: mes.ini, fim: mes.fim },
        });
        if (error) throw error;
        if (data?.erro) throw new Error(`${mes.ini.slice(0, 7)}: ${data.erro}`);
        gravadas += Number(data?.gravadas ?? 0);
      }
      toast({ title: "Histórico importado", description: `${gravadas} linhas em ${meses.length} mês(es).` });
      fetchHistorico();
    } catch (err: any) {
      toast({ title: "Erro na importação", description: err.message, variant: "destructive" });
    } finally { setImportando(false); }
  };

  const importar6Meses = async () => {
    const janela = janela6Meses(year, month);
    await importarHistorico(janela);
  };

  const gerarMetas = async () => {
    if (!isAdmin) return;
    if (!(metaDashboard > 0)) {
      toast({
        title: "Meta de venda não encontrada",
        description: "Lance a meta de vendas do mês no Dashboard antes de gerar as metas de compra.",
        variant: "destructive",
      });
      return;
    }
    setGerando(true);
    try {
      // Garante que todos os Mercadológicos 1 do cadastro de produtos participem
      // da geração, inclusive os que não tiveram movimento nos últimos meses.
      for (const departamento of deptosView) await salvarDepto(departamento, true);
      const { data, error } = await supabase.rpc("gerar_metas_compra", {
        p_store_id: storeId, p_ano: year, p_mes: month,
      });
      if (error) throw error;
      const r = data?.[0];
      toast({
        title: "Metas de compra geradas",
        description: `${r?.departamentos ?? 0} deptos · Venda ${fmtBRL(Number(r?.meta_venda_total ?? 0))} · Compra ${fmtBRL(Number(r?.meta_compra_total ?? 0))}`,
      });
      fetchMetas();
      fetchDeptos();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally { setGerando(false); }
  };


  // ============ Derived (Aba 1) ============
  const deptosInativos = useMemo(
    () => new Set(deptos.filter((d: any) => d.ativo === false).map((d: any) => chaveDep(d.departamento))),
    [deptos],
  );
  // Departamento entra na apuracao (Painel, Compras x Vendas, totais e abertura ate produto)
  // so se o usuario pode ve-lo E ele nao foi desmarcado como "Ativo" na Configuracao.
  const contaDept = (nome: string) => permiteDept(nome) && !deptosInativos.has(chaveDep(nome));

  const painelRows = useMemo(() => {
    const indice = new Map<string, { compra: number; venda: number; cmv: number }>();
    for (const [nome, v] of Object.entries(realizadoDep)) {
      const k = chaveDep(nome);
      const cur = indice.get(k) ?? { compra: 0, venda: 0, cmv: 0 };
      indice.set(k, { compra: cur.compra + v.compra, venda: cur.venda + v.venda, cmv: cur.cmv + v.cmv });
    }
    const metasPorDep = new Map<string, any>();
    for (const meta of metas) metasPorDep.set(chaveDep(meta.departamento), meta);
    const departamentos = new Map<string, string>();
    for (const d of deptos) {
      if (contaDept(d.departamento)) departamentos.set(chaveDep(d.departamento), d.departamento);
    }
    for (const nome of mercadologicos1) {
      if (contaDept(nome)) departamentos.set(chaveDep(nome), nome);
    }
    for (const nome of Object.keys(realizadoDep)) {
      if (contaDept(nome)) departamentos.set(chaveDep(nome), nome);
    }
    return [...departamentos.entries()].map(([chave, departamento]) => {
      const m = metasPorDep.get(chave) ?? {};
      const real = indice.get(chave) || { compra: 0, venda: 0, cmv: 0 };

      const meta_compra = Number(m.meta_compra) || 0;
      const saldo = meta_compra - real.compra;
      const consumido = meta_compra > 0 ? (real.compra / meta_compra) * 100 : 0;
      return {
        departamento,
        meta_venda: Number(m.meta_venda) || 0,
        meta_compra,
        compra_sobre_venda: (Number(m.compra_sobre_venda) || 0) * 100,
        cmv_pct: (Number(m.cmv_pct) || 0) * 100,
        excesso_hist: Number(m.excesso_hist) || 0,
        parcela_excesso: Number(m.parcela_excesso) || 0,
        venda_hist: Number(m.venda_hist) || 0,
        cmv_hist: Number(m.cmv_hist) || 0,
        compra_hist: Number(m.compra_hist) || 0,
        realizado: real.compra,
        saldo,
        consumido,
      };
    }).sort((a, b) => b.meta_compra - a.meta_compra || a.departamento.localeCompare(b.departamento, "pt-BR"));
  }, [metas, realizadoDep, deptos, mercadologicos1, restrito, deptosInativos]);

  const totais = useMemo(() => {
    const meta_venda = painelRows.reduce((s, r) => s + r.meta_venda, 0);
    const meta_compra = painelRows.reduce((s, r) => s + r.meta_compra, 0);
    const realizado = painelRows.reduce((s, r) => s + r.realizado, 0);
    const excesso_hist = painelRows.reduce((s, r) => s + r.excesso_hist, 0);
    const parcela_excesso = painelRows.reduce((s, r) => s + r.parcela_excesso, 0);
    const saldo = meta_compra - realizado;
    const consumido = meta_compra > 0 ? (realizado / meta_compra) * 100 : 0;
    return { meta_venda, meta_compra, realizado, saldo, consumido, excesso_hist, parcela_excesso };
  }, [painelRows]);

  // ============ Derived (Aba 2) ============
  // Uma linha por departamento + secao vinda do relatorio compras_vendas_periodo
  const cvItens = useMemo(() => {
    return completarDepartamentos(cvLinhas, [
      ...mercadologicos1, ...deptos.map((d) => d.departamento),
    ], contaDept)
      .map((l: any) => ({
      // Mercadológico 1: WebSac/Oracle mandam "nivel1"/"departamento";
      // no VR o nível 1 é a própria "secao" do relatório.
      departamento:
        mercadologico1(l) ||
        "SEM DEPARTAMENTO",
      secao:
        String(col(l, "nivel2", "grupo", "categoria") ?? "").trim().toUpperCase() ||
        // Relatório diário (VR): a "seção" repete o departamento; mostra o dia.
        (col(l, "data") ? String(col(l, "data")).slice(0, 10).split("-").reverse().join("/") : "") ||
        String(col(l, "secao") ?? "").trim().toUpperCase() ||
        "SEM SEÇÃO",
      qtde_venda: num(col(l, "qtde_venda", "quantidade", "volume")),
      venda: num(col(l, "total_venda", "venda", "vendas", "total_vendido")),
      // Custo com imposto entregue pelo sistema da loja.
      cmv: num(col(l, "custo_com_imposto", "custo_c_imposto", "cmv", "custo")),
      qtde_compra: num(col(l, "qtde_compra")),
      compra: num(col(l, "total_compra", "compra", "compras")),
      }))
      ;
  }, [cvLinhas, restrito, mercadologicos1, deptos, deptosInativos]);


  // percentuais SEMPRE recalculados sobre os totais somados
  const comPct = (r: { venda: number; cmv: number; compra: number }, vendaTotal: number) => ({
    margem: r.venda > 0 ? ((r.venda - r.cmv) / r.venda) * 100 : 0,
    markup: r.cmv > 0 ? ((r.venda - r.cmv) / r.cmv) * 100 : 0,
    saldo_venda: r.venda - r.compra,
    saldo_cmv: r.cmv - r.compra,
    cv: r.venda > 0 ? (r.compra / r.venda) * 100 : 0,
    ccmv: r.cmv > 0 ? (r.compra / r.cmv) * 100 : 0,
    part: vendaTotal > 0 ? (r.venda / vendaTotal) * 100 : 0,
  });

  const cvFiltrados = useMemo(
    () => cvItens.filter(
      (i) => fN1 === "__all__" || i.departamento === fN1,
    ),
    [cvItens, fN1],
  );

  const cvOpcoes = useMemo(() => {
    const n1 = new Set<string>(cvItens
      .filter((i) => contaDept(i.departamento))
      .map((i) => i.departamento));
    return { n1: [...n1].sort((a, b) => a.localeCompare(b, "pt-BR")) };
  }, [cvItens, deptosInativos]);

  const cvTotais = useMemo(() => {
    return cvFiltrados.reduce((acc, r) => ({
      qtde_venda: acc.qtde_venda + r.qtde_venda,
      venda: acc.venda + r.venda,
      cmv: acc.cmv + r.cmv,
      qtde_compra: acc.qtde_compra + r.qtde_compra,
      compra: acc.compra + r.compra,
    }), { qtde_venda: 0, venda: 0, cmv: 0, qtde_compra: 0, compra: 0 });
  }, [cvFiltrados]);

  const cvGrupos = useMemo(() => {
    const acc = new Map<string, { departamento: string; qtde_venda: number; venda: number; cmv: number; qtde_compra: number; compra: number; secoes: typeof cvFiltrados }>();
    for (const i of cvFiltrados) {
      const cur = acc.get(i.departamento) ?? {
        departamento: i.departamento, qtde_venda: 0, venda: 0, cmv: 0, qtde_compra: 0, compra: 0, secoes: [] as typeof cvFiltrados,
      };
      cur.qtde_venda += i.qtde_venda;
      cur.venda += i.venda;
      cur.cmv += i.cmv;
      cur.qtde_compra += i.qtde_compra;
      cur.compra += i.compra;
      cur.secoes.push(i);
      acc.set(i.departamento, cur);
    }
    return [...acc.values()]
      .map((g) => ({
        ...g,
        ...comPct(g, cvTotais.venda),
        secoes: [...g.secoes]
          .map((s) => ({ ...s, ...comPct(s, cvTotais.venda) }))
          .sort((a, b) => b.venda - a.venda),
      }))
      .sort((a, b) => b.venda - a.venda);
  }, [cvFiltrados, cvTotais.venda]);

  // soma dos (CMV - compra) negativos = excesso de compra no periodo
  const cvExcessoCompra = useMemo(
    () => cvFiltrados.reduce((s, r) => s + Math.min(r.cmv - r.compra, 0), 0),
    [cvFiltrados],
  );

  // Saldo: soma de quem comprou ABAIXO do CMV (compra menor que o custo vendido)
  const cvSaldoTotal = useMemo(
    () => cvFiltrados.reduce((s, r) => s + Math.max(r.cmv - r.compra, 0), 0),
    [cvFiltrados],
  );

  // Excesso liquido: compra total menos CMV total (pode ficar negativo).
  const cvExcessoLiquido = cvTotais.compra - cvTotais.cmv;

  // ---- Abertura ate produto (compras_vendas_produto), sob acao do usuario ----
  const chaveProdutos = (inicio: string, fim: string) => `${storeId}|${inicio}|${fim}`;

  const carregarProdutos = async (inicio: string, fim: string) => {
    const key = chaveProdutos(inicio, fim);
    if (!storeId || !inicio || !fim || produtosCache[key] || consultaProdutos.current) return;
    consultaProdutos.current = true;
    setProdutosLoading(key);
    setProdutosAviso(null);
    setProdutosProgresso("Lendo dados salvos…");
    try {
      let r = await consultarProdutosCompras(storeId, inicio, fim,
        (feitos, total) => setProdutosProgresso(`Consultando produtos: ${feitos} de ${total} dias concluídos`));
      const falha = avisoRelatorio(r) || r.aviso;
      if (falha) {
        setProdutosAviso(/timed? ?out|timeout/i.test(falha)
          ? "A consulta demorou mais que o permitido. Tente novamente; os dias concluídos serão reaproveitados."
          : falha);
        return;
      }
      setProdutosProgresso("Conferindo transferências e cadastro dos produtos…");
      const transf = await lerTransferencias(storeId, inicio, fim);
      r = { ...r, dados: descontarComprasPorProduto(r.dados || [], transf.saidas) };
      const catalogo = await carregarBaseCatalogo(storeId).catch(() => []);
      const cadastro = new Map<string, (typeof catalogo)[number]>();
      for (const produto of catalogo) {
        cadastro.set(String(produto.codigo).replace(/^0+/, ""), produto);
      }
      const linhas: ProdLinha[] = (r.dados || [])
        .map((l: any) => ({
          codigo: String(col(l, "codigo", "cod_produto", "id_produto", "codigo_reduzido") ?? ""),
          linha: l,
        }))
        .map(({ codigo, linha: l }) => {
          const cadastrado = cadastro.get(codigo.replace(/^0+/, ""));
          return {
          departamento: mercadologicoNivel1(l) || cadastrado?.n1.toUpperCase() || "SEM DEPARTAMENTO",
          secao: mercadologicoNivel2(l) || cadastrado?.n2.toUpperCase() || "SEM GRUPO",
          subgrupo: mercadologicoNivel3(l) || cadastrado?.n3.toUpperCase() || "SEM SUBGRUPO",
          codigo,
          descricao: String(col(l, "descricao", "produto", "nome") ?? cadastrado?.descricao ?? "").trim(),
          ean: String(col(l, "barras", "ean", "codigo_barras") ?? cadastrado?.ean ?? ""),
          venda: num(col(l, "total_venda", "venda", "vendas", "total_vendido")),
          cmv: num(col(l, "custo_com_imposto", "custo_c_imposto", "cmv", "custo")),
          compra: num(col(l, "total_compra", "compra", "compras")),
          };
        })
        .filter((p: ProdLinha) =>
          permiteDept(p.departamento),
        );

      // Algumas pontes DIRECTOR publicam vendas por produto, mas compras apenas
      // no nível 1. Nesse caso, preserva o total oficial de compra do departamento
      // e o distribui entre os produtos pelo peso do CMV (ou da venda).
      const compraDept = new Map<string, number>();
      for (const item of cvItens) {
        compraDept.set(item.departamento, (compraDept.get(item.departamento) ?? 0) + item.compra);
      }
      for (const [departamento, totalCompra] of compraDept) {
        const produtos = linhas.filter((p) => p.departamento === departamento);
        if (!produtos.length || produtos.some((p) => p.compra !== 0)) continue;
        const baseCmv = produtos.reduce((s, p) => s + p.cmv, 0);
        const baseVenda = produtos.reduce((s, p) => s + p.venda, 0);
        const base = baseCmv > 0 ? baseCmv : baseVenda;
        if (base <= 0) continue;
        let distribuido = 0;
        produtos.forEach((p, indice) => {
          p.compra = indice === produtos.length - 1
            ? totalCompra - distribuido
            : totalCompra * ((baseCmv > 0 ? p.cmv : p.venda) / base);
          distribuido += p.compra;
        });
      }
      setProdutosCache((c) => ({ ...c, [key]: linhas }));
    } catch (e: any) {
      const mensagem = e?.message ?? String(e);
      setProdutosAviso(/timed? ?out|timeout/i.test(mensagem)
        ? "A consulta demorou mais que o permitido. Tente novamente; os dias concluídos serão reaproveitados."
        : mensagem);
    } finally {
      consultaProdutos.current = false;
      setProdutosLoading(null);
    }
  };

  const produtosDaSecao = (key: string, dep: string, secao: string) =>
    (produtosCache[key] || [])
      .filter((p) => chaveDep(p.departamento) === chaveDep(dep) && chaveDep(p.secao) === chaveDep(secao))
      .sort((a, b) => b.venda - a.venda);

  const produtosPorSubgrupo = (key: string, dep: string, secao: string) => {
    const grupos = new Map<string, ProdLinha[]>();
    for (const produto of produtosDaSecao(key, dep, secao)) {
      const lista = grupos.get(produto.subgrupo) ?? [];
      lista.push(produto);
      grupos.set(produto.subgrupo, lista);
    }
    return [...grupos.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  };

  const secoesDoDep = (key: string, dep: string) => {
    const acc = new Map<string, { secao: string; venda: number; cmv: number; compra: number }>();
    for (const p of produtosCache[key] || []) {
      if (chaveDep(p.departamento) !== chaveDep(dep)) continue;
      const cur = acc.get(p.secao) ?? { secao: p.secao, venda: 0, cmv: 0, compra: 0 };
      cur.venda += p.venda; cur.cmv += p.cmv; cur.compra += p.compra;
      acc.set(p.secao, cur);
    }
    return [...acc.values()].sort((a, b) => b.compra - a.compra);
  };

  const exportarComprasVendas = () => {
    const linhas: any[] = [];
    for (const g of cvGrupos) {
      linhas.push({
        Nível: "Departamento", Departamento: g.departamento, Seção: "",
        Venda: g.venda, CMV: g.cmv,
        "Margem %": g.margem, "Markup %": g.markup,
        Compra: g.compra, "Excesso ou Saldo": g.cmv - g.compra,
        "Compra/Venda %": g.cv, "Compra/CMV %": g.ccmv, "Participação %": g.part,
      });
      for (const s of g.secoes) {
        linhas.push({
          Nível: "Seção", Departamento: g.departamento, Seção: s.secao,
          Venda: s.venda, CMV: s.cmv,
          "Margem %": s.margem, "Markup %": s.markup,
          Compra: s.compra, "Excesso ou Saldo": s.cmv - s.compra,
          "Compra/Venda %": s.cv, "Compra/CMV %": s.ccmv, "Participação %": s.part,
        });
      }
    }
    const produtos = (produtosCache[chaveProdutos(cvInicio, cvFim)] || [])
      .filter((p) => contaDept(p.departamento) && (fN1 === "__all__" || p.departamento === fN1))
      .map((p) => ({
      Departamento: p.departamento, Grupo: p.secao, Subgrupo: p.subgrupo, Código: p.codigo,
      Descrição: p.descricao, EAN: p.ean,
      Venda: p.venda, CMV: p.cmv, Compra: p.compra,
      "Excesso ou Saldo": p.cmv - p.compra,
      "Margem %": p.venda > 0 ? ((p.venda - p.cmv) / p.venda) * 100 : 0,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Compras x Vendas");
    if (produtos.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(produtos), "Produtos");
    }
    salvarWorkbook(wb, "Compras x Vendas", [["Período", `${cvInicio} a ${cvFim}`]]);
  };


  // ============ Derived (Aba 4) ============
  const historicoFiltrado = useMemo(() => {
    const historicoAtivo = historico.filter((r: any) => !deptosInativos.has(chaveDep(r.departamento)));
    const rows = historicoDep === "__all__"
      ? Object.values(historicoAtivo.reduce((acc: any, r: any) => {
          const k = `${r.ano}-${r.mes}`;
          const cur = acc[k] || { ano: r.ano, mes: r.mes, departamento: "TODOS", venda: 0, cmv: 0, compra: 0 };
          cur.venda += Number(r.venda) || 0;
          cur.cmv += Number(r.cmv) || 0;
          cur.compra += Number(r.compra) || 0;
          acc[k] = cur;
          return acc;
        }, {}))
      : historicoAtivo.filter((r: any) => r.departamento === historicoDep);
    return (rows as any[]).sort((a, b) => a.ano - b.ano || a.mes - b.mes);
  }, [historico, historicoDep, deptosInativos]);

  const historicoTotais = useMemo(() => totalizarHistoricoCompras(historicoFiltrado), [historicoFiltrado]);

  const deptOptions = useMemo(() => {
    const set = new Set<string>([
      ...historico.filter((r: any) => !deptosInativos.has(chaveDep(r.departamento))).map((r: any) => r.departamento),
      ...deptos.filter((d: any) => d.ativo !== false).map((d: any) => d.departamento),
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [historico, deptos, deptosInativos]);

  // Todos os departamentos vistos no histórico / no mês entram na edição,
  // mesmo os que ainda não têm cadastro de taxas.
  const deptosView = useMemo(() => {
    const map = new Map<string, any>();
    for (const d of deptos) map.set(chaveDep(d.departamento), d);
    for (const nome of new Set<string>([...mercadologicos1, ...deptOptions, ...Object.keys(realizadoDep)])) {
      const k = chaveDep(nome);
      if (nome && !map.has(k)) {
        map.set(k, { departamento: nome, tx_perdas: 0, tx_recuperacao: 1, ativo: true });
      }
    }

    return Array.from(map.values())
      .map((d) => ({ ...d, ...(edits[d.departamento] || {}) }))
      .sort((a, b) => String(a.departamento).localeCompare(String(b.departamento)));
  }, [deptos, mercadologicos1, deptOptions, realizadoDep, edits]);

  const editarDepto = (departamento: string, patch: Record<string, any>) =>
    setEdits((e) => ({ ...e, [departamento]: { ...(e[departamento] || {}), ...patch } }));

  const salvarTodosDeptos = async () => {
    if (!isAdmin) return;
    setSalvandoDeptos(true);
    try {
      for (const d of deptosView) await salvarDepto(d, true);
      setEdits({});
      toast({ title: "Departamentos salvos", description: `${deptosView.length} departamento(s).` });
      fetchDeptos();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally { setSalvandoDeptos(false); }
  };



  const inputCls = "w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";
  const btnPrimary = "flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50";
  const btnGhost = "flex items-center gap-2 border border-border bg-card px-4 py-2 rounded-lg text-sm font-medium hover:bg-muted disabled:opacity-50";

  if (authLoading) return <div className="min-h-screen bg-background flex items-center justify-center text-muted-foreground">Carregando…</div>;

  return (
    <ClientLayout storeName={storeName}>
      <div className="w-full px-6 py-8">
        <div className="flex items-center gap-3 mb-6">
          <ShoppingCart className="w-7 h-7 text-primary" />
          <div>
            <h1 className="text-2xl font-semibold">Gerenciamento de Compras</h1>
            <p className="text-sm text-muted-foreground">Meta de compra, execução e histórico por departamento</p>
          </div>
        </div>

        {/* Filtros topo */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Loja</label>
            <select value={storeId} onChange={(e) => { setStoreId(e.target.value); setStoreName(stores.find(s => s.id === e.target.value)?.name || ""); saveSelectedStore(e.target.value); }} className={inputCls}>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Mês</label>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputCls}>
              {MONTHS.slice(1).map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Ano</label>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls}>
              {[2023, 2024, 2025, 2026, 2027].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        <Tabs defaultValue="painel" className="w-full">
          <TabsList className="grid w-full grid-cols-4 mb-6">
            <TabsTrigger value="painel">Painel</TabsTrigger>
            <TabsTrigger value="cv">Compras × Vendas</TabsTrigger>
            <TabsTrigger value="config">Configuração</TabsTrigger>
            <TabsTrigger value="hist">Histórico</TabsTrigger>
          </TabsList>

          {/* ================= ABA 1 - PAINEL ================= */}
          <TabsContent value="painel" id="print-painel-compras">
            <div className="flex justify-end gap-2 mb-4">
              <BotaoFotoTela alvoId="print-painel-compras" nome="painel-compras" />
              <button onClick={fetchRealizadoMesAtual} disabled={loadingPainel} className={btnGhost}>
                <RefreshCw className={`w-4 h-4 ${loadingPainel ? "animate-spin" : ""}`} /> Atualizar realizado
              </button>
            </div>

            {loadingPainel && <CartProgressOverlay label="Atualizando compras realizadas..." />}

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
              <KpiCard icon={<Target className="w-4 h-4" />} label="Meta de venda" value={fmtBRL(totais.meta_venda)} />
              <KpiCard icon={<ShoppingCart className="w-4 h-4" />} label="Meta de compra" value={fmtBRL(totais.meta_compra)} />
              <KpiCard icon={<TrendingUp className="w-4 h-4" />} label="Compra realizada" value={fmtBRL(totais.realizado)} />
              <KpiCard icon={<TrendingDown className="w-4 h-4" />} label="% consumido" value={fmtPct(totais.consumido)} />
              <KpiCard
                icon={<Wallet className="w-4 h-4" />}
                label="Saldo disponível"
                value={fmtBRL(totais.saldo)}
                tone={totais.saldo >= 0 ? "success" : "danger"}
                emphasis
              />
            </div>

            <div className="bg-card border border-border rounded-xl p-5 overflow-x-auto mb-6">
              <h3 className="text-sm font-semibold mb-3">Por departamento</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2">Departamento</th>
                    <th className="text-right py-2 px-2">Meta venda</th>
                    <th className="text-right py-2 px-2">CMV % (6m)</th>
                    <th className="text-right py-2 px-2">Histórico</th>
                    <th className="text-right py-2 px-2">Parcela do mês</th>
                    <th className="text-right py-2 px-2">Meta compra</th>
                    <th className="text-right py-2 px-2">Compra realizada</th>
                    <th className="text-right py-2 px-2">Saldo</th>
                    <th className="text-left py-2 px-2 min-w-[160px]">% consumido</th>
                  </tr>
                </thead>
                <tbody>
                  {painelRows.length === 0 && (
                    <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">Nenhuma meta gerada para este mês. Vá em Configuração.</td></tr>
                  )}
                  {painelRows.map((r) => {
                    const { inicio, fim } = monthRange(year, month);
                    const key = chaveProdutos(inicio, fim);
                    const aberto = !!painelExp[r.departamento];
                    const secoes = aberto ? secoesDoDep(key, r.departamento) : [];
                    return (
                    <Fragment key={r.departamento}>
                    <tr
                      onClick={() => {
                        setPainelExp((p) => ({ ...p, [r.departamento]: !p[r.departamento] }));
                        if (!aberto) carregarProdutos(inicio, fim);
                      }}
                      className="border-b border-border/50 cursor-pointer hover:bg-muted/40"
                    >
                      <td className="py-2 font-medium">
                        <span className="inline-flex items-center gap-1">
                          {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          {r.departamento}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.meta_venda)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{fmtPct(r.cmv_pct)}</td>
                      <td
                        className={`py-2 px-2 text-right tabular-nums ${r.cmv_hist - r.compra_hist < 0 ? "text-red-500" : "text-emerald-500"}`}
                        title={`CMV histórico ${fmtBRL(r.cmv_hist)} − Compra histórica ${fmtBRL(r.compra_hist)}`}
                      >
                        {fmtBRL(r.cmv_hist - r.compra_hist)}
                      </td>
                      <td className={`py-2 px-2 text-right tabular-nums ${r.parcela_excesso < 0 ? "text-red-500" : ""}`}>{fmtBRL(r.parcela_excesso)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.meta_compra)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.realizado)}</td>
                      <td className={`py-2 px-2 text-right tabular-nums font-medium ${r.saldo < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(r.saldo)}</td>
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-muted rounded overflow-hidden">
                            <div className={`h-full ${r.consumido > 100 ? "bg-red-500" : r.consumido > 85 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.min(r.consumido, 100)}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground w-12 text-right">{fmtPct(r.consumido, 0)}</span>
                        </div>
                      </td>
                    </tr>
                    {aberto && produtosLoading === key && (
                      <tr className="bg-muted/10"><td colSpan={9} className="py-2 pl-9 text-xs text-muted-foreground">{produtosProgresso || "Carregando abertura por seção e produto…"}</td></tr>
                    )}
                    {aberto && produtosLoading !== key && secoes.length === 0 && (
                      <tr className="bg-muted/10">
                        <td colSpan={9} className="py-2 pl-9 text-xs text-muted-foreground">
                          {produtosAviso || "Sem compras deste departamento no mês."}
                          {produtosAviso && <Button variant="outline" size="sm" className="ml-3" onClick={() => carregarProdutos(inicio, fim)}><RefreshCw className="mr-1 h-3 w-3" />Tentar novamente</Button>}
                        </td>
                      </tr>
                    )}
                    {aberto && secoes.map((s) => {
                      const chave = `${r.departamento}|${s.secao}`;
                      const abertaSec = !!painelExp[chave];
                      return (
                        <Fragment key={chave}>
                          <tr
                            onClick={() => setPainelExp((p) => ({ ...p, [chave]: !p[chave] }))}
                            className="border-b border-border/30 bg-muted/20 cursor-pointer hover:bg-muted/40 text-xs"
                          >
                            <td className="py-1.5 pl-9 text-muted-foreground" colSpan={9}>
                              <span className="inline-flex items-center gap-1">
                                {abertaSec ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                {s.secao}
                              </span>
                              <span className="ml-3">Venda {fmtBRL(s.venda)} · CMV {fmtBRL(s.cmv)} · Compra {fmtBRL(s.compra)}</span>
                              <span className={`ml-3 ${Math.max(s.compra - s.cmv, 0) > 0 ? "text-red-500" : ""}`}>
                                Excesso {fmtBRL(Math.max(s.compra - s.cmv, 0))}
                              </span>
                            </td>
                          </tr>
                          {abertaSec && produtosPorSubgrupo(key, r.departamento, s.secao).map(([subgrupo, produtos]) => {
                            const chaveSub = `${chave}|${subgrupo}`;
                            const abertoSub = !!painelExp[chaveSub];
                            return (
                              <Fragment key={chaveSub}>
                                <tr
                                  onClick={() => setPainelExp((p) => ({ ...p, [chaveSub]: !p[chaveSub] }))}
                                  className="border-b border-border/20 bg-muted/15 cursor-pointer hover:bg-muted/40 text-xs"
                                >
                                  <td className="py-1.5 pl-14 text-muted-foreground" colSpan={9}>
                                    <span className="inline-flex items-center gap-1">
                                      {abertoSub ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                      {subgrupo} ({produtos.length})
                                    </span>
                                  </td>
                                </tr>
                                {abertoSub && produtos.map((p) => (
                                  <tr key={`${chaveSub}|${p.codigo}|${p.descricao}`} className="border-b border-border/20 bg-muted/10 text-xs">
                                    <td className="py-1.5 pl-20 text-muted-foreground" colSpan={9}>
                                      {p.codigo ? `${p.codigo} · ` : ""}{p.descricao || "SEM DESCRIÇÃO"}
                                      <span className="ml-3">Venda {fmtBRL(p.venda)} · CMV {fmtBRL(p.cmv)} · Compra {fmtBRL(p.compra)}</span>
                                      <span className={`ml-3 ${Math.max(p.compra - p.cmv, 0) > 0 ? "text-red-500" : ""}`}>
                                        Excesso {fmtBRL(Math.max(p.compra - p.cmv, 0))}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </Fragment>
                            );
                          })}
                        </Fragment>
                      );
                    })}
                    </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border font-semibold">
                    <td className="py-3">Total</td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(totais.meta_venda)}</td>
                    <td className="py-3 px-2"></td>
                    <td className={`py-3 px-2 text-right tabular-nums ${painelRows.reduce((s, r) => s + r.cmv_hist - r.compra_hist, 0) < 0 ? "text-red-500" : "text-emerald-500"}`}>
                      {fmtBRL(painelRows.reduce((s, r) => s + r.cmv_hist - r.compra_hist, 0))}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(totais.parcela_excesso)}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(totais.meta_compra)}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(totais.realizado)}</td>
                    <td className={`py-3 px-2 text-right tabular-nums ${totais.saldo < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(totais.saldo)}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{fmtPct(totais.consumido, 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {painelRows.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-5">
                <h3 className="text-sm font-semibold mb-4">Saldo disponível por departamento</h3>
                <ResponsiveContainer width="100%" height={Math.max(220, painelRows.length * 34)}>
                  <BarChart data={painelRows} layout="vertical" margin={{ left: 30, right: 60 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => fmtBRL(v)} stroke="hsl(var(--muted-foreground))" fontSize={11} />
                    <YAxis type="category" dataKey="departamento" stroke="hsl(var(--muted-foreground))" fontSize={11} width={110} />
                    <Tooltip formatter={(v: any) => fmtBRL(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="saldo" radius={[0, 4, 4, 0]}>
                      {painelRows.map((r, i) => (
                        <Cell key={i} fill={r.saldo < 0 ? "#ef4444" : "#2D7FF9"} />
                      ))}
                      <LabelList dataKey="saldo" position="right" formatter={(v: any) => fmtBRL(v)} style={{ fontSize: 11, fill: "hsl(var(--foreground))" }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </TabsContent>

          {/* ================= ABA 2 - COMPRAS x VENDAS ================= */}
          <TabsContent value="cv" id="print-compras-vendas">
            <div className="flex justify-end mb-4">
              <BotaoFotoTela alvoId="print-compras-vendas" nome="compras-x-vendas" />
            </div>
            {transfNota && (
              <p className="text-xs text-muted-foreground">{transfNota}</p>
            )}
            {cvAviso && (
              <div className="mb-4 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
                {cvAviso}
              </div>
            )}
            <div className="bg-card border border-border rounded-xl p-5 mb-6">
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Início</label>
                  <input type="date" value={cvInicio} onChange={(e) => setCvInicio(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Fim</label>
                  <input type="date" value={cvFim} onChange={(e) => setCvFim(e.target.value)} className={inputCls} />
                </div>
                <button onClick={buscarComprasVendas} disabled={cvLoading} className={btnPrimary}>
                  <RefreshCw className={`w-4 h-4 ${cvLoading ? "animate-spin" : ""}`} /> Consultar
                </button>
                <button onClick={buscarFornecedores} disabled={fornLoading} className={btnGhost}>
                  <RefreshCw className={`w-4 h-4 ${fornLoading ? "animate-spin" : ""}`} /> Top fornecedores
                </button>
              </div>

              {cvItens.length > 0 && (
                <div className="flex flex-wrap items-end gap-4 mt-4 pt-4 border-t border-border">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Mercadológico 1</label>
                    <select value={fN1} onChange={(e) => setFN1(e.target.value)} className={inputCls}>
                      <option value="__all__">Todos</option>
                      {cvOpcoes.n1.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                  {fN1 !== "__all__" && (
                    <button onClick={() => setFN1("__all__")} className={btnGhost}>Limpar filtro</button>
                  )}
                  <button onClick={exportarComprasVendas} className={btnGhost}>
                    <Download className="w-4 h-4" /> Exportar Excel
                  </button>
                </div>
              )}
            </div>

            {cvGrupos.length > 0 && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-4 xl:grid-cols-7 gap-4 mb-6">
                  <KpiCard label="Total venda" value={fmtBRL(cvTotais.venda)} />
                  <KpiCard label="CMV" value={fmtBRL(cvTotais.cmv)} />
                  <KpiCard label="Total compra" value={fmtBRL(cvTotais.compra)} />
                  <KpiCard label="Compra/Venda" value={fmtPct(cvTotais.venda > 0 ? (cvTotais.compra / cvTotais.venda) * 100 : 0)} />
                  <KpiCard
                    label="Excesso de compra no período"
                    value={fmtBRL(Math.abs(cvExcessoCompra))}
                    tone={cvExcessoCompra < 0 ? "danger" : "success"}
                    emphasis
                  />
                  <KpiCard
                    label="Saldo do período"
                    value={fmtBRL(cvSaldoTotal)}
                    tone="success"
                    emphasis
                  />
                  <KpiCard
                    label={cvExcessoLiquido >= 0 ? "Excesso líquido" : "Compra abaixo do CMV"}
                    value={fmtBRL(Math.abs(cvExcessoLiquido))}
                    tone={cvExcessoLiquido > 0 ? "danger" : "success"}
                    emphasis
                  />
                </div>
                <p className="text-xs text-muted-foreground -mt-3 mb-6">
                  O excesso soma as seções que compraram acima do CMV; o saldo soma as que compraram abaixo. O líquido é a diferença entre os dois.
                </p>

                <div className="bg-card border border-border rounded-xl p-5 overflow-x-auto mb-6">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="text-left py-2">Departamento / Seção / Produto</th>
                        <th className="text-right py-2 px-2">Venda</th>
                        <th className="text-right py-2 px-2">CMV</th>
                        <th className="text-right py-2 px-2">Margem %</th>
                        <th className="text-right py-2 px-2">Markup %</th>
                        <th className="text-right py-2 px-2">Compra</th>
                        <th className="text-right py-2 px-2">Excesso ou Saldo</th>
                        <th className="text-right py-2 px-2">Compra / Venda</th>
                        <th className="text-right py-2 px-2">Compra / CMV</th>
                        <th className="text-right py-2 px-2">Participação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cvGrupos.map((g) => {
                        const aberto = !!expandidos[g.departamento];
                        const toneCcmv = (v: number) => (v > 100 ? "text-red-500" : v < 85 ? "text-amber-500" : "");
                        const excessoOuSaldoDe = (r: { cmv: number; compra: number }) => r.cmv - r.compra;
                        return (
                          <Fragment key={g.departamento}>
                            <tr
                              onClick={() => setExpandidos((p) => ({ ...p, [g.departamento]: !p[g.departamento] }))}
                              className="border-b border-border/50 cursor-pointer hover:bg-muted/40 font-medium"
                            >
                              <td className="py-2">
                                <span className="inline-flex items-center gap-1">
                                  {aberto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                  {g.departamento}
                                  <span className="text-xs text-muted-foreground">({g.secoes.length})</span>
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(g.venda)}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(g.cmv)}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtMargem(g.margem)}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtMargem(g.markup)}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(g.compra)}</td>
                              <td className={`py-2 px-2 text-right tabular-nums ${excessoOuSaldoDe(g) < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(excessoOuSaldoDe(g))}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtPct(g.cv)}</td>
                              <td className={`py-2 px-2 text-right tabular-nums font-medium ${toneCcmv(g.ccmv)}`}>{fmtPct(g.ccmv)}</td>
                              <td className="py-2 px-2 text-right tabular-nums">{fmtPct(g.part, 2)}</td>
                            </tr>
                            {aberto && g.secoes.map((s) => {
                              const chave = `${g.departamento}|${s.secao}`;
                              const abertoSec = !!expandidos[chave];
                              const key = chaveProdutos(cvInicio, cvFim);
                              const produtos = abertoSec ? produtosDaSecao(key, g.departamento, s.secao) : [];
                              return (
                                <Fragment key={chave}>
                                  <tr
                                    onClick={() => {
                                      setExpandidos((p) => ({ ...p, [chave]: !p[chave] }));
                                      if (!abertoSec) carregarProdutos(cvInicio, cvFim);
                                    }}
                                    className="border-b border-border/30 bg-muted/20 cursor-pointer hover:bg-muted/40"
                                  >
                                    <td className="py-2 pl-9 text-muted-foreground">
                                      <span className="inline-flex items-center gap-1">
                                        {abertoSec ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                        {s.secao}
                                      </span>
                                    </td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(s.venda)}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(s.cmv)}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtMargem(s.margem)}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtMargem(s.markup)}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(s.compra)}</td>
                                    <td className={`py-2 px-2 text-right tabular-nums ${excessoOuSaldoDe(s) < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(excessoOuSaldoDe(s))}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtPct(s.cv)}</td>
                                    <td className={`py-2 px-2 text-right tabular-nums ${toneCcmv(s.ccmv)}`}>{fmtPct(s.ccmv)}</td>
                                    <td className="py-2 px-2 text-right tabular-nums">{fmtPct(s.part, 2)}</td>
                                  </tr>
                                  {abertoSec && produtosLoading === key && (
                                    <tr className="bg-muted/10"><td colSpan={10} className="py-2 pl-14 text-xs text-muted-foreground">{produtosProgresso || "Carregando produtos…"}</td></tr>
                                  )}
                                  {abertoSec && produtosLoading !== key && produtos.length === 0 && (
                                    <tr className="bg-muted/10">
                                      <td colSpan={10} className="py-2 pl-14 text-xs text-muted-foreground">
                                        {produtosAviso || "Sem produtos nesta seção no período."}
                                        {produtosAviso && <Button variant="outline" size="sm" className="ml-3" onClick={() => carregarProdutos(cvInicio, cvFim)}><RefreshCw className="mr-1 h-3 w-3" />Tentar novamente</Button>}
                                      </td>
                                    </tr>
                                  )}
                                   {abertoSec && produtosPorSubgrupo(key, g.departamento, s.secao).map(([subgrupo, itens]) => {
                                     const chaveSub = `${chave}|${subgrupo}`;
                                     const abertoSub = !!expandidos[chaveSub];
                                     const soma = itens.reduce((acc, p) => ({ venda: acc.venda + p.venda, cmv: acc.cmv + p.cmv, compra: acc.compra + p.compra }), { venda: 0, cmv: 0, compra: 0 });
                                     const margemSub = soma.venda > 0 ? ((soma.venda - soma.cmv) / soma.venda) * 100 : 0;
                                     const markupSub = soma.cmv > 0 ? ((soma.venda - soma.cmv) / soma.cmv) * 100 : 0;
                                     const excessoSub = soma.cmv - soma.compra;
                                     return (
                                     <Fragment key={chaveSub}>
                                       <tr
                                         onClick={() => setExpandidos((p) => ({ ...p, [chaveSub]: !p[chaveSub] }))}
                                         className="border-b border-border/20 bg-muted/15 cursor-pointer hover:bg-muted/40 text-xs"
                                       >
                                         <td className="py-1.5 pl-14 text-muted-foreground"><span className="inline-flex items-center gap-1">{abertoSub ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}{subgrupo} ({itens.length})</span></td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(soma.venda)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(soma.cmv)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtMargem(margemSub)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtMargem(markupSub)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(soma.compra)}</td>
                                         <td className={`py-1.5 px-2 text-right tabular-nums ${excessoSub < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(excessoSub)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(soma.venda > 0 ? (soma.compra / soma.venda) * 100 : 0)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(soma.cmv > 0 ? (soma.compra / soma.cmv) * 100 : 0)}</td>
                                         <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(cvTotais.venda > 0 ? (soma.venda / cvTotais.venda) * 100 : 0, 2)}</td>
                                       </tr>
                                       {abertoSub && itens.map((p) => {
                                    const margem = p.venda > 0 ? ((p.venda - p.cmv) / p.venda) * 100 : 0;
                                    const markup = p.cmv > 0 ? ((p.venda - p.cmv) / p.cmv) * 100 : 0;
                                    const excessoOuSaldo = p.cmv - p.compra;
                                    return (
                                      <tr key={`${chaveSub}|${p.codigo}|${p.descricao}`} className="border-b border-border/20 bg-muted/10 text-xs">
                                        <td className="py-1.5 pl-20 text-muted-foreground">
                                          {p.codigo ? `${p.codigo} · ` : ""}{p.descricao || "SEM DESCRIÇÃO"}
                                          {p.ean ? <span className="ml-2 opacity-70">{p.ean}</span> : null}
                                        </td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(p.venda)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(p.cmv)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtMargem(margem)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtMargem(markup)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtBRL(p.compra)}</td>
                                        <td className={`py-1.5 px-2 text-right tabular-nums ${excessoOuSaldo < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(excessoOuSaldo)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(p.venda > 0 ? (p.compra / p.venda) * 100 : 0)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(p.cmv > 0 ? (p.compra / p.cmv) * 100 : 0)}</td>
                                        <td className="py-1.5 px-2 text-right tabular-nums">{fmtPct(cvTotais.venda > 0 ? (p.venda / cvTotais.venda) * 100 : 0, 2)}</td>
                                      </tr>
                                    );
                                     })}
                                     </Fragment>
                                     );
                                   })}
                                </Fragment>
                              );
                            })}
                          </Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border font-semibold">
                        <td className="py-3">Total</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(cvTotais.venda)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(cvTotais.cmv)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtMargem(cvTotais.venda > 0 ? ((cvTotais.venda - cvTotais.cmv) / cvTotais.venda) * 100 : 0)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtMargem(cvTotais.cmv > 0 ? ((cvTotais.venda - cvTotais.cmv) / cvTotais.cmv) * 100 : 0)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtBRL(cvTotais.compra)}</td>
                        <td className={`py-3 px-2 text-right tabular-nums ${cvExcessoLiquido > 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(-cvExcessoLiquido)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtPct(cvTotais.venda > 0 ? (cvTotais.compra / cvTotais.venda) * 100 : 0)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">{fmtPct(cvTotais.cmv > 0 ? (cvTotais.compra / cvTotais.cmv) * 100 : 0)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">100,00%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="bg-card border border-border rounded-xl p-5">
                  <h3 className="text-sm font-semibold mb-4">Venda × Compra por departamento</h3>
                  <ResponsiveContainer width="100%" height={Math.max(260, Math.min(cvGrupos.length, 25) * 26)}>
                    <BarChart data={cvGrupos.slice(0, 25)} layout="vertical" margin={{ left: 20, right: 30 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                      <XAxis type="number" tickFormatter={(v) => fmtBRL(v)} stroke="hsl(var(--muted-foreground))" fontSize={11} />
                      <YAxis type="category" dataKey="departamento" stroke="hsl(var(--muted-foreground))" fontSize={11} width={140} />
                      <Tooltip formatter={(v: any) => fmtBRL(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="venda" name="Venda" fill="#2D7FF9" radius={[0, 3, 3, 0]} />
                      <Bar dataKey="compra" name="Compra" fill="#f59e0b" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}


            {fornecedores.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-5 mt-6 overflow-x-auto">
                <h3 className="text-sm font-semibold mb-3">Top fornecedores do período</h3>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="text-left py-2">Fornecedor</th>
                      <th className="text-right py-2 px-2">Notas</th>
                      <th className="text-right py-2 px-2">Total comprado</th>
                      <th className="text-right py-2 px-2">Última entrada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fornecedores.map((f, i) => (
                      <tr key={i} className="border-b border-border/50">
                        <td className="py-2">{col(f, "fornecedor", "nome") || "—"}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtNum(num(col(f, "notas", "qtde_notas")))}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(num(col(f, "total_compra", "compra")))}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{col(f, "ultima_entrada") ? String(col(f, "ultima_entrada")).slice(0, 10).split("-").reverse().join("/") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </TabsContent>


          {/* ================= ABA 3 - CONFIGURAÇÃO ================= */}
          <TabsContent value="config">
            <div className="bg-card border border-border rounded-xl p-5 mb-6 flex gap-3 items-start">
              <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground">
                A meta de compra de cada departamento é o CMV projetado (percentual histórico aplicado à meta de venda)
                mais a parcela do excesso de compras anterior e a provisão de perdas.
              </p>
            </div>

            <div className="bg-card border border-border rounded-xl p-5 mb-6">
              <h3 className="text-sm font-semibold mb-4">Parâmetros do mês</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Meta de venda do mês (Dashboard)</label>
                  <input type="text" readOnly value={fmtBRL(metaDashboard)} className={`${inputCls} opacity-80`} />
                  {metaDashboard > 0 ? (
                    <button type="button" onClick={() => navigate("/dashboard")} className="text-xs text-primary hover:underline mt-1">
                      Ver no Dashboard
                    </button>
                  ) : (
                    <p className="text-xs text-red-500 mt-1">
                      Lance a meta de vendas do mês no Dashboard antes de gerar as metas de compra.
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Parcelas p/ diluir excesso</label>
                  <input type="number" min={1} disabled={!isAdmin} value={cfg.parcelas_excesso || 1} onChange={(e) => setCfg({ ...cfg, parcelas_excesso: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Histórico — início</label>
                  <input type="date" disabled={!isAdmin} value={cfg.hist_inicio || ""} onChange={(e) => setCfg({ ...cfg, hist_inicio: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Histórico — fim</label>
                  <input type="date" disabled={!isAdmin} value={cfg.hist_fim || ""} onChange={(e) => setCfg({ ...cfg, hist_fim: e.target.value })} className={inputCls} />
                </div>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap gap-3 mt-4">
                  <button onClick={salvarConfig} disabled={savingCfg} className={btnPrimary}>
                    <Save className="w-4 h-4" /> Salvar
                  </button>
                  <button onClick={aplicar6Meses} className={btnGhost}>
                    <RefreshCw className="w-4 h-4" /> Usar últimos 6 meses
                  </button>
                  <button onClick={() => importarHistorico()} disabled={importando || !cfg.hist_inicio} className={btnGhost}>
                    <Download className={`w-4 h-4 ${importando ? "animate-pulse" : ""}`} /> Importar histórico
                  </button>
                  <button onClick={importar6Meses} disabled={importando} className={btnGhost}>
                    <Download className={`w-4 h-4 ${importando ? "animate-pulse" : ""}`} /> Importar 6 meses por departamento
                  </button>
                  <button onClick={gerarMetas} disabled={gerando || metaDashboard <= 0} className={btnPrimary}>
                    <Wand2 className="w-4 h-4" /> Gerar metas de compra
                  </button>
                </div>
              )}
              <p className="text-xs text-muted-foreground mt-3">
                O histórico padrão são os 6 meses fechados anteriores ao mês da meta, sempre por departamento.
                A meta de faturamento precisa estar cadastrada acima antes de gerar as metas de compra.
              </p>
            </div>

            <div className="bg-card border border-border rounded-xl p-5 overflow-x-auto">
              <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                <h3 className="text-sm font-semibold">Departamentos</h3>
                {isAdmin && (
                  <button onClick={salvarTodosDeptos} disabled={salvandoDeptos} className={btnGhost}>
                    <Save className="w-4 h-4" /> Salvar todos
                  </button>
                )}
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2">Departamento</th>
                    <th className="text-right py-2 px-2">Perdas %</th>
                    <th className="text-right py-2 px-2">Recuperação %</th>
                    <th className="text-center py-2 px-2">Ativo</th>
                    {isAdmin && <th className="py-2 px-2"></th>}
                  </tr>
                </thead>
                <tbody>
                  {deptosView.map((d) => (
                    <tr key={d.departamento} className="border-b border-border/50">
                      <td className="py-2 font-medium">
                        {d.departamento}
                        {!d.id && <span className="ml-2 text-[10px] text-muted-foreground">(novo)</span>}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input type="text" inputMode="decimal" disabled={!isAdmin} value={pctInput(d, "tx_perdas", 0)} onChange={(e) => editarDepto(d.departamento, { tx_perdas_pct: e.target.value })} className="w-24 bg-transparent border border-border rounded px-2 py-1 text-right tabular-nums" />
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input type="text" inputMode="decimal" disabled={!isAdmin} value={pctInput(d, "tx_recuperacao", 1)} onChange={(e) => editarDepto(d.departamento, { tx_recuperacao_pct: e.target.value })} className="w-24 bg-transparent border border-border rounded px-2 py-1 text-right tabular-nums" />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input type="checkbox" disabled={!isAdmin} checked={!!d.ativo} onChange={(e) => editarDepto(d.departamento, { ativo: e.target.checked })} />
                      </td>
                      {isAdmin && (
                        <td className="py-2 px-2 text-right">
                          <button onClick={() => salvarDepto(d)} className="text-xs text-primary hover:underline">Salvar</button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {deptosView.length === 0 && (
                    <tr><td colSpan={isAdmin ? 5 : 4} className="py-6 text-center text-muted-foreground">Nenhum Mercadológico 1 encontrado no cadastro de produtos.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

          </TabsContent>

          {/* ================= ABA 4 - HISTÓRICO ================= */}
          <TabsContent value="hist">
            <div className="bg-card border border-border rounded-xl p-5 mb-6 flex items-end gap-4">
              <div className="min-w-[220px]">
                <label className="text-xs text-muted-foreground mb-1 block">Departamento</label>
                <select value={historicoDep} onChange={(e) => setHistoricoDep(e.target.value)} className={inputCls}>
                  <option value="__all__">Todos (consolidado)</option>
                  {deptOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>

            <div className="bg-card border border-border rounded-xl p-5 overflow-x-auto mb-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2">Período</th>
                    <th className="text-left py-2 px-2">Departamento</th>
                    <th className="text-right py-2 px-2">Venda</th>
                    <th className="text-right py-2 px-2">CMV</th>
                    <th className="text-right py-2 px-2">Compra</th>
                    <th className="text-right py-2 px-2">CMV/V %</th>
                    <th className="text-right py-2 px-2">C/V %</th>
                    <th className="text-right py-2 px-2">Saldo (CMV−Compra)</th>
                    <th className="text-right py-2 px-2">Excesso</th>
                  </tr>
                </thead>
                <tbody>
                  {historicoFiltrado.length === 0 && (
                    <tr><td colSpan={9} className="py-8 text-center text-muted-foreground">Sem dados. Importe o histórico na aba Configuração.</td></tr>
                  )}
                  {historicoFiltrado.map((r: any, i) => {
                    const cmvv = r.venda > 0 ? (r.cmv / r.venda) * 100 : 0;
                    const cv = r.venda > 0 ? (r.compra / r.venda) * 100 : 0;
                    const saldo = r.cmv - r.compra;
                    const excesso = Math.max(r.compra - r.cmv, 0);
                    return (
                      <tr key={i} className="border-b border-border/50">
                        <td className="py-2">{String(r.mes).padStart(2, "0")}/{r.ano}</td>
                        <td className="py-2 px-2">{r.departamento}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.venda)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.cmv)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtBRL(r.compra)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtPct(cmvv)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{fmtPct(cv)}</td>
                        <td className={`py-2 px-2 text-right tabular-nums ${saldo < 0 ? "text-red-500" : "text-emerald-500"}`}>{fmtBRL(saldo)}</td>
                        <td className={`py-2 px-2 text-right tabular-nums ${excesso > 0 ? "text-red-500" : ""}`}>{fmtBRL(excesso)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                {historicoFiltrado.length > 0 && (
                  <tfoot className="border-t-2 border-border bg-muted/40 font-semibold">
                    <tr>
                      <th scope="row" colSpan={2} className="py-3 px-2 text-left">Total</th>
                      <td className="py-3 px-2 text-right tabular-nums whitespace-nowrap">{fmtBRL(historicoTotais.venda)}</td>
                      <td className="py-3 px-2 text-right tabular-nums whitespace-nowrap">{fmtBRL(historicoTotais.cmv)}</td>
                      <td className="py-3 px-2 text-right tabular-nums whitespace-nowrap">{fmtBRL(historicoTotais.compra)}</td>
                      <td className="py-3 px-2 text-right tabular-nums">{fmtPct(historicoTotais.cmvv)}</td>
                      <td className="py-3 px-2 text-right tabular-nums">{fmtPct(historicoTotais.cv)}</td>
                      <td className={`py-3 px-2 text-right tabular-nums whitespace-nowrap ${historicoTotais.saldo < 0 ? "text-destructive" : "text-success"}`}>{fmtBRL(historicoTotais.saldo)}</td>
                      <td className={`py-3 px-2 text-right tabular-nums whitespace-nowrap ${historicoTotais.excesso > 0 ? "text-destructive" : ""}`}>{fmtBRL(historicoTotais.excesso)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {historicoFiltrado.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-5">
                <h3 className="text-sm font-semibold mb-4">Evolução mensal — Compra × CMV</h3>
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={historicoFiltrado.map((r: any) => ({ periodo: `${String(r.mes).padStart(2, "0")}/${String(r.ano).slice(2)}`, compra: r.compra, cmv: r.cmv }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="periodo" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                    <YAxis tickFormatter={(v) => fmtBRL(v)} stroke="hsl(var(--muted-foreground))" fontSize={11} />
                    <Tooltip formatter={(v: any) => fmtBRL(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="compra" name="Compra" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cmv" name="CMV" stroke="#2D7FF9" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ClientLayout>
  );
};

const KpiCard = ({ icon, label, value, tone, emphasis }: {
  icon?: React.ReactNode; label: string; value: string;
  tone?: "success" | "danger"; emphasis?: boolean;
}) => {
  const toneCls = tone === "success" ? "text-emerald-500" : tone === "danger" ? "text-red-500" : "text-foreground";
  return (
    <div className={`bg-card border rounded-xl p-4 ${emphasis ? "border-primary/40 ring-1 ring-primary/20" : "border-border"}`}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
        {icon} {label}
      </div>
      <div className={`text-2xl font-semibold tabular-nums ${toneCls}`}>{value}</div>
    </div>
  );
};

export default Compras;
