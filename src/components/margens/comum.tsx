import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const brl = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
export const inteiro = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));
export const dataBr = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : v || "—");
export const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
export const POR_PAGINA = 100;

/**
 * Lê um relatório da loja uma única vez (a leitura salva no Hub, ou a loja
 * quando ainda não há nada salvo) e só consulta a loja de novo em `atualizar`.
 */
export function useRelatorioMargem(storeId: string, relatorio: string, extras: Record<string, unknown>, ativo: boolean) {
  const forcar = useRef(false);
  const q = useQuery({
    queryKey: ["margens", relatorio, storeId, extras],
    enabled: ativo && !!storeId,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const naLoja = forcar.current;
      forcar.current = false;
      const { data: cfg } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle();
      const loja = (cfg as { codigo_loja?: string | null } | null)?.codigo_loja || 0;
      const r = await chamarRelatorio(storeId, relatorio, { loja, ...extras }, naLoja ? { forcar: true } : {});
      return { dados: r.dados, aviso: avisoRelatorio(r), em: r.atualizadoEm ?? null, salvo: !!r.doCache };
    },
  });
  return {
    dados: q.data && !q.data.aviso ? q.data.dados : null,
    aviso: q.data?.aviso ?? (q.error ? "Não foi possível consultar o sistema da loja." : null),
    em: q.data?.em ?? null,
    salvo: !!q.data?.salvo,
    carregando: q.isFetching,
    atualizar: () => { forcar.current = true; return q.refetch(); },
  };
}

export function AvisoRelatorio({ texto }: { texto: string }) {
  return (
    <Card className="flex items-start gap-2 border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <span>{texto}</span>
    </Card>
  );
}

export function Cartoes({ itens }: { itens: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {itens.map(([rotulo, valor]) => (
        <Card key={rotulo} className="p-4">
          <p className="text-xs text-muted-foreground">{rotulo}</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{valor}</p>
        </Card>
      ))}
    </div>
  );
}

export function FiltroMulti({ rotulo, opcoes, valor, aoMudar, largura = "w-[190px]" }: {
  rotulo: string; opcoes: string[]; valor: string[]; aoMudar: (v: string[]) => void; largura?: string;
}) {
  const resumo = valor.length === 0 ? "Todos" : valor.length === 1 ? valor[0] : `${valor.length} selecionados`;
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">{rotulo}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" className={`h-9 justify-between font-normal ${largura}`} aria-label={rotulo}>
            <span className="truncate">{resumo}</span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-72 w-64 overflow-y-auto p-2">
          {opcoes.length === 0 && <p className="p-2 text-sm text-muted-foreground">Sem opções.</p>}
          {opcoes.map((o) => (
            <label key={o} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <Checkbox checked={valor.includes(o)} onCheckedChange={(v) => aoMudar(v === true ? [...valor, o] : valor.filter((x) => x !== o))} />
              <span>{o}</span>
            </label>
          ))}
          {valor.length > 0 && (
            <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => aoMudar([])}>Limpar</Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function Paginacao({ pagina, total, aoMudar }: { pagina: number; total: number; aoMudar: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-sm">
      <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => aoMudar(pagina - 1)}>Anterior</Button>
      <span className="text-muted-foreground">Página {pagina} de {total}</span>
      <Button variant="outline" size="sm" disabled={pagina >= total} onClick={() => aoMudar(pagina + 1)}>Próxima</Button>
    </div>
  );
}
