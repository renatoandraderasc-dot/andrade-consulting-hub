import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { normalizarCodigo } from "@/lib/catalogoProdutos";

export type ForaMix = Tables<"produtos_fora_mix">;
export interface IndiceForaMix { chaves: Set<string>; codigos: Set<string>; eans: Set<string> }

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

// Reports name the same product by key, internal code or barcode, so the index keeps all three.
export function indiceForaMix(registros: Pick<ForaMix, "produto_chave" | "codigo" | "ean">[]): IndiceForaMix {
  const indice: IndiceForaMix = { chaves: new Set(), codigos: new Set(), eans: new Set() };
  for (const r of registros) {
    indice.chaves.add(r.produto_chave);
    const codigo = normalizarCodigo(r.codigo);
    if (codigo) indice.codigos.add(codigo);
    const ean = digitos(r.ean);
    if (ean) indice.eans.add(ean);
  }
  return indice;
}

export function estaForaMix(indice: IndiceForaMix | null | undefined, p: { chave?: string | null; codigo?: string | null; ean?: string | null }) {
  if (!indice || !indice.chaves.size) return false;
  if (p.chave && indice.chaves.has(p.chave)) return true;
  const codigo = normalizarCodigo(p.codigo);
  // A product with its own code is matched by code only: two codes can share one barcode.
  if (codigo) return indice.codigos.has(codigo);
  const ean = digitos(p.ean);
  return !!ean && indice.eans.has(ean);
}

export const chaveForaMix = (storeId: string) => ["produtos-fora-mix", storeId];

export async function carregarForaMix(storeId: string): Promise<ForaMix[]> {
  const lista: ForaMix[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await supabase.from("produtos_fora_mix").select("*").eq("store_id", storeId).order("id").range(inicio, inicio + 999);
    if (error) throw error;
    lista.push(...data);
    if (data.length < 1000) return lista;
  }
}

export function useForaMix(storeId: string) {
  const consulta = useQuery({ queryKey: chaveForaMix(storeId), enabled: !!storeId, queryFn: () => carregarForaMix(storeId) });
  return { consulta, registros: consulta.data ?? [], indice: consulta.data ? indiceForaMix(consulta.data) : null };
}
