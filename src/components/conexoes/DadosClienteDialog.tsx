import { useMemo, useState } from "react";
import ApagarLeituras from "./ApagarLeituras";
import AjustarDados from "./AjustarDados";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Database, History, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { ontemIso } from "@/lib/hubDiario";
import { fmtSync, syncAtiva, type GrupoCarga, type PedidoCarga, type SyncJob } from "@/lib/storeSync";
import {
  GRUPOS_CARGA, celulaRelatorio, diasEsperados, gruposPadrao, lerDadosCliente, mesesDoAno, montarPainel,
  nomeRelatorio, pedidoDeCarga, primeiroAno, type Celula,
} from "@/lib/dadosCliente";

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const COR: Record<Celula["situacao"], string> = {
  completo: "bg-success/15 text-success border-success/30",
  parcial: "bg-warning/15 text-warning border-warning/30",
  vazio: "text-muted-foreground border-transparent",
  futuro: "border-transparent",
};

interface Props {
  loja: { store_id: string; name: string; sistema: string | null };
  job?: SyncJob;
  ocupado: boolean;
  podeCarregar: boolean;
  /** Inicia a carga e devolve o aviso a mostrar; acompanha a fila até terminar. */
  onCarregar: (pedido: PedidoCarga, aoIniciar: (aviso: string) => void) => Promise<void>;
  onFechar: () => void;
}

const Pilula = ({ c }: { c: Celula }) => (
  <span title={c.detalhe} className={`inline-block min-w-[3rem] rounded border px-1.5 py-0.5 text-[11px] tabular-nums ${COR[c.situacao]}`}>
    {c.texto}
  </span>
);

export default function DadosClienteDialog({ loja, job, ocupado, podeCarregar, onCarregar, onFechar }: Props) {
  const ontem = ontemIso();
  const anoAtual = Number(ontem.slice(0, 4));
  const [params, setParams] = useSearchParams();
  const anoParam = Number(params.get("ano"));
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["dados-cliente", loja.store_id],
    queryFn: () => lerDadosCliente(loja.store_id),
  });

  const menorAno = data ? primeiroAno(data, anoAtual) : anoAtual;
  const ano = anoParam >= anoAtual - 5 && anoParam <= anoAtual ? anoParam : anoAtual;
  const meses = mesesDoAno(ano);
  const painel = useMemo(() => montarPainel(data?.relatorios ?? []), [data]);

  const fimDoAno = (a: number) => (a === anoAtual ? ontem.slice(0, 7) : `${a}-12`);
  const [de, setDe] = useState(`${ano}-01`);
  const [ate, setAte] = useState(fimDoAno(ano));
  const [grupos, setGrupos] = useState<GrupoCarga[]>(() => gruposPadrao(loja.sistema));
  const [renovar, setRenovar] = useState(false);
  const [confirmar, setConfirmar] = useState<PedidoCarga | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);

  const mudarAno = (a: number) => {
    setParams((p) => { const n = new URLSearchParams(p); n.set("ano", String(a)); return n; }, { replace: true });
    setDe(`${a}-01`); setAte(fimDoAno(a));
  };

  const executar = async (pedido: PedidoCarga) => {
    setAviso(null); setErroForm(null);
    try {
      await onCarregar(pedido, setAviso);
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : "Não foi possível iniciar a carga.");
    } finally {
      refetch();
    }
  };
  const pedir = () => {
    const r = pedidoDeCarga(de, ate, grupos, renovar, ontem);
    if (r.erro || !r.pedido) { setErroForm(r.erro ?? "Período inválido."); return; }
    setErroForm(null);
    if (renovar) setConfirmar(r.pedido); else executar(r.pedido);
  };

  const outros: { nome: string; uso: string; celula: (mes: string) => Celula }[] = useMemo(() => {
    const por = <T extends { mes: string }>(lista: T[]) => new Map(lista.map((x) => [x.mes, x]));
    const metas = por(data?.metas ?? []), mensal = por(data?.mensal ?? []), compras = por(data?.compras ?? []);
    const book = por(data?.book ?? []), lanc = por(data?.lancamentos ?? []);
    const vazio = (mes: string): Celula => diasEsperados(mes, ontem) === 0 && !metas.get(mes)?.dias_meta
      ? { situacao: "futuro", texto: "", detalhe: "Mês ainda não começou." }
      : { situacao: "vazio", texto: "—", detalhe: "Nada salvo neste mês." };
    const total = (mes: string) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
    return [
      { nome: "Metas diárias", uso: "Metas cadastradas", celula: (mes) => {
        const d = metas.get(mes)?.dias_meta ?? 0;
        return d ? { situacao: d >= total(mes) ? "completo" : "parcial", texto: `${d}/${total(mes)}`, detalhe: `${d} dias com meta cadastrada.` } : vazio(mes);
      } },
      { nome: "Realizado diário", uso: "Histórico importado para as metas", celula: (mes) => {
        const d = metas.get(mes)?.dias_realizado ?? 0, e = diasEsperados(mes, ontem);
        return d ? { situacao: d >= e ? "completo" : "parcial", texto: `${d}/${e}`, detalhe: `${d} dias com venda importada.` } : vazio(mes);
      } },
      { nome: "Fechamento mensal", uso: "Faturamento e meta do mês", celula: (mes) => {
        const x = mensal.get(mes);
        return x && Number(x.faturamento) > 0 ? { situacao: "completo", texto: "Mês", detalhe: "Faturamento do mês salvo." }
          : x && Number(x.meta_faturamento) > 0 ? { situacao: "parcial", texto: "Meta", detalhe: "Só a meta do mês está salva." } : vazio(mes);
      } },
      { nome: "Histórico de compras", uso: "Compras × Vendas por departamento", celula: (mes) => {
        const x = compras.get(mes);
        return x ? { situacao: "completo", texto: "Mês", detalhe: `${x.departamentos} departamentos salvos.` } : vazio(mes);
      } },
      { nome: "Book", uso: "Indicadores mensais do Book", celula: (mes) => {
        const x = book.get(mes);
        return x ? { situacao: "completo", texto: "Mês", detalhe: `${x.departamentos} linhas salvas.` } : vazio(mes);
      } },
      { nome: "Lançamentos financeiros", uso: "Controladoria", celula: (mes) => {
        const x = lanc.get(mes);
        return x ? { situacao: "completo", texto: x.lancamentos.toLocaleString("pt-BR"), detalhe: `${x.lancamentos} lançamentos.` } : vazio(mes);
      } },
    ];
  }, [data, ontem]);

  const emAndamento = syncAtiva(job);

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2"><Database className="w-5 h-5 text-primary" /> Dados do cliente — {loja.name}</DialogTitle>
          <DialogDescription>
            Tudo o que o Hub tem salvo deste cliente, mês a mês, e a carga do que falta. Dados já salvos só são lidos de novo quando você pede e confirma.
          </DialogDescription>
        </DialogHeader>

        <section aria-label="Carregar histórico" className="rounded-lg border border-border p-4 space-y-3">
          <h3 className="font-heading font-semibold flex items-center gap-2"><History className="w-4 h-4" /> Carregar histórico</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div><Label htmlFor="carga-de" className="text-xs">De</Label><Input id="carga-de" type="month" className="w-40" value={de} max={ontem.slice(0, 7)} onChange={(e) => setDe(e.target.value)} /></div>
            <div><Label htmlFor="carga-ate" className="text-xs">Até</Label><Input id="carga-ate" type="month" className="w-40" value={ate} max={ontem.slice(0, 7)} onChange={(e) => setAte(e.target.value)} /></div>
            <Button onClick={pedir} disabled={ocupado || emAndamento || !podeCarregar}>
              <Database className={ocupado ? "animate-pulse motion-reduce:animate-none" : ""} />
              {ocupado || emAndamento ? "Carregando…" : renovar ? "Ler de novo o período" : "Carregar o que falta"}
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {GRUPOS_CARGA.map((g) => (
              <label key={g.id} className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={grupos.includes(g.id)} onCheckedChange={(v) => setGrupos((p) => (v ? [...p.filter((x) => x !== g.id), g.id] : p.filter((x) => x !== g.id)))} />
                <span><span className="font-medium">{g.nome}</span><span className="block text-xs text-muted-foreground">{g.descricao}</span></span>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={renovar} onCheckedChange={setRenovar} aria-label="Ler de novo o que já está salvo" />
            Ler de novo o que já está salvo neste período
          </label>
          <p className="text-xs text-muted-foreground">
            A loja é consultada um dia por vez, começando pelas vendas mais recentes. A carga continua mesmo com esta janela fechada; enquanto ela roda, a sincronização diária desta loja espera.
          </p>
          {!podeCarregar && <p className="text-xs text-warning">Conexão desta loja não cadastrada ou desativada.</p>}
          {erroForm && <p role="alert" className="text-sm text-destructive">{erroForm}</p>}
          {aviso && <p role="status" className="text-sm text-muted-foreground">{aviso}</p>}
          {job && (emAndamento || ocupado) && (
            <div aria-live="polite" className="space-y-1 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-muted-foreground">{job.current_report ? `Lendo ${nomeRelatorio(job.current_report).nome.toLowerCase()}` : "Aguardando a loja"}</span>
                <span className="tabular-nums">{job.processed} / {job.total} consultas · {job.succeeded} salvas{job.failed > 0 ? ` · ${job.failed} falhas` : ""}</span>
              </div>
              <Progress aria-label="Progresso da carga" className="h-2 rounded" value={job.total ? (job.processed / job.total) * 100 : 0} />
            </div>
          )}
          {job && !emAndamento && !ocupado && job.finished_at && (
            <p className="text-xs text-muted-foreground">
              Última fila: {job.succeeded} de {job.total} consultas salvas{job.failed > 0 ? `, ${job.failed} sem resposta (peça de novo para buscar só o que faltou)` : ""} · {fmtSync(job.finished_at)}
            </p>
          )}
        </section>

        <AjustarDados loja={loja} relatorios={[...new Set((data?.relatorios ?? []).map((r) => r.relatorio))]} de={de} ate={ate} bloqueado={ocupado || emAndamento} />
        <ApagarLeituras loja={loja} relatorios={painel.linhas.map((l) => l.relatorio)} de={de} ate={ate} bloqueado={ocupado || emAndamento} />

        <section aria-label="Dados salvos" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-heading font-semibold">O que está salvo em {ano}</h3>
            <div className="flex items-center gap-2">
              <Button size="icon" variant="outline" aria-label="Ano anterior" disabled={ano <= menorAno} onClick={() => mudarAno(ano - 1)}><ChevronLeft /></Button>
              <span className="font-semibold tabular-nums w-12 text-center">{ano}</span>
              <Button size="icon" variant="outline" aria-label="Próximo ano" disabled={ano >= anoAtual} onClick={() => mudarAno(ano + 1)}><ChevronRight /></Button>
              <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={isFetching ? "animate-spin motion-reduce:animate-none" : ""} /> Atualizar</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
            <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-success/60 mr-1" />mês completo</span>
            <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-warning/60 mr-1" />faltam dias</span>
            <span>— nada salvo</span>
            <span>Números como 21/31 são dias salvos do mês. Clique no mês para preparar a carga dele.</span>
          </p>
          {isLoading && <p className="text-sm text-muted-foreground">Lendo os dados salvos…</p>}
          {error && <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>}
          {data && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left font-medium px-3 py-2 min-w-[15rem]">Dado</th>
                    {meses.map((m, i) => (
                      <th key={m} className="px-1 py-2 font-medium">
                        <button type="button" className="underline-offset-2 hover:underline" aria-label={`Preparar carga de ${MESES[i]} de ${ano}`}
                          disabled={diasEsperados(m, ontem) === 0} onClick={() => { setDe(m); setAte(m); }}>{MESES[i]}</button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-muted/20"><td colSpan={13} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Relatórios lidos do sistema da loja</td></tr>
                  {painel.linhas.length === 0 && <tr><td colSpan={13} className="px-3 py-3 text-muted-foreground">Nenhum relatório salvo ainda.</td></tr>}
                  {painel.linhas.map((l) => (
                    <tr key={l.relatorio} className="border-t border-border">
                      <td className="px-3 py-1.5"><span className="font-medium">{l.nome}</span>{l.uso && <span className="block text-xs text-muted-foreground">{l.uso}</span>}</td>
                      {meses.map((m) => <td key={m} className="px-1 py-1.5 text-center"><Pilula c={celulaRelatorio(l.porMes.get(m), m, ontem)} /></td>)}
                    </tr>
                  ))}
                  <tr className="bg-muted/20 border-t border-border"><td colSpan={13} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dados guardados no Hub</td></tr>
                  {outros.map((o) => (
                    <tr key={o.nome} className="border-t border-border">
                      <td className="px-3 py-1.5"><span className="font-medium">{o.nome}</span><span className="block text-xs text-muted-foreground">{o.uso}</span></td>
                      {meses.map((m) => <td key={m} className="px-1 py-1.5 text-center"><Pilula c={o.celula(m)} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && painel.cadastros.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2">Cadastros (sem data)</h4>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {painel.cadastros.map((c) => (
                  <li key={c.relatorio} className="rounded border border-border px-3 py-2 text-sm">
                    <span className="font-medium">{nomeRelatorio(c.relatorio).nome}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">{Number(c.linhas).toLocaleString("pt-BR")} linhas · {fmtSync(c.atualizado_em)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <AlertDialog open={!!confirmar} onOpenChange={(aberto) => { if (!aberto) setConfirmar(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Ler de novo o que já está salvo?</AlertDialogTitle>
              <AlertDialogDescription>
                As leituras salvas de {de} a {ate} serão substituídas pelas novas respostas do sistema da loja. Metas, lançamentos e edições manuais não são alterados.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={() => { const p = confirmar; setConfirmar(null); if (p) executar(p); }}>Ler de novo</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
