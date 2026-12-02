import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chamarRelatorio, pick, txt } from "@/lib/vrReport";
import { produtoBloqueado, type RegraBloqueio } from "@/lib/encarteMontagem";
import { normalizarCodigos } from "./manualTypes";

interface Props {
  storeId: string;
  isAdmin: boolean;
}

interface Bloqueio extends RegraBloqueio {
  id: string;
  descricao: string | null;
}

/** Products that can never enter the leaflet: stored as "excluir" product rules of the store. */
const ProdutosBloqueados = ({ storeId, isAdmin }: Props) => {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [codigoLoja, setCodigoLoja] = useState<string | null>(null);
  const chave = ["encarte-bloqueados", storeId];

  useEffect(() => {
    if (!storeId) return;
    supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle()
      .then(({ data }) => setCodigoLoja(data?.codigo_loja ?? null));
  }, [storeId]);

  const lista = useQuery({
    queryKey: chave,
    enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("encarte_posicao_regra").select("id, codigo, ean, descricao")
        .eq("store_id", storeId).eq("tipo_alvo", "produto").eq("posicao", "excluir").eq("ativo", true)
        .order("descricao");
      if (error) throw error;
      return (data ?? []) as Bloqueio[];
    },
  });

  const bloquear = useMutation({
    mutationFn: async () => {
      const atuais = lista.data ?? [];
      const codigos = normalizarCodigos(texto)
        .filter((c) => !produtoBloqueado(atuais, { codigo: c, ean: c }));
      if (!codigos.length) throw new Error("Informe códigos que ainda não estão na lista.");
      const linhas: Record<string, unknown>[] = [];
      for (let i = 0; i < codigos.length; i += 100) {
        const lote = codigos.slice(i, i + 100);
        // the store system only supplies the description; the block is saved even without it
        const r = await chamarRelatorio(storeId, "encarte_manual", {
          loja: codigoLoja ?? "", codigos: lote.join(","), ref: new Date().toISOString().slice(0, 10),
        }).catch(() => null);
        const dados = ((r?.dados ?? []) as Record<string, unknown>[]);
        for (const cod of lote) {
          const linha = dados.find((d) =>
            [pick(d, "codigo_digitado"), pick(d, "codigo"), pick(d, "ean")]
              .some((v) => String(v ?? "").trim().replace(/^0+/, "") === cod.replace(/^0+/, "")));
          const codigo = txt(pick(linha ?? {}, "codigo")) || (cod.length < 8 ? cod : "");
          const ean = txt(pick(linha ?? {}, "ean")) || (cod.length >= 8 ? cod : "");
          if (produtoBloqueado(atuais, { codigo, ean })) continue;
          linhas.push({
            store_id: storeId, tipo_alvo: "produto", posicao: "excluir", fixo: false,
            codigo: codigo || null, ean: ean || null,
            descricao: txt(pick(linha ?? {}, "descricao")) || null,
          });
        }
      }
      if (!linhas.length) throw new Error("Esses produtos já estão na lista.");
      const { error } = await supabase.from("encarte_posicao_regra").insert(linhas as never);
      if (error) throw error;
      return linhas.length;
    },
    onSuccess: (n) => {
      setTexto("");
      toast.success(`${n} produto(s) bloqueado(s) para o encarte.`);
      qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const liberar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("encarte_posicao_regra").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chave }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Ban className="w-4 h-4" /> Produtos que não podem entrar no encarte
        </h3>
        <p className="text-xs text-muted-foreground">
          Ficam fora da sugestão, das alternativas e da inclusão manual na Montagem desta loja.
        </p>
      </div>

      {isAdmin && (
        <div className="space-y-2">
          <Label htmlFor="bloqueados-codigos">Códigos ou códigos de barras</Label>
          <Textarea
            id="bloqueados-codigos" rows={2} value={texto}
            placeholder="Um por linha ou separados por vírgula. Ex.: 14464, 7891234567890"
            onChange={(e) => setTexto(e.target.value)}
          />
          <Button size="sm" onClick={() => bloquear.mutate()} disabled={bloquear.isPending || !texto.trim()}>
            <Ban className="w-4 h-4 mr-2" /> {bloquear.isPending ? "Bloqueando…" : "Bloquear produtos"}
          </Button>
        </div>
      )}

      {lista.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {lista.isError && <p className="text-sm text-destructive">Não foi possível carregar a lista.</p>}
      {lista.isSuccess && lista.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Nenhum produto bloqueado nesta loja.</p>
      )}
      {!!lista.data?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2">Código</th>
                <th className="py-2 pr-2">Código de barras</th>
                <th className="py-2 pr-2">Produto</th>
                <th className="py-2 pr-2 text-right">{lista.data.length} bloqueado(s)</th>
              </tr>
            </thead>
            <tbody>
              {lista.data.map((b) => (
                <tr key={b.id} className="border-b border-border/50">
                  <td className="py-1.5 pr-2 font-mono text-xs">{b.codigo ?? "—"}</td>
                  <td className="py-1.5 pr-2 font-mono text-xs">{b.ean ?? "—"}</td>
                  <td className="py-1.5 pr-2">{b.descricao ?? "—"}</td>
                  <td className="py-1.5 pr-2 text-right">
                    {isAdmin && (
                      <Button
                        size="sm" variant="ghost" disabled={liberar.isPending}
                        aria-label={`Liberar ${b.descricao ?? b.codigo ?? b.ean ?? "produto"}`}
                        onClick={() => liberar.mutate(b.id)}
                      >
                        <Trash2 className="w-4 h-4 mr-1" /> Liberar
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};

export default ProdutosBloqueados;
