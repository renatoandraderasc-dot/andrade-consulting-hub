import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { chamarRelatorio } from "@/lib/vrReport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatBRL, formatBRDate } from "@/lib/formatters";
import { hojeLocal } from "@/lib/repricingPrecos";
import { itensParaPromocao, validarVigencia } from "@/lib/encartePromocao";
import { ItemEncarte } from "./types";

/** Consulta que a ponte da loja VR precisa ter para gravar a promoção. */
export const RELATORIO_PROMOCAO = "programar_promocao";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  storeId: string;
  codigoLoja: string | null;
  encarteId: string | null;
  nomeEncarte: string;
  dataInicio: string;
  dataFim: string;
  itens: ItemEncarte[];
  programadaEm: string | null;
  onProgramada: (quando: string) => void;
}

const ProgramarPromocaoDialog = (p: Props) => {
  const [inicio, setInicio] = useState(p.dataInicio);
  const [fim, setFim] = useState(p.dataFim);
  const [idUsuario, setIdUsuario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!p.open) return;
    setInicio(p.dataInicio); setFim(p.dataFim); setErro(null);
    if (!p.storeId) return;
    supabase.from("store_vr_config").select("id_usuario_vr").eq("store_id", p.storeId).maybeSingle()
      .then(({ data }) => {
        const v = (data as { id_usuario_vr: number | null } | null)?.id_usuario_vr;
        if (v != null) setIdUsuario(String(v));
      });
  }, [p.open, p.storeId, p.dataInicio, p.dataFim]);

  const { validos, ignorados } = useMemo(() => itensParaPromocao(p.itens), [p.itens]);
  const abaixoDoCusto = validos.filter((i) => (i.pmz ?? 0) > 0 && (i.preco_oferta ?? 0) < (i.pmz ?? 0)).length;
  const problemaDatas = validarVigencia(inicio, fim, hojeLocal());

  const confirmar = async () => {
    if (!validos.length || problemaDatas || !idUsuario.trim()) return;
    setEnviando(true); setErro(null);
    try {
      const payload = validos.map((i) => ({ id_produto: String(i.codigo), preco_oferta: Number(i.preco_oferta) }));
      // "envio" identifica esta tentativa: sem ele, um reenvio igual poderia ser
      // respondido por uma leitura guardada sem chegar ao sistema da loja.
      const envio = `${Date.now()}`;
      let enviados = 0;
      let falha: string | null = null;
      for (let i = 0; i < payload.length; i += 25) {
        const lote = payload.slice(i, i + 25);
        const r = await chamarRelatorio(p.storeId, RELATORIO_PROMOCAO, {
          itens: JSON.stringify(lote),
          loja: p.codigoLoja ?? "",
          id_usuario: idUsuario.trim(),
          data_inicio: inicio,
          data_fim: fim,
          descricao: p.nomeEncarte || "Encarte",
          envio: `${envio}-${i}`,
        }, { forcar: true });
        if (r.indisponivel) {
          falha = `A ponte desta loja ainda não tem a consulta "${RELATORIO_PROMOCAO}", que grava a promoção no VR.`;
          break;
        }
        if (r.offline) { falha = "Sem conexão com o sistema da loja."; break; }
        if (r.erro) { falha = r.erro; break; }
        if (r.doCache) { falha = "O sistema da loja não confirmou o recebimento."; break; }
        enviados += lote.length;
      }

      if (enviados > 0 && p.encarteId) {
        const quando = new Date().toISOString();
        const { data: auth } = await supabase.auth.getUser();
        const { error } = await supabase.from("encarte_gerado").update({
          promocao_programada_em: quando,
          promocao_programada_por: auth.user?.id ?? null,
          promocao_itens: enviados,
        }).eq("id", p.encarteId);
        if (!error) p.onProgramada(quando);
      }

      if (falha) {
        setErro(enviados
          ? `${enviados} de ${validos.length} produto(s) foram enviados antes da falha; os demais não. Erro: ${falha}`
          : falha);
        return;
      }
      toast.success(`Promoção de ${enviados} produto(s) enviada ao VR, de ${formatBRDate(inicio)} a ${formatBRDate(fim)}`);
      p.onOpenChange(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao enviar a promoção.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={p.open} onOpenChange={(o) => !enviando && p.onOpenChange(o)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Programar promoção no VR — {validos.length} produto(s)</DialogTitle>
          <DialogDescription>
            Os preços de oferta abaixo serão gravados no sistema da loja para o período informado. Confira antes de enviar.
          </DialogDescription>
        </DialogHeader>

        {p.programadaEm && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-600 shrink-0" />
            <span>
              Este encarte já foi enviado ao VR em {new Date(p.programadaEm).toLocaleString("pt-BR")}. Enviar de novo
              pode duplicar a promoção.
            </span>
          </div>
        )}
        {abaixoDoCusto > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-600 shrink-0" />
            <span>{abaixoDoCusto} produto(s) com oferta abaixo do PMZ.</span>
          </div>
        )}
        {ignorados.length > 0 && (
          <div className="rounded-lg border border-border bg-muted/40 p-2 text-sm">
            {ignorados.length} produto(s) não serão enviados:
            <ul className="mt-1 text-xs text-muted-foreground list-disc pl-5">
              {ignorados.slice(0, 6).map(({ item, motivo }, idx) => (
                <li key={`${item.codigo}-${idx}`}>{item.codigo} · {item.descricao} — {motivo}</li>
              ))}
              {ignorados.length > 6 && <li>e mais {ignorados.length - 6}</li>}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="promo-inicio">Início da promoção</Label>
            <Input id="promo-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="promo-fim">Fim da promoção</Label>
            <Input id="promo-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="promo-usuario">ID do usuário no VR</Label>
            <Input
              id="promo-usuario" placeholder="obrigatório" value={idUsuario}
              onChange={(e) => setIdUsuario(e.target.value.replace(/\D/g, ""))}
            />
          </div>
        </div>
        {problemaDatas && <p className="text-xs text-destructive">{problemaDatas}</p>}

        <div className="max-h-[280px] overflow-auto border border-border rounded-lg">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 px-2">Cód</th>
                <th className="py-2 px-2">Produto</th>
                <th className="py-2 px-2 text-right">Preço base</th>
                <th className="py-2 px-2 text-right">Oferta</th>
                <th className="py-2 px-2 text-right">Desconto</th>
              </tr>
            </thead>
            <tbody>
              {validos.map((i) => {
                const d = i.venda_atual ? ((i.venda_atual - (i.preco_oferta ?? 0)) / i.venda_atual) * 100 : null;
                return (
                  <tr key={`${i.face}-${i.posicao}`} className="border-b border-border/50">
                    <td className="py-1.5 px-2 font-mono text-xs">{i.codigo}</td>
                    <td className="py-1.5 px-2">{i.descricao}</td>
                    <td className="py-1.5 px-2 text-right">{formatBRL(i.venda_atual)}</td>
                    <td className="py-1.5 px-2 text-right font-semibold">{formatBRL(i.preco_oferta)}</td>
                    <td className="py-1.5 px-2 text-right text-xs">
                      {d == null ? "—" : `${d.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
                    </td>
                  </tr>
                );
              })}
              {validos.length === 0 && (
                <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">Nenhum produto para enviar.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => p.onOpenChange(false)} disabled={enviando}>Cancelar</Button>
          <Button onClick={confirmar} disabled={enviando || !validos.length || !!problemaDatas || !idUsuario.trim()}>
            {enviando && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
            Confirmar e programar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProgramarPromocaoDialog;
