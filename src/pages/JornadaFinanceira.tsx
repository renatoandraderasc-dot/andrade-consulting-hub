import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RefreshCw, ChevronLeft, ChevronRight, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { chamarRelatorio, avisoRelatorio } from "@/lib/vrReport";
import { fmtMargem } from "@/lib/formatoMargem";
import { PREMISSAS_PADRAO, type Premissas } from "@/lib/saudeFinanceira";
import { analisarJornada, lerJornada, periodoPadrao, type Situacao } from "@/lib/jornadaFinanceira";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mil = (v: number) => `R$ ${(Math.round((Number(v) || 0) / 1000)).toLocaleString("pt-BR")} mil`;
const inteiro = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const dias = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} dias`);
const hojeSP = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dataBR = (s: string) => s.split("-").reverse().join("/");
const rotMes = (m: string) => {
  const t = new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(".", "").replace(" de ", "/");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const RELATORIO = "jornada_financeira";
const ETAPAS = [
  { id: "resultado", titulo: "Resultado" },
  { id: "destino", titulo: "Para onde vai o dinheiro" },
  { id: "giro", titulo: "Capital de giro" },
  { id: "equilibrio", titulo: "Ponto de equilíbrio" },
  { id: "controle", titulo: "Controladoria" },
  { id: "plano", titulo: "Plano de ação" },
] as const;
type EtapaId = (typeof ETAPAS)[number]["id"];

const COR: Record<Situacao, { texto: string; borda: string; nome: string }> = {
  ok: { texto: "text-emerald-500", borda: "border-emerald-500/40", nome: "Sob controle" },
  atencao: { texto: "text-amber-500", borda: "border-amber-500/40", nome: "Atenção" },
  critico: { texto: "text-destructive", borda: "border-destructive/50", nome: "Crítico" },
};
function Selo({ s, grande }: { s: Situacao; grande?: boolean }) {
  const Icone = s === "ok" ? CheckCircle2 : s === "atencao" ? AlertTriangle : XCircle;
  return <Icone className={`${grande ? "w-5 h-5" : "w-4 h-4"} shrink-0 ${COR[s].texto}`} aria-label={COR[s].nome} />;
}

function Barras({ itens, total, sufixo }: { itens: { nome: string; valor: number; extra?: string }[]; total?: number; sufixo?: string }) {
  const maior = Math.max(1, ...itens.map((x) => Math.abs(x.valor)));
  return (
    <div className="space-y-2">
      {itens.map((x) => (
        <div key={x.nome} className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-foreground">{x.nome}</span>
            <span className="tabular-nums text-foreground">
              {brl(x.valor)}{sufixo ?? ""}
              {(total || x.extra) && <span className="text-muted-foreground"> · {x.extra ?? pct(total ? (x.valor / total) * 100 : null)}</span>}
            </span>
          </div>
          <div className="h-2.5 rounded bg-muted overflow-hidden">
            <div className="h-full rounded bg-primary" style={{ width: `${Math.max(1, (Math.abs(x.valor) / maior) * 100)}%` }} />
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
function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <Card className="p-4 space-y-3"><h3 className="font-semibold text-foreground">{titulo}</h3>{children}</Card>;
}
function Acoes({ itens }: { itens: string[] }) {
  if (!itens.length) return null;
  return (
    <Bloco titulo="O que fazer">
      <ol className="list-decimal pl-5 space-y-1 text-sm text-foreground">{itens.map((t) => <li key={t}>{t}</li>)}</ol>
    </Bloco>
  );
}

export default function JornadaFinanceira() {
  const { user, isGlobalAdmin } = useAuth();
  const padrao = useMemo(() => periodoPadrao(iso(hojeSP())), []);
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  const [inicio, setInicio] = useState(padrao.inicio);
  const [fim, setFim] = useState(padrao.fim);
  const [linhas, setLinhas] = useState<unknown[] | null>(null);
  const [lido, setLido] = useState<{ inicio: string; fim: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [premissas, setPremissas] = useState<Premissas>(PREMISSAS_PADRAO);
  const [etapa, setEtapa] = useState<EtapaId>("resultado");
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

  const d = useMemo(() => lerJornada(linhas ?? []), [linhas]);
  const a = useMemo(() => analisarJornada(d, premissas, (lido?.fim ?? fim).slice(0, 4)), [d, premissas, lido, fim]);
  const temDados = linhas !== null && a.venda > 0;
  const nomeLoja = lojas.find((l) => l.id === storeId)?.name;
  const idx = ETAPAS.findIndex((e) => e.id === etapa);
  const campo = (rotulo: string, chave: keyof Premissas, largura = "w-[110px]") => (
    <div className="space-y-1">
      <label className="text-xs text-muted-foreground" htmlFor={`jf-${chave}`}>{rotulo}</label>
      <Input id={`jf-${chave}`} type="number" min={0} className={largura} value={premissas[chave]}
        onChange={(e) => setPremissas((p) => ({ ...p, [chave]: Math.max(0, Number(e.target.value) || 0) }))} />
    </div>
  );

  const contar = (s: Situacao) => ETAPAS.slice(0, 5).filter((e) => a.situacoes[e.id] === s).length;
  const conclusao: Record<EtapaId, string> = {
    resultado: `A venda de mercadoria foi de ${brl(a.venda)} em ${a.nMeses} ${a.nMeses === 1 ? "mês" : "meses"}, com margem bruta de ${fmtMargem(a.margem)} e lucro bruto de ${brl(a.lucroBruto)}.`
      + (a.piorMes && a.melhorMes && a.nMeses > 1 ? ` O pior mês foi ${rotMes(a.piorMes.mes)}, com ${fmtMargem(a.piorMes.margem)}; o melhor, ${rotMes(a.melhorMes.mes)}, com ${fmtMargem(a.melhorMes.margem)}.` : ""),
    destino: `De cada R$ 100 vendidos, R$ ${inteiro(a.compraSobreVenda ?? 0)} voltaram para a compra de mercadoria.`
      + (a.credorPrincipal ? ` ${a.credorPrincipal.nome} concentra ${pct(a.credorPrincipal.participacao)} dos títulos a pagar.` : "")
      + (a.perda > 0 ? ` Itens vendidos abaixo do custo cadastrado tiraram ${brl(a.perda)} do resultado, ${pct(a.perdaSobreLucro)} do lucro bruto.` : ""),
    giro: `A operação precisa de ${brl(a.ncg)} de capital de giro, ${pct(a.ncgSobreVenda)} de um mês de venda. O estoque de ${brl(a.estoque)} gira em ${dias(a.pme)} e o fornecedor dá ${dias(a.pmp)} de prazo.`,
    equilibrio: a.pontoEquilibrio === null
      ? "Sem margem positiva não há ponto de equilíbrio."
      : `Com a despesa mensal de ${brl(a.despesaTotalMensal)}, a rede empata vendendo ${brl(a.pontoEquilibrio)} de mercadoria por mês. A venda recente é de ${brl(a.vendaMensal)}, uma folga de ${pct(a.folga)}.`,
    controle: a.titulos === 0
      ? "Não há contas a pagar lançadas no período."
      : `Dos ${inteiro(a.titulos)} títulos a pagar do período, ${pct(a.pctBaixa)} têm baixa.`
        + (a.mesesSemBaixa > 0 ? ` ${a.mesesSemBaixa === 1 ? "O último mês não tem" : `Os últimos ${a.mesesSemBaixa} meses não têm`} nenhuma baixa${a.ultimoMesComBaixa ? `; o último mês com baixa regular foi ${rotMes(a.ultimoMesComBaixa)}` : ""}.` : "")
        + (a.mesesComDespesa.length < a.nMeses ? ` As despesas só estão lançadas de forma completa em ${a.mesesComDespesa.length} de ${a.nMeses} meses.` : ""),
    plano: `${contar("critico") === 1 ? "Há 1 etapa crítica" : `Há ${contar("critico")} etapas críticas`} e ${contar("atencao")} em atenção. As ações abaixo estão na ordem do que mais mexe no resultado.`,
  };

  const acoes: Record<Exclude<EtapaId, "plano">, string[]> = {
    resultado: [
      ...(a.piorMes && a.margem !== null && a.piorMes.margem < a.margem - 4 ? [`Explicar a margem de ${rotMes(a.piorMes.mes)}: promoção, erro de custo ou mudança de mix.`] : []),
      ...(a.margem !== null && a.margem < 25 ? ["Rever preço e negociação dos departamentos de maior venda e menor margem."] : []),
    ],
    destino: [
      ...(a.perda > 0 ? [`Conferir o custo cadastrado dos itens vendidos abaixo do custo e travar preço mínimo no caixa (${brl(a.perda)} no período).`] : []),
      ...(a.credorPrincipal && a.credorPrincipal.participacao > 35 ? [`Negociar prazo e bonificação com ${a.credorPrincipal.nome}, que concentra ${pct(a.credorPrincipal.participacao)} das compras.`] : []),
      ...(a.terceirosPct !== null && a.terceirosPct > 3 ? [`Conciliar o que foi pago por terceiros (bonificação, giftcard e subsídio): ${brl(a.terceiros)} contados como recebidos.`] : []),
    ],
    giro: [
      ...(a.pme !== null && a.pme > 20 ? [`Reduzir o estoque de ${dias(a.pme)} para 20 dias libera perto de ${mil((a.pme - 20) * a.custoDoDia)}.`] : []),
      ...(d.estoque.negativos > 0 ? [`Corrigir os ${inteiro(d.estoque.negativos)} produtos com saldo negativo, que escondem o estoque real.`] : []),
      ...(a.crediarioVencido > 0 ? [`Cobrar ou baixar o crediário vencido: ${brl(a.crediarioVencido)}${a.crediarioAntigo > 0 ? `, dos quais ${brl(a.crediarioAntigo)} de anos anteriores` : ""}.`] : []),
    ],
    equilibrio: [
      ...(premissas.despesaExtraMensal === 0 ? ["Informar a despesa mensal que não está no sistema (folha, impostos e retirada dos sócios) no campo de premissas."] : []),
      ...(a.limiteDespesaExtra !== null && a.limiteDespesaExtra > 0 && premissas.despesaExtraMensal === 0 ? [`Na venda atual, a operação só fecha no azul se essa despesa ficar abaixo de ${brl(a.limiteDespesaExtra)} por mês.`] : []),
      ...(a.folga !== null && a.folga < 0 ? ["A venda atual não cobre a despesa: cortar despesa fixa ou recuperar margem antes de crescer."] : []),
    ],
    controle: [
      ...(a.mesesSemBaixa > 0 || (a.pctBaixa !== null && a.pctBaixa < 80) ? ["Voltar a dar baixa nas contas a pagar; sem baixa não há fluxo de caixa realizado nem contas em atraso."] : []),
      ...(a.mesesComDespesa.length < a.nMeses ? ["Lançar todas as despesas por natureza, todo mês; hoje só os títulos recorrentes aparecem."] : []),
      "Cadastrar taxa e prazo de cada forma de recebimento, para medir o custo do cartão.",
    ],
  };
  const todasAcoes = [...acoes.destino, ...acoes.equilibrio, ...acoes.resultado, ...acoes.giro, ...acoes.controle];
  const receb = d.recebimentos.map((r) => ({ nome: r.forma, valor: r.valor }));
  const totalReceb = receb.reduce((s, x) => s + x.valor, 0);

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="p-4 md:p-6 space-y-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Jornada financeira</h1>
          <p className="text-sm text-muted-foreground">Seis etapas, do resultado ao plano de ação, com os dados do sistema da loja.</p>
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
              <label className="text-xs text-muted-foreground" htmlFor="jf-inicio">De</label>
              <Input id="jf-inicio" type="date" className="w-[160px]" value={inicio} max={fim || undefined} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="jf-fim">Até</label>
              <Input id="jf-fim" type="date" className="w-[160px]" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} />
            </div>
            <Button data-no-print="true" disabled={loading || !storeId || !periodoValido} onClick={() => carregar(true)}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
            </Button>
            {lido && !loading && <span className="text-xs text-muted-foreground pb-2">Período lido: {dataBR(lido.inicio)} a {dataBR(lido.fim)}</span>}
          </div>
          {!periodoValido && <p className="text-xs text-destructive mt-2">A data inicial precisa ser anterior ou igual à data final.</p>}
        </Card>

        {aviso && <Card className="p-3 text-sm border-amber-500/40 bg-amber-500/10 text-foreground">{aviso}</Card>}
        {loading && linhas === null && <div className="grid gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}</div>}
        {!loading && linhas !== null && !temDados && !aviso && <Card className="p-6 text-sm text-muted-foreground">Nenhuma venda neste período.</Card>}

        {temDados && (
          <>
            <div className="grid gap-2 grid-cols-2 md:grid-cols-3 lg:grid-cols-6" data-no-print="true">
              {ETAPAS.map((e, i) => (
                <button key={e.id} type="button" onClick={() => setEtapa(e.id)} aria-current={etapa === e.id}
                  className={`text-left rounded-lg border p-3 transition-colors ${etapa === e.id ? `bg-accent ${COR[a.situacoes[e.id]].borda}` : "border-border hover:bg-accent/50"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Etapa {i + 1}</span>
                    <Selo s={a.situacoes[e.id]} />
                  </div>
                  <div className="text-sm font-medium text-foreground mt-1">{e.titulo}</div>
                </button>
              ))}
            </div>

            <Card className={`p-4 border ${COR[a.situacoes[etapa]].borda}`}>
              <div className="flex items-start gap-3">
                <Selo s={a.situacoes[etapa]} grande />
                <div className="space-y-1">
                  <h2 className="font-semibold text-foreground">Etapa {idx + 1} de {ETAPAS.length}: {ETAPAS[idx].titulo} <span className={`text-sm font-normal ${COR[a.situacoes[etapa]].texto}`}>· {COR[a.situacoes[etapa]].nome}</span></h2>
                  <p className="text-sm text-foreground">{conclusao[etapa]}</p>
                </div>
              </div>
            </Card>

            {etapa === "resultado" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Venda de mercadoria e margem por mês">
                  <Barras itens={d.meses.filter((m) => m.venda > 0).map((m) => ({ nome: rotMes(m.mes), valor: m.venda, extra: `margem ${fmtMargem(((m.venda - m.custo) / m.venda) * 100)}` }))} />
                </Bloco>
                <div className="space-y-4">
                  <Bloco titulo="Fechamento do período">
                    <Linha rotulo="Venda de mercadoria" valor={brl(a.venda)} />
                    <Linha rotulo="(−) Custo da mercadoria vendida" valor={brl(a.custo)} />
                    <Linha rotulo="Lucro bruto" valor={`${brl(a.lucroBruto)} · ${fmtMargem(a.margem)}`} forte />
                    <Linha rotulo="(+) Taxa de entrega" valor={brl(a.taxa)} />
                    <Linha rotulo="Cupons" valor={inteiro(a.cupons)} />
                    <Linha rotulo="Ticket médio" valor={a.ticket === null ? "—" : brl(a.ticket)} />
                  </Bloco>
                  {d.lojas.length > 1 && (
                    <Bloco titulo="Por loja">
                      <Barras itens={d.lojas.map((l) => ({ nome: `Loja ${l.loja}`, valor: l.venda, extra: `margem ${fmtMargem(l.venda > 0 ? ((l.venda - l.custo) / l.venda) * 100 : null)}` }))} />
                    </Bloco>
                  )}
                </div>
                <div className="lg:col-span-2">
                  <Bloco titulo="Margem por departamento">
                    <Barras itens={d.deptos.slice(0, 12).map((x) => ({ nome: x.nome, valor: x.venda, extra: `margem ${fmtMargem(x.venda > 0 ? ((x.venda - x.custo) / x.venda) * 100 : null)}` }))} />
                  </Bloco>
                </div>
              </div>
            )}

            {etapa === "destino" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Maiores credores">
                  <Barras itens={d.credores.slice(0, 12).map((c) => ({ nome: c.nome, valor: c.valor }))} total={d.credorTotal} />
                  <p className="text-xs text-muted-foreground">Títulos a pagar emitidos no período: {brl(d.credorTotal)}.</p>
                </Bloco>
                <div className="space-y-4">
                  <Bloco titulo="Despesas registradas por natureza">
                    {d.despesas.length ? <Barras itens={d.despesas.slice(0, 10).map((x) => ({ nome: x.nome, valor: x.valor, extra: `${inteiro(x.meses)} ${x.meses === 1 ? "mês" : "meses"}` }))} /> : <p className="text-sm text-muted-foreground">Nenhuma despesa com natureza no período.</p>}
                  </Bloco>
                  <Bloco titulo="Venda abaixo do custo, por mês">
                    {a.perda > 0 ? <Barras itens={d.meses.filter((m) => m.perda > 0).map((m) => ({ nome: rotMes(m.mes), valor: m.perda, extra: `${inteiro(m.linhasPerda)} itens` }))} /> : <p className="text-sm text-muted-foreground">Nenhum item vendido abaixo do custo cadastrado.</p>}
                  </Bloco>
                </div>
                <div className="lg:col-span-2">
                  <Bloco titulo="Como o dinheiro entrou"><Barras itens={receb} total={totalReceb} /></Bloco>
                </div>
              </div>
            )}

            {etapa === "giro" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Necessidade de capital de giro">
                  <Linha rotulo="Estoque a custo médio" valor={brl(a.estoque)} />
                  <Linha rotulo="(+) Valores a receber" valor={brl(a.recebiveis)} />
                  <Linha rotulo="(−) Fornecedores a pagar" valor={brl(a.fornecedores)} />
                  <Linha rotulo="Necessidade de capital de giro" valor={brl(a.ncg)} forte />
                  <Linha rotulo="Em relação a um mês de venda" valor={pct(a.ncgSobreVenda)} />
                  <p className="text-xs text-muted-foreground">O crediário em aberto fica fora da conta: {brl(a.crediarioAberto)}, dos quais {brl(a.crediarioVencido)} vencidos.</p>
                </Bloco>
                <Bloco titulo="Prazos">
                  <Linha rotulo="Estoque" valor={dias(a.pme)} />
                  <Linha rotulo="Recebimento" valor={dias(a.pmr)} />
                  <Linha rotulo="Pagamento a fornecedor" valor={dias(a.pmp)} />
                  <Linha rotulo="Ciclo financeiro" valor={dias(a.ciclo)} forte />
                  <Linha rotulo="Caixa preso por dia de ciclo" valor={brl(a.custoDoDia)} />
                  <Linha rotulo="Produtos com saldo negativo" valor={`${inteiro(d.estoque.negativos)} de ${inteiro(d.estoque.produtos)}`} />
                </Bloco>
                <div className="lg:col-span-2">
                  <Bloco titulo="Premissas de recebimento">
                    <p className="text-xs text-muted-foreground">O sistema da loja não informa em quantos dias cada forma de recebimento vira dinheiro. Ajuste para refazer a conta.</p>
                    <div className="flex flex-wrap items-end gap-3">
                      {campo("Crédito (dias)", "diasCredito")}
                      {campo("Débito (dias)", "diasDebito")}
                      {campo("Pago por terceiros (dias)", "diasTerceiros", "w-[150px]")}
                      {campo("Carteira digital (dias)", "diasCarteira", "w-[150px]")}
                    </div>
                  </Bloco>
                </div>
              </div>
            )}

            {etapa === "equilibrio" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Ponto de equilíbrio por mês">
                  <Linha rotulo="Despesas registradas" valor={brl(a.despesaLancadaMensal)} />
                  <Linha rotulo="(+) Despesa não lançada (premissa)" valor={brl(premissas.despesaExtraMensal)} />
                  <Linha rotulo="(−) Taxa de entrega recebida" valor={brl(a.taxaMensal)} />
                  <Linha rotulo="Margem bruta do período" valor={fmtMargem(a.margem)} />
                  <Linha rotulo="Venda que zera o resultado" valor={a.pontoEquilibrio === null ? "—" : brl(a.pontoEquilibrio)} forte />
                  <Linha rotulo="Venda recente" valor={brl(a.vendaMensal)} />
                  <Linha rotulo="Folga" valor={pct(a.folga)} forte negativo={(a.folga ?? 0) < 0} />
                </Bloco>
                <div className="space-y-4">
                  <Bloco titulo="Resultado mensal">
                    <Linha rotulo="Lucro bruto mais taxa de entrega" valor={brl((a.lucroBruto + a.taxa) / a.nMeses)} />
                    <Linha rotulo="(−) Despesa mensal" valor={brl(a.despesaTotalMensal)} />
                    <Linha rotulo="Resultado" valor={brl(a.resultadoMensal)} forte negativo={a.resultadoMensal < 0} />
                    <p className="text-xs text-muted-foreground">
                      {a.mesesComDespesa.length
                        ? `A despesa registrada é a média de ${a.mesesComDespesa.map(rotMes).join(", ")}, os meses com lançamento completo.`
                        : "Não há despesa com natureza lançada no período."}
                    </p>
                  </Bloco>
                  <Bloco titulo="Despesa que não está no sistema">
                    <p className="text-xs text-muted-foreground">Folha de pagamento, impostos sobre o faturamento e retirada dos sócios costumam ficar fora. Informe o total por mês.</p>
                    {campo("Despesa mensal não lançada (R$)", "despesaExtraMensal", "w-[220px]")}
                    {a.limiteDespesaExtra !== null && <p className="text-sm text-foreground">Na venda atual, o resultado zera quando essa despesa chega a <span className="font-semibold">{brl(Math.max(0, a.limiteDespesaExtra))}</span> por mês.</p>}
                  </Bloco>
                </div>
              </div>
            )}

            {etapa === "controle" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Baixa das contas a pagar, por mês de emissão">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-muted-foreground"><tr>
                        <th className="py-1.5 text-left font-medium">Mês</th><th className="py-1.5 text-right font-medium">Títulos</th>
                        <th className="py-1.5 text-right font-medium">Valor</th><th className="py-1.5 text-right font-medium">Com baixa</th><th className="py-1.5 text-right font-medium">Prazo</th>
                      </tr></thead>
                      <tbody>
                        {d.meses.filter((m) => m.titulos > 0).map((m) => (
                          <tr key={m.mes} className="border-t border-border">
                            <td className="py-1.5">{rotMes(m.mes)}</td>
                            <td className="py-1.5 text-right tabular-nums">{inteiro(m.titulos)}</td>
                            <td className="py-1.5 text-right tabular-nums">{brl(m.pagar)}</td>
                            <td className={`py-1.5 text-right tabular-nums ${m.baixados === 0 ? "text-destructive" : ""}`}>{pct((m.baixados / m.titulos) * 100)}</td>
                            <td className="py-1.5 text-right tabular-nums">{dias(m.prazo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Bloco>
                <div className="space-y-4">
                  <Bloco titulo="Despesas lançadas por mês">
                    <Barras itens={d.meses.filter((m) => m.despesas > 0).map((m) => ({ nome: rotMes(m.mes), valor: m.despesas, extra: `${inteiro(m.naturezas)} naturezas` }))} />
                  </Bloco>
                  <Bloco titulo="Crediário em aberto, por ano de vencimento">
                    {d.crediario.length ? <Barras itens={d.crediario.map((c) => ({ nome: c.ano, valor: c.saldo, extra: `${inteiro(c.titulos)} títulos` }))} /> : <p className="text-sm text-muted-foreground">Nenhum título de crediário em aberto.</p>}
                  </Bloco>
                </div>
              </div>
            )}

            {etapa === "plano" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Bloco titulo="Situação de cada etapa">
                  {ETAPAS.slice(0, 5).map((e, i) => (
                    <button key={e.id} type="button" onClick={() => setEtapa(e.id)} className="w-full flex items-start gap-2 py-2 border-t border-border first:border-t-0 text-left hover:bg-accent/40 rounded">
                      <Selo s={a.situacoes[e.id]} />
                      <span className="text-sm text-foreground"><span className="font-medium">{i + 1}. {e.titulo}.</span> {conclusao[e.id]}</span>
                    </button>
                  ))}
                </Bloco>
                <Acoes itens={todasAcoes} />
              </div>
            )}

            {etapa !== "plano" && <Acoes itens={acoes[etapa]} />}

            <div className="flex justify-between" data-no-print="true">
              <Button variant="outline" disabled={idx === 0} onClick={() => setEtapa(ETAPAS[idx - 1].id)}><ChevronLeft className="w-4 h-4 mr-1" />Etapa anterior</Button>
              <Button disabled={idx === ETAPAS.length - 1} onClick={() => setEtapa(ETAPAS[idx + 1].id)}>Próxima etapa<ChevronRight className="w-4 h-4 ml-1" /></Button>
            </div>
          </>
        )}
      </div>
    </ClientLayout>
  );
}
