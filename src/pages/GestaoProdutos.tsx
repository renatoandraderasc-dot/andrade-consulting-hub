import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCheck, Check, Download, FileSpreadsheet, FileText, Info, Search, Send, Undo2, RefreshCw, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { useGestaoProdutos } from "@/hooks/useGestaoProdutos";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { selecionarProdutosGestao, processarLoteGestao, contarCategoriasGestao, datasCotacao, filtrarProdutosGestao, hojeSaoPaulo, linhasPlanilhaCotacao, pendenciasGestao, subtotalGestao, type ProdutoGestao } from "@/lib/gestaoProdutos";
import { chaveForaMix, estaForaMix, useForaMix } from "@/lib/foraMix";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { baixarGestao, excelGestao, pdfGestao, type OpcoesGestaoExport } from "@/lib/exportGestaoProdutos";
import { carregarLogo } from "@/lib/exportBranding";

type Ciente = Tables<"produtos_gestao_cientes">;
type Cotacao = Tables<"produtos_gestao_cotacoes">;
type Acao = "ciente" | "cotacao" | "fora_mix";
type ProdutoPendente = ProdutoGestao & { estoque: number | null };
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const statusVr = (c: Partial<Cotacao>) => c.vr_senha && c.vr_data ? `Senha ${c.vr_senha} · ${dataBR(c.vr_data)}` : null;
const PAGE_SIZE = 50;
const volume = (v: number | null) => v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const rotuloMes = (inicio: string) => `${new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(`${inicio}T00:00:00Z`)).replace(".", "")}/${inicio.slice(0, 4)}`;

export default function GestaoProdutos() {
  const { user, isGlobalAdmin } = useAuth();
  const navigate = useNavigate();
  const { permiteDept, loading: loadingDept } = useDepartamentosPermitidos();
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [mes, setMes] = useState(() => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7));
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("todas");
  const [tipo, setTipo] = useState("todos");
  const [aba, setAba] = useState("pendentes");
  const [salvando, setSalvando] = useState<string | null>(null);
  const [acaoSalvando, setAcaoSalvando] = useState<Acao | null>(null);
  const [dataCotacao, setDataCotacao] = useState("todas");
  const [enviandoVr, setEnviandoVr] = useState(false);
  const [envioVr, setEnvioVr] = useState<{ data: string; senha: number; enviados: number; jaExistiam: number; fora: string[] } | null>(null);
  const [selecao, setSelecao] = useState<{ contexto: string; chaves: Set<string> }>({ contexto: "", chaves: new Set() });
  const [confirmacao, setConfirmacao] = useState<Acao | null>(null);
  const [progressoLote, setProgressoLote] = useState<{ feitos: number; total: number } | null>(null);
  const travaLote = useRef(false);
  const [pagina, setPagina] = useState(1);
  const [arquivoExport, setArquivoExport] = useState<{ blob: Blob; opcoes: OpcoesGestaoExport; formato: "xlsx" | "pdf" } | null>(null);
  const [logoExport, setLogoExport] = useState<Awaited<ReturnType<typeof carregarLogo>>>();
  useEffect(() => { let ativo = true; void carregarLogo().then((logo) => { if (ativo) setLogoExport(logo); }).catch(() => undefined); return () => { ativo = false; }; }, []);
  const [ano, numeroMes] = mes.split("-").map(Number);
  const dados = useGestaoProdutos(storeId, ano, numeroMes);
  const queryClient = useQueryClient();
  const mesData = `${mes}-01`;
  const foraMix = useForaMix(storeId);
  const queryKey = ["gestao-produtos-cientes", user?.id, storeId, mesData];
  const cientes = useQuery({
    queryKey, enabled: !!storeId && !!user,
    queryFn: async () => {
      const lista: Ciente[] = [];
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await supabase.from("produtos_gestao_cientes").select("*").eq("store_id", storeId).eq("mes", mesData).order("id").range(inicio, inicio + 999);
        if (error) throw error;
        lista.push(...data);
        if (data.length < 1000) return lista;
      }
    },
  });

  const queryKeyCotacoes = ["gestao-produtos-cotacoes", user?.id, storeId, mesData];
  const cotacoes = useQuery({
    queryKey: queryKeyCotacoes, enabled: !!storeId && !!user,
    queryFn: async () => {
      const lista: Cotacao[] = [];
      for (let inicio = 0; ; inicio += 1000) {
        const { data, error } = await supabase.from("produtos_gestao_cotacoes").select("*").eq("store_id", storeId).eq("mes", mesData).order("id").range(inicio, inicio + 999);
        if (error) throw error;
        lista.push(...data);
        if (data.length < 1000) return lista;
      }
    },
  });
  useEffect(() => { setArquivoExport(null); }, [storeId, mes, aba, categoria, tipo, busca, dataCotacao, dados.loading, cientes.dataUpdatedAt, cotacoes.dataUpdatedAt]);

  const sistema = useQuery({
    queryKey: ["gestao-produtos-sistema", storeId], enabled: !!storeId, staleTime: Infinity,
    queryFn: async () => { const { data } = await supabase.rpc("store_sistema", { _store_id: storeId }); return String(data ?? "").toUpperCase(); },
  });
  const lojaVr = sistema.data === "VR";

  useEffect(() => {
    let ativo = true;
    void carregarLojasPermitidas(user?.id, isGlobalAdmin).then((lista) => {
      if (!ativo) return;
      setLojas(lista);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(lista.find((l) => l.id === sid)?.id ?? lista[0]?.id ?? "");
    });
    return () => { ativo = false; };
  }, [user?.id, isGlobalAdmin]);

  useEffect(() => { setPagina(1); }, [busca, categoria, tipo, aba, storeId, mes, dataCotacao]);
  useEffect(() => { setDataCotacao("todas"); setEnvioVr(null); }, [storeId, mes]);
  const permitidos = dados.produtos.filter((p) => !loadingDept && permiteDept(p.categoria) && !estaForaMix(foraMix.indice, p));
  const marcados = (cientes.data ?? []).filter((p) => !loadingDept && permiteDept(p.categoria));
  const cotados = (cotacoes.data ?? []).filter((p) => !loadingDept && permiteDept(p.categoria));
  const pendentes = pendenciasGestao(permitidos, [...marcados, ...cotados], storeId, mesData);
  const categorias = [...new Set([...permitidos, ...marcados, ...cotados].map((p) => p.categoria))].sort();
  const datasEnvio = datasCotacao(cotados);
  const registrados = aba === "cotacao" ? cotados.filter((p) => dataCotacao === "todas" || p.data_envio === dataCotacao) : marcados;
  const linhas = aba === "pendentes" ? pendentes : registrados.map((p) => ({ ...p, chave: p.produto_chave, produto: p.descricao, atualVol: null, volumesMeses: [], mediaVol: null, queda: null, estoque: null }));
  const filtradas = filtrarProdutosGestao<typeof linhas[number]>(linhas, categoria, tipo, busca);
  const pendentesFiltrados = filtrarProdutosGestao(pendentes, categoria, tipo, busca);
  const cientesFiltrados = filtrarProdutosGestao(marcados.map((p) => ({ ...p, produto: p.descricao })), categoria, tipo, busca);
  const cotadosFiltrados = filtrarProdutosGestao(cotados.map((p) => ({ ...p, produto: p.descricao })), categoria, tipo, busca);
  const quantidadesCategorias = new Map(contarCategoriasGestao(linhas).map((c) => [c.categoria, c.quantidade]));
  const categoriasFiltradas = contarCategoriasGestao(filtradas);
  const mesesAnteriores = dados.periodos.slice(1);
  const subtotal = aba === "pendentes" ? subtotalGestao(filtradas as Array<ProdutoGestao & { estoque: number | null }>) : null;
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / PAGE_SIZE));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * PAGE_SIZE, paginaAtual * PAGE_SIZE);
  const pronto = !dados.loading && !dados.erro && dados.nivelProduto && !loadingDept && !cientes.isPending && !cientes.error && !cotacoes.isPending && !cotacoes.error && foraMix.consulta.isSuccess;
  const carregando = aba === "pendentes" ? dados.loading || cientes.isPending || cotacoes.isPending || foraMix.consulta.isPending || loadingDept : aba === "cotacao" ? cotacoes.isPending || loadingDept : cientes.isPending || loadingDept;
  const podeExibir = aba === "cientes" ? cientes.isSuccess && !loadingDept : aba === "cotacao" ? cotacoes.isSuccess && !loadingDept : pronto;
  const semBase = aba === "pendentes" && !dados.loading && !dados.erro && !dados.nivelProduto;

  function exportar(formato: "xlsx" | "pdf") {
    if (!podeExibir || carregando || !filtradas.length) return;
    const opcoes: OpcoesGestaoExport = {
      loja: lojas.find((l) => l.id === storeId)?.name ?? "Loja", mes, aba,
      meses: mesesAnteriores.map((p) => rotuloMes(p.inicio)), linhas: filtradas,
      filtros: [categoria === "todas" ? "Todos os departamentos" : categoria,
        tipo === "todos" ? "Todas as situações" : tipo === "sem_giro" ? "Sem giro" : "Em queda",
        busca.trim() ? `Busca: ${busca.trim()}` : "", aba === "cotacao" && dataCotacao !== "todas" ? `Envio: ${dataBR(dataCotacao)}` : ""].filter(Boolean).join(" · "),
    };
    try {
      const inicio = performance.now();
      const blob = formato === "xlsx" ? excelGestao(opcoes) : pdfGestao(opcoes, logoExport);
      if (performance.now() - inicio > 900) setArquivoExport({ blob, opcoes, formato });
      else { setArquivoExport(null); baixarGestao(blob, opcoes, formato); }
    }
    catch { toast.error(`Não foi possível exportar ${formato === "xlsx" ? "o Excel" : "o PDF"}. Tente novamente.`); }
  }

  const contextoSelecao = JSON.stringify([storeId, mes, aba, categoria, tipo, busca]);
  const chavesSelecionadas = selecao.contexto === contextoSelecao ? selecao.chaves : new Set<string>();
  const selecionados = pendentesFiltrados.filter((p) => chavesSelecionadas.has(p.chave));
  const paginaSelecionada = visiveis.length > 0 && visiveis.every((p) => chavesSelecionadas.has(p.chave));
  const paginaParcial = visiveis.some((p) => chavesSelecionadas.has(p.chave));
  function selecionar(itens: { chave: string }[], valor: boolean) {
    setSelecao((anterior) => ({ contexto: contextoSelecao, chaves: selecionarProdutosGestao(anterior.contexto === contextoSelecao ? anterior.chaves : new Set(), itens, valor) }));
  }

  async function registrarLote(acao: Acao) {
    if (!user || !pronto || salvando || travaLote.current || !selecionados.length) return;
    travaLote.current = true;
    const itens = [...selecionados];
    const contexto = contextoSelecao;
    const chaveConsulta = acao === "fora_mix" ? chaveForaMix(storeId) : [...(acao === "ciente" ? queryKey : queryKeyCotacoes)];
    const nome = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
    const hoje = hojeSaoPaulo();
    let feitos = 0;
    setSalvando("lote"); setAcaoSalvando(acao); setProgressoLote({ feitos: 0, total: itens.length });
    try {
      await processarLoteGestao(itens, async (lote) => {
        const registros = lote.map((p) => ({ store_id: storeId, mes: mesData, produto_chave: p.chave, codigo: p.codigo, ean: p.ean, descricao: p.produto, categoria: p.categoria, tipo: p.tipo, user_id: user.id, user_nome: nome || "Usuário" }));
        const opcoes = { onConflict: "store_id,mes,produto_chave", ignoreDuplicates: true };
        const resultado = acao === "fora_mix"
          ? await supabase.from("produtos_fora_mix").upsert(registros.map(({ mes: _mes, tipo: _tipo, ...r }) => r), { onConflict: "store_id,produto_chave", ignoreDuplicates: true })
          : acao === "ciente"
          ? await supabase.from("produtos_gestao_cientes").upsert(registros, opcoes)
          : await supabase.from("produtos_gestao_cotacoes").upsert(registros.map((r, i) => ({ ...r, data_envio: hoje, estoque: lote[i].estoque, media_vol: lote[i].mediaVol })), opcoes);
        if (resultado.error) throw resultado.error;
        setSelecao((anterior) => anterior.contexto === contexto ? { contexto, chaves: selecionarProdutosGestao(anterior.chaves, lote, false) } : anterior);
      }, (n) => { feitos = n; setProgressoLote({ feitos: n, total: itens.length }); });
      toast.success(`${feitos} produtos ${acao === "fora_mix" ? "colocados fora do mix" : acao === "ciente" ? "marcados como cientes" : "enviados para cotação"}.`);
    } catch {
      toast.error(`${feitos} de ${itens.length} produtos concluídos. Os restantes continuam selecionados para tentar novamente.`);
    } finally {
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      setSalvando(null); setAcaoSalvando(null); setProgressoLote(null); travaLote.current = false;
    }
  }

  async function marcar(p: ProdutoGestao) {
    if (!user || !pronto || salvando) return;
    setSalvando(p.chave); setAcaoSalvando("ciente");
    const chaveConsulta = [...queryKey];
    try {
      const nomeMetadata = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
      const { error } = await supabase.from("produtos_gestao_cientes").insert({ store_id: storeId, mes: mesData, produto_chave: p.chave, codigo: p.codigo, ean: p.ean, descricao: p.produto, categoria: p.categoria, tipo: p.tipo, user_id: user.id, user_nome: nomeMetadata || "Usuário" });
      if (error && error.code !== "23505") throw error;
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      toast.success("Ciente registrado neste mês.");
    } catch { toast.error("Não foi possível salvar a ciência. O produto continua pendente."); }
    finally { setSalvando(null); setAcaoSalvando(null); }
  }

  async function enviarCotacao(p: ProdutoPendente) {
    if (!user || !pronto || salvando) return;
    setSalvando(p.chave); setAcaoSalvando("cotacao");
    const chaveConsulta = [...queryKeyCotacoes];
    try {
      const nomeMetadata = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
      const hoje = hojeSaoPaulo();
      const { error } = await supabase.from("produtos_gestao_cotacoes").insert({ store_id: storeId, mes: mesData, data_envio: hoje, produto_chave: p.chave, codigo: p.codigo, ean: p.ean, descricao: p.produto, categoria: p.categoria, tipo: p.tipo, estoque: p.estoque, media_vol: p.mediaVol, user_id: user.id, user_nome: nomeMetadata || "Usuário" });
      if (error && error.code !== "23505") throw error;
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      toast.success(`Enviado para cotação em ${dataBR(hoje)}.`);
    } catch { toast.error("Não foi possível enviar para cotação. O produto continua pendente."); }
    finally { setSalvando(null); setAcaoSalvando(null); }
  }

  async function colocarForaMix(p: ProdutoGestao) {
    if (!user || !pronto || salvando) return;
    setSalvando(p.chave); setAcaoSalvando("fora_mix");
    const chaveConsulta = chaveForaMix(storeId);
    try {
      const nomeMetadata = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
      const { error } = await supabase.from("produtos_fora_mix").insert({ store_id: storeId, produto_chave: p.chave, codigo: p.codigo, ean: p.ean, descricao: p.produto, categoria: p.categoria, user_id: user.id, user_nome: nomeMetadata || "Usuário" });
      if (error && error.code !== "23505") throw error;
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      toast.success("Produto fora do mix. Para voltar, abra Produtos fora do mix.");
    } catch { toast.error("Não foi possível colocar o produto fora do mix. Ele continua pendente."); }
    finally { setSalvando(null); setAcaoSalvando(null); }
  }

  async function desfazerCotacao(chave: string) {
    if (!user || salvando) return;
    setSalvando(chave); setAcaoSalvando("cotacao");
    const chaveConsulta = [...queryKeyCotacoes];
    try {
      const { error } = await supabase.from("produtos_gestao_cotacoes").delete().eq("store_id", storeId).eq("mes", mesData).eq("produto_chave", chave);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      toast.success("Produto retirado da cotação e devolvido às pendências.");
    } catch { toast.error("Não foi possível retirar o produto da cotação."); }
    finally { setSalvando(null); setAcaoSalvando(null); }
  }

  async function enviarParaVr() {
    if (!user || enviandoVr || dataCotacao === "todas") return;
    setEnviandoVr(true); setEnvioVr(null);
    const chaveConsulta = [...queryKeyCotacoes];
    const data = dataCotacao;
    try {
      const { data: r, error } = await supabase.functions.invoke("enviar-cotacao-vr", { body: { store_id: storeId, mes: mesData, data_envio: data } });
      if (error || !r?.ok) { toast.error(r?.erro ? `Não enviado ao VR: ${r.erro}${r.parcial ? ` (${r.parcial})` : ""}` : "Não foi possível enviar ao VR. Nada foi confirmado."); return; }
      setEnvioVr({ data, senha: r.senha, enviados: r.enviados, jaExistiam: r.ja_existiam, fora: [...(r.nao_encontrados ?? []), ...(r.sem_codigo ?? [])] });
      if (r.aviso) toast.warning(r.aviso);
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
    } catch { toast.error("Não foi possível enviar ao VR. Nada foi confirmado."); }
    finally { setEnviandoVr(false); }
  }

  async function baixarCotacao() {
    const itens = filtradas.filter((p): p is typeof p & Cotacao => "data_envio" in p);
    if (!itens.length) return;
    const XLSX = await import("xlsx");
    const planilha = XLSX.utils.json_to_sheet(linhasPlanilhaCotacao(itens));
    planilha["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 48 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 22 }];
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, planilha, "Cotação");
    const loja = (lojas.find((l) => l.id === storeId)?.name ?? "loja").replace(/[^\p{L}\p{N}]+/gu, "-");
    XLSX.writeFile(livro, `cotacao-${loja}-${dataCotacao === "todas" ? mes : dataCotacao}.xlsx`);
  }

  async function desfazer(chave: string) {
    if (!user || salvando) return;
    setSalvando(chave);
    const chaveConsulta = [...queryKey];
    try {
      const { error } = await supabase.from("produtos_gestao_cientes").delete().eq("store_id", storeId).eq("mes", mesData).eq("produto_chave", chave);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: chaveConsulta });
      toast.success("Ciência desfeita.");
    } catch { toast.error("Não foi possível desfazer a ciência."); }
    finally { setSalvando(null); }
  }

  return (
    <ClientLayout storeName={lojas.find((l) => l.id === storeId)?.name}>
      <div className="w-full mx-auto space-y-4 p-3 sm:p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Gestão Produtos sem giro e em queda</h1>
          <Tooltip>
            <TooltipTrigger asChild>
              <button className="text-muted-foreground hover:text-foreground" aria-label="Como é calculado">
                <Info className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Volume do dia 1 ao dia {Number(dados.fim.slice(-2))} comparado com os mesmos dias dos 3 meses anteriores.
              Ao marcar Ciente ou Enviar para cotação, o produto sai das pendências somente neste mês.
              O envio para cotação fica registrado com a data do dia.
              Fora do mix tira o produto dos relatórios de todos os meses, até você devolvê-lo.
            </TooltipContent>
          </Tooltip>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={!podeExibir || carregando || !filtradas.length} onClick={() => exportar("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</Button>
            <Button size="sm" variant="outline" disabled={!podeExibir || carregando || !filtradas.length} onClick={() => exportar("pdf")}><FileText className="mr-2 h-4 w-4" />PDF</Button>
            {arquivoExport && <Button size="sm" onClick={() => baixarGestao(arquivoExport.blob, arquivoExport.opcoes, arquivoExport.formato)}><Download className="mr-2 h-4 w-4" />Baixar {arquivoExport.formato === "pdf" ? "PDF" : "Excel"}</Button>}
          </div>
        </div>

        <Card className="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[auto_auto_auto_minmax(240px,1fr)] xl:items-end">
            {lojas.length > 1 && (
              <div className="min-w-0 space-y-1">
                <label className="text-xs text-muted-foreground">Loja</label>
                <Select value={storeId} disabled={!!salvando} onValueChange={(id) => { setStoreId(id); setCategoria("todas"); saveSelectedStore(id); }}>
                  <SelectTrigger className="w-full xl:w-[220px]" aria-label="Loja"><SelectValue placeholder="Loja" /></SelectTrigger>
                  <SelectContent className="bg-popover">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <label className="text-xs text-muted-foreground">Mês</label>
              <Input
                type="month"
                aria-label="Mês"
                className="w-full xl:w-[180px]"
                value={mes}
                disabled={!!salvando}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                    setMes(e.target.value);
                    setCategoria("todas");
                  }
                }}
              />
            </div>

            <Button className="w-full sm:w-auto" disabled={!storeId || dados.loading || !!salvando} onClick={() => { void dados.refresh(); void cientes.refetch(); void cotacoes.refetch(); void foraMix.consulta.refetch(); }}>
              <RefreshCw className="w-4 h-4 mr-2" />Atualizar
            </Button>

            <div className="min-w-0 space-y-1">
              <label className="text-xs text-muted-foreground">Buscar</label>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-8" aria-label="Buscar produto" placeholder="Código, descrição ou EAN" value={busca} disabled={!!salvando} onChange={(e) => setBusca(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[220px_220px_1fr] xl:items-end">
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Categoria</div>
              <Select value={categoria} disabled={!!salvando} onValueChange={setCategoria}>
                <SelectTrigger className="h-8 w-full text-xs" aria-label="Categoria"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="todas">Todas as categorias</SelectItem>
                  {categorias.map((c) => <SelectItem key={c} value={c}>{c} ({quantidadesCategorias.get(c) ?? 0})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Situação</div>
              <Select value={tipo} disabled={!!salvando} onValueChange={setTipo}>
                <SelectTrigger className="h-8 w-full text-xs" aria-label="Situação"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="todos">Todas as situações</SelectItem>
                  <SelectItem value="sem_giro">Sem giro</SelectItem>
                  <SelectItem value="em_queda">Em queda</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1 sm:col-span-2 xl:col-span-1 xl:justify-self-end">
              <div className="text-xs text-muted-foreground">Exibir</div>
              <Tabs value={aba} onValueChange={(valor) => { if (!salvando) setAba(valor); }}>
                <TabsList className="h-8">
                  <TabsTrigger value="pendentes">Pendentes</TabsTrigger>
                  <TabsTrigger value="cientes">Cientes do mês</TabsTrigger>
                  <TabsTrigger value="cotacao">Em cotação</TabsTrigger>
                </TabsList>
              </Tabs>
              <Button asChild variant="link" size="sm" className="h-auto p-0"><Link to="/produtos-fora-mix"><Ban className="mr-1 h-3.5 w-3.5" />Produtos fora do mix{foraMix.consulta.isSuccess ? ` (${foraMix.registros.length})` : ""}</Link></Button>
            </div>
          </div>

          {aba === "cotacao" && cotacoes.isSuccess && (
            <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-end">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Data do envio</div>
                <Select value={dataCotacao} onValueChange={setDataCotacao}>
                  <SelectTrigger className="h-8 w-full text-xs sm:w-[220px]" aria-label="Data do envio"><SelectValue /></SelectTrigger>
                  <SelectContent className="bg-popover">
                    <SelectItem value="todas">Todas as datas do mês ({cotados.length})</SelectItem>
                    {datasEnvio.map((d) => <SelectItem key={d.data} value={d.data}>{dataBR(d.data)} ({d.quantidade})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <Button size="sm" variant="outline" className="w-full sm:w-auto" disabled={!filtradas.length} onClick={() => void baixarCotacao()}>
                <Download className="w-4 h-4 mr-2" />Baixar lista (.xlsx)
              </Button>
              <Button size="sm" variant="outline" className="w-full sm:w-auto" disabled={dataCotacao === "todas"} title={dataCotacao === "todas" ? "Escolha uma data do envio" : "Abre uma nova cotação de fornecedores com os produtos dessa data"} onClick={() => navigate(`/cotacoes?lista=${dataCotacao}`)}>
                <Users className="w-4 h-4 mr-2" />Cotar com fornecedores
              </Button>
              {lojaVr && (
                <Button size="sm" className="w-full sm:w-auto" disabled={dataCotacao === "todas" || enviandoVr || !!salvando} title={dataCotacao === "todas" ? "Escolha uma data do envio" : "Grava a lista inteira dessa data na fila do coletor da Pré-Cotação do VR Master"} onClick={() => void enviarParaVr()}>
                  <Upload className="w-4 h-4 mr-2" />{enviandoVr ? "Enviando ao VR…" : dataCotacao === "todas" ? "Enviar para o VR (escolha a data)" : `Enviar lista de ${dataBR(dataCotacao)} para o VR`}
                </Button>
              )}
            </div>
          )}

          {aba === "cotacao" && envioVr && (
            <div className="rounded-md border border-success/40 bg-success/10 p-3 text-sm" role="status">
              <div className="font-semibold">Lista de {dataBR(envioVr.data)} gravada no coletor do VR — senha <span className="tabular-nums text-base">{envioVr.senha}</span></div>
              <div className="text-muted-foreground">
                {envioVr.enviados} {envioVr.enviados === 1 ? "produto novo" : "produtos novos"} na fila{envioVr.jaExistiam > 0 ? ` · ${envioVr.jaExistiam} já estavam` : ""}.
                No VR Master: Pré-Cotação Fornecedor → Importação de Item Coletor.
              </div>
              {envioVr.fora.length > 0 && (
                <div className="mt-1 text-destructive">Não entraram ({envioVr.fora.length}) por não terem código no VR: {envioVr.fora.slice(0, 5).join("; ")}{envioVr.fora.length > 5 ? "…" : ""}</div>
              )}
            </div>
          )}

          {podeExibir && categoriasFiltradas.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <span className="text-xs font-medium text-muted-foreground">Produtos por categoria no filtro:</span>
              {categoriasFiltradas.map((c) => (
                <Badge key={c.categoria} variant="secondary" className="font-normal">
                  {c.categoria}: <strong className="ml-1 tabular-nums">{c.quantidade}</strong>
                </Badge>
              ))}
            </div>
          )}
        </Card>

        {(dados.erro || cientes.error || cotacoes.error) && (
          <Card className="p-4 text-sm text-muted-foreground flex flex-wrap items-center gap-2" role="alert">
            <Info className="w-4 h-4 text-destructive" />
            <span>{dados.erro ? `Não foi possível concluir a análise: ${dados.erro}` : "Não foi possível carregar as marcações deste mês."}</span>
            {(cientes.error || cotacoes.error) && <Button variant="link" className="h-auto p-0" onClick={() => { void cientes.refetch(); void cotacoes.refetch(); }}>Tentar novamente</Button>}
          </Card>
        )}

        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Sem giro pendentes", valor: pronto ? pendentesFiltrados.filter((p) => p.tipo === "sem_giro").length : "—" },
            { label: "Em queda pendentes", valor: pronto ? pendentesFiltrados.filter((p) => p.tipo === "em_queda").length : "—" },
            { label: "Cientes no mês", valor: cientes.isSuccess && !loadingDept ? cientesFiltrados.length : "—" },
            { label: "Em cotação no mês", valor: cotacoes.isSuccess && !loadingDept ? cotadosFiltrados.length : "—" },
            { label: "Fora do mix", valor: foraMix.consulta.isSuccess ? foraMix.registros.length : "—" },
          ].map((c) => (
            <Card key={c.label} className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{c.label}</div>
              <div className="mt-1 break-words text-lg font-bold text-foreground md:text-xl">{c.valor}</div>
            </Card>
          ))}
        </div>

        {aba === "pendentes" && pronto && filtradas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label="Seleção de produtos">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox aria-label="Selecionar produtos da página" checked={paginaSelecionada ? true : paginaParcial ? "indeterminate" : false} disabled={!!salvando} onCheckedChange={(valor) => selecionar(visiveis, valor === true)} />
              Página ({visiveis.length})
            </label>
            <Button variant="outline" size="sm" disabled={!!salvando} onClick={() => selecionar(pendentesFiltrados, true)}><CheckCheck className="mr-2 h-4 w-4" />Selecionar todos do filtro ({pendentesFiltrados.length})</Button>
            <span className="text-sm text-muted-foreground" role="status">{selecionados.length} selecionados</span>
            {selecionados.length > 0 && <Button variant="ghost" size="sm" disabled={!!salvando} onClick={() => selecionar(pendentesFiltrados, false)}>Limpar seleção</Button>}
            <Button size="sm" variant="outline" disabled={!!salvando || !selecionados.length} onClick={() => setConfirmacao("ciente")}><Check className="mr-2 h-4 w-4" />Cientes selecionados</Button>
            <Button size="sm" disabled={!!salvando || !selecionados.length} onClick={() => setConfirmacao("cotacao")}><Send className="mr-2 h-4 w-4" />Enviar selecionados para cotação</Button>
            <Button size="sm" variant="outline" disabled={!!salvando || !selecionados.length} onClick={() => setConfirmacao("fora_mix")}><Ban className="mr-2 h-4 w-4" />Fora do mix selecionados</Button>
            {progressoLote && <span className="w-full text-sm text-muted-foreground" role="status">{acaoSalvando === "fora_mix" ? "Colocando fora do mix" : acaoSalvando === "ciente" ? "Registrando ciências" : "Enviando para cotação"}: {progressoLote.feitos} de {progressoLote.total} produtos</span>}
          </div>
        )}
        <AlertDialog open={confirmacao !== null} onOpenChange={(aberto) => { if (!aberto) setConfirmacao(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmacao === "fora_mix" ? "Colocar produtos fora do mix?" : confirmacao === "ciente" ? "Registrar ciências em lote?" : "Enviar produtos para cotação?"}</AlertDialogTitle>
              <AlertDialogDescription>{selecionados.length} produtos selecionados de {lojas.find((l) => l.id === storeId)?.name} {confirmacao === "fora_mix" ? "deixarão de aparecer nos relatórios de sem giro, em queda e sem venda, em todos os meses. Você pode devolvê-los na tela Produtos fora do mix." : `no mês ${mes.split("-").reverse().join("/")} sairão das pendências deste mês.`} {confirmacao === "fora_mix" ? "" : confirmacao === "cotacao" ? "Ficarão na aba Em cotação; este passo não envia ao VR." : "A ciência ficará registrada com seu usuário."} Registros anteriores não serão substituídos.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => { if (confirmacao) void registrarLote(confirmacao); }}>Confirmar</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Card className="overflow-hidden">
          {carregando ? (
            <div className="p-4 space-y-2">
              <p className="text-sm text-muted-foreground">Analisando produtos…</p>
              {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
            </div>
          ) : semBase ? (
            <div className="p-10 text-center text-muted-foreground text-sm">Sem dados de produtos disponíveis para esta loja e período.</div>
          ) : !podeExibir ? (
            <div className="p-10 text-center text-muted-foreground text-sm">Não foi possível exibir os produtos. Tente atualizar.</div>
          ) : !filtradas.length ? (
            <div className="p-10 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
              <CheckCheck className="w-6 h-6 text-success" />
              {aba === "cientes" ? "Nenhum produto ciente neste filtro." : aba === "cotacao" ? "Nenhum produto enviado para cotação neste filtro." : "Nenhum produto pendente neste filtro."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    {aba === "pendentes" && <th className="px-3 py-2"><Checkbox aria-label="Selecionar página" checked={paginaSelecionada ? true : paginaParcial ? "indeterminate" : false} disabled={!!salvando} onCheckedChange={(valor) => selecionar(visiveis, valor === true)} /></th>}
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Cód.</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Descrição</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-left">EAN</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Categoria</th>
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-left">Situação</th>
                    {aba === "pendentes" ? (
                      <>
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Vol. atual</th>
                        {mesesAnteriores.map((periodo) => (
                          <th key={periodo.inicio} className="px-3 py-2 font-medium whitespace-nowrap text-right">{rotuloMes(periodo.inicio)}</th>
                        ))}
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Média 3 meses</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Queda</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-right" title="Compras dos últimos 90 dias menos as vendas desde a última entrada até ontem. Sem entrada no período: estoque do cadastro da loja.">Estoque</th>
                      </>
                    ) : (
                      <>
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-left">{aba === "cotacao" ? "Enviado em" : "Ciência em"}</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap text-left">{aba === "cotacao" ? "Enviado por" : "Marcado por"}</th>
                        {aba === "cotacao" && lojaVr && <th className="px-3 py-2 font-medium whitespace-nowrap text-left">No VR</th>}
                      </>
                    )}
                    <th className="px-3 py-2 font-medium whitespace-nowrap text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((p) => (
                    <tr key={p.chave} className="border-t border-border hover:bg-muted/30">
                      {aba === "pendentes" && <td className="px-3 py-2"><Checkbox aria-label={`Selecionar ${p.codigo || p.produto}`} checked={chavesSelecionadas.has(p.chave)} disabled={!!salvando} onCheckedChange={(valor) => selecionar([p], valor === true)} /></td>}
                      <td className="px-3 py-2 whitespace-nowrap">{p.codigo || "—"}</td>
                      <td className="px-3 py-2 min-w-[220px] font-medium">{p.produto}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{p.ean || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{p.categoria}</td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className={p.tipo === "sem_giro" ? "text-warning border-warning/30 whitespace-nowrap" : "text-destructive border-destructive/30 whitespace-nowrap"}>
                          {p.tipo === "sem_giro" ? "Sem giro" : "Em queda"}
                        </Badge>
                      </td>
                      {aba === "pendentes" ? (
                        <>
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{volume(p.atualVol)}</td>
                          {p.volumesMeses.map((valor, indice) => (
                            <td key={mesesAnteriores[indice]?.inicio ?? indice} className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{volume(valor)}</td>
                          ))}
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{volume(p.mediaVol)}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums text-destructive">{volume(p.queda)}%</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{volume(p.estoque)}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 whitespace-nowrap">{"created_at" in p ? new Date(p.created_at).toLocaleString("pt-BR") : "—"}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{"user_nome" in p ? p.user_nome || "Usuário" : "—"}</td>
                          {aba === "cotacao" && lojaVr && <td className="px-3 py-2 whitespace-nowrap">{statusVr(p as Partial<Cotacao>) ?? <span className="text-muted-foreground">Não enviado</span>}</td>}
                        </>
                      )}
                      <td className="px-3 py-2 text-right whitespace-nowrap">{acao(p)}</td>
                    </tr>
                  ))}
                </tbody>
                {aba === "pendentes" && subtotal && (
                  <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">
                    <tr>
                      <td colSpan={6} className="px-3 py-3 whitespace-nowrap">
                        Subtotal do filtro · {subtotal.quantidade} {subtotal.quantidade === 1 ? "produto" : "produtos"}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{volume(subtotal.atualVol)}</td>
                      {subtotal.volumesMeses.map((valor, indice) => (
                        <td key={mesesAnteriores[indice]?.inicio ?? indice} className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{volume(valor)}</td>
                      ))}
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{volume(subtotal.mediaVol)}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-destructive">{volume(subtotal.queda)}%</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">{volume(subtotal.estoque)}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {podeExibir && filtradas.length > PAGE_SIZE && (
            <div className="flex flex-col gap-3 border-t border-border p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground">Página {paginaAtual} de {totalPaginas} — {filtradas.length} produtos</span>
              <div className="grid grid-cols-2 gap-2">
                <Button className="w-full" size="sm" variant="outline" disabled={paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</Button>
                <Button className="w-full" size="sm" variant="outline" disabled={paginaAtual >= totalPaginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </ClientLayout>
  );

  function acao(p: typeof linhas[number]) {
    if (aba === "pendentes") {
      const item = pendentes.find((i) => i.chave === p.chave);
      const ocupado = salvando === p.chave;
      return (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" disabled={!!salvando || !pronto} onClick={() => { if (item) void marcar(item); }}><Check className="w-4 h-4 mr-2" />{ocupado && acaoSalvando === "ciente" ? "Salvando…" : "Ciente"}</Button>
          <Button size="sm" variant="outline" disabled={!!salvando || !pronto} onClick={() => { if (item) void enviarCotacao(item); }}><Send className="w-4 h-4 mr-2" />{ocupado && acaoSalvando === "cotacao" ? "Enviando…" : "Enviar para cotação"}</Button>
          <Button size="sm" variant="outline" disabled={!!salvando || !pronto} onClick={() => { if (item) void colocarForaMix(item); }}><Ban className="w-4 h-4 mr-2" />{ocupado && acaoSalvando === "fora_mix" ? "Salvando…" : "Fora do mix"}</Button>
        </div>
      );
    }
    return <Button size="sm" variant="ghost" disabled={!!salvando} onClick={() => void (aba === "cotacao" ? desfazerCotacao(p.chave) : desfazer(p.chave))}><Undo2 className="w-4 h-4 mr-2" />Desfazer</Button>;
  }
}
