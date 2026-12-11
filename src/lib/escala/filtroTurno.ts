interface TurnoFiltro { id: string; codigo: string; nome?: string | null }
interface AlocacaoFiltro { funcionario_id: string; status: string; turno_id?: string | null }

// Classifica por nome/código cadastrado, nunca por um horário presumido.
export function categoriaTurno(t: TurnoFiltro): string | null {
  const nome = (t.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const categoria of ['abertura', 'intermediario', 'fechamento']) if (nome.includes(categoria)) return categoria;
  return ({ A: 'abertura', I: 'intermediario', F: 'fechamento' } as Record<string,string>)[t.codigo.toUpperCase().split('-').pop()!] || null;
}

export function funcionariosDoTurno(filtro: string, alocacoes: AlocacaoFiltro[], turnos: TurnoFiltro[]): Set<string> {
  const ids = new Set(turnos.filter(t => filtro === `turno:${t.id}` || filtro === categoriaTurno(t)).map(t => t.id));
  return new Set(alocacoes.filter(a => a.status === 'TRABALHO' && !!a.turno_id && ids.has(a.turno_id)).map(a => a.funcionario_id));
}