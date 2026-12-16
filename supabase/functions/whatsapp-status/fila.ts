// Fila do resumo diário: decide quem ainda precisa receber. Sem acesso a banco, para poder ser testado.
// "auto" = agendador; "pendentes" = pedido pela tela para quem não recebeu; "todos" = reenviar mesmo quem já recebeu.
export type ModoEnvio = "auto" | "pendentes" | "todos";
export type LinhaEnvio = { contato_id?: string | null; status: string; tentativas: number; atualizado_em: string };

export const MAX_TENTATIVAS_AUTO = 3;
const EM_ANDAMENTO_MS = 10 * 60_000; // uma tentativa mais nova que isso ainda pode estar rodando
const ESPERA_NOVA_TENTATIVA_MS = 25 * 60_000; // dá tempo de a loja voltar ou fechar o dia

/** Diz se uma tentativa já registrada deve ser refeita. */
export function deveTentar(l: LinhaEnvio, modo: ModoEnvio, agoraMs: number): boolean {
  const idade = agoraMs - new Date(l.atualizado_em).getTime();
  if (l.status === "enviado") return modo === "todos";
  if (l.status === "consultando" || l.status === "enviando") {
    if (idade < EM_ANDAMENTO_MS) return false;
    // Parou no meio do envio: a mensagem pode ter saído, então só uma pessoa decide reenviar.
    if (l.status === "enviando") return modo !== "auto";
    return modo !== "auto" || (l.tentativas < MAX_TENTATIVAS_AUTO && idade >= ESPERA_NOVA_TENTATIVA_MS);
  }
  if (modo !== "auto") return true;
  return l.tentativas < MAX_TENTATIVAS_AUTO && idade >= ESPERA_NOVA_TENTATIVA_MS;
}

/** Lojas com algum contato ainda por enviar, começando pelas que tiveram menos tentativas. */
export function lojasPendentes(contatos: { id: string; store_id: string | null }[], linhas: LinhaEnvio[], modo: ModoEnvio, agoraMs: number): string[] {
  const porContato = new Map(linhas.map((l) => [l.contato_id, l]));
  const menor = new Map<string, number>();
  for (const c of contatos) {
    if (!c.store_id) continue;
    const l = porContato.get(c.id);
    if (l && !deveTentar(l, modo, agoraMs)) continue;
    menor.set(c.store_id, Math.min(menor.get(c.store_id) ?? Infinity, l?.tentativas ?? 0));
  }
  return [...menor.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([s]) => s);
}
