// Regras puras do envio da lista de cotacao para a fila do coletor do VR Master.
// Ficam separadas do index.ts para poderem ser testadas sem chamar a ponte.

export interface ItemCotacao { id: string; codigo: string; descricao: string }

/** Codigo do Hub -> id do produto no VR (inteiro). Codigo nao numerico nao pode ser enviado. */
export function codigoVr(codigo: string): number | null {
  const limpo = String(codigo ?? "").trim();
  if (!/^\d{1,9}$/.test(limpo)) return null;
  const n = Number(limpo);
  return n > 0 ? n : null;
}

export function separarItens(itens: ItemCotacao[]) {
  const enviaveis = new Map<number, ItemCotacao[]>();
  const semCodigo: ItemCotacao[] = [];
  for (const item of itens) {
    const cod = codigoVr(item.codigo);
    if (cod === null) semCodigo.push(item);
    else enviaveis.set(cod, [...(enviaveis.get(cod) ?? []), item]);
  }
  return { enviaveis, semCodigo };
}

/** Lotes pequenos cabem na URL de qualquer ponte (GET), sem depender de POST. */
export function lotes<T>(lista: T[], tamanho = 150): T[][] {
  const saida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) saida.push(lista.slice(i, i + tamanho));
  return saida;
}

export const novaSenha = (aleatorio = Math.random()) => 1000 + Math.floor(aleatorio * 9000);

export const hojeSaoPaulo = (agora = new Date()) => agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export interface RespostaPonte { inseridos: number; ja_existiam: number; senha_em_uso: number; nao_encontrados: number[] }

/** A ponte devolve uma linha; qualquer coisa diferente disso nao conta como gravado. */
export function lerResposta(dados: Record<string, unknown>[]): RespostaPonte | null {
  const l = dados?.[0];
  if (!l || !("inseridos" in l) || !("senha_em_uso" in l)) return null;
  const num = (v: unknown) => Number(v ?? 0) || 0;
  return {
    inseridos: num(l.inseridos), ja_existiam: num(l.ja_existiam), senha_em_uso: num(l.senha_em_uso),
    nao_encontrados: String(l.nao_encontrados ?? "").split(",").map((s) => Number(s.trim())).filter((n) => n > 0),
  };
}
