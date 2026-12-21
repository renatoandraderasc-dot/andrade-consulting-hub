// Regra do dono: toda margem em % aparece com 2 casas apos a virgula,
// em todas as telas, relatorios, PDFs e mensagens. Sem imports de navegador,
// pois tambem entra no pacote do servidor do Book.
export const CASAS_MARGEM = 2;

const numero = (v: unknown): number =>
  v === null || v === undefined || v === "" ? NaN : Number(v);

/** Numero da margem com 2 casas, sem o simbolo (para "p.p." e eixos). */
export function decMargem(v: number | null | undefined, vazio = "—"): string {
  const n = numero(v);
  return Number.isFinite(n)
    ? n.toLocaleString("pt-BR", { minimumFractionDigits: CASAS_MARGEM, maximumFractionDigits: CASAS_MARGEM })
    : vazio;
}

/** Margem em %, sempre com 2 casas: 27,97%. */
export function fmtMargem(v: number | null | undefined, vazio = "—"): string {
  const n = numero(v);
  return Number.isFinite(n) ? `${decMargem(n)}%` : vazio;
}

/** Margem arredondada a 2 casas, para planilhas exportadas. */
export function margemPlanilha(v: number | null | undefined): number | "" {
  const n = numero(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : "";
}
