import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pedidoExclusao, nomeRelatorio } from "@/lib/dadosCliente";
import { camposAjustaveis, nomeCampoAjuste, numeroAjuste, rotuloAjuste, valorAjuste, type TipoAjuste, type LinhaAjuste, type PaginaAjustes } from "@/lib/ajustesCliente";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";

interface Props { loja: { store_id: string; name: string }; de: string; ate: string; relatorios: string[]; bloqueado: boolean }
interface Consulta { p_tipo: TipoAjuste; p_inicio: string; p_fim: string; p_relatorio: string; p_offset: number; p_leitura?: number; p_busca: string }
interface Confirmacao { linha: LinhaAjuste; campo: string; valor: number; liberar: boolean; tipo: TipoAjuste }

export default function AjustarDados({ loja, de, ate, relatorios, bloqueado }: Props) {
  const [params, setParams] = useSearchParams();
  const tipo: TipoAjuste = params.get("ajuste") === "mensal" ? "mensal" : params.get("ajuste") === "relatorio" ? "relatorio" : "diario";
  const busca = params.get("buscaAjuste") ?? "";
  const [relatorio, setRelatorio] = useState("");
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [linha, setLinha] = useState<LinhaAjuste | null>(null);
  const [campo, setCampo] = useState("");
  const [valor, setValor] = useState("");
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const cliente = useQueryClient();
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["ajustes-cliente", loja.store_id, consulta], enabled: !!consulta,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_dados_edicao", { p_store: loja.store_id, ...consulta! });
      if (error) throw new Error(error.message);
      return data as unknown as PaginaAjustes;
    },
  });
  const limpar = () => { setLinha(null); setCampo(""); setValor(""); setErro(""); };
  const atualizarParam = (chave: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(chave, v); return n; }, { replace: true });
  const pedir = () => {
    try {
      const periodo = pedidoExclusao(de, ate, tipo === "relatorio" ? relatorio : "indicadores");
      limpar(); setConsulta({ p_tipo: tipo, p_inicio: periodo.p_inicio, p_fim: periodo.p_fim, p_relatorio: tipo === "relatorio" ? relatorio : "", p_offset: 0, p_busca: busca });
    } catch (e) { setErro((e as Error).message); }
  };
  const salvar = useMutation({
    mutationFn: async () => {
      if (!confirmar || nome !== loja.name || bloqueado) throw new Error("Confirme o cliente e aguarde a carga terminar.");
      const { error } = await supabase.rpc("admin_ajustar_dado_cliente", {
        p_store: loja.store_id, p_tipo: confirmar.tipo, p_id: String(confirmar.linha.id), p_indice: confirmar.linha.indice ?? 0,
        p_campo: confirmar.campo, p_valor: confirmar.valor, p_token: confirmar.linha.token,
        p_confirmacao: nome, p_liberar: confirmar.liberar,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      setAviso(confirmar?.liberar ? "Proteção liberada. O valor atual permanece até a próxima importação ou releitura." : "Correção salva e protegida no Hub. O sistema da loja não foi alterado.");
      setConfirmar(null); limpar(); await cliente.invalidateQueries(); await refetch();
    },
    onError: (e: Error) => setErro(e.message),
  });
  const preparar = (liberar: boolean) => {
    try {
      if (!linha || !consulta || (!campo && !liberar)) throw new Error("Escolha um item e um indicador.");
      const n = liberar ? 0 : numeroAjuste(valor);
      if (!liberar && campo === "clientes" && (n < 0 || !Number.isInteger(n) || n > 2147483647)) throw new Error("Clientes deve ser um inteiro não negativo.");
      setErro(""); setNome(""); setConfirmar({ linha, campo, valor: n, liberar, tipo: consulta.p_tipo });
    } catch (e) { setErro((e as Error).message); }
  };
  const campos = linha?.valores && consulta ? camposAjustaveis(consulta.p_tipo, linha.valores) : [];
  return <section aria-label="Ajustar dados" className="rounded-lg border border-border p-4 space-y-3">
    <h3 className="font-heading font-semibold flex items-center gap-2"><Pencil className="w-4 h-4" /> Ajustar dados salvos</h3>
    <p className="text-xs text-muted-foreground">Usa o período De/Até acima. Corrige somente registros existentes no Hub; não altera o sistema da loja nem recalcula automaticamente outros indicadores ou relatórios.</p>
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-60"><Label>Tipo de dado</Label><Select value={tipo} onValueChange={(v) => { atualizarParam("ajuste", v); setConsulta(null); limpar(); }} disabled={salvar.isPending}>
        <SelectTrigger aria-label="Tipo de dado para ajustar"><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="diario">Metas e realizado diários</SelectItem><SelectItem value="mensal">Indicadores mensais</SelectItem><SelectItem value="relatorio">Relatórios da loja</SelectItem>
        </SelectContent></Select></div>
      {tipo === "relatorio" && <div className="min-w-60 flex-1"><Label>Relatório</Label><Select value={relatorio} onValueChange={(v) => { setRelatorio(v); setConsulta(null); limpar(); }}>
        <SelectTrigger aria-label="Relatório para ajustar"><SelectValue placeholder="Escolha o relatório" /></SelectTrigger><SelectContent>{relatorios.map((r) => <SelectItem key={r} value={r}>{nomeRelatorio(r).nome}</SelectItem>)}</SelectContent>
      </Select></div>}
      <div><Label htmlFor="buscar-ajuste">Buscar departamento ou produto</Label><Input id="buscar-ajuste" value={busca} maxLength={100} onChange={(e) => atualizarParam("buscaAjuste", e.target.value)} /></div>
      <Button variant="outline" disabled={isFetching || salvar.isPending} onClick={pedir}>Consultar dados para ajustar</Button>
    </div>
    {isFetching && <p role="status">Consultando dados salvos…</p>}
    {(erro || error) && !confirmar && <p role="alert" className="text-sm text-destructive">{erro || (error as Error)?.message}</p>}
    {aviso && <p role="status" className="text-sm">{aviso}</p>}
    {consulta && data && !isFetching && <>
      <p className="text-xs text-muted-foreground">{data.total} registros encontrados. {consulta.p_tipo === "relatorio" && !consulta.p_leitura ? "Escolha uma leitura; versões com parâmetros diferentes são independentes." : "Escolha um registro para ver seus indicadores."}</p>
      <div className="grid gap-2 sm:grid-cols-2">{data.rows.map((r) => <Button key={`${r.id}-${r.indice ?? ""}`} variant="outline" className="h-auto text-left whitespace-normal justify-start p-3" onClick={() => {
        limpar(); if (r.params) setConsulta({ ...consulta, p_leitura: Number(r.id), p_offset: 0 }); else setLinha(r);
      }}>{rotuloAjuste(r)}{(r.protegido || r.ajuste_manual) && " · Ajuste protegido"}</Button>)}</div>
      <div className="flex gap-2 items-center"><Button variant="outline" size="sm" disabled={consulta.p_offset === 0} onClick={() => { limpar(); setConsulta({ ...consulta, p_offset: Math.max(0, consulta.p_offset - 20) }); }}>Página anterior</Button>
        <span className="text-xs">Página {consulta.p_offset / 20 + 1}</span>
        <Button variant="outline" size="sm" disabled={consulta.p_offset + data.rows.length >= data.total} onClick={() => { limpar(); setConsulta({ ...consulta, p_offset: consulta.p_offset + data.rows.length }); }}>Próxima página</Button>
        {consulta.p_leitura && <Button variant="ghost" size="sm" onClick={() => { limpar(); setConsulta({ ...consulta, p_leitura: undefined, p_offset: 0 }); }}>Voltar às leituras</Button>}
      </div>
    </>}
    {linha && <div className="rounded-lg bg-muted/30 p-3 space-y-3">
      <p className="font-medium text-sm">{rotuloAjuste(linha)}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-60"><Label>Indicador</Label><Select value={campo} onValueChange={(v) => { setCampo(v); setValor(""); }}>
          <SelectTrigger aria-label="Indicador para ajustar"><SelectValue placeholder="Escolha o indicador" /></SelectTrigger><SelectContent>{campos.map((c) => <SelectItem key={c} value={c}>{nomeCampoAjuste(c)} — {valorAjuste(c, linha.valores?.[c])}</SelectItem>)}</SelectContent>
        </Select></div>
        <div><Label htmlFor="novo-valor-ajuste">Novo valor</Label><Input id="novo-valor-ajuste" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
        <Button onClick={() => preparar(false)} disabled={!campo || !valor || bloqueado}>Conferir correção</Button>
        {linha.protegido && <Button variant="outline" onClick={() => preparar(true)} disabled={bloqueado || (consulta?.p_tipo !== "relatorio" && !campo)}>Liberar para novas importações</Button>}
      </div>
      {!campos.length && <p className="text-sm text-muted-foreground">Este registro não tem indicadores numéricos editáveis. Identidades e cadastro fiscal não podem ser alterados aqui.</p>}
      <p className="text-xs text-muted-foreground">A correção fica protegida contra importações. Em relatórios, toda esta leitura fica protegida; para substituí-la pela loja, libere a proteção primeiro. Em metas e realizado, a proteção é por indicador.</p>
    </div>}
    {bloqueado && <p className="text-xs text-warning">Aguarde a carga deste cliente terminar para salvar correções.</p>}
    <AlertDialog open={!!confirmar} onOpenChange={(v) => { if (!v && !salvar.isPending) setConfirmar(null); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmar?.liberar ? "Liberar proteção da correção?" : "Confirmar correção?"}</AlertDialogTitle>
        <AlertDialogDescription>{confirmar && `${loja.name} · ${rotuloAjuste(confirmar.linha)}. ${confirmar.liberar ? (confirmar.tipo === "relatorio" ? "Toda esta leitura poderá ser substituída pela próxima releitura da loja." : "O indicador escolhido poderá ser substituído pela próxima importação.") : `${nomeCampoAjuste(confirmar.campo)}: de ${valorAjuste(confirmar.campo, confirmar.linha.valores?.[confirmar.campo])} para ${valorAjuste(confirmar.campo, confirmar.valor)}. Apenas este indicador será corrigido no Hub.`}`}</AlertDialogDescription>
      </AlertDialogHeader><Label htmlFor="nome-cliente-ajuste">Digite o nome completo do cliente</Label><Input id="nome-cliente-ajuste" value={nome} onChange={(e) => setNome(e.target.value)} disabled={salvar.isPending} />
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={salvar.isPending}>Cancelar</AlertDialogCancel><Button disabled={nome !== loja.name || bloqueado || salvar.isPending} onClick={() => salvar.mutate()}>{salvar.isPending ? "Salvando…" : confirmar?.liberar ? "Liberar proteção" : "Salvar correção"}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}