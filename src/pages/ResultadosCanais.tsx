import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Info } from "lucide-react";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { chamarRelatorioFatiado, avisoRelatorio } from "@/lib/vrReport";
import { fmtMargem } from "@/lib/formatoMargem";
import { agregarCanais, agregarRecebimentos, rotuloCanal } from "@/lib/resultadosCanais";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const qtd = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const minutos = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} min`);
const hojeSP = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dataBR = (s: string) => s.split("-").reverse().join("/");

const REL_CANAIS = "resultados_canal_periodo";
const REL_RECEBIMENTOS = "recebimentos_canal_periodo";

export default function ResultadosCanais() {
  const { user, isGlobalAdmin } = useAuth();
  const ontem = useMemo(() => { const d = hojeSP(); d.setDate(d.getDate() - 1); return iso(d); }, []);
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [inicio, setInicio] = useState(`${ontem.slice(0, 7)}-01`);
  const [fim, setFim] = useState(ontem);
  const [linhasCanais, setLinhasCanais] = useState<unknown[] | null>(null);
  const [linhasReceb, setLinhasReceb] = useState<unknown[] | null>(null);
  const [lido, setLido] = useState<{ inicio: string; fim: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [progresso, setProgresso] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  const carga = useRef(0);

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  const periodoValido = !!inicio && !!fim && inicio <= fim;

  async function carregar(forcar: boolean) {
    if (!storeId || !periodoValido) return;
    const id = ++carga.current;
    setLoading(true);
    setAvisos([]);
    setProgresso("");
    const novos: string[] = [];
    const ler = async (relatorio: string, nome: string) => {
      const r = await chamarRelatorioFatiado(storeId, relatorio, { inicio, fim }, {
        diasPorLote: 7,
        forcar,
        onProgresso: (feitos, total) => { if (id === carga.current && total > 1) setProgresso(`${nome}: ${feitos} de ${total} semanas`); },
      });
      if (r.indisponivel) { novos.push(`${nome}: a ponte desta loja ainda não tem o relatório ${relatorio}.`); return null; }
      const aviso = avisoRelatorio(r);
      if (aviso) { novos.push(`${nome}: ${aviso}`); return null; }
      if (r.aviso) novos.push(`${nome}: ${r.aviso}`);
      return r.dados ?? [];
    };
    const canais = await ler(REL_CANAIS, "Vendas por canal");
    if (id !== carga.current) return;
    const receb = await ler(REL_RECEBIMENTOS, "Recebimentos");
    if (id !== carga.current) return;
    setLinhasCanais(canais);
    setLinhasReceb(receb);
    setLido({ inicio, fim });
    setAvisos(novos);
    setProgresso("");
    setLoading(false);
  }

  useEffect(() => {
    if (!storeId) return;
    setLinhasCanais(null);
    setLinhasReceb(null);
    setLido(null);
    carregar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const resultado = useMemo(() => agregarCanais(linhasCanais ?? []), [linhasCanais]);
  const receb = useMemo(() => agregarRecebimentos(linhasReceb ?? []), [linhasReceb]);
  const { canais, total } = resultado;
  const maiorValor = Math.max(1, ...canais.map((c) => c.valorVendido));
  const temVendas = linhasCanais !== null && canais.length > 0;
  const temReceb = linhasReceb !== null && receb.formas.length > 0;
  const nomeLoja = lojas.find((l) => l.id === storeId)?.name;

  const cartoes = [
    { rotulo: "Valor vendido", valor: brl(total.valorVendido), detalhe: `${inteiro(total.pedidos)} pedidos · ticket ${total.ticket === null ? "—" : brl(total.ticket)}` },
    { rotulo: "Venda de mercadoria", valor: brl(total.mercadoria), detalhe: `taxa de entrega ${brl(total.taxaEntrega)}` },
    { rotulo: "Margem de mercadoria", valor: fmtMargem(total.margem), detalhe: `lucro ${brl(total.lucro)}` },
    { rotulo: "Quantidade vendida", valor: qtd(total.quantidade), detalhe: "unidades, sem a taxa de entrega" },
    { rotulo: "Recebido", valor: linhasReceb === null ? "—" : brl(receb.total), detalhe: "dinheiro já sem o troco" },
  ];

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Resultados por canal de atendimento</h1>
          <Tooltip>
            <TooltipTrigger asChild><button className="text-muted-foreground hover:text-foreground" aria-label="Como é calculado"><Info className="w-4 h-4" /></button></TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Valor vendido = mercadoria + taxa de entrega. A margem usa só a mercadoria, porque a taxa de entrega entra sem custo.
              Vendas canceladas ficam fora. Recebido é o que entrou por forma de pagamento, com o troco descontado do dinheiro.
            </TooltipContent>
          </Tooltip>
        </div>

        <Card className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            {lojas.length > 1 && (
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Loja</label>
                <Select value={storeId} onValueChange={(v) => { setStoreId(v); saveSelectedStore(v); }}>
                  <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
                  <SelectContent className="bg-popover">{lojas.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="res-inicio">De</label>
              <Input id="res-inicio" type="date" className="w-[160px]" value={inicio} max={fim || undefined} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="res-fim">Até</label>
              <Input id="res-fim" type="date" className="w-[160px]" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} />
            </div>
            <Button data-no-print="true" disabled={loading || !storeId || !periodoValido} onClick={() => carregar(true)}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
            </Button>
            {lido && !loading && <span className="text-xs text-muted-foreground pb-2">Período lido: {dataBR(lido.inicio)} a {dataBR(lido.fim)}</span>}
            {loading && progresso && <span className="text-xs text-muted-foreground pb-2">{progresso}</span>}
          </div>
          {!periodoValido && <p className="text-xs text-destructive mt-2">A data inicial precisa ser anterior ou igual à data final.</p>}
        </Card>

        {avisos.map((a) => (
          <Card key={a} className="p-3 text-sm border-amber-500/40 bg-amber-500/10 text-foreground">{a}</Card>
        ))}

        {loading && linhasCanais === null ? (
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        ) : (
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            {cartoes.map((c) => (
              <Card key={c.rotulo} className="p-4">
                <p className="text-xs text-muted-foreground">{c.rotulo}</p>
                <p className="text-xl font-bold text-foreground tabular-nums">{c.valor}</p>
                <p className="text-xs text-muted-foreground mt-1">{c.detalhe}</p>
              </Card>
            ))}
          </div>
        )}

        {temVendas && (
          <Card className="p-4 space-y-3">
            <h2 className="font-semibold text-foreground">Valor vendido por canal</h2>
            <div className="space-y-3">
              {canais.map((c) => (
                <div key={c.canal} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                    <span className="font-medium text-foreground">{rotuloCanal(c.canal)}</span>
                    <span className="tabular-nums text-foreground">{brl(c.valorVendido)} <span className="text-muted-foreground">· {pct(c.participacao)} · margem {fmtMargem(c.margem)}</span></span>
                  </div>
                  <div className="h-3 rounded bg-muted overflow-hidden">
                    <div className="h-full rounded bg-primary" style={{ width: `${Math.max(1, (c.valorVendido / maiorValor) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {temVendas && (
          <Card className="p-0 overflow-hidden">
            <h2 className="font-semibold text-foreground px-4 pt-4">Vendas, margem e quantidade por canal</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm mt-2">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Canal</th>
                    <th className="px-3 py-2 text-right font-medium">Pedidos</th>
                    <th className="px-3 py-2 text-right font-medium">Valor vendido</th>
                    <th className="px-3 py-2 text-right font-medium">Part.</th>
                    <th className="px-3 py-2 text-right font-medium">Mercadoria</th>
                    <th className="px-3 py-2 text-right font-medium">Taxa de entrega</th>
                    <th className="px-3 py-2 text-right font-medium">Custo</th>
                    <th className="px-3 py-2 text-right font-medium">Lucro</th>
                    <th className="px-3 py-2 text-right font-medium">Margem</th>
                    <th className="px-3 py-2 text-right font-medium">Quantidade</th>
                    <th className="px-3 py-2 text-right font-medium">Ticket médio</th>
                    <th className="px-3 py-2 text-right font-medium">Tempo do pedido</th>
                  </tr>
                </thead>
                <tbody>
                  {[...canais, total].map((c, i) => {
                    const ehTotal = i === canais.length;
                    return (
                      <tr key={ehTotal ? "__total__" : c.canal} className={`border-t border-border ${ehTotal ? "font-semibold bg-muted/30" : ""}`}>
                        <td className="px-3 py-2 whitespace-nowrap">{ehTotal ? "Total" : rotuloCanal(c.canal)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{inteiro(c.pedidos)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{brl(c.valorVendido)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(c.participacao)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{brl(c.mercadoria)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{brl(c.taxaEntrega)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{brl(c.custo)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{brl(c.lucro)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtMargem(c.margem)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{qtd(c.quantidade)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{c.ticket === null ? "—" : brl(c.ticket)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{minutos(c.minutos)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {temReceb && (
          <Card className="p-0 overflow-hidden">
            <h2 className="font-semibold text-foreground px-4 pt-4">Recebimentos por forma e canal</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm mt-2">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Forma de recebimento</th>
                    {receb.canais.map((c) => <th key={c} className="px-3 py-2 text-right font-medium whitespace-nowrap">{rotuloCanal(c)}</th>)}
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                    <th className="px-3 py-2 text-right font-medium">Part.</th>
                  </tr>
                </thead>
                <tbody>
                  {receb.formas.map((f) => (
                    <tr key={f.forma} className="border-t border-border">
                      <td className="px-3 py-2 whitespace-nowrap">{f.forma}</td>
                      {receb.canais.map((c) => <td key={c} className="px-3 py-2 text-right tabular-nums">{f.porCanal[c] ? brl(f.porCanal[c]) : "—"}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{brl(f.total)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{pct(receb.total ? (f.total / receb.total) * 100 : null)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border font-semibold bg-muted/30">
                    <td className="px-3 py-2">Total</td>
                    {receb.canais.map((c) => <td key={c} className="px-3 py-2 text-right tabular-nums">{brl(receb.porCanal[c] ?? 0)}</td>)}
                    <td className="px-3 py-2 text-right tabular-nums">{brl(receb.total)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(receb.total ? 100 : null)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {temVendas && Math.abs(receb.total - total.valorVendido) >= 0.01 && (
              <p className="text-xs text-muted-foreground px-4 py-3">
                Recebido menos vendido: {brl(receb.total - total.valorVendido)}. A diferença vem de vendas com recebimento lançado em outro dia ou sem forma de recebimento.
              </p>
            )}
          </Card>
        )}

        {!loading && linhasCanais !== null && !temVendas && !avisos.length && (
          <Card className="p-6 text-sm text-muted-foreground">Nenhuma venda neste período.</Card>
        )}
      </div>
    </ClientLayout>
  );
}
