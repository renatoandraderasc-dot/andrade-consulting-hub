// Carga histórica do Book: fila de uma loja e um mês por vez, com intervalo entre chamadas
// para não sobrecarregar a ponte do cliente. Sem acesso a rede ou banco, para poder ser testada.
import { somarMeses } from "./carteira";

export type StatusCarga = "pendente" | "ok" | "erro";
export interface ItemCarga { store_id: string; mes: string }
export interface LinhaCarga extends ItemCarga { status: StatusCarga; mensagem: string | null }
export interface ResultadoCarga { status: "ok" | "erro"; mensagem: string | null; pular_loja: boolean }

export const MES_INICIAL_PADRAO = "2022-01";
export const INTERVALO_CARGA_MS = 5000;
export const chaveCarga = (i: ItemCarga) => `${i.store_id}|${i.mes}`;

/** Meses de inicio a fim, inclusive, em ordem. Vazio quando o início é depois do fim. */
export function mesesEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  for (let m = inicio; m <= fim; m = somarMeses(m, 1)) out.push(m);
  return out;
}

/** Fila na ordem das lojas, mês a mês. Mês concluído nunca volta; mês com erro só volta por "Tentar de novo". */
export function montarFila(lojas: string[], meses: string[], andamento: Record<string, StatusCarga | undefined>): ItemCarga[] {
  const fila: ItemCarga[] = [];
  for (const store_id of lojas) {
    for (const mes of meses) {
      const s = andamento[chaveCarga({ store_id, mes })];
      if (s !== "ok" && s !== "erro") fila.push({ store_id, mes });
    }
  }
  return fila;
}

export interface OpcoesFila {
  chamar: (item: ItemCarga) => Promise<ResultadoCarga>;
  esperar: (ms: number) => Promise<void>;
  aoConcluir: (item: ItemCarga, r: ResultadoCarga) => void | Promise<void>;
  parar?: () => boolean;
  intervaloMs?: number;
}

/**
 * Roda a fila em sequência, com intervalo entre uma chamada e a próxima.
 * Quando a loja não tem como responder (pular_loja), os meses restantes dela ficam pendentes e a fila segue.
 */
export async function executarFila(fila: ItemCarga[], o: OpcoesFila): Promise<void> {
  const intervalo = o.intervaloMs ?? INTERVALO_CARGA_MS;
  const puladas = new Set<string>();
  let chamou = false;
  for (const item of fila) {
    if (o.parar?.()) return;
    if (puladas.has(item.store_id)) continue;
    if (chamou) {
      await o.esperar(intervalo);
      if (o.parar?.()) return;
    }
    chamou = true;
    let r: ResultadoCarga;
    try {
      r = await o.chamar(item);
    } catch (e) {
      r = { status: "erro", mensagem: e instanceof Error ? e.message : String(e), pular_loja: false };
    }
    if (r.pular_loja) puladas.add(item.store_id);
    await o.aoConcluir(item, r);
  }
}

export interface ProgressoLoja { total: number; ok: number; erro: number }

/** Meses concluídos e com erro de uma loja, dentro dos meses escolhidos. */
export function progressoLoja(storeId: string, meses: string[], andamento: Record<string, StatusCarga | undefined>): ProgressoLoja {
  const p: ProgressoLoja = { total: meses.length, ok: 0, erro: 0 };
  for (const mes of meses) {
    const s = andamento[chaveCarga({ store_id: storeId, mes })];
    if (s === "ok") p.ok++;
    else if (s === "erro") p.erro++;
  }
  return p;
}
