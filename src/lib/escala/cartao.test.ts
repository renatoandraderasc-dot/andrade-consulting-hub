import { describe, expect, it } from 'vitest';
import { diasDoMes } from './escala-motor';
import { celularWhatsapp, diasDoCartao, escalaDoDia, folgasDoDia, hojeBrasilia, quatroHoras, resumoHoras, semanasDoCartao, textoCartao, type EscalaLida } from './cartao';
import { semanasDoMes } from './horasSemanais';

const escala: EscalaLida = {
  turnos: [{ id: 't', inicio: '08:00', fim: '17:00', intervalo_min: 60 }],
  funcionarios: [
    { id: 'a', nome: 'Ana', departamento: 'Padaria' },
    { id: 'b', nome: 'Bia', departamento: 'Açougue' },
    { id: 'c', nome: 'Caio', departamento: 'Açougue' },
  ],
  alocacoes: [
    { funcionario_id: 'a', data: '2026-12-10', status: 'TRABALHO', turno_id: 't', intervalo_inicio: '12:00' },
    { funcionario_id: 'a', data: '2026-12-11', status: 'FOLGA' },
    { funcionario_id: 'b', data: '2026-12-10', status: 'FOLGA_COMP' },
    { funcionario_id: 'c', data: '2026-12-10', status: 'ATESTADO' },
    { funcionario_id: 'c', data: '2026-12-11', status: 'TRABALHO', inicio: '14:00', fim: '18:00', intervalo_min: 0 },
  ],
};
const dias = diasDoMes(2026, 12);

describe('cartão de escala', () => {
  it('traz entrada, saída e volta do almoço e saída do dia trabalhado', () => {
    const linhas = diasDoCartao(escala, 'a', dias);
    expect(linhas).toHaveLength(31);
    expect(quatroHoras(linhas[9].horario!)).toEqual(['08:00', '12:00', '13:00', '17:00']);
    expect(linhas[10].status).toBe('FOLGA');
    expect(linhas[10].horario).toBeNull();
  });
  it('sem intervalo mostra só entrada e saída', () => {
    expect(quatroHoras(diasDoCartao(escala, 'c', dias)[10].horario!)).toEqual(['14:00', '18:00']);
  });
  it('soma as horas por semana do funcionário', () => {
    const semanas = semanasDoCartao(diasDoCartao(escala, 'a', dias), 1);
    expect(semanas.reduce((s, x) => s + x.minutos, 0)).toBe(480);
    expect(semanas.find((x) => x.minutos)?.semana.rotulo).toBe('Sem 2');
  });
  it('o texto de envio traz horários, almoço e folga por extenso', () => {
    const t = textoCartao('Ana', 'Loja X', 'Dezembro/2026', diasDoCartao(escala, 'a', dias), 1);
    expect(t).toContain('10/12 Qui: 08:00 às 17:00 (almoço 12:00 às 13:00)');
    expect(t).toContain('11/12 Sex: *Folga*');
    expect(t).toContain('Horas no mês: 8h00');
  });
});

describe('telão da escala', () => {
  it('lista só folgas (nunca atestado) de hoje e de amanhã', () => {
    expect(folgasDoDia(escala, '2026-12-10').map((p) => p.nome)).toEqual(['Bia']);
    expect(folgasDoDia(escala, '2026-12-11').map((p) => p.nome)).toEqual(['Ana']);
  });
  it('escala geral do dia agrupa por setor quem trabalha', () => {
    expect(escalaDoDia(escala, '2026-12-10')).toEqual([
      { departamento: 'Padaria', pessoas: [{ pessoa: escala.funcionarios[0], horas: ['08:00', '12:00', '13:00', '17:00'] }] },
    ]);
  });
  it('amanhã vira o mês no fuso de Brasília', () => {
    expect(hojeBrasilia(new Date('2027-01-01T02:00:00Z'))).toEqual({ hoje: '2026-12-31', amanha: '2027-01-01' });
  });
});

describe('horas previstas', () => {
  it('divide o total e cada semana pelo número de funcionários', () => {
    const semanas = semanasDoMes(dias, 1);
    const s2 = semanas[1].inicio;
    const r = resumoHoras(new Map([['a', 600], ['b', 300]]), new Map([['a', new Map([[s2, 600]])], ['b', new Map([[s2, 300]])]]), semanas, ['a', 'b', 'c']);
    expect(r.total).toBe(900);
    expect(r.media).toBe(300);
    expect(r.semanas[1]).toMatchObject({ rotulo: 'Sem 2', total: 900, media: 300 });
    expect(r.semanas[0].total).toBe(0);
  });
});

describe('celular para envio', () => {
  it('aceita com ou sem DDI e recusa número incompleto', () => {
    expect(celularWhatsapp('(11) 96602-1224')).toBe('5511966021224');
    expect(celularWhatsapp('5511966021224')).toBe('5511966021224');
    expect(celularWhatsapp('96602-1224')).toBe('');
  });
});
