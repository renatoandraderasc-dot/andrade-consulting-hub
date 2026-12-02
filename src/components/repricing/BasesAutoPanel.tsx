import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, Download, CheckCircle2, Package, Store, Building2, FileSpreadsheet } from "lucide-react";
import { carregarBaseCatalogo, carregarProdutosAtivos12m, carregarCustoUltimaCompra, avisoRelatorio } from "@/lib/catalogoProdutos";
import * as XLSX from "xlsx";
import { salvarWorkbook } from "@/lib/exportBranding";
import { CartProgressOverlay } from "@/components/CartProgress";
import { hojeLocal, movimentouNoPeriodo, precosEmVigor, precoAssumido, type PrecoAssumido } from "@/lib/repricingPrecos";

export type Linha = Record<string, unknown>;

interface Props {
  storeId: string;
  onProdutos: (rows: Linha[]) => void;
  onConcorrente: (rows: Linha[]) => void;
  onInterna: (rows: Linha[]) => void;
  produtosCount: number;
  concorrenteCount: number;
  internaCount: number;
}

interface ConcOpt { id: string; nome: string; host: string }
interface LojaOpt { id: string; name: string; host?: string | null; conectada?: boolean }

/** "Sm União - Loja 2" → "sm uniao" — identifica lojas do mesmo cliente */
const clienteBase = (nome: string) =>
  String(nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(loja|filial|unidade)\b\s*\d+/g, "")
    .replace(/[-–—]/g, " ")
    .replace(/\d+/g, "")
    .replace(/\s+/g, " ")
    .trim();

type ModoCadastro = "mov3m" | "mov6m" | "ativos12m" | "completo";
const MESES_MODO: Record<ModoCadastro, number | null> = { mov3m: 3, mov6m: 6, ativos12m: 12, completo: null };
const OBS_MODO: Record<ModoCadastro, string> = {
  mov3m: "com movimentação em 3 meses",
  mov6m: "com movimentação em 6 meses",
  ativos12m: "ativos com movimento em 12 meses",
  completo: "cadastro completo da loja",
};

const BasesAutoPanel = ({
  storeId, onProdutos, onConcorrente, onInterna,
  produtosCount, concorrenteCount, internaCount,
}: Props) => {
  const [concorrentes, setConcorrentes] = useState<ConcOpt[]>([]);
  const [concSel, setConcSel] = useState("todos");
  const [lojas, setLojas] = useState<LojaOpt[]>([]);
  const [modo, setModo] = useState<ModoCadastro>("mov3m");
  const [modoCarregado, setModoCarregado] = useState<ModoCadastro | null>(null);
  const [loadingP, setLoadingP] = useState(false);
  const [loadingC, setLoadingC] = useState(false);
  const [loadingI, setLoadingI] = useState(false);
  const [progressoInterna, setProgressoInterna] = useState("");
  const [progressoConc, setProgressoConc] = useState("");
  const [rowsProdutos, setRowsProdutos] = useState<Linha[]>([]);
  const [rowsConc, setRowsConc] = useState<Linha[]>([]);
  const [rowsInterna, setRowsInterna] = useState<Linha[]>([]);

  const emitProdutos = (rows: Linha[]) => { setRowsProdutos(rows); onProdutos(rows); };
  const emitConc = (rows: Linha[]) => { setRowsConc(rows); onConcorrente(rows); };
  const emitInterna = (rows: Linha[]) => { setRowsInterna(rows); onInterna(rows); };

  /** cód. reduzido do cadastro da loja, indexado por código de barras */
  const reduzidoPorEan = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of rowsProdutos) {
      const ean = String(p.ean ?? "").replace(/\D/g, "").replace(/^0+/, "");
      const cod = String(p.codigo_reduzido ?? "");
      if (ean && cod && !m.has(ean)) m.set(ean, cod);
    }
    return m;
  }, [rowsProdutos]);

  const exportar = (
    rows: Linha[],
    nome: string,
    campos: { chave: string; titulo: string }[],
  ) => {
    if (!rows.length) return toast.error("Nada carregado para exportar");
    const dados = rows.map((r) =>
      Object.fromEntries(
        campos.map((c) => {
          if (c.chave === "codigo_reduzido") {
            const ean = String(r.ean ?? "").replace(/\D/g, "").replace(/^0+/, "");
            return [c.titulo, r.codigo_reduzido ?? reduzidoPorEan.get(ean) ?? ""];
          }
          return [c.titulo, r[c.chave] ?? ""];
        }),
      ),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), "Base");
    salvarWorkbook(wb, `Repricing - ${nome}`);
  };


  const BotaoExportar = ({ onClick, disabled }: { onClick: () => void; disabled: boolean }) => (
    <Button size="sm" variant="ghost" onClick={onClick} disabled={disabled} className="gap-2 w-full">
      <FileSpreadsheet className="w-4 h-4" /> Exportar Excel
    </Button>
  );

  useEffect(() => {
    (async () => {
      const [{ data: cs }, { data: ls }] = await Promise.all([
        storeId
          ? supabase
              .from("cliente_concorrentes")
              .select("apelido, prioridade, sites_concorrentes(id, nome, host)")
              .eq("store_id", storeId)
              .eq("ativo", true)
              .order("prioridade")
          : Promise.resolve({ data: [] as unknown[] }),
        supabase.from("stores").select("id, name").order("name"),
      ]);
      const { data: vr } = await supabase.from("store_vr_config").select("store_id, api_url, enabled");
      const hostPorLoja = new Map<string, string>();
      const conectadas = new Set<string>();
      for (const v of (vr as { store_id: string; api_url: string | null; enabled: boolean }[]) || []) {
        const h = String(v.api_url ?? "").replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
        if (h) hostPorLoja.set(v.store_id, h);
        if (v.enabled) conectadas.add(v.store_id);
      }
      const opts = ((cs || []) as unknown as { apelido: string | null; sites_concorrentes: ConcOpt | null }[])
        .filter((v) => v.sites_concorrentes)
        .map((v) => ({
          id: v.sites_concorrentes!.id,
          nome: v.apelido || v.sites_concorrentes!.nome,
          host: v.sites_concorrentes!.host,
        }));
      setConcorrentes(opts);
      setLojas(
        ((ls as LojaOpt[]) || []).map((l) => ({
          ...l,
          host: hostPorLoja.get(l.id) ?? null,
          conectada: conectadas.has(l.id),
        })),
      );
    })();
  }, [storeId]);

  // 1) Cadastro da loja — ativos 12 meses (padrao) ou cadastro completo
  const carregarProdutos = useCallback(async () => {
    if (!storeId) return toast.error("Selecione a loja para carregar o cadastro");
    setLoadingP(true);
    try {
      // Custo da mercadoria: o custo unitário do cadastro do ERP tem
      // prioridade; a última compra é só complemento para quem não tem custo.
      const compras = await carregarCustoUltimaCompra(storeId);
      const soDig = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
      const normCod = (v: unknown) => String(v ?? "").trim().replace(/^0+/, "");
      const custoCompra = (codigo: unknown, ean: unknown) =>
        compras.porCodigo.get(normCod(codigo))?.custo ??
        compras.porEan.get(soDig(ean))?.custo ??
        null;
      // Custo final do item: cadastro primeiro, compra depois.
      const custoFinal = (custoCadastro: number | null | undefined, codigo: unknown, ean: unknown) => {
        const cad = typeof custoCadastro === "number" && custoCadastro > 0 ? custoCadastro : null;
        return cad ?? custoCompra(codigo, ean) ?? 0;
      };

      // Lojas cujo sistema o Hub não altera: o preço alterado aqui passa a
      // valer no dia seguinte, até a loja mudar no sistema dela.
      const { data: sis } = await (supabase as any).rpc("store_sistema", { _store_id: storeId });
      let emVigor = new Map<number, PrecoAssumido>();
      if (String(sis ?? "").toUpperCase() !== "VR") {
        const { data: regs } = await (supabase as any)
          .from("historico_aplicacao_preco")
          .select("id_produto, preco_anterior, preco_aplicado, vigencia, applied_at")
          .eq("store_id", storeId).eq("modo", "proximo_dia").lte("vigencia", hojeLocal())
          .order("applied_at", { ascending: false }).limit(5000);
        emVigor = precosEmVigor((regs || []) as PrecoAssumido[], hojeLocal());
      }
      const emitir = (rows: Linha[]) => {
        if (emVigor.size) {
          for (const row of rows) {
            const id = parseInt(String(row.codigo_reduzido ?? "").replace(/\D/g, ""), 10);
            const novo = precoAssumido(Number(row.preco ?? 0), emVigor.get(id));
            if (novo !== Number(row.preco ?? 0)) { row.preco = novo; row.preco_assumido = true; }
          }
        }
        emitProdutos(rows);
      };

      if (modo !== "completo") {
        const r = await carregarProdutosAtivos12m(storeId);
        if (!r.itens.length) {
          // A ponte desta loja não publica o relatório de ativos: cai para o
          // cadastro completo em vez de deixar a tela sem produto nenhum.
          const base = await carregarBaseCatalogo(storeId);
          const rows: Linha[] = base.map((p) => ({
            ean: String(p.ean ?? "").trim(),
            codigo_reduzido: p.codigo ?? "",
            descricao: p.descricao,
            custo: custoFinal(p.custo, p.codigo, p.ean),
            preco: p.precoOferta || p.preco || 0,
            mercadologico: p.n1 || "Outros",
          }));
          emitir(rows);
          setModoCarregado("completo");
          const comEan = rows.filter((x) => String(x.ean).replace(/\D/g, "").length >= 8).length;
          rows.length
            ? toast.warning(
                `Esta loja não publica a lista de ativos 12 meses — carregamos o cadastro completo: ${rows.length} produtos (${comEan} com código de barras)`,
              )
            : toast.error(avisoRelatorio(r) || "Nenhum produto retornado pelo sistema da loja");
          setLoadingP(false);
          return;
        }
        // 3 e 6 meses: última venda ou última compra dentro do período.
        const meses = MESES_MODO[modo] ?? 12;
        const temData = r.itens.some((p) => p.ultimaVenda || p.ultimaCompra);
        const filtrar = meses < 12 && temData;
        const itens = filtrar
          ? r.itens.filter((p) => movimentouNoPeriodo(p.ultimaVenda, p.ultimaCompra, meses, hojeLocal()))
          : r.itens;
        const modoFinal: ModoCadastro = meses < 12 && !temData ? "ativos12m" : modo;
        const rows: Linha[] = itens.map((p) => ({
          ean: String(p.ean ?? "").trim(),
          codigo_reduzido: p.codigo ?? "",
          descricao: p.descricao,
          custo: custoFinal(p.custo, p.codigo, p.ean),
          preco: p.preco ?? 0,
          mercadologico: p.secao || "Outros",
          estoque: p.estoque,
          qtd_vendida_12m: p.qtdVendida12m,
          valor_vendido_12m: p.valorVendido12m,
          ultima_venda: p.ultimaVenda,
          ultima_compra: p.ultimaCompra,
        }));
        emitir(rows);
        setModoCarregado(modoFinal);
        const comEan = rows.filter((x) => String(x.ean).replace(/\D/g, "").length >= 8).length;
        const comCusto = rows.filter((x) => Number(x.custo ?? 0) > 0).length;
        if (modoFinal !== modo) {
          toast.warning(
            `Esta loja não informa a data da última venda e compra — carregamos os ${rows.length} produtos com movimento em 12 meses`,
          );
        } else {
          toast.success(
            `${rows.length} produtos ${OBS_MODO[modoFinal]} (${comEan} com código de barras · ${comCusto} com custo)`,
          );
        }

      } else {
        const base = await carregarBaseCatalogo(storeId);
        const rows: Linha[] = base.map((p) => ({
          ean: String(p.ean ?? "").trim(),
          codigo_reduzido: p.codigo ?? "",
          descricao: p.descricao,
          custo: custoFinal(p.custo, p.codigo, p.ean),
          preco: p.precoOferta || p.preco || 0,
          mercadologico: p.n1 || "Outros",
        }));
        emitir(rows);
        setModoCarregado("completo");
        const comEan = rows.filter((x) => String(x.ean).replace(/\D/g, "").length >= 8).length;
        rows.length
          ? toast.success(`${rows.length} produtos do cadastro completo (${comEan} com código de barras)`)
          : toast.error("Nenhum produto retornado pelo sistema da loja");
      }
    } catch {
      toast.error("Falha ao carregar o cadastro de produtos");
    }
    setLoadingP(false);
  }, [storeId, modo, onProdutos]);


  // 2) Pesquisas dos concorrentes coletadas (uma coluna por concorrente)
  const carregarConcorrente = useCallback(async () => {
    const alvos = concSel === "todos" ? concorrentes : concorrentes.filter((c) => c.id === concSel);
    if (!alvos.length) return toast.error("Nenhum concorrente vinculado a esta loja");
    setLoadingC(true);
    const rows: Linha[] = [];
    const passo = 1000;
    for (let i = 0; i < alvos.length; i++) {
      const c = alvos[i];
      setProgressoConc(`${Math.round((i / alvos.length) * 100)}%`);
      for (let de = 0; de < 200000; de += passo) {
        const { data, error } = await supabase
          .from("precos_concorrente")
          .select("id, ean, nome, preco, preco_de, em_promocao, disponivel, coletado_em")
          .eq("site_concorrente_id", c.id)
          .eq("disponivel", true)
          .order("id", { ascending: true })
          .range(de, de + passo - 1);
        if (error) { toast.error(error.message); break; }
        const lote = data || [];
        for (const r of lote) {
          rows.push({
            ean: String(r.ean ?? "").trim(),
            descricao: r.nome ?? "",
            preco: r.preco_de ?? r.preco ?? 0,
            oferta: r.em_promocao ? (r.preco ?? 0) : 0,
            concorrente_id: c.id,
            concorrente_nome: c.nome,
            coletado_em: r.coletado_em ?? null,
          });
        }
        if (lote.length < passo) break;
      }
    }
    setProgressoConc("");
    emitConc(rows);
    setLoadingC(false);
    const comEanC = rows.filter((r) => String(r.ean).replace(/\D/g, "").length >= 8).length;
    rows.length
      ? toast.success(`${rows.length} preços carregados de ${alvos.length} concorrente(s) (${comEanC} com código de barras)`)
      : toast.error("Nenhum preço coletado para o(s) concorrente(s) selecionado(s)");
  }, [concSel, concorrentes, onConcorrente]);

  // 3) Base interna — preços das demais lojas da rede
  const carregarInterna = useCallback(async () => {
    // Exclui a própria loja e as lojas irmãs do mesmo cliente (mesmo domínio
    // da ponte ou mesmo nome-base, ex.: "Sm União - Loja 1" e "Loja 2").
    const atual = lojas.find((l) => l.id === storeId);
    const baseAtual = atual ? clienteBase(atual.name) : "";
    const outras = lojas.filter(
      (l) =>
        l.id !== storeId &&
        !(atual?.host && l.host && l.host === atual.host) &&
        !(baseAtual && clienteBase(l.name) === baseAtual),
    );
    // Só faz sentido consultar lojas que têm conexão ativa com o ERP —
    // as demais só fariam a carga demorar sem devolver preço nenhum.
    const alvos = outras.filter((l) => l.conectada);
    if (!alvos.length)
      return toast.error(
        outras.length
          ? "Nenhuma outra loja da rede está com a conexão do ERP ativa"
          : "Nenhuma outra loja de cliente diferente cadastrada",
      );

    setLoadingI(true);
    const rows: Linha[] = [];
    let prontas = 0;
    let comPreco = 0;
    const falhas: string[] = [];

    const carregarLoja = async (l: LojaOpt) => {
      try {
        const base = await carregarBaseCatalogo(l.id);
        const doLoja: Linha[] = [];
        for (const p of base) {
          const ean = String(p.ean ?? "").replace(/\D/g, "");
          const preco = Number(p.precoOferta || p.preco || 0);
          if (ean.length < 8 || !(preco > 0)) continue;
          doLoja.push({
            ean: String(p.ean).trim(),
            descricao: p.descricao,
            preco,
            custo: p.custo ?? 0,
            codigo_reduzido: p.codigo ?? "",
            loja: l.name,
          });
        }
        if (doLoja.length) comPreco++;
        else falhas.push(l.name);
        rows.push(...doLoja);
      } catch {
        falhas.push(l.name);
      } finally {
        prontas++;
        setProgressoInterna(`${Math.round((prontas / alvos.length) * 100)}%`);
      }
    };

    // 3 lojas por vez: rápido sem estourar o limite das pontes ngrok.
    const fila = [...alvos];
    await Promise.all(
      Array.from({ length: Math.min(3, fila.length) }, async () => {
        while (fila.length) {
          const l = fila.shift();
          if (l) await carregarLoja(l);
        }
      }),
    );

    setProgressoInterna("");
    emitInterna(rows);
    setLoadingI(false);
    if (rows.length) {
      toast.success(
        `${rows.length.toLocaleString("pt-BR")} preços de ${comPreco} loja(s) da rede` +
          (falhas.length ? ` · sem resposta: ${falhas.slice(0, 4).join(", ")}` : ""),
      );
    } else {
      toast.error(
        `Nenhuma loja respondeu com preços (tentamos ${alvos.length}): ${falhas.slice(0, 5).join(", ")}`,
      );
    }
  }, [lojas, storeId, onInterna]);

  const Ok = ({ n, obs }: { n: number; obs?: string }) => (
    <div className="space-y-1">
      <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
        <CheckCircle2 className="w-3.5 h-3.5" /> {n.toLocaleString("pt-BR")} itens
      </Badge>
      {obs && <p className="text-[11px] text-muted-foreground">{obs}</p>}
    </div>
  );

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2"><Package className="w-4 h-4" /> Cadastro da loja</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Traz por padrão apenas os produtos que venderam ou foram comprados nos últimos 3 meses — sem item parado.
          </p>
          <Select value={modo} onValueChange={(v) => setModo(v as ModoCadastro)}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-popover z-50">
              <SelectItem value="mov3m">Movimentação em 3 meses</SelectItem>
              <SelectItem value="mov6m">Movimentação em 6 meses</SelectItem>
              <SelectItem value="ativos12m">Ativos (12 meses)</SelectItem>
              <SelectItem value="completo">Cadastro completo</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" onClick={carregarProdutos} disabled={loadingP} className="gap-2 w-full">
            {loadingP ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Carregar cadastro
          </Button>
          {loadingP && <CartProgressOverlay label="Carregando cadastro da loja..." />}
          {produtosCount > 0 && (
            <Ok
              n={produtosCount}
              obs={OBS_MODO[modoCarregado ?? modo]}
            />
          )}
          <BotaoExportar
            disabled={!rowsProdutos.length}
            onClick={() =>
              exportar(rowsProdutos, "cadastro-loja", [
                { chave: "ean", titulo: "Cod de Barras" },
                { chave: "codigo_reduzido", titulo: "Cod Reduzido" },
                { chave: "descricao", titulo: "Descrição" },
                { chave: "preco", titulo: "Preço" },
                { chave: "custo", titulo: "Custo" },
                { chave: "mercadologico", titulo: "Mercadológico" },
              ])
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2"><Store className="w-4 h-4" /> Pesquisa dos concorrentes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Usa as pesquisas de preços já coletadas. Cada concorrente vira um bloco de colunas na tabela.
          </p>
          <Select value={concSel} onValueChange={setConcSel} disabled={!concorrentes.length}>
            <SelectTrigger className="h-9">
              <SelectValue placeholder={concorrentes.length ? "Selecione" : "Nenhum concorrente vinculado a esta loja"} />
            </SelectTrigger>
            <SelectContent className="bg-popover z-50">
              <SelectItem value="todos">Todos os concorrentes</SelectItem>
              {concorrentes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={carregarConcorrente} disabled={loadingC || !concorrentes.length} className="gap-2 w-full">
            {loadingC ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Carregar pesquisa
          </Button>
          {loadingC && (
            <CartProgressOverlay
              label="Carregando pesquisas de concorrentes..."
              value={progressoConc ? Number(progressoConc.replace("%", "")) : undefined}
            />
          )}
          {concorrenteCount > 0 && <Ok n={concorrenteCount} />}
          <BotaoExportar
            disabled={!rowsConc.length}
            onClick={() =>
              exportar(rowsConc, "pesquisa-concorrentes", [
                { chave: "ean", titulo: "Cod de Barras" },
                { chave: "codigo_reduzido", titulo: "Cod Reduzido" },
                { chave: "descricao", titulo: "Descrição" },
                { chave: "preco", titulo: "Preço" },
                { chave: "oferta", titulo: "Oferta" },
                { chave: "concorrente_nome", titulo: "Concorrente" },
                { chave: "coletado_em", titulo: "Coletado em" },
              ])
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2"><Building2 className="w-4 h-4" /> Base interna da rede</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Reúne os preços praticados nas demais lojas cadastradas no sistema, para comparação por código de barras.
          </p>
          <Button size="sm" variant="outline" onClick={carregarInterna} disabled={loadingI} className="gap-2 w-full">
            {loadingI ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Carregar base interna
          </Button>
          {loadingI && (
            <CartProgressOverlay
              label="Carregando base interna da rede..."
              value={progressoInterna ? Number(progressoInterna.replace("%", "")) : undefined}
            />
          )}
          {internaCount > 0 && <Ok n={internaCount} obs="preços das outras lojas da rede" />}
          <BotaoExportar
            disabled={!rowsInterna.length}
            onClick={() =>
              exportar(rowsInterna, "base-interna-rede", [
                { chave: "ean", titulo: "Cod de Barras" },
                { chave: "codigo_reduzido", titulo: "Cod Reduzido" },
                { chave: "descricao", titulo: "Descrição" },
                { chave: "preco", titulo: "Preço" },
                { chave: "custo", titulo: "Custo" },
                { chave: "loja", titulo: "Loja" },
              ])
            }
          />
        </CardContent>
      </Card>
    </div>
  );
};

export default BasesAutoPanel;
