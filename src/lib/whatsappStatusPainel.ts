/** Acompanhamento do resumo diário do WhatsApp: junta quem deveria receber com o que foi registrado no dia. */
export type Situacao = "enviado" | "nao_enviado" | "erro" | "andamento" | "interrompido" | "pendente";

export interface ContatoPainel { id: string; nome: string; telefone: string; store_id: string | null; ativo: boolean; status_itens: string[] | null }
export interface EnvioPainel { id: string; contato_id: string | null; store_id: string | null; status: string; erro: string | null; mensagem: string | null; tentativas: number; created_at: string; atualizado_em: string }
export interface LinhaPainel {
  chave: string; contatoId: string | null; contato: string; destino: string; lojaId: string | null; loja: string;
  situacao: Situacao; motivo: string; mensagem: string; atualizadoEm: string | null; primeiraTentativa: string | null; tentativas: number; itens: string[];
  /** Contato que hoje não recebe mais o resumo (inativo, sem itens ou excluído), mas tem registro neste dia. */
  foraDaLista: boolean;
}

export const SITUACOES: Record<Situacao, string> = {
  enviado: "Enviado", nao_enviado: "Não enviado", erro: "Falha no WhatsApp", andamento: "Em andamento", interrompido: "Interrompido", pendente: "Aguardando",
};
const EM_ANDAMENTO_MS = 10 * 60_000;

/** Dia que o resumo de hoje cobre: ontem no horário de Brasília. */
export const diaDoResumo = (agoraMs = Date.now()) => new Date(agoraMs - 3 * 3600e3 - 86400e3).toISOString().slice(0, 10);

export function situacaoDe(e: Pick<EnvioPainel, "status" | "atualizado_em"> | undefined, agoraMs: number): Situacao {
  if (!e) return "pendente";
  if (e.status === "enviado") return "enviado";
  if (e.status === "erro") return "erro";
  if (e.status === "consultando" || e.status === "enviando") return agoraMs - new Date(e.atualizado_em).getTime() < EM_ANDAMENTO_MS ? "andamento" : "interrompido";
  return "nao_enviado";
}

export function montarPainel(e: { contatos: ContatoPainel[]; lojas: { id: string; name: string }[]; envios: EnvioPainel[]; agoraMs: number }): LinhaPainel[] {
  const loja = new Map(e.lojas.map((l) => [l.id, l.name]));
  const porContato = new Map(e.envios.filter((x) => x.contato_id).map((x) => [x.contato_id as string, x]));
  const recebe = (c: ContatoPainel) => c.ativo && !!c.store_id && (c.status_itens || []).length > 0;
  const linha = (c: ContatoPainel | undefined, env: EnvioPainel | undefined): LinhaPainel => {
    const lojaId = c?.store_id ?? env?.store_id ?? null;
    const situacao = situacaoDe(env, e.agoraMs);
    return {
      chave: c?.id ?? `e:${env!.id}`, contatoId: c?.id ?? null, contato: c?.nome ?? "Contato excluído", destino: c?.telefone ?? "",
      lojaId, loja: (lojaId && loja.get(lojaId)) || "Loja não informada", situacao,
      motivo: situacao === "interrompido" ? "O envio parou no meio. Confira com o cliente antes de reenviar." : situacao === "pendente" ? "Ainda não houve tentativa neste dia." : env?.erro || "",
      mensagem: (env?.mensagem || "").trim(), atualizadoEm: env?.atualizado_em ?? null, primeiraTentativa: env?.created_at ?? null,
      tentativas: env?.tentativas ?? 0, itens: c?.status_itens || [], foraDaLista: !c || !recebe(c),
    };
  };
  const linhas = e.contatos.filter((c) => recebe(c) || porContato.has(c.id)).map((c) => linha(c, porContato.get(c.id)));
  const conhecidos = new Set(e.contatos.map((c) => c.id));
  for (const env of e.envios) if (!env.contato_id || !conhecidos.has(env.contato_id)) linhas.push(linha(undefined, env));
  return linhas.sort((a, b) => a.loja.localeCompare(b.loja, "pt-BR") || a.contato.localeCompare(b.contato, "pt-BR"));
}

export function resumoPainel(linhas: LinhaPainel[]) {
  const n = (s: Situacao) => linhas.filter((l) => l.situacao === s).length;
  return { total: linhas.length, enviados: n("enviado"), naoEnviados: n("nao_enviado") + n("erro") + n("interrompido"), aguardando: n("pendente") + n("andamento") };
}

/** Quem pode entrar em "Enviar pendentes": tudo que não foi enviado, não está rodando e ainda recebe o resumo. */
export const podeEnviar = (l: LinhaPainel) => !!l.contatoId && !!l.lojaId && !l.foraDaLista && l.situacao !== "enviado" && l.situacao !== "andamento";
