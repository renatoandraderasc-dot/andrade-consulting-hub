// Horário do dia de cada funcionário (entrada, saída para o intervalo, volta, saída)
// e as faixas em que um grupo fica sem ninguém. Não altera o motor fornecido:
// só lê as alocações já salvas.
import { hhmmParaMin } from './escala-motor';

export interface AlocacaoHorario {
  funcionario_id: string;
  data: string;
  status: string;
  turno_id?: string | null;
  inicio?: string | null;
  fim?: string | null;
  intervalo_min?: number | null;
  intervalo_inicio?: string | null;
}
export interface TurnoHorario { id: string; inicio: string; fim: string; intervalo_min: number }
export interface PessoaHorario { id: string; nome: string; departamento: string }

/** Minutos contados a partir de 00:00 do dia; passa de 1440 quando vira a noite. */
export interface HorarioDia {
  funcionario_id: string;
  departamento: string;
  entrada: number;
  saida: number;
  intervaloInicio: number | null;
  intervaloFim: number | null;
  /** true quando a hora do intervalo foi distribuída pela tela, não informada. */
  intervaloAutomatico: boolean;
  liquido: number;
}
export interface Faixa { inicio: number; fim: number }

/** Tempo mínimo de trabalho antes e depois do intervalo distribuído automaticamente. */
const MIN_ANTES_DEPOIS = 180;

export function minParaHora(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

/**
 * Horários de quem trabalha no dia. A hora do intervalo informada vale sempre;
 * sem ela, os intervalos do mesmo setor são revezados para não coincidirem.
 */
export function horariosDoDia(
  data: string,
  alocacoes: AlocacaoHorario[],
  turnos: TurnoHorario[],
  pessoas: PessoaHorario[],
): Map<string, HorarioDia> {
  const turnoMap = new Map(turnos.map((t) => [t.id, t]));
  const pessoaMap = new Map(pessoas.map((p) => [p.id, p]));
  const resultado = new Map<string, HorarioDia>();
  const pendentes = new Map<string, { h: HorarioDia; intervalo: number; nome: string }[]>();
  for (const a of alocacoes) {
    if (a.data !== data || a.status !== 'TRABALHO') continue;
    const p = pessoaMap.get(a.funcionario_id);
    if (!p) continue;
    const t = a.turno_id ? turnoMap.get(a.turno_id) : undefined;
    const ini = a.inicio ?? t?.inicio;
    const fim = a.fim ?? t?.fim;
    if (!ini || !fim) continue;
    const entrada = hhmmParaMin(ini.slice(0, 5));
    let saida = hhmmParaMin(fim.slice(0, 5));
    if (saida <= entrada) saida += 1440;
    const intervalo = Math.max(0, Math.min(a.intervalo_min ?? t?.intervalo_min ?? 0, saida - entrada));
    const h: HorarioDia = {
      funcionario_id: p.id, departamento: p.departamento, entrada, saida,
      intervaloInicio: null, intervaloFim: null, intervaloAutomatico: false, liquido: saida - entrada - intervalo,
    };
    resultado.set(p.id, h);
    if (!intervalo) continue;
    if (a.intervalo_inicio) {
      let inicio = hhmmParaMin(a.intervalo_inicio.slice(0, 5));
      if (inicio < entrada) inicio += 1440;
      if (inicio >= entrada && inicio + intervalo <= saida) {
        h.intervaloInicio = inicio; h.intervaloFim = inicio + intervalo;
        continue;
      }
    }
    const lista = pendentes.get(p.departamento) || [];
    lista.push({ h, intervalo, nome: p.nome });
    pendentes.set(p.departamento, lista);
  }
  for (const lista of pendentes.values()) {
    lista.sort((a, b) => a.h.entrada - b.h.entrada || a.nome.localeCompare(b.nome) || a.h.funcionario_id.localeCompare(b.h.funcionario_id));
    lista.forEach(({ h, intervalo }, i) => {
      const cedo = h.entrada + MIN_ANTES_DEPOIS;
      const tarde = h.saida - MIN_ANTES_DEPOIS - intervalo;
      let inicio: number;
      if (tarde < cedo) inicio = h.entrada + Math.floor((h.saida - h.entrada - intervalo) / 2);
      else {
        const vagas = Math.min(lista.length, Math.floor((tarde - cedo) / intervalo) + 1);
        const sobra = tarde - cedo - (vagas - 1) * intervalo;
        inicio = cedo + Math.floor(sobra / 2 / 30) * 30 + (i % vagas) * intervalo;
      }
      h.intervaloInicio = inicio; h.intervaloFim = inicio + intervalo; h.intervaloAutomatico = true;
    });
  }
  return resultado;
}

/** Faixas, entre a primeira entrada e a última saída do grupo, sem ninguém trabalhando. */
export function faixasDescobertas(horarios: HorarioDia[]): Faixa[] {
  const trechos: Faixa[] = [];
  for (const h of horarios) {
    if (h.intervaloInicio === null || h.intervaloFim === null) trechos.push({ inicio: h.entrada, fim: h.saida });
    else {
      if (h.intervaloInicio > h.entrada) trechos.push({ inicio: h.entrada, fim: h.intervaloInicio });
      if (h.saida > h.intervaloFim) trechos.push({ inicio: h.intervaloFim, fim: h.saida });
    }
  }
  trechos.sort((a, b) => a.inicio - b.inicio);
  const faltas: Faixa[] = [];
  let ate = trechos[0]?.fim ?? 0;
  for (const t of trechos.slice(1)) {
    if (t.inicio > ate) faltas.push({ inicio: ate, fim: t.inicio });
    ate = Math.max(ate, t.fim);
  }
  return faltas;
}
