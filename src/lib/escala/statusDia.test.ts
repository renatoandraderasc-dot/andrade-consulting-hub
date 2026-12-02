import { describe, expect, it } from 'vitest';
import { alocacaoParaMotor, mudarStatusCelula, type AlocacaoCelula } from './statusDia';
import { diasDoMes } from './escala-motor';
import { minutosPorSemanaPorFuncionario } from './horasSemanais';

const trabalho: AlocacaoCelula = { funcionario_id: 'f1', data: '2026-12-02', status: 'TRABALHO', turno_id: 't1', inicio: '08:00', fim: '17:00', intervalo_min: 60 };

describe('Loja fechada', () => {
  it('preserva o status próprio e remove o expediente ao selecionar fechamento', () => {
    expect(mudarStatusCelula(trabalho, 'LOJA_FECHADA')).toEqual({ ...trabalho, status: 'LOJA_FECHADA', turno_id: null, inicio: null, fim: null, intervalo_min: null });
  });
  it('não contabiliza horas semanais mesmo se houver horários antigos', () => {
    expect(minutosPorSemanaPorFuncionario(diasDoMes(2026, 12), [{ ...trabalho, status: 'LOJA_FECHADA' }], [], 1).size).toBe(0);
  });
  it('adapta fechamento para um dia sem trabalho sem alterar o registro original', () => {
    const fechado = mudarStatusCelula(trabalho, 'LOJA_FECHADA');
    expect(alocacaoParaMotor(fechado).status).toBe('FERIADO');
    expect(fechado.status).toBe('LOJA_FECHADA');
    expect(alocacaoParaMotor(trabalho).status).toBe('TRABALHO');
  });
});