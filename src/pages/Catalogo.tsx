import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Download, RefreshCw, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import * as XLSX from "xlsx";
import { salvarWorkbook } from "@/lib/exportBranding";
import { supabase } from "@/integrations/supabase/client";
import { ALIAS_EAN, chamarRelatorio, avisoRelatorio, pick as col } from "@/lib/vrReport";
import { carregarBaseCatalogo, carregarCodigosAtivos12m, normalizarCodigo, filtrarCatalogo, temBaseSalva, type CatalogoItem } from "@/lib/catalogoProdutos";
import { carregarCodigosComMovimento, type FiltroMovimento, type TipoMovimento } from "@/lib/catalogoMovimento";
import { gerarDescricoesEncarte } from "@/lib/descricaoEncarte";
import { useAuth } from "@/hooks/useAuth";
import ClientLayout from "@/components/ClientLayout";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CartProgressOverlay } from "@/components/CartProgress";

interface Store { id: string; name: string }

interface Linha {
  codigo: string | number;
  descricao: string;
  custo: string | number | null;
  preco_venda: string | number | null;
  preco_oferta: string | number | null;
  codigo_barras: string | null;
  m1_departamento: string | null;
  m2_grupo: string | null;
  m3_subgrupo: string | null;
  m4_familia: string | null;
  /** Descrição para encarte calculada (sem sabor/fragrância). */
  sugestao_encarte?: string;
}

const PAGE_SIZE = 50;

const fmtBRL = (v: any) => {
  const n = parseFloat(String(v ?? ""));
  if (isNaN(n)) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
};

const Catalogo = () => {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaAtiva, setBuscaAtiva] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [tipoMov, setTipoMov] = useState<TipoMovimento>("ambos");
  const [periodoAtivo, setPeriodoAtivo] = useState<FiltroMovimento | null>(null);
  // Descrições para encarte alteradas à mão (chave: código sem zeros à esquerda).
  const [descSalvas, setDescSalvas] = useState<Record<string, string>>({});
  const [pagina, setPagina] = useState(0);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [loading, setLoading] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [localTotal, setLocalTotal] = useState<number | null>(null);


  useEffect(() => {
    if (!authLoading && !user) navigate("/login");
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const sid = sessionStorage.getItem("selectedStoreId");
      let lojas: Store[] = [];
      if (isAdmin) {
        const { data } = await supabase.from("stores").select("id, name").order("name");
        lojas = data || [];
      } else {
        const { data } = await supabase
          .from("user_store_access")
          .select("stores(id, name)")
          .eq("user_id", user.id)
          .eq("approved", true);
        lojas = ((data || []) as any[]).map((r) => r.stores).filter(Boolean);
      }
      setStores(lojas);
      if (lojas.length) {
        const pick = lojas.find((s) => s.id === sid) || lojas[0];
        setStoreId(pick.id);
        setStoreName(pick.name);
      }
    })();
  }, [user, isAdmin]);

  useEffect(() => {
    setDescSalvas({});
    if (!storeId) return;
    let ativo = true;
    (async () => {
      const mapa: Record<string, string> = {};
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("produtos_descricao_encarte")
          .select("codigo, descricao").eq("store_id", storeId).order("codigo").range(de, de + 999);
        if (error || !data?.length) break;
        for (const r of data) mapa[r.codigo] = r.descricao;
        if (data.length < 1000) break;
      }
      if (ativo) setDescSalvas(mapa);
    })();
    return () => { ativo = false; };
  }, [storeId]);

  const descEncarte = (l: Linha) => descSalvas[normalizarCodigo(l.codigo)] ?? l.sugestao_encarte ?? l.descricao;

  // Texto vazio ou igual ao automático volta para a descrição automática.
  const salvarDescEncarte = async (l: Linha, texto: string) => {
    const chave = normalizarCodigo(l.codigo);
    const novo = texto.replace(/\s+/g, " ").trim().toUpperCase();
    const automatico = l.sugestao_encarte ?? l.descricao;
    if (!chave || !user || novo === descEncarte(l)) return;
    if (!novo || novo === automatico) {
      const { error } = await supabase.from("produtos_descricao_encarte").delete().eq("store_id", storeId).eq("codigo", chave);
      if (error) { toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }); return; }
      setDescSalvas((m) => { const { [chave]: _, ...resto } = m; return resto; });
      return;
    }
    const { error } = await supabase.from("produtos_descricao_encarte").upsert(
      { store_id: storeId, codigo: chave, descricao: novo, user_id: user.id, updated_at: new Date().toISOString() },
      { onConflict: "store_id,codigo" },
    );
    if (error) { toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" }); return; }
    setDescSalvas((m) => ({ ...m, [chave]: novo }));
  };

  const consultar = async (
    pg: number,
    termo: string,
    limite = PAGE_SIZE,
  ): Promise<{ linhas: Linha[]; aviso: string | null }> => {
    const r = await chamarRelatorio(storeId, "catalogo_produtos", {
      busca: termo,
      limite,
      offset: pg * limite,
    });
    const linhas: Linha[] = r.dados.map((l) => ({
      codigo: col(l, "codigo", "cod_produto", "produto") ?? "",
      descricao: String(col(l, "descricao", "produto", "nome") ?? ""),
      custo: col(l, "custo", "preco_custo") ?? null,
      preco_venda: col(l, "preco_venda", "preco", "venda") ?? null,
      preco_oferta: col(l, "preco_oferta", "oferta") ?? null,
      codigo_barras: (col(l, ...ALIAS_EAN) as string) ?? null,
      m1_departamento: (col(l, "m1_departamento", "departamento", "nivel1", "secao") as string) ?? null,
      m2_grupo: (col(l, "m2_grupo", "grupo", "nivel2", "categoria") as string) ?? null,
      m3_subgrupo: (col(l, "m3_subgrupo", "subgrupo", "nivel3") as string) ?? null,
      m4_familia: (col(l, "m4_familia", "familia", "nivel4") as string) ?? null,
    }));
    // Alguns ERPs repetem o mesmo item (uma linha por tabela de preco/embalagem):
    // mantemos apenas a primeira ocorrencia de cada codigo (ou codigo de barras).
    const vistos = new Set<string>();
    const unicas = linhas.filter((l) => {
      const chave =
        String(l.codigo ?? "").trim().replace(/^0+/, "") ||
        String(l.codigo_barras ?? "").trim() ||
        l.descricao.trim().toUpperCase();
      if (!chave || vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
    const ativos = await carregarCodigosAtivos12m(storeId);
    const comMov = ativos ? unicas.filter((l) => ativos.has(normalizarCodigo(l.codigo))) : unicas;
    const sugestoes = gerarDescricoesEncarte(
      comMov.map((l) => ({ codigo: String(l.codigo), descricao: l.descricao, familia: l.m4_familia })),
    );
    return {
      linhas: comMov.map((l) => ({ ...l, sugestao_encarte: sugestoes.get(String(l.codigo)) })),
      aviso: avisoRelatorio(r),
    };
  };

  const doItem = (p: CatalogoItem): Linha => ({
    codigo: p.codigo,
    descricao: p.descricao,
    custo: p.custo,
    preco_venda: p.preco,
    preco_oferta: p.precoOferta,
    codigo_barras: p.ean || null,
    m1_departamento: p.n1 || null,
    m2_grupo: p.n2 || null,
    m3_subgrupo: p.n3 || null,
    m4_familia: p.n4 || null,
  });

  // Só produtos com compra ou venda nos últimos 12 meses (quando o Hub tem esse dado).
  const baseAtiva = async () => {
    const [base, ativos] = await Promise.all([carregarBaseCatalogo(storeId), carregarCodigosAtivos12m(storeId)]);
    return ativos ? base.filter((p) => ativos.has(normalizarCodigo(p.codigo))) : base;
  };

  // Lojas cujo conector nao publica "catalogo_produtos" (caso dos VR)
  // montam a base com produtos + produtos_precos + estoque_atual.
  // Com filtro de movimentação, vale o cadastro inteiro restrito a quem teve
  // compra e/ou venda no intervalo; uma leitura que falha interrompe a lista.
  const listaLocal = async (termo: string, periodo: FiltroMovimento | null): Promise<Linha[]> => {
    let base: CatalogoItem[];
    if (periodo) {
      const [cadastro, mov] = await Promise.all([
        carregarBaseCatalogo(storeId),
        carregarCodigosComMovimento(storeId, periodo),
      ]);
      if (mov.erro) throw new Error(mov.erro);
      base = cadastro.filter((p) => mov.codigos.has(normalizarCodigo(p.codigo)));
    } else {
      base = await baseAtiva();
    }
    // A família é avaliada no cadastro todo, não só na página exibida.
    const sugestoes = gerarDescricoesEncarte(base.map((p) => ({ codigo: p.codigo, descricao: p.descricao, familia: p.n4 })));
    return filtrarCatalogo(base, termo, base.length).map((p) => ({ ...doItem(p), sugestao_encarte: sugestoes.get(p.codigo) }));
  };

  const buscarLocal = async (
    pg: number,
    termo: string,
    periodo: FiltroMovimento | null = null,
    limite = PAGE_SIZE,
  ): Promise<{ linhas: Linha[]; total: number }> => {
    const filtradas = await listaLocal(termo, periodo);
    return {
      linhas: filtradas.slice(pg * limite, pg * limite + limite),
      total: filtradas.length,
    };
  };

  const buscar = async (pg = pagina, termo = buscaAtiva, periodo = periodoAtivo) => {
    if (!storeId) return;
    setLoading(true);
    try {
      // Synced stores open from the Hub immediately, without querying the bridge.
      if (periodo || (await temBaseSalva(storeId))) {
        const { linhas: locais, total } = await buscarLocal(pg, termo, periodo);
        setLocalTotal(total);
        setLinhas(locais);
        setAviso(total ? null : periodo ? "Nenhum produto com movimentação neste intervalo." : "Nenhum produto encontrado.");
        return;
      }
      const { linhas: l, aviso: a } = await consultar(pg, termo);
      if (l.length) {
        setLocalTotal(null);
        setLinhas(l);
        setAviso(a);
        return;
      }
      // fallback: base montada localmente
      const { linhas: locais, total } = await buscarLocal(pg, termo);
      if (total) {
        setLocalTotal(total);
        setLinhas(locais);
        setAviso(null);
      } else {
        setLocalTotal(null);
        setLinhas([]);
        setAviso(a ?? "Nenhum produto encontrado.");
      }
    } catch (err: any) {
      setLinhas([]);
      setAviso(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (storeId) buscar(pagina, buscaAtiva, periodoAtivo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, pagina, buscaAtiva, periodoAtivo]);

  const aplicarBusca = () => {
    setPagina(0);
    setBuscaAtiva(busca.trim());
    if ((inicio || fim) && !(inicio && fim && inicio <= fim)) {
      toast({ title: "Informe o intervalo", description: "Preencha as duas datas da movimentação, com a inicial antes da final.", variant: "destructive" });
      return;
    }
    setPeriodoAtivo(inicio && fim ? { inicio, fim, tipo: tipoMov } : null);
  };

  const limparPeriodo = () => {
    setInicio("");
    setFim("");
    setPagina(0);
    setPeriodoAtivo(null);
  };

  const exportar = async () => {
    setExportando(true);
    try {
      const LOTE = 1000;
      const todas: Linha[] = [];
      if (localTotal !== null) {
        todas.push(...(await listaLocal(buscaAtiva, periodoAtivo)));
      } else {
        for (let pg = 0; pg < 200; pg++) {
          const { linhas: parte } = await consultar(pg, buscaAtiva, LOTE);
          todas.push(...parte);
          if (parte.length < LOTE) break;
        }
      }
      const dados = todas.map((l) => ({
        Código: l.codigo,
        Descrição: l.descricao,
        "Descrição para encarte": descEncarte(l),
        Custo: parseFloat(String(l.custo ?? "")) || 0,
        "Preço de Venda": parseFloat(String(l.preco_venda ?? "")) || 0,
        "Preço Oferta": parseFloat(String(l.preco_oferta ?? "")) || 0,
        "Cód. Barras": l.codigo_barras ?? "",
        "M1 Departamento": l.m1_departamento ?? "",
        "M2 Grupo": l.m2_grupo ?? "",
        "M3 Subgrupo": l.m3_subgrupo ?? "",
        "M4 Família": l.m4_familia ?? "",
      }));
      const ws = XLSX.utils.json_to_sheet(dados);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Catálogo");
      salvarWorkbook(wb, "Catálogo de Produtos");
      toast({ title: `Exportado`, description: `${dados.length} produto(s) exportado(s).` });
    } catch (err: any) {
      toast({ title: "Falha ao exportar", description: err.message, variant: "destructive" });
    } finally {
      setExportando(false);
    }
  };



  return (
    <ClientLayout storeName={storeName}>
      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Catálogo de Produtos</h1>
          <p className="text-sm text-muted-foreground">
            Consulta no sistema da loja. A descrição para encarte é uma alternativa sem sabor ou fragrância (vale para toda a família) e pode ser ajustada; a descrição original não muda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
          {stores.length > 1 && (
            <Select
              value={storeId}
              onValueChange={(v) => {
                setStoreId(v);
                setStoreName(stores.find((s) => s.id === v)?.name || "");
                setPagina(0);
              }}
            >
              <SelectTrigger className="w-56"><SelectValue placeholder="Loja" /></SelectTrigger>
              <SelectContent>
                {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && aplicarBusca()}
              placeholder="Buscar por código ou descrição"
              className="pl-8"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Movimentação</span>
            <Select value={tipoMov} onValueChange={(v) => setTipoMov(v as TipoMovimento)}>
              <SelectTrigger className="w-[170px]" aria-label="Tipo de movimentação"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ambos">Compras ou vendas</SelectItem>
                <SelectItem value="vendas">Só vendas</SelectItem>
                <SelectItem value="compras">Só compras</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">de</span>
            <Input type="date" aria-label="Movimentação de" value={inicio} onChange={(e) => setInicio(e.target.value)} className="w-[150px]" />
            <span className="text-xs text-muted-foreground">até</span>
            <Input type="date" aria-label="Movimentação até" value={fim} onChange={(e) => setFim(e.target.value)} className="w-[150px]" />
            {periodoAtivo && (
              <Button variant="ghost" size="sm" onClick={limparPeriodo}>Limpar</Button>
            )}
          </div>
          <Button onClick={aplicarBusca} disabled={loading}>Buscar</Button>
          <Button variant="outline" onClick={() => buscar()} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </Button>
          <Button variant="outline" onClick={exportar} disabled={exportando || !linhas.length}>
            <Download className={`w-4 h-4 mr-1.5 ${exportando ? "animate-pulse" : ""}`} />
            {exportando ? "Exportando…" : "Exportar Excel"}
          </Button>

        </div>

        {loading && <CartProgressOverlay label="Carregando catálogo de produtos..." />}

        <div className="rounded-lg border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-muted-foreground">
              <tr className="text-left">
                <th className="px-3 py-2 font-medium">Código</th>
                <th className="px-3 py-2 font-medium">Descrição</th>
                <th className="px-3 py-2 font-medium min-w-[240px]">Descrição para encarte</th>
                <th className="px-3 py-2 font-medium text-right">Custo</th>
                <th className="px-3 py-2 font-medium text-right">Preço de Venda</th>
                <th className="px-3 py-2 font-medium text-right">Preço Oferta</th>
                <th className="px-3 py-2 font-medium">Cód. Barras</th>
                <th className="px-3 py-2 font-medium">M1 Departamento</th>
                <th className="px-3 py-2 font-medium">M2 Grupo</th>
                <th className="px-3 py-2 font-medium">M3 Subgrupo</th>
                <th className="px-3 py-2 font-medium">M4 Família</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">Consultando…</td></tr>
              )}
              {!loading && !linhas.length && (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">{aviso || "Nenhum produto encontrado."}</td></tr>
              )}
              {!loading && linhas.map((l, i) => (
                <tr key={`${l.codigo}-${i}`} className="border-t border-border hover:bg-secondary/30">
                  <td className="px-3 py-2 tabular-nums">{l.codigo}</td>
                  <td className="px-3 py-2">{l.descricao}</td>
                  <td className="px-3 py-1">
                    <div className="flex items-center gap-1">
                      <Input
                        key={`${storeId}-${l.codigo}-${descEncarte(l)}`}
                        defaultValue={descEncarte(l)}
                        aria-label={`Descrição para encarte de ${l.descricao}`}
                        className="h-8 min-w-[220px]"
                        onBlur={(e) => salvarDescEncarte(l, e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                      {descSalvas[normalizarCodigo(l.codigo)] !== undefined && (
                        <Button
                          variant="ghost" size="icon" className="h-8 w-8 shrink-0"
                          title="Voltar para a descrição automática"
                          aria-label="Voltar para a descrição automática"
                          onClick={() => salvarDescEncarte(l, "")}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(l.custo)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(l.preco_venda)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtBRL(l.preco_oferta)}</td>
                  <td className="px-3 py-2 tabular-nums">{l.codigo_barras || "—"}</td>
                  <td className="px-3 py-2">{l.m1_departamento || "—"}</td>
                  <td className="px-3 py-2">{l.m2_grupo || "—"}</td>
                  <td className="px-3 py-2">{l.m3_subgrupo || "—"}</td>
                  <td className="px-3 py-2">{l.m4_familia || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Exibindo {linhas.length} produto(s) — página {pagina + 1}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={pagina === 0 || loading} onClick={() => setPagina((p) => Math.max(0, p - 1))}>
              <ChevronLeft className="w-4 h-4 mr-1" /> Anterior
            </Button>
            <span className="text-sm text-foreground tabular-nums px-2">{pagina + 1}</span>
            <Button variant="outline" size="sm" disabled={linhas.length < PAGE_SIZE || loading} onClick={() => setPagina((p) => p + 1)}>
              Próxima <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      </div>
    </ClientLayout>
  );
};

export default Catalogo;
