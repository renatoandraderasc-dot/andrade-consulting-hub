import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { RefreshCw, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LojaSimples } from "@/lib/lojasPermitidas";
import { ITENS_STATUS } from "@/components/whatsapp/StatusDiarioTab";
import { SITUACOES, diaDoResumo, montarPainel, podeEnviar, resumoPainel, type ContatoPainel, type EnvioPainel, type LinhaPainel, type Situacao } from "@/lib/whatsappStatusPainel";

const dataBR = (s: string) => s.split("-").reverse().join("/");
const hora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const COR: Record<Situacao, "default" | "destructive" | "secondary" | "outline"> = { enviado: "default", nao_enviado: "destructive", erro: "destructive", interrompido: "destructive", andamento: "secondary", pendente: "outline" };
const erroFn = async (error: unknown) => (error instanceof FunctionsHttpError ? await error.context.text() : String((error as Error)?.message || error));

export default function AcompanhamentoStatusTab({ lojas }: { lojas: LojaSimples[] }) {
  const [params, setParams] = useSearchParams();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(params.get("dia") || "") ? params.get("dia")! : diaDoResumo();
  const situacao = params.get("situacao") || "todas";
  const loja = params.get("loja") || "todas";
  const definir = (k: string, v: string, padrao: string) => setParams((p) => { const n = new URLSearchParams(p); if (v === padrao) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const [ocupado, setOcupado] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);

  const contatos = useQuery({
    queryKey: ["whatsapp-acompanhamento-contatos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("whatsapp_contatos").select("id,nome,telefone,store_id,ativo,status_itens").order("nome");
      if (error) throw error;
      return (data || []) as ContatoPainel[];
    },
  });
  const envios = useQuery({
    queryKey: ["whatsapp-acompanhamento-envios", dia],
    queryFn: async () => {
      const { data, error } = await supabase.from("whatsapp_status_envios").select("id,contato_id,store_id,status,erro,mensagem,tentativas,created_at,atualizado_em").eq("tipo", "diario").eq("dia", dia).order("id");
      if (error) throw error;
      return (data || []) as EnvioPainel[];
    },
  });

  const linhas = useMemo(
    () => montarPainel({ contatos: contatos.data || [], lojas, envios: envios.data || [], agoraMs: Date.now() }),
    [contatos.data, envios.data, lojas],
  );
  const resumo = resumoPainel(linhas);
  const visiveis = linhas.filter((l) => (loja === "todas" || l.lojaId === loja) && (
    situacao === "todas" || (situacao === "nao" ? ["nao_enviado", "erro", "interrompido"].includes(l.situacao) : situacao === "aguardando" ? ["pendente", "andamento"].includes(l.situacao) : l.situacao === situacao)
  ));
  const pendentes = visiveis.filter(podeEnviar);
  const lojasDaLista = Array.from(new Map(linhas.filter((l) => l.lojaId).map((l) => [l.lojaId!, l.loja])).entries());
  const detalhe = linhas.find((l) => l.chave === aberta) || null;

  const chamar = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("whatsapp-status", { body: { modo: "diario", data: dia, ...body } });
    if (error) throw new Error(await erroFn(error));
    if (data?.error) throw new Error(String(data.error));
    return data as { enviados: number; motivo: string };
  };

  const enviarPendentes = async () => {
    const porLoja = Array.from(new Map(pendentes.map((l) => [l.lojaId!, l.loja])).entries());
    if (!porLoja.length) return;
    if (!confirm(`Enviar agora o resumo de ${dataBR(dia)} para ${pendentes.length} contato(s) de ${porLoja.length} loja(s)? A consulta é feita na loja na hora, uma loja por vez.`)) return;
    let enviados = 0; const falhas: string[] = [];
    for (let i = 0; i < porLoja.length; i++) {
      const [id, nome] = porLoja[i];
      setOcupado(`Enviando ${i + 1} de ${porLoja.length}: ${nome}`);
      try { enviados += (await chamar({ store_id: id, reenviar: "pendentes" })).enviados || 0; } catch (e) { falhas.push(`${nome}: ${(e as Error).message}`); }
      await envios.refetch();
    }
    setOcupado("");
    if (falhas.length) toast.error(`Não foi possível chamar o envio de ${falhas.length} loja(s). ${falhas[0]}`);
    else if (enviados) toast.success(`${enviados} resumo(s) enviado(s). O que não saiu ficou com o motivo na lista.`);
    else toast.error("Nenhum resumo enviado. Veja o motivo de cada um na lista.");
  };

  const enviarUm = async (l: LinhaPainel) => {
    if (!l.contatoId) return;
    const jaFoi = l.situacao === "enviado";
    if (!confirm(jaFoi ? `${l.contato} já recebeu o resumo de ${dataBR(dia)}. Enviar de novo?` : `Enviar agora o resumo de ${dataBR(dia)} para ${l.contato}?`)) return;
    setOcupado(`Enviando para ${l.contato} (${l.loja})`);
    try {
      const r = await chamar({ contato_id: l.contatoId, reenviar: jaFoi ? "todos" : "pendentes" });
      r.enviados ? toast.success(`Resumo enviado para ${l.contato}`) : toast.error(`Não enviado: ${r.motivo || "veja o motivo na lista"}`);
    } catch (e) { toast.error((e as Error).message); }
    setOcupado("");
    envios.refetch();
  };

  const cartoes = [
    { rotulo: "Deveriam receber", valor: resumo.total, filtro: "todas" },
    { rotulo: "Enviados", valor: resumo.enviados, filtro: "enviado" },
    { rotulo: "Não enviados", valor: resumo.naoEnviados, filtro: "nao" },
    { rotulo: "Aguardando", valor: resumo.aguardando, filtro: "aguardando" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Resumo do dia</span>
          <Input type="date" className="w-44" value={dia} max={diaDoResumo()} onChange={(e) => definir("dia", e.target.value, diaDoResumo())} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Loja</span>
          <Select value={loja} onValueChange={(v) => definir("loja", v, "todas")}>
            <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as lojas</SelectItem>
              {lojasDaLista.map(([id, nome]) => <SelectItem key={id} value={id}>{nome}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Situação</span>
          <Select value={situacao} onValueChange={(v) => definir("situacao", v, "todas")}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas</SelectItem>
              <SelectItem value="enviado">Enviados</SelectItem>
              <SelectItem value="nao">Não enviados</SelectItem>
              <SelectItem value="aguardando">Aguardando</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={envios.isFetching} onClick={() => { contatos.refetch(); envios.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Atualizar</Button>
          <Button disabled={!!ocupado || !pendentes.length} onClick={enviarPendentes}><Send className="mr-2 h-4 w-4" />Enviar pendentes ({pendentes.length})</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        O resumo de {dataBR(dia)} é enviado na manhã seguinte, a partir das 09:00, uma loja por vez. Quem não recebe é tentado de novo sozinho mais duas vezes até as 11:00; depois disso, só por aqui.
      </p>
      {ocupado && <p className="text-sm font-medium" role="status">{ocupado}…</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cartoes.map((c) => (
          <button key={c.rotulo} type="button" aria-pressed={situacao === c.filtro} onClick={() => definir("situacao", c.filtro, "todas")}
            className={`rounded-lg border bg-card p-3 text-left transition-colors hover:bg-muted ${situacao === c.filtro ? "border-primary" : ""}`}>
            <p className="text-xs text-muted-foreground">{c.rotulo}</p>
            <p className="text-2xl font-semibold tabular-nums">{c.valor}</p>
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          {contatos.isLoading || envios.isLoading ? <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
            : contatos.error || envios.error ? <p className="p-4 text-sm text-destructive">Não foi possível carregar: {String(((contatos.error || envios.error) as Error).message)}</p>
            : !visiveis.length ? <p className="p-4 text-sm text-muted-foreground">{linhas.length ? "Nenhum contato com esse filtro." : "Nenhum contato recebe o resumo diário. Marque os itens na aba Status diário."}</p>
            : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Loja</TableHead><TableHead>Contato</TableHead><TableHead>Situação</TableHead>
                    <TableHead>Última tentativa</TableHead><TableHead className="text-right">Tentativas</TableHead><TableHead>Motivo</TableHead><TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiveis.map((l) => (
                    <TableRow key={l.chave}>
                      <TableCell className="font-medium">{l.loja}</TableCell>
                      <TableCell>
                        {l.contato}
                        <span className="block text-xs text-muted-foreground">{l.destino}{l.foraDaLista ? " · não recebe mais" : ""}</span>
                      </TableCell>
                      <TableCell><Badge variant={COR[l.situacao]}>{SITUACOES[l.situacao]}</Badge></TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">{hora(l.atualizadoEm)}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.tentativas}</TableCell>
                      <TableCell className="max-w-md text-sm text-muted-foreground">{l.motivo}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button size="sm" variant="ghost" onClick={() => setAberta(l.chave)}>Ver</Button>
                        {l.contatoId && !l.foraDaLista && l.situacao !== "andamento" && (
                          <Button size="sm" variant="outline" disabled={!!ocupado} onClick={() => enviarUm(l)}>{l.situacao === "enviado" ? "Reenviar" : "Enviar"}</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent>
      </Card>

      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setAberta(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          {detalhe && (
            <>
              <DialogHeader>
                <DialogTitle>{detalhe.loja} · {detalhe.contato}</DialogTitle>
                <DialogDescription>Resumo de {dataBR(dia)}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Situação</dt><dd><Badge variant={COR[detalhe.situacao]}>{SITUACOES[detalhe.situacao]}</Badge></dd>
                <dt className="text-muted-foreground">Enviado para</dt><dd className="break-all">{detalhe.destino || "Contato excluído"}</dd>
                <dt className="text-muted-foreground">Primeira tentativa</dt><dd>{hora(detalhe.primeiraTentativa)}</dd>
                <dt className="text-muted-foreground">Última tentativa</dt><dd>{hora(detalhe.atualizadoEm)}</dd>
                <dt className="text-muted-foreground">Tentativas</dt><dd>{detalhe.tentativas}</dd>
                <dt className="text-muted-foreground">Itens do resumo</dt><dd>{detalhe.itens.map((i) => ITENS_STATUS.find((x) => x.id === i)?.nome || i).join(", ") || "Nenhum"}</dd>
                {detalhe.motivo && <><dt className="text-muted-foreground">Motivo</dt><dd className={detalhe.situacao === "pendente" ? "" : "text-destructive"}>{detalhe.motivo}</dd></>}
              </dl>
              <div className="text-sm">
                <p className="mb-1 text-muted-foreground">Mensagem</p>
                <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3">{detalhe.mensagem || "Nenhuma mensagem foi montada para este contato neste dia."}</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
