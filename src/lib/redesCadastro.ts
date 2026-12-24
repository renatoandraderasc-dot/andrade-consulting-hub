/** Atalho de rede para unidades numeradas que ainda não têm cadastro de rede próprio. */
export function redesCadastro(lojas: { id: string; name: string }[]) {
  const grupos = new Map<string, { nome: string; ids: string[] }>();
  for (const loja of lojas) {
    const unidade = loja.name.match(/^(.+) — Loja \d+$/);
    if (!unidade) continue;
    const nome = unidade[1];
    const grupo = grupos.get(nome) ?? { nome, ids: [] };
    grupo.ids.push(loja.id);
    grupos.set(nome, grupo);
  }
  // Rede já cadastrada como loja (soma das unidades) dispensa o atalho virtual.
  const cadastrada = (nome: string) => lojas.some((l) => l.name.startsWith(`${nome} — Rede`));
  return [...grupos.values()].filter((g) => g.ids.length > 1 && !cadastrada(g.nome));
}

export function lojasDaRede<T extends { id: string }>(lojas: T[], ids: string[] | null): T[] {
  return ids === null ? lojas : lojas.filter((loja) => ids.includes(loja.id));
}