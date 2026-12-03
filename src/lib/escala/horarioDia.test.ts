import { describe, expect, it } from 'vitest';
import { faixasDescobertas, horariosDoDia, minParaHora, type AlocacaoHorario } from './horarioDia';

const TURNOS = [{ id: 't', inicio: '08:00', fim: '18:24', intervalo_min: 120 }];
const PESSOAS = [
  { id: 'a', nome: 'Ana', departamento: 'Padaria' },
  { id: 'b', nome: 'Bia', departamento: 'Padaria' },
  { id: 'c', nome: 'Caio', departamento: 'Açougue' },
];
const D = '2026-12-07';
const trab = (id: string, extra: Partial<AlocacaoHorario> = {}): AlocacaoHorario => ({ funcionario_id: id, data: D, status: 'TRABALHO', turno_id: 't', ...extra });
const horas = (h: { entrada: number; intervaloInicio: number | null; intervaloFim: number | null; saida: number }) =>
  [h.entrada, h.intervaloInicio, h.intervaloFim, h.saida].map((m) => (m === null ? null : minParaHora(m)));

describe('horário do dia', () => {
  it('mostra entrada, saída, entrada e saída de quem trabalha', () => {
    const r = horariosDoDia(D, [trab('c')], TURNOS, PESSOAS);
    expect(horas(r.get('c')!)).toEqual(['08:00', '12:00', '14:00', '18:24']);
    expect(r.get('c')!.liquido).toBe(504);
  });
  it('reveza os intervalos do mesmo setor para nenhuma hora ficar sem funcionário', () => {
    const r = horariosDoDia(D, [trab('a'), trab('b')], TURNOS, PESSOAS);
    expect(horas(r.get('a')!)).toEqual(['08:00', '11:00', '13:00', '18:24']);
    expect(horas(r.get('b')!)).toEqual(['08:00', '13:00', '15:00', '18:24']);
    expect(faixasDescobertas([...r.values()])).toEqual([]);
  });
  it('aponta a faixa descoberta quando só há uma pessoa no setor', () => {
    const r = horariosDoDia(D, [trab('c')], TURNOS, PESSOAS);
    expect(faixasDescobertas([...r.values()]).map((f) => [minParaHora(f.inicio), minParaHora(f.fim)])).toEqual([['12:00', '14:00']]);
  });
  it('a hora de intervalo informada vale sobre a distribuição automática', () => {
    const r = horariosDoDia(D, [trab('a', { intervalo_inicio: '12:30:00' }), trab('b')], TURNOS, PESSOAS);
    expect(horas(r.get('a')!)).toEqual(['08:00', '12:30', '14:30', '18:24']);
    expect(r.get('a')!.intervaloAutomatico).toBe(false);
    expect(r.get('b')!.intervaloAutomatico).toBe(true);
  });
  it('folga e outros dias não entram', () => {
    expect(horariosDoDia(D, [trab('a', { status: 'FOLGA' }), trab('b', { data: '2026-12-08' })], TURNOS, PESSOAS).size).toBe(0);
  });
});
