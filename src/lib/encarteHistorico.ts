// Leitura do histórico de promoções que a sugestão grava em encarte_item.motivo.promo e
// importação de promoções antigas (planilha) para encarte_promo_evento. Funções puras.

export interface EventoPromoItem {
  inicio: string; fim: string; origem: string;
  preco_oferta: number | null; preco_clube: number | null;
  qtd_dia_promo: number | null; qtd_dia_normal: number | null; indice: number | null;
}
export interface PromoItem {
  vezes: number; comparadas: number; indice: number | null;
  qtd_dia_promo: number | null; qtd_dia_normal: number | null;
  ultima_promocao: string | null; ultimo_preco_oferta: number | null; ultimo_preco_clube: number | null;
  origem: string | null; eventos: EventoPromoItem[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Histórico de promoções do item, ou null quando a sugestão não achou nenhuma. */
export function promoDoItem(motivo: Record<string, unknown> | null | undefined): PromoItem | null {
  const p = motivo?.promo;
  if (!p || typeof p !== "object") return null;
  const r = p as Record<string, unknown>;
  const eventos = Array.isArray(r.eventos) ? (r.eventos as EventoPromoItem[]) : [];
  return {
    vezes: num(r.vezes) ?? 0, comparadas: num(r.comparadas) ?? 0, indice: num(r.indice),
    qtd_dia_promo: num(r.qtd_dia_promo), qtd_dia_normal: num(r.qtd_dia_normal),
    ultima_promocao: typeof r.ultima_promocao === "string" ? r.ultima_promocao : null,
    ultimo_preco_oferta: num(r.ultimo_preco_oferta), ultimo_preco_clube: num(r.ultimo_preco_clube),
    origem: typeof r.origem === "string" ? r.origem : null, eventos,
  };
}

/** "2,4x" = vendeu 2,4 vezes mais por dia em promoção; traço quando não há comparação. */
export const respostaTexto = (indice: number | null | undefined): string =>
  indice == null || !Number.isFinite(indice) ? "—" : `${indice.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}x`;

export const origemPromoTexto = (origem: string | null | undefined): string =>
  origem === "hub" ? "encarte do Hub" : origem === "importado" ? "encarte importado" : origem === "erp" ? "venda em oferta" : "";

/** Termos de uma regra, digitados separados por vírgula, ponto e vírgula ou linha. */
export const listaTermos = (texto: string): string[] =>
  [...new Set(texto.split(/[,;\n]/).map((t) => t.trim().toUpperCase()).filter(Boolean))];

export interface LinhaImportada {
  codigo: string; data_inicio: string; data_fim: string;
  preco_oferta: number | null; preco_clube: number | null; nome_encarte: string | null;
}

const dataIso = (v: string): string => {
  const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) {
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
    if (br) m = ["", br[3].length === 2 ? `20${br[3]}` : br[3], br[2].padStart(2, "0"), br[1].padStart(2, "0")] as unknown as RegExpExecArray;
  }
  if (!m) return "";
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
};
const preco = (v: string): number | null => {
  const s = v.trim().replace(/[R$\s]/g, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Colagem do Excel ou CSV: codigo; data_inicio; data_fim; preco_oferta; preco_clube; nome_encarte.
 * Aceita ponto e vírgula ou tabulação, datas dd/mm/aaaa ou aaaa-mm-dd e preço com vírgula.
 * A linha sem código, com data inválida ou com fim antes do início é recusada e listada em `erros`;
 * a mesma promoção (código + início) repetida fica com a última linha.
 */
export function lerImportacaoPromocoes(texto: string): { linhas: LinhaImportada[]; erros: string[] } {
  const porChave = new Map<string, LinhaImportada>();
  const erros: string[] = [];
  texto.split(/\r?\n/).forEach((bruta, idx) => {
    if (!bruta.trim()) return;
    const col = bruta.split(bruta.includes("\t") ? "\t" : ";").map((c) => c.trim());
    const codigo = (col[0] ?? "").replace(/^0+(?=\d)/, "");
    if (idx === 0 && !/^\d/.test(codigo)) return; // cabeçalho
    const inicio = dataIso(col[1] ?? ""), fim = dataIso(col[2] ?? "") || inicio;
    if (!/^\d+$/.test(codigo)) { erros.push(`Linha ${idx + 1}: código inválido`); return; }
    if (!inicio) { erros.push(`Linha ${idx + 1}: data de início inválida`); return; }
    if (fim < inicio) { erros.push(`Linha ${idx + 1}: o fim é antes do início`); return; }
    porChave.set(`${codigo}|${inicio}`, {
      codigo, data_inicio: inicio, data_fim: fim,
      preco_oferta: preco(col[3] ?? ""), preco_clube: preco(col[4] ?? ""), nome_encarte: (col[5] ?? "").trim() || null,
    });
  });
  return { linhas: [...porChave.values()], erros };
}
