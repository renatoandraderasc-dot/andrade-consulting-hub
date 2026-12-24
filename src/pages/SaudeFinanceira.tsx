import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Info } from "lucide-react";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { chamarRelatorio, avisoRelatorio } from "@/lib/vrReport";
import { fmtMargem } from "@/lib/formatoMargem";
import { calcularIndicadores, diasDoPeriodo, lerResumo, PREMISSAS_PADRAO, type ItemValor, type Premissas } from "@/lib/saudeFinanceira";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dias = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} dias`);
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const hojeSP = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dataBR = (s: string) => s.split("-").reverse().join("/");

const RELATORIO = "financeiro_resumo_periodo";

function Barras({ itens, total }: { itens: ItemValor[]; total: number }) {
  const maior = Math.max(1, ...itens.map((x) => x.valor));
  return (
    <div className="space-y-2">
      {itens.map((x) => (
        <div key={x.item} className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-foreground">{x.item}</span>
            <span className="tabular-nums text-foreground">{brl(x.valor)} <span className="text-muted-foreground">· {pct(total > 0 ? (x.valor / total) * 100 : null)}</span></span>
          </div>
          <div className="h-2.5 rounded bg-muted overflow-hidden">
            <div className="h-full rounded bg-primary" style={{ width: `${Math.max(1, (x.valor / maior) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Linha({ rotulo, valor, forte, negativo }: { rotulo: string; valor: string; forte?: boolean; negativo?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 border-t border-border first:border-t-0 text-sm ${forte ? "font-semibold" : ""}`}>
      <span className="text-foreground">{rotulo}</span>
      <span className={`tabular-nums ${negativo ? "text-destructive" : "text-foreground"}`}>{valor}</span>
    </div>
  );
}

export default function SaudeFinanceira() {
  const { user, isGlobalAdmin } = useAuth();
  const ontem = useMemo(() => { const d = hojeSP(); d.setDate(d.getDate() - 1); return iso(d); }, []);
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [inicio, setInicio] = useState(`${ontem.slice(0, 7)}-01`);
  const [fim, setFim] = useState(ontem);
  const [linhas, setLinhas] = useState<unknown[] | null>(null);
  const [lido, setLido] = useState<{ inicio: string; fim: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [premissas, setPremissas] = useState<Premissas>(PREMISSAS_PADRAO);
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
    setAviso(null);
    const r = await chamarRelatorio(storeId, RELATORIO, { inicio, fim }, { forcar });
    if (id !== carga.current) return;
    const msg = r.indisponivel ? `A ponte desta loja ainda não tem o relatório ${RELATORIO}.` : avisoRelatorio(r);
    setAviso(msg);
    setLinhas(msg ? null : r.dados ?? []);
    setLido(msg ? null : { inicio, fim });
    setLoading(false);
  }

  useEffect(() => {
    if (!storeId) return;
    setLinhas(null);
    setLido(null);
    carregar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const resumo = useMemo(() => lerResumo(linhas ?? []), [linhas]);
  const nDias = lido ? diasDoPeriodo(lido.inicio, lido.fim) : 0;
  const ind = useMemo(() => calcularIndicadores(resumo, nDias, premissas), [resumo, nDias, premissas]);
  const temDados = linhas !== null && (resumo.vendaMercadoria > 0 || resumo.compras > 0);
  const nomeLoja = lojas.find((l) => l.id === storeId)?.name;
  const saidas: ItemValor[] = [{ item: "Compras de mercadoria", valor: resumo.compras }, ...resumo.despesas];
  const totalSaidas = saidas.reduce((s, x) => s + x.valor, 0);
  const totalRecebido = resumo.recebimentos.reduce((s, x) => s + x.valor, 0);
  const campo = (rotulo: string, chave: keyof Premissas, largura = "w-[110px]") => (
    <div className="space-y-1">
      <label className="text-xs text-muted-foreground" htmlFor={`sf-${chave}`}>{rotulo}</label>
      <Input id={`sf-${chave}`} type="number" min={0} className={largura} value={premissas[chave]}
        onChange={(e) => setPremissas((p) => ({ ...p, [chave]: Math.max(0, Number(e.target.value) || 0) }))} />
    </div>
  );

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Saúde financeira</h1>
          <Tooltip>
            <TooltipTrigger asChild><button className="text-muted-foreground hover:text-foreground" aria-label="Como é calculado"><Info className="w-4 h-4" /></button></TooltipTrigger>
            <TooltipContent className="max-w-sm">
              Resultado = lucro bruto da mercadoria + taxa de entrega − despesas. As despesas vêm dos títulos a pagar com natureza, pelo vencimento;
              o que não está lançado no sistema entra pela premissa de despesa mensal. Capital de giro = estoque + valores a receber − fornecedores.
              Ponto de equilíbrio = despesa mensal, já descontada a taxa de entrega, dividida pela margem.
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
              <label className="text-xs text-muted-foreground" htmlFor="sf-inicio">De</label>
              <Input id="sf-inicio" type="date" className="w-[160px]" value={inicio} max={fim || undefined} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="sf-fim">Até</label>
              <Input id="sf-fim" type="date" className="w-[160px]" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} />
            </div>
            <Button data-no-print="true" disabled={loading || !storeId || !periodoValido} onClick={() => carregar(true)}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
            </Button>
            {lido && !loading && <span className="text-xs text-muted-foreground pb-2">Período lido: {dataBR(lido.inicio)} a {dataBR(lido.fim)} ({nDias} dias)</span>}
          </div>
          {!periodoValido && <p className="text-xs text-destructive mt-2">A data inicial precisa ser anterior ou igual à data final.</p>}
        </Card>

        {aviso && <Card className="p-3 text-sm border-amber-500/40 bg-amber-500/10 text-foreground">{aviso}</Card>}
        {loading && linhas === null && <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48" />)}</div>}
        {!loading && linhas !== null && !temDados && !aviso && <Card className="p-6 text-sm text-muted-foreground">Nenhum movimento neste período.</Card>}

        {temDados && (
          <>
            <Card className="p-4 space-y-3">
              <h2 className="font-semibold text-foreground">Premissas</h2>
              <p className="text-xs text-muted-foreground">O sistema da loja não informa o prazo de recebimento de cada forma nem todas as despesas. Ajuste os valores para refazer as contas.</p>
              <div className="flex flex-wrap items-end gap-3">
                {campo("Crédito (dias)", "diasCredito")}
                {campo("Débito (dias)", "diasDebito")}
                {campo("Pago por terceiros (dias)", "diasTerceiros", "w-[150px]")}
                {campo("Carteira digital (dias)", "diasCarteira", "w-[150px]")}
                {campo("Despesa mensal não lançada (R$)", "despesaExtraMensal", "w-[200px]")}
              </div>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Card className="p-4">
                <h2 className="font-semibold text-foreground mb-2">Resultado do período</h2>
                <Linha rotulo="Venda de mercadoria" valor={brl(resumo.vendaMercadoria)} />
                <Linha rotulo="(−) Custo da mercadoria vendida" valor={brl(resumo.cmv)} />
                <Linha rotulo="Lucro bruto" valor={`${brl(ind.lucroBruto)} · ${fmtMargem(ind.margem)}`} forte />
                <Linha rotulo="(+) Taxa de entrega" valor={brl(resumo.taxaEntrega)} />
                <Linha rotulo="(−) Despesas lançadas" valor={brl(ind.despesasLancadas)} />
                <Linha rotulo="(−) Despesas não lançadas (premissa)" valor={brl(ind.despesasTotais - ind.despesasLancadas)} />
                <Linha rotulo="Resultado" valor={brl(ind.resultado)} forte negativo={ind.resultado < 0} />
                <p className="text-xs text-muted-foreground mt-3">
                  Dentro do custo há {brl(resumo.perdaAbaixoCusto)} de perda em itens vendidos abaixo do custo registrado.
                </p>
              </Card>

              <Card className="p-4">
                <h2 className="font-semibold text-foreground mb-2">Ponto de equilíbrio</h2>
                <Linha rotulo="Venda de mercadoria por mês" valor={brl(ind.vendaMensal)} />
                <Linha rotulo="Despesa por mês" valor={brl(ind.despesaMensal)} />
                <Linha rotulo="Margem da mercadoria" valor={fmtMargem(ind.margem)} />
                <Linha rotulo="Venda que zera o resultado" valor={ind.pontoEquilibrio === null ? "—" : brl(ind.pontoEquilibrio)} forte />
                <Linha rotulo="Folga sobre o ponto de equilíbrio" valor={pct(ind.margemSeguranca)} forte negativo={(ind.margemSeguranca ?? 0) < 0} />
                <p className="text-xs text-muted-foreground mt-3">Valores por mês de 30 dias. A despesa já vem descontada da taxa de entrega.</p>
              </Card>

              <Card className="p-4">
                <h2 className="font-semibold text-foreground mb-2">Capital de giro</h2>
                <Linha rotulo="Estoque a custo médio" valor={brl(resumo.estoque)} />
                <Linha rotulo="(+) Valores a receber" valor={brl(ind.recebiveis)} />
                <Linha rotulo="(−) Fornecedores a pagar" valor={brl(ind.fornecedores)} />
                <Linha rotulo="Necessidade de capital de giro" valor={brl(ind.ncg)} forte />
                <Linha rotulo="Prazo de estoque" valor={dias(ind.pme)} />
                <Linha rotulo="Prazo de recebimento" valor={dias(ind.pmr)} />
                <Linha rotulo="Prazo de pagamento" valor={dias(ind.pmp)} />
                <Linha rotulo="Ciclo financeiro" valor={dias(ind.ciclo)} forte />
                <p className="text-xs text-muted-foreground mt-3">
                  Valores a receber incluem {brl(resumo.crediarioAberto)} de crediário em aberto, dos quais {brl(resumo.crediarioVencido)} vencidos.
                  Títulos a pagar que vencem nos 30 dias seguintes: {brl(resumo.pagarProximos30)}.
                </p>
              </Card>

              <Card className="p-4 space-y-3">
                <h2 className="font-semibold text-foreground">Para onde foi o dinheiro</h2>
                <Barras itens={saidas.slice(0, 12)} total={totalSaidas} />
                {saidas.length > 12 && <p className="text-xs text-muted-foreground">Mais {saidas.length - 12} naturezas somam {brl(saidas.slice(12).reduce((s, x) => s + x.valor, 0))}.</p>}
              </Card>
            </div>

            {resumo.recebimentos.length > 0 && (
              <Card className="p-4 space-y-3">
                <h2 className="font-semibold text-foreground">Como o dinheiro entrou</h2>
                <Barras itens={resumo.recebimentos} total={totalRecebido} />
              </Card>
            )}
          </>
        )}
      </div>
    </ClientLayout>
  );
}
