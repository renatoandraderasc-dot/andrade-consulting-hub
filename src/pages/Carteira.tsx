import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  SITUACOES, comprasDeKpis, comprasDeRelatorio, corMeta, corVariacao, dataBr, faturamentoDeKpis, limitesMes, mesValido, moeda,
  montarLinha, ordenar, pct, pctSinal, positivo, somarMeses, ultimoMesFechado,
  type ColunaOrdem, type Cor, type Situacao, type ValoresMes,
} from "@/lib/carteira";
import { STATUS_BOOK, gerarInsights, type ResultadoGeracao, type StatusBook } from "@/lib/bookDados";
import CargaHistoricaBook from "@/components/carteira/CargaHistoricaBook";

const COR: Record<Cor, string> = {
  verde: "hsl(var(--success))",
  ambar: "hsl(var(--warning))",
  vermelho: "hsl(var(--destructive))",
  cinza: "hsl(var(--muted-foreground))",
};
const COR_SITUACAO: Record<Situacao, Cor> = { saudavel: "verde", atencao: "ambar", critica: "vermelho", sem_historico: "cinza" };
const COLUNAS: ColunaOrdem[] = ["nome", "faturamento", "varMes", "varAno", "compras", "pctMeta", "situacao"];

/** Lê todas as páginas: a API devolve no máximo 1000 linhas por vez. */
async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

async function carregar(mes: string) {
  const meses = [mes, somarMeses(mes, -1), somarMeses(mes, -12)];
  const lim = meses.map(limitesMes);
  const db = supabase as any;

  const [lojas, cache, historico, mensal, metasDia, metasCompras] = await Promise.all([
    supabase.from("stores").select("id, name").order("name"),
    Promise.all(lim.map((l) =>
      db.from("relatorio_cache")
        .select("store_id, relatorio, dados, atualizado_em")
        .in("relatorio", ["kpis_periodo", "compras_vendas_periodo"])
        .eq("fim", l.fim)
        .eq("params->>inicio", l.inicio)
        .order("atualizado_em", { ascending: false }))),
    todas<any>((de, ate) =>
      db.from("compras_historico")
        .select("store_id, departamento, ano, mes, venda, compra")
        .or(lim.map((l) => `and(ano.eq.${l.ano},mes.eq.${l.mes})`).join(","))
        .order("id").range(de, ate)),
    db.from("store_metrics")
      .select("store_id, year, month, faturamento, meta_faturamento")
      .or(lim.map((l) => `and(year.eq.${l.ano},month.eq.${l.mes})`).join(",")),
    todas<any>((de, ate) =>
      db.from("store_daily_metrics")
        .select("store_id, meta_vendas")
        .eq("department", "LOJA").gte("date", lim[0].inicio).lte("date", lim[0].fim)
        .order("id").range(de, ate)),
    db.from("compras_config").select("store_id, meta_venda_mes").eq("ano", lim[0].ano).eq("mes", lim[0].mes),
  ]);
  if (lojas.error) throw lojas.error;
  for (const c of cache) if (c.error) throw c.error;
  if (mensal.error) throw mensal.error;
  if (metasCompras.error) throw metasCompras.error;

  // valores por mês e loja, na ordem de preferência das fontes
  const porMes = meses.map((_, i) => {
    const m: Record<string, ValoresMes> = {};
    const de = (id: string) => (m[id] ||= { faturamento: null, compras: null });
    const l = lim[i];

    // 1) mês cheio salvo no Hub (a linha mais recente vem primeiro)
    const kpiCompras: Record<string, number | null> = {};
    for (const r of cache[i].data || []) {
      const v = de(r.store_id);
      if (r.relatorio === "kpis_periodo") {
        v.faturamento ??= faturamentoDeKpis(r.dados);
        kpiCompras[r.store_id] ??= comprasDeKpis(r.dados);
      }
    }
    // 2) histórico de Compras × Vendas, somando só departamentos
    const hist: Record<string, { venda: number; compra: number }> = {};
    for (const r of historico) {
      if (r.ano !== l.ano || r.mes !== l.mes) continue;
      if (["LOJA", "GERAL", "TOTAL"].includes(String(r.departamento || "").toUpperCase())) continue;
      const h = (hist[r.store_id] ||= { venda: 0, compra: 0 });
      h.venda += Number(r.venda) || 0;
      h.compra += Number(r.compra) || 0;
    }
    for (const [id, h] of Object.entries(hist)) {
      const v = de(id);
      v.faturamento ??= positivo(h.venda);
      v.compras ??= positivo(h.compra);
    }
    for (const r of cache[i].data || []) {
      if (r.relatorio === "compras_vendas_periodo") de(r.store_id).compras ??= comprasDeRelatorio(r.dados);
    }
    for (const [id, c] of Object.entries(kpiCompras)) de(id).compras ??= c;
    // 3) métricas mensais lançadas
    for (const r of mensal.data || []) {
      if (r.year === l.ano && r.month === l.mes) de(r.store_id).faturamento ??= positivo(r.faturamento);
    }
    return m;
  });

  const metas: Record<string, number | null> = {};
  const somaDia: Record<string, number> = {};
  for (const r of metasDia) somaDia[r.store_id] = (somaDia[r.store_id] || 0) + (Number(r.meta_vendas) || 0);
  for (const [id, v] of Object.entries(somaDia)) metas[id] = positivo(v);
  for (const r of metasCompras.data || []) metas[r.store_id] ??= positivo(r.meta_venda_mes);
  for (const r of mensal.data || []) {
    if (r.year === lim[0].ano && r.month === lim[0].mes) metas[r.store_id] ??= positivo(r.meta_faturamento);
  }

  return (lojas.data || []).map((s) =>
    montarLinha(s, porMes[0][s.id], porMes[1][s.id], porMes[2][s.id], metas[s.id] ?? null));
}

interface RelatorioSync { relatorio: string; status: string; linhas: number; erro: string | null }
interface LojaSync { id: string; nome: string; relatorios: RelatorioSync[] }
const STATUS_SYNC: Record<string, string> = {
  ok: "Sincronizado",
  sem_conexao: "Sem conexão cadastrada",
  offline: "Ponte fora do ar",
  sem_relatorio: "Ponte sem o relatório",
  vazio: "Sem linhas",
  pendente: "Pendente",
  erro: "Erro",
};
const RELATORIOS_BOOK = ["book_kpis_mes", "book_produtos_mes"];

/** Sincroniza o Book loja a loja (4 por vez); uma falha não interrompe as demais. */
async function sincronizarBook(lojas: { id: string; nome: string }[], mes: string, progresso: (feitas: number) => void) {
  const fila = [...lojas];
  const out: LojaSync[] = [];
  const trabalhador = async () => {
    for (let loja = fila.shift(); loja; loja = fila.shift()) {
      let relatorios: RelatorioSync[];
      try {
        const { data, error } = await supabase.functions.invoke("sync-book-metrics", { body: { store_id: loja.id, mes } });
        if (error) throw error;
        relatorios = data?.relatorios || [];
      } catch (e) {
        const erro = e instanceof Error ? e.message : String(e);
        relatorios = RELATORIOS_BOOK.map((relatorio) => ({ relatorio, status: "erro", linhas: 0, erro }));
      }
      out.push({ ...loja, relatorios });
      progresso(out.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, trabalhador));
  return out.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

interface LojaGeracao extends ResultadoGeracao { id: string; nome: string }
const TEXTO_GERACAO: Record<ResultadoGeracao["status"], string> = {
  gerado: "Rascunho gerado", mantido: "Mantido como estava", sem_dados: "Sem números no mês", erro: "Erro",
};
const COR_GERACAO: Record<ResultadoGeracao["status"], Cor> = { gerado: "verde", mantido: "cinza", sem_dados: "cinza", erro: "vermelho" };
const COR_BOOK: Record<StatusBook, Cor> = { rascunho: "ambar", aprovado: "verde", enviado: "verde" };

/** Gera o rascunho loja a loja (3 por vez). Books que já existem são mantidos; uma falha não interrompe as demais. */
async function gerarBooks(lojas: { id: string; nome: string }[], mes: string, progresso: (feitas: number) => void) {
  const fila = [...lojas];
  const out: LojaGeracao[] = [];
  const trabalhador = async () => {
    for (let loja = fila.shift(); loja; loja = fila.shift()) {
      out.push({ ...loja, ...(await gerarInsights(loja.id, mes)) });
      progresso(out.length);
    }
  };
  await Promise.all(Array.from({ length: 3 }, trabalhador));
  return out.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

const Semaforo = ({ cor, children }: { cor: Cor; children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums" style={{ color: COR[cor] }}>
    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: COR[cor] }} aria-hidden />
    {children}
  </span>
);
const Variacao = ({ v }: { v: number | null }) => (
  <Semaforo cor={corVariacao(v)}>{v == null ? "sem histórico" : pctSinal(v)}</Semaforo>
);
const SemDado = ({ children = "sem dado" }: { children?: React.ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

const Carteira = () => {
  const { isGlobalAdmin, loading } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const mesUrl = params.get("mes");
  const mes = mesValido(mesUrl) ? mesUrl : ultimoMesFechado();
  const ordemUrl = params.get("ordem") as ColunaOrdem | null;
  const ordem: ColunaOrdem = ordemUrl && COLUNAS.includes(ordemUrl) ? ordemUrl : "nome";
  const dir = params.get("dir") === "desc" ? "desc" : "asc";
  const situacao = params.get("situacao") || "todas";

  const mudar = (novos: Record<string, string | null>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(novos)) v ? n.set(k, v) : n.delete(k);
      return n;
    }, { replace: true });

  const { data, isLoading, error } = useQuery({
    queryKey: ["carteira", mes],
    queryFn: () => carregar(mes),
    enabled: isGlobalAdmin,
  });

  const qc = useQueryClient();
  const books = useQuery({
    queryKey: ["carteira-books", mes],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("book_fechamentos").select("store_id, status").eq("mes", mes);
      if (error) throw error;
      return Object.fromEntries((data || []).map((b: any) => [b.store_id, b.status])) as Record<string, StatusBook>;
    },
    enabled: isGlobalAdmin,
  });
  const [geradas, setGeradas] = useState(0);
  const [geracao, setGeracao] = useState<LojaGeracao[] | null>(null);
  const gerar = useMutation({
    mutationFn: () => {
      setGeradas(0);
      return gerarBooks((data || []).map((l) => ({ id: l.id, nome: l.nome })), mes, setGeradas);
    },
    onSuccess: (r) => {
      setGeracao(r);
      qc.invalidateQueries({ queryKey: ["carteira-books", mes] });
      const n = r.filter((l) => l.status === "gerado").length;
      const erros = r.filter((l) => l.status === "erro").length;
      if (erros) toast.warning(`${n} book(s) gerado(s), ${erros} com erro`, { description: "Veja o resultado por loja." });
      else toast.success(`${n} book(s) gerado(s) como rascunho`);
    },
    onError: () => toast.error("Não foi possível gerar os books"),
  });

  const [feitas, setFeitas] = useState(0);
  const [resultado, setResultado] = useState<LojaSync[] | null>(null);
  const sync = useMutation({
    mutationFn: () => {
      setFeitas(0);
      return sincronizarBook((data || []).map((l) => ({ id: l.id, nome: l.nome })), mes, setFeitas);
    },
    onSuccess: (r) => {
      setResultado(r);
      const ok = r.filter((l) => l.relatorios.length > 0 && l.relatorios.every((x) => x.status === "ok")).length;
      if (ok === r.length) toast.success(`Book sincronizado em ${ok} loja(s)`);
      else toast.warning(`Book sincronizado em ${ok} de ${r.length} lojas`, { description: "Veja o resultado por loja." });
    },
    onError: () => toast.error("Não foi possível sincronizar o book"),
  });

  if (loading) return null;
  if (!isGlobalAdmin) return <Navigate to="/dashboard" replace />;

  const lim = limitesMes(mes);
  const linhas = ordenar((data || []).filter((l) => situacao === "todas" || l.situacao === situacao), ordem, dir);

  const Cabecalho = ({ col, children, direita }: { col: ColunaOrdem; children: React.ReactNode; direita?: boolean }) => {
    const ativo = ordem === col;
    const Icone = !ativo ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead className={direita ? "text-right" : ""} aria-sort={ativo ? (dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          className="inline-flex items-center gap-1 font-medium hover:text-foreground"
          onClick={() => mudar({ ordem: col, dir: ativo ? (dir === "asc" ? "desc" : "asc") : col === "nome" ? "asc" : "desc" })}
        >
          {children}
          <Icone className={`h-3.5 w-3.5 ${ativo ? "" : "opacity-40"}`} />
        </button>
      </TableHead>
    );
  };

  return (
    <ClientLayout>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Carteira</h1>
            <p className="text-sm text-muted-foreground">
              Todas as lojas no período de {dataBr(lim.inicio)} a {dataBr(lim.fim)}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Button disabled={gerar.isPending || !data?.length} onClick={() => gerar.mutate()}>
              {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {gerar.isPending ? `Gerando ${geradas} de ${data?.length ?? 0}` : "Gerar books do mês"}
            </Button>
            <Button variant="outline" disabled={sync.isPending || !data?.length} onClick={() => sync.mutate()}>
              {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {sync.isPending ? `Sincronizando ${feitas} de ${data?.length ?? 0}` : "Sincronizar book"}
            </Button>
            <CargaHistoricaBook lojas={(data || []).map((l) => ({ id: l.id, nome: l.nome }))} />
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Mês</span>
              <Input type="month" value={mes} className="w-44"
                onChange={(e) => mesValido(e.target.value) && mudar({ mes: e.target.value })} />
            </label>
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Situação</span>
              <Select value={situacao} onValueChange={(v) => mudar({ situacao: v === "todas" ? null : v })}>
                <SelectTrigger className="w-44" aria-label="Situação"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas</SelectItem>
                  {SITUACOES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-10 justify-center">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando a carteira...
          </div>
        ) : error ? (
          <p className="text-sm text-destructive py-10 text-center">Não foi possível carregar a carteira. Tente novamente.</p>
        ) : (
          <div className="rounded-lg border bg-card overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <Cabecalho col="nome">Loja</Cabecalho>
                  <Cabecalho col="faturamento" direita>Faturamento do mês</Cabecalho>
                  <Cabecalho col="varMes">vs. mês anterior</Cabecalho>
                  <Cabecalho col="varAno">vs. ano anterior</Cabecalho>
                  <Cabecalho col="compras" direita>Compras do mês</Cabecalho>
                  <Cabecalho col="pctMeta">Meta de vendas</Cabecalho>
                  <Cabecalho col="situacao">Situação geral</Cabecalho>
                  <TableHead>Book</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Nenhuma loja nesta situação.</TableCell></TableRow>
                )}
                {linhas.map((l) => (
                  <TableRow key={l.id} tabIndex={0} role="link" className="cursor-pointer"
                    onClick={() => navigate(`/book/${l.id}?mes=${mes}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/book/${l.id}?mes=${mes}`)}>
                    <TableCell className="font-medium">{l.nome}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.faturamento == null ? <SemDado /> : moeda(l.faturamento)}</TableCell>
                    <TableCell><Variacao v={l.varMes} /></TableCell>
                    <TableCell><Variacao v={l.varAno} /></TableCell>
                    <TableCell className="text-right">
                      <div className="tabular-nums">{l.compras == null ? <SemDado /> : moeda(l.compras)}</div>
                      <div className="text-xs"><Variacao v={l.varCompras} /></div>
                    </TableCell>
                    <TableCell>
                      <Semaforo cor={corMeta(l.pctMeta)}>
                        {l.pctMeta != null ? pct(l.pctMeta) : l.meta == null ? "sem meta" : "sem dado"}
                      </Semaforo>
                    </TableCell>
                    <TableCell>
                      <Semaforo cor={COR_SITUACAO[l.situacao]}>{SITUACOES.find((s) => s.value === l.situacao)!.label}</Semaforo>
                    </TableCell>
                    <TableCell>
                      {books.data?.[l.id]
                        ? <Semaforo cor={COR_BOOK[books.data[l.id]]}>{STATUS_BOOK[books.data[l.id]]}</Semaforo>
                        : <SemDado>{books.isError ? "não carregou" : "não gerado"}</SemDado>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Dialog open={!!resultado} onOpenChange={(o) => !o && setResultado(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Sincronização do book</DialogTitle>
            <DialogDescription>Resultado por loja para {dataBr(lim.inicio)} a {dataBr(lim.fim)}.</DialogDescription>
          </DialogHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Loja</TableHead>
                <TableHead>Indicadores do mês</TableHead>
                <TableHead>Venda por produto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(resultado || []).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.nome}</TableCell>
                  {RELATORIOS_BOOK.map((nome) => {
                    const r = l.relatorios.find((x) => x.relatorio === nome);
                    const ok = r?.status === "ok";
                    return (
                      <TableCell key={nome} title={r?.erro || undefined}>
                        <Semaforo cor={ok ? "verde" : r?.status === "erro" || r?.status === "offline" ? "vermelho" : "cinza"}>
                          {r ? STATUS_SYNC[r.status] || r.status : "Sem resposta"}
                          {ok ? ` (${r.linhas.toLocaleString("pt-BR")})` : ""}
                        </Semaforo>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
      </Dialog>

      <Dialog open={!!geracao} onOpenChange={(o) => !o && setGeracao(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Books do mês</DialogTitle>
            <DialogDescription>
              Resultado por loja para {dataBr(lim.inicio)} a {dataBr(lim.fim)}. Books que já existiam não foram alterados.
            </DialogDescription>
          </DialogHeader>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Loja</TableHead><TableHead>Resultado</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {(geracao || []).map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.nome}</TableCell>
                  <TableCell>
                    <Semaforo cor={COR_GERACAO[l.status]}>{TEXTO_GERACAO[l.status] || l.status}</Semaforo>
                    <div className="text-xs text-muted-foreground">
                      {l.status === "gerado"
                        ? `${l.paginas} página(s)${l.descartados ? ` · ${l.descartados} texto(s) descartado(s) por número fora do book` : ""}`
                        : l.motivo}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
      </Dialog>
    </ClientLayout>
  );
};

export default Carteira;
