import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Loader2, RotateCcw, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { mesValido, ultimoMesFechado } from "@/lib/carteira";
import {
  INTERVALO_CARGA_MS, MES_INICIAL_PADRAO, chaveCarga, executarFila, mesesEntre, montarFila, progressoLoja,
  type ItemCarga, type LinhaCarga, type ResultadoCarga, type StatusCarga,
} from "@/lib/bookCarga";

interface Loja { id: string; nome: string }
const CHAVE = ["book-carga-historica"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesBr = (mes: string) => `${MESES[Number(mes.slice(5)) - 1]}/${mes.slice(0, 4)}`;

/** Lê todo o andamento salvo: a API devolve no máximo 1000 linhas por vez. */
async function lerAndamento(): Promise<LinhaCarga[]> {
  const out: LinhaCarga[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("book_carga_historica")
      .select("store_id, mes, status, mensagem").order("id").range(de, de + 999);
    if (error) throw error;
    out.push(...((data || []) as LinhaCarga[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Uma loja e um mês: a função grava o resultado; se ela não responder, o erro é gravado daqui. */
async function consultarMes(item: ItemCarga): Promise<ResultadoCarga> {
  try {
    const { data, error } = await supabase.functions.invoke("sync-book-metrics", {
      body: { store_id: item.store_id, mes: item.mes, carga_historica: true },
    });
    if (error) {
      const corpo = await (error as any).context?.json?.().catch(() => null);
      throw new Error(typeof corpo?.error === "string" ? corpo.error : error.message);
    }
    if (!data?.carga) throw new Error("A função não devolveu o resultado do mês");
    return data.carga as ResultadoCarga;
  } catch (e) {
    const mensagem = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await supabase.from("book_carga_historica").upsert(
      { ...item, status: "erro", mensagem, atualizado_em: new Date().toISOString() }, { onConflict: "store_id,mes" });
    return { status: "erro", mensagem, pular_loja: false };
  }
}

const CargaHistoricaBook = ({ lojas }: { lojas: Loja[] }) => {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [mesInicial, setMesInicial] = useState(MES_INICIAL_PADRAO);
  const [fora, setFora] = useState<Set<string>>(new Set()); // lojas desmarcadas; padrão: todas marcadas
  const [rodando, setRodando] = useState(false);
  const [atual, setAtual] = useState<ItemCarga | null>(null);
  const parar = useRef(false);
  useEffect(() => () => { parar.current = true; }, []);

  const mesFinal = ultimoMesFechado();
  const meses = useMemo(() => mesesEntre(mesInicial, mesFinal), [mesInicial, mesFinal]);
  const escolhidas = useMemo(() => lojas.filter((l) => !fora.has(l.id)), [lojas, fora]);
  const nomes = useMemo(() => Object.fromEntries(lojas.map((l) => [l.id, l.nome])), [lojas]);

  const { data: linhas, isLoading, error } = useQuery({ queryKey: CHAVE, queryFn: lerAndamento, enabled: aberto || rodando });
  const andamento = useMemo(() => {
    const m: Record<string, StatusCarga> = {};
    for (const l of linhas || []) m[chaveCarga(l)] = l.status;
    return m;
  }, [linhas]);

  const idsEscolhidos = useMemo(() => new Set(escolhidas.map((l) => l.id)), [escolhidas]);
  const erros = (linhas || [])
    .filter((l) => l.status === "erro" && idsEscolhidos.has(l.store_id) && l.mes >= mesInicial && l.mes <= mesFinal)
    .sort((a, b) => (nomes[a.store_id] || "").localeCompare(nomes[b.store_id] || "", "pt-BR") || a.mes.localeCompare(b.mes));
  const progresso = escolhidas.map((l) => ({ ...l, ...progressoLoja(l.id, meses, andamento) }));
  const totalMeses = escolhidas.length * meses.length;
  const totalOk = progresso.reduce((s, p) => s + p.ok, 0);
  const pendentes = totalMeses - totalOk - progresso.reduce((s, p) => s + p.erro, 0);

  const gravarLocal = (item: ItemCarga, r: ResultadoCarga) => {
    qc.setQueryData<LinhaCarga[]>(CHAVE, (antes = []) => [
      ...antes.filter((l) => chaveCarga(l) !== chaveCarga(item)),
      { ...item, status: r.status, mensagem: r.mensagem },
    ]);
  };

  const esperar = async (ms: number) => {
    for (let t = 0; t < ms && !parar.current; t += 250) await new Promise((ok) => setTimeout(ok, 250));
  };

  const rodar = async (fila: ItemCarga[]) => {
    parar.current = false;
    setRodando(true);
    try {
      await executarFila(fila, {
        chamar: (item) => { setAtual(item); return consultarMes(item); },
        esperar,
        aoConcluir: gravarLocal,
        parar: () => parar.current,
        intervaloMs: INTERVALO_CARGA_MS,
      });
      if (parar.current) toast.info("Carga interrompida", { description: "Clique em Continuar carga para seguir de onde parou." });
      else toast.success("Carga histórica finalizada", { description: "Veja abaixo os meses concluídos e os que ficaram com erro." });
    } catch {
      toast.error("A carga histórica parou por um erro inesperado");
    } finally {
      setRodando(false);
      setAtual(null);
      qc.invalidateQueries({ queryKey: CHAVE });
    }
  };

  const iniciar = async () => {
    if (!escolhidas.length || !meses.length) return;
    setRodando(true);
    try {
      // andamento atual, para continuar de onde parou
      const salvas = await qc.fetchQuery({ queryKey: CHAVE, queryFn: lerAndamento, staleTime: 0 });
      const mapa: Record<string, StatusCarga> = {};
      for (const l of salvas) mapa[chaveCarga(l)] = l.status;
      const ids = escolhidas.map((l) => l.id);
      const novas = ids.flatMap((store_id) => meses.filter((mes) => !mapa[chaveCarga({ store_id, mes })])
        .map((mes) => ({ store_id, mes, status: "pendente" })));
      for (let i = 0; i < novas.length; i += 500) {
        const { error: e } = await supabase.from("book_carga_historica")
          .upsert(novas.slice(i, i + 500), { onConflict: "store_id,mes", ignoreDuplicates: true });
        if (e) throw e;
      }
      await rodar(montarFila(ids, meses, mapa));
    } catch {
      setRodando(false);
      toast.error("Não foi possível iniciar a carga histórica");
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)} disabled={!lojas.length}>
        {rodando ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
        {rodando ? `Carga histórica: ${totalOk} de ${totalMeses}` : "Carga histórica do book"}
      </Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Carga histórica do book</DialogTitle>
            <DialogDescription>
              Consulta uma loja e um mês por vez, com 5 segundos entre as consultas, de {mesBr(mesInicial)} até {mesBr(mesFinal)}.
              Mantenha esta tela aberta; se a carga for interrompida, ela continua de onde parou e não refaz mês concluído.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Mês inicial</span>
              <Input type="month" className="w-44" value={mesInicial} max={mesFinal} disabled={rodando}
                onChange={(e) => mesValido(e.target.value) && e.target.value <= mesFinal && setMesInicial(e.target.value)} />
            </label>
            {rodando ? (
              <Button variant="destructive" onClick={() => { parar.current = true; }}>
                <Square className="h-4 w-4" /> Parar
              </Button>
            ) : (
              <Button onClick={iniciar} disabled={!escolhidas.length || isLoading || pendentes === 0}>
                <History className="h-4 w-4" />
                {totalOk > 0 || erros.length > 0 ? "Continuar carga" : "Iniciar carga"}
              </Button>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {rodando
                ? atual ? `Consultando ${nomes[atual.store_id] || "loja"} — ${mesBr(atual.mes)}` : "Preparando a fila..."
                : `${totalOk} de ${totalMeses} meses concluídos · ${pendentes} pendente(s) · ${erros.length} com erro`}
            </p>
          </div>

          <fieldset className="rounded-lg border p-3 space-y-2" disabled={rodando}>
            <legend className="px-1 text-sm font-medium">Lojas ({escolhidas.length} de {lojas.length})</legend>
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox checked={fora.size === 0} disabled={rodando}
                onCheckedChange={(v) => setFora(v ? new Set() : new Set(lojas.map((l) => l.id)))} />
              Todas as lojas
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1.5 max-h-40 overflow-y-auto">
              {lojas.map((l) => (
                <label key={l.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={!fora.has(l.id)} disabled={rodando}
                    onCheckedChange={(v) => setFora((s) => { const n = new Set(s); v ? n.delete(l.id) : n.add(l.id); return n; })} />
                  <span className="truncate">{l.nome}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {error ? (
            <p className="text-sm text-destructive">Não foi possível ler o andamento salvo. Feche e abra de novo.</p>
          ) : isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Lendo o andamento salvo...</p>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold">Meses com erro ({erros.length})</h3>
                  {erros.length > 1 && (
                    <Button size="sm" variant="outline" disabled={rodando} onClick={() => rodar(erros)}>
                      <RotateCcw className="h-4 w-4" /> Tentar todos de novo
                    </Button>
                  )}
                </div>
                {erros.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum mês com erro.</p>
                ) : (
                  <div className="rounded-lg border max-h-64 overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow><TableHead>Loja</TableHead><TableHead>Mês</TableHead><TableHead>Mensagem</TableHead><TableHead /></TableRow>
                      </TableHeader>
                      <TableBody>
                        {erros.map((e) => (
                          <TableRow key={chaveCarga(e)}>
                            <TableCell className="font-medium">{nomes[e.store_id]}</TableCell>
                            <TableCell className="whitespace-nowrap">{mesBr(e.mes)}</TableCell>
                            <TableCell className="text-sm text-destructive">{e.mensagem || "Erro sem mensagem"}</TableCell>
                            <TableCell className="text-right">
                              <Button size="sm" variant="outline" disabled={rodando}
                                aria-label={`Tentar de novo ${nomes[e.store_id]} ${mesBr(e.mes)}`}
                                onClick={() => rodar([{ store_id: e.store_id, mes: e.mes }])}>
                                <RotateCcw className="h-4 w-4" /> Tentar de novo
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Progresso por loja</h3>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Loja</TableHead><TableHead className="w-1/2">Meses concluídos</TableHead><TableHead className="text-right">Com erro</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {progresso.length === 0 && (
                        <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">Escolha ao menos uma loja.</TableCell></TableRow>
                      )}
                      {progresso.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{p.nome}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <Progress value={p.total ? (p.ok / p.total) * 100 : 0} className="h-2 flex-1" />
                              <span className="text-sm tabular-nums whitespace-nowrap">{p.ok} de {p.total}</span>
                            </div>
                          </TableCell>
                          <TableCell className={`text-right tabular-nums ${p.erro ? "text-destructive" : "text-muted-foreground"}`}>{p.erro}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CargaHistoricaBook;
