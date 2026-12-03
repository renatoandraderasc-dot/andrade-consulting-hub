/** Resolve apenas os turnos selecionados que pertencem à loja aberta. */
export function turnosSelecionados<T extends { id: string; store_id: string }>(
  turnos: T[], loja: string, selecionados: ReadonlySet<string>,
): T[] {
  return turnos.filter(t => t.store_id === loja && selecionados.has(t.id));
}