import { describe, expect, it } from 'vitest';
import { turnosSelecionados } from './selecaoTurnos';

const turnos = [
  { id: 'manha', store_id: 'loja-a' },
  { id: 'tarde', store_id: 'loja-a' },
  { id: 'noite', store_id: 'loja-b' },
];

describe('seleção de turnos', () => {
  it('seleciona todos os turnos da loja para apagar tudo', () => {
    expect(turnosSelecionados(turnos, 'loja-a', new Set(['manha', 'tarde']))).toEqual(turnos.slice(0, 2));
  });
  it('mantém fora da exclusão os turnos não selecionados', () => {
    expect(turnosSelecionados(turnos, 'loja-a', new Set(['tarde']))).toEqual([turnos[1]]);
  });
  it('não reutiliza seleção de outra loja', () => {
    expect(turnosSelecionados(turnos, 'loja-b', new Set(['manha', 'tarde']))).toEqual([]);
  });
});