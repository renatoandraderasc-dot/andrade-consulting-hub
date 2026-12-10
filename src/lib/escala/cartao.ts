// Leituras da escala salva para impressão, cartão por funcionário, envio e TV.
// Não gera nem altera escala: só organiza as alocações já salvas, usando os
// mesmos horários do dia (horarioDia.ts) que a tela mostra.
import { dataParaNum, diaSemana, minParaHhmm, NOMES_DIA, numParaData } from './escala-motor';
import { horariosDoDia, minParaHora, type AlocacaoHorario, type HorarioDia, type PessoaHorario, type TurnoHorario } from './horarioDia';
import { semanasDoMes, type SemanaInfo } from './horasSemanais';

export const ROTULO_STATUS: Record<string, string> = {
  FOLGA: 'Folga', FOLGA_COMP: 'Folga compensatória', FERIAS: 'Férias', ATESTADO: 'Atestado',
  AFASTADO: 'Afastado', FERIADO: 'Feriado', LOJA_FECHADA: 'Loja fechada', TRABALHO: 'Sem horário definido',
};
/** Status que contam como folga nos avisos da TV (ausências médicas nunca aparecem). */
const FOLGAS = new Set(['FOLGA', 'FOLGA_COMP']);

export interface EscalaLida {
  alocacoes: AlocacaoHorario[];
  turnos: TurnoHorario[];
  funcionarios: PessoaHorario[];
}
export interface DiaCartao {
  n: number;
  data: string;
  diaSemana: string;
  status: string | null;
  horario: HorarioDia | null;
}
export interface HorasResumo {
  total: number;
  pessoas: number;
  media: number;
  semanas: { rotulo: string; inicio: number; total: number; media: number }[];
}

/** Os quatro horários do dia, na ordem entrada, saída para o almoço, volta e saída. */
export function quatroHoras(h: HorarioDia): string[] {
  return h.intervaloInicio === null || h.intervaloFim === null
    ? [minParaHora(h.entrada), minParaHora(h.saida)]
    : [minParaHora(h.entrada), minParaHora(h.intervaloInicio), minParaHora(h.intervaloFim), minParaHora(h.saida)];
}

/** Horários de todos, dia a dia (os intervalos sem hora informada são revezados por setor). */
export function horariosDoMes(escala: EscalaLida, dias: number[]): Map<string, Map<string, HorarioDia>> {
  const porData = new Map<string, AlocacaoHorario[]>();
  for (const a of escala.alocacoes) {
    const lista = porData.get(a.data);
    if (lista) lista.push(a); else porData.set(a.data, [a]);
  }
  return new Map(dias.map((n) => {
    const data = numParaData(n);
    return [data, horariosDoDia(data, porData.get(data) || [], escala.turnos, escala.funcionarios)];
  }));
}

/** Um dia por linha para o cartão de um funcionário. */
export function diasDoCartao(escala: EscalaLida, funcionarioId: string, dias: number[], horarios = horariosDoMes(escala, dias)): DiaCartao[] {
  const status = new Map(escala.alocacoes.filter((a) => a.funcionario_id === funcionarioId).map((a) => [a.data, a.status]));
  return dias.map((n) => {
    const data = numParaData(n);
    return { n, data, diaSemana: NOMES_DIA[diaSemana(n)], status: status.get(data) ?? null, horario: horarios.get(data)?.get(funcionarioId) ?? null };
  });
}

/** Minutos por semana de um cartão (só dias do mês com horário definido). */
export function semanasDoCartao(linhas: DiaCartao[], semanaInicia: 0 | 1): { semana: SemanaInfo; minutos: number }[] {
  const semanas = semanasDoMes(linhas.map((l) => l.n), semanaInicia);
  return semanas.map((semana) => ({
    semana,
    minutos: linhas.filter((l) => l.horario && l.n >= semana.inicio && l.n < semana.inicio + 7).reduce((s, l) => s + (l.horario?.liquido || 0), 0),
  }));
}

/** Texto da escala do funcionário para enviar por mensagem. */
export function textoCartao(nome: string, loja: string, mesAno: string, linhas: DiaCartao[], semanaInicia: 0 | 1): string {
  const total = linhas.reduce((s, l) => s + (l.horario?.liquido || 0), 0);
  const corpo = linhas.map((l) => {
    const dia = `${l.data.slice(8)}/${l.data.slice(5, 7)} ${l.diaSemana}`;
    if (l.horario) {
      const h = quatroHoras(l.horario);
      return `${dia}: ${h.length === 4 ? `${h[0]} às ${h[3]} (almoço ${h[1]} às ${h[2]})` : `${h[0]} às ${h[1]}`}`;
    }
    return `${dia}: ${l.status ? `*${ROTULO_STATUS[l.status] || l.status}*` : 'sem escala'}`;
  });
  const semanas = semanasDoCartao(linhas, semanaInicia).map((s) => `${s.semana.rotulo}: ${minParaHhmm(s.minutos)}`).join(' | ');
  return [`*Escala de ${mesAno}*`, `${nome}${loja ? ` - ${loja}` : ''}`, '', ...corpo, '', `Horas no mês: ${minParaHhmm(total)}`, `Horas por semana: ${semanas}`].join('\n');
}

/** Celular só com dígitos e DDI 55; vazio quando o número não é utilizável. */
export function celularWhatsapp(celular: string | null | undefined): string {
  const d = (celular || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return '';
}
export function linkWhatsapp(celular: string | null | undefined, texto: string): string {
  const numero = celularWhatsapp(celular);
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** Quem está de folga em uma data, por setor e nome. */
export function folgasDoDia(escala: EscalaLida, data: string): PessoaHorario[] {
  const ids = new Set(escala.alocacoes.filter((a) => a.data === data && FOLGAS.has(a.status)).map((a) => a.funcionario_id));
  return escala.funcionarios.filter((f) => ids.has(f.id))
    .sort((a, b) => a.departamento.localeCompare(b.departamento) || a.nome.localeCompare(b.nome));
}

/** Quem trabalha em uma data, com os horários, agrupado por setor. */
export function escalaDoDia(escala: EscalaLida, data: string): { departamento: string; pessoas: { pessoa: PessoaHorario; horas: string[] }[] }[] {
  const horarios = horariosDoDia(data, escala.alocacoes, escala.turnos, escala.funcionarios);
  const grupos = new Map<string, { pessoa: PessoaHorario; horas: string[]; entrada: number }[]>();
  for (const pessoa of escala.funcionarios) {
    const h = horarios.get(pessoa.id);
    if (!h) continue;
    const lista = grupos.get(pessoa.departamento) || [];
    lista.push({ pessoa, horas: quatroHoras(h), entrada: h.entrada });
    grupos.set(pessoa.departamento, lista);
  }
  return [...grupos.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([departamento, lista]) => ({
    departamento,
    pessoas: lista.sort((a, b) => a.entrada - b.entrada || a.pessoa.nome.localeCompare(b.pessoa.nome)).map(({ pessoa, horas }) => ({ pessoa, horas })),
  }));
}

/** Horas previstas: total, média por funcionário e o mesmo por semana. */
export function resumoHoras(
  minutosMes: Map<string, number>,
  minutosSemana: Map<string, Map<number, number>>,
  semanas: SemanaInfo[],
  funcionarioIds: string[],
): HorasResumo {
  const pessoas = funcionarioIds.length;
  const media = (total: number) => (pessoas ? Math.round(total / pessoas) : 0);
  const total = funcionarioIds.reduce((s, id) => s + (minutosMes.get(id) || 0), 0);
  return {
    total, pessoas, media: media(total),
    semanas: semanas.map((s) => {
      const t = funcionarioIds.reduce((soma, id) => soma + (minutosSemana.get(id)?.get(s.inicio) || 0), 0);
      return { rotulo: s.rotulo, inicio: s.inicio, total: t, media: media(t) };
    }),
  };
}

/** Hoje e amanhã no fuso de Brasília (AAAA-MM-DD). */
export function hojeBrasilia(agora = new Date()): { hoje: string; amanha: string } {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
  return { hoje, amanha: numParaData(dataParaNum(hoje) + 1) };
}
