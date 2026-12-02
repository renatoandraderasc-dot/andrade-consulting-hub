import type { Alocacao, StatusDia } from './escala-motor';

export type StatusCelula = StatusDia | 'LOJA_FECHADA';
export type AlocacaoCelula = Omit<Alocacao, 'status'> & { status: StatusCelula };

// Keep the supplied scheduling engine unchanged: closure is a non-working day,
// like FERIADO, but retains its distinct status in storage and exports.
export function alocacaoParaMotor(a: AlocacaoCelula): Alocacao {
  return { ...a, status: a.status === 'LOJA_FECHADA' ? 'FERIADO' : a.status };
}

export function mudarStatusCelula(a: AlocacaoCelula, status: StatusCelula): AlocacaoCelula {
  return status === 'LOJA_FECHADA'
    ? { ...a, status, turno_id: null, inicio: null, fim: null, intervalo_min: null }
    : { ...a, status };
}