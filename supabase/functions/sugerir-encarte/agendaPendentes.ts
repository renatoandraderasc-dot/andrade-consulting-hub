// Pure part of the leaflet schedule (testable without the backend).
import { diaDeGerar, proximoPeriodo } from "./regrasEncarte.ts";

type Row = Record<string, unknown>;
export interface Pendente { agenda: Row; inicio: string; fim: string }

/** Lines due today, earliest leaflet first so the next one already sees it in "nao repetir". */
export function pendentesDaAgenda(linhas: Row[], diasAntesPorLoja: ReadonlyMap<string, number>, hoje: string): Pendente[] {
  const out: Pendente[] = [];
  for (const a of linhas) {
    const p = proximoPeriodo(hoje, Number(a.dia_semana_inicio), Number(a.dia_semana_fim));
    if (!p || !diaDeGerar(hoje, p.inicio, diasAntesPorLoja.get(String(a.store_id)) ?? 2)) continue;
    out.push({ agenda: a, inicio: p.inicio, fim: p.fim });
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
}
