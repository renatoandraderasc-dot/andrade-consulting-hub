import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { PARAMETROS_PADRAO, normalizarParametros, type ParametrosLoja } from "@/lib/cotacao/compraLoja";

export const chaveParametrosCompra = (storeId: string) => ["cotacao-loja-parametros", storeId];

/** Parâmetros de compra salvos da loja; os padrões valem enquanto nada foi salvo. */
export function useParametrosCompra(storeId: string) {
  const consulta = useQuery({
    queryKey: chaveParametrosCompra(storeId), enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase.from("cotacao_loja_parametros").select("cobertura_dias, lead_time_dias, seguranca_dias").eq("store_id", storeId).maybeSingle();
      if (error) throw error;
      return data ? { coberturaDias: data.cobertura_dias, leadTimeDias: data.lead_time_dias, segurancaDias: data.seguranca_dias } as ParametrosLoja : null;
    },
  });
  return { consulta, parametros: consulta.data ?? PARAMETROS_PADRAO };
}

const CAMPOS: { chave: keyof ParametrosLoja; rotulo: string; ajuda: string }[] = [
  { chave: "coberturaDias", rotulo: "Cobertura de estoque (dias)", ajuda: "Dias de venda que a compra deve cobrir." },
  { chave: "leadTimeDias", rotulo: "Lead time (dias)", ajuda: "Dias entre o pedido e a entrega." },
  { chave: "segurancaDias", rotulo: "Estoque de segurança (dias)", ajuda: "Folga para atraso ou venda acima da média." },
];

export default function ParametrosCompraForm({ storeId, userId, prefixo }: { storeId: string; userId: string | undefined; prefixo: string }) {
  const qc = useQueryClient();
  const { consulta, parametros } = useParametrosCompra(storeId);
  const [p, setP] = useState<ParametrosLoja>(parametros);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setP(parametros); }, [parametros.coberturaDias, parametros.leadTimeDias, parametros.segurancaDias, storeId]);

  async function salvar() {
    const n = normalizarParametros(p);
    setP(n); setSalvando(true);
    const { error } = await supabase.from("cotacao_loja_parametros").upsert({ store_id: storeId, cobertura_dias: n.coberturaDias, lead_time_dias: n.leadTimeDias, seguranca_dias: n.segurancaDias, updated_at: new Date().toISOString(), updated_by: userId ?? null });
    setSalvando(false);
    if (error) { toast.error("Não foi possível salvar os parâmetros."); return; }
    toast.success("Parâmetros salvos para esta loja.");
    await qc.invalidateQueries({ queryKey: chaveParametrosCompra(storeId) });
  }

  if (!storeId) return <p className="text-sm text-muted-foreground">Escolha uma loja para ver os parâmetros.</p>;
  if (consulta.isError) return <p className="text-sm text-muted-foreground" role="alert">Não foi possível carregar os parâmetros desta loja.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-4">
        {CAMPOS.map((c) => (
          <div key={c.chave} className="space-y-1">
            <Label htmlFor={`${prefixo}-${c.chave}`}>{c.rotulo}</Label>
            <Input id={`${prefixo}-${c.chave}`} type="number" min={0} className="w-32" disabled={consulta.isPending} value={p[c.chave]} onChange={(e) => setP({ ...p, [c.chave]: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
            <p className="max-w-[11rem] text-[11px] text-muted-foreground">{c.ajuda}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Sugestão = venda por dia × (lead time + cobertura + segurança) − estoque, arredondada para caixa fechada quando a loja informa a embalagem.</p>
      <Button disabled={salvando || consulta.isPending} onClick={() => void salvar()}><Save className="mr-2 h-4 w-4" />Salvar parâmetros</Button>
    </div>
  );
}
