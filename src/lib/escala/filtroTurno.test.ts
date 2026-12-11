import { describe, expect, it } from 'vitest';
import { categoriaTurno, funcionariosDoTurno } from './filtroTurno';
const turnos = [{id:'a',codigo:'CAI-A',nome:'Caixa · Abertura'},{id:'i',codigo:'CAI-I'},{id:'f',codigo:'CAI-F'},{id:'j',codigo:'Jo Mat',nome:'Jovem Matutino'}];
const alocacoes = [{funcionario_id:'ana',status:'TRABALHO',turno_id:'a'},{funcionario_id:'bia',status:'TRABALHO',turno_id:'i'},{funcionario_id:'caio',status:'TRABALHO',turno_id:'f'},{funcionario_id:'davi',status:'FOLGA',turno_id:'a'},{funcionario_id:'eva',status:'TRABALHO',turno_id:'j'}];
describe('filtro por turno efetivamente escalado', () => {
  it.each([['abertura','ana'],['intermediario','bia'],['fechamento','caio']])('%s mostra apenas quem trabalha nesse turno', (filtro,id) => {
    expect([...funcionariosDoTurno(filtro,alocacoes,turnos)]).toEqual([id]);
  });
  it('turno específico atende horários personalizados sem adivinhar categoria', () => {
    expect(categoriaTurno(turnos[3])).toBeNull();
    expect([...funcionariosDoTurno('turno:j',alocacoes,turnos)]).toEqual(['eva']);
  });
  it('troca de turno no mês usa as alocações reais, não o padrão do funcionário', () => {
    expect([...funcionariosDoTurno('fechamento',[...alocacoes,{funcionario_id:'ana',status:'TRABALHO',turno_id:'f'}],turnos)]).toEqual(['caio','ana']);
  });
});