// Conferência de cadastro (subpágina do Inventário de 31/12): compara o NCM de cada produto com o
// NCM que outros cadastros do Hub usam para o mesmo código de barras. Regras puras, sem acesso a
// loja nem a banco. A normalização daqui é a mesma das funções ncm_ref_ean e ncm_ref_ncm do banco.
import * as XLSX from "xlsx";
import type { ItemInventario } from "@/lib/inventarioAbertura";

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/**
 * Código de barras comparável: só dígitos, sem zeros à esquerda, 11 dígitos completados para 12.
 * Vale 8, 12 ou 13 dígitos com dígito verificador correto; 13 começando com 2 e 8 começando com
 * 0 ou 2 são códigos internos ou de balança e ficam fora. Devolve null quando não serve.
 */
export function normalizarEan(v: unknown): string | null {
  let d = digitos(v).replace(/^0+/, "");
  if (d.length === 11) d = `0${d}`;
  const n = d.length;
  if (n !== 8 && n !== 12 && n !== 13) return null;
  if ((n === 13 && d[0] === "2") || (n === 8 && (d[0] === "0" || d[0] === "2"))) return null;
  let soma = 0;
  for (let i = 1; i < n; i++) soma += Number(d[n - 1 - i]) * (i % 2 === 1 ? 3 : 1);
  return (10 - (soma % 10)) % 10 === Number(d[n - 1]) ? d : null;
}

/** NCM aceito: exatamente 8 dígitos e diferente de 00000000. Devolve null quando vazio ou malformado. */
export function ncmValido(v: unknown): string | null {
  const d = digitos(v);
  return d.length === 8 && d !== "00000000" ? d : null;
}

/**
 * NCM a partir de "fiscal" (objeto ou texto JSON). VR: ncm1 (4 dígitos) + ncm2 (2) + ncm3 (2), com
 * zeros à esquerda. Demais: fiscal.ncm. Loja que só tem idncm (código interno) devolve null.
 */
export function ncmDoFiscal(fiscal: unknown): string | null {
  let f: unknown = fiscal;
  if (typeof f === "string") { try { f = JSON.parse(f); } catch { return null; } }
  if (!f || typeof f !== "object" || Array.isArray(f)) return null;
  const o = f as Record<string, unknown>;
  if (String(o.ncm1 ?? "").trim() !== "") {
    const a = digitos(o.ncm1), b = digitos(o.ncm2), c = digitos(o.ncm3);
    if (!a || a.length > 4 || b.length > 2 || c.length > 2) return null;
    return ncmValido(a.padStart(4, "0") + b.padStart(2, "0") + c.padStart(2, "0"));
  }
  return ncmValido(o.ncm);
}

export type SituacaoNcm = "CERTO" | "PARTE" | "DIVERGENTE" | "SEM_REFERENCIA" | "INVALIDO";
export const SITUACOES_NCM: SituacaoNcm[] = ["CERTO", "PARTE", "DIVERGENTE", "SEM_REFERENCIA", "INVALIDO"];
export const NOME_SITUACAO_NCM: Record<SituacaoNcm, string> = {
  CERTO: "Certo", PARTE: "Confere em parte", DIVERGENTE: "Divergente", SEM_REFERENCIA: "Sem referência", INVALIDO: "NCM inválido",
};

/** Um NCM usado por outros cadastros para o código de barras, e por quantos. */
export interface RefNcm { ncm: string; qtd: number }

/** Resposta da função ncm_referencia_consultar indexada pelo código de barras. */
export function indexarReferencias(linhas: unknown): Map<string, RefNcm[]> {
  const m = new Map<string, RefNcm[]>();
  for (const l of Array.isArray(linhas) ? linhas : []) {
    const r = l as { ean?: unknown; ncm?: unknown; qtd?: unknown };
    const ean = String(r?.ean ?? ""), ncm = ncmValido(r?.ncm), qtd = Number(r?.qtd);
    if (!ean || !ncm || !(qtd > 0)) continue;
    const lista = m.get(ean) ?? [];
    lista.push({ ncm, qtd });
    m.set(ean, lista);
  }
  return m;
}

export interface Conferencia {
  situacao: SituacaoNcm;
  /** NCM mais usado pelos outros cadastros; null quando não há referência ou há empate */
  sugerido: string | null;
  /** NCMs empatados no primeiro lugar (vazio quando não há empate) */
  empate: string[];
  /** quantos outros cadastros usam o NCM sugerido (ou cada um dos empatados) */
  concordam: number;
  /** quantos outros cadastros têm esse código de barras */
  outros: number;
  selo: "Forte" | "Fraca" | null;
}

/**
 * Situação do NCM de um produto diante do que os OUTROS cadastros usam. `refs` já vem sem a própria
 * loja e sem as lojas que dividem o cadastro com ela (a exclusão é feita no banco).
 */
export function conferir(ncmBruto: unknown, ean: string | null, refs: RefNcm[] | undefined): Conferencia {
  const ncm = ncmValido(ncmBruto);
  const lista = ean ? (refs ?? []).filter((r) => r.qtd > 0) : [];
  const outros = lista.reduce((s, r) => s + r.qtd, 0);
  const maior = lista.reduce((m, r) => Math.max(m, r.qtd), 0);
  const topo = lista.filter((r) => r.qtd === maior).map((r) => r.ncm).sort();
  const empate = topo.length > 1 ? topo : [];
  const sugerido = topo.length === 1 ? topo[0] : null;
  const selo = sugerido ? (maior >= 2 ? "Forte" : "Fraca") : null;
  let situacao: SituacaoNcm;
  if (!ncm) situacao = "INVALIDO";
  else if (!outros) situacao = "SEM_REFERENCIA";
  else {
    const iguais = lista.find((r) => r.ncm === ncm)?.qtd ?? 0;
    situacao = iguais === outros ? "CERTO" : iguais > 0 ? "PARTE" : "DIVERGENTE";
  }
  return { situacao, sugerido, empate, concordam: maior, outros, selo };
}

export interface LinhaConferencia extends Conferencia {
  item: ItemInventario;
  /** código de barras normalizado; null quando não serve para comparar */
  eanValido: string | null;
  /** NCM do cadastro com 8 dígitos; "" quando inválido */
  ncm: string;
}

export function montarConferencia(itens: ItemInventario[], refs: Map<string, RefNcm[]>): LinhaConferencia[] {
  return itens.map((item) => {
    const eanValido = normalizarEan(item.ean);
    return { item, eanValido, ncm: ncmValido(item.ncm) ?? "", ...conferir(item.ncm, eanValido, eanValido ? refs.get(eanValido) : undefined) };
  });
}

export const TODOS = "__all__";
export interface FiltrosConferencia { busca: string; m1: string; situacao: string }

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca por código, código de barras, descrição ou NCM (cadastrado ou sugerido); filtros por departamento e situação. */
export function filtrarConferencia(linhas: LinhaConferencia[], f: FiltrosConferencia): LinhaConferencia[] {
  const termo = semAcento(f.busca.trim());
  const termoNum = digitos(termo);
  const soNumero = termo !== "" && /^[\d.\s-]+$/.test(termo);
  return linhas.filter((l) => {
    if (f.m1 !== TODOS && l.item.m1 !== f.m1) return false;
    if (f.situacao !== TODOS && l.situacao !== f.situacao) return false;
    if (!termo) return true;
    if (soNumero) {
      // Poucos dígitos: só código exato; de 4 em diante também vale trecho do código de barras e início do NCM.
      if (termoNum.length < 4) return l.item.codigo === termoNum;
      return l.item.codigo === termoNum || digitos(l.item.ean).includes(termoNum) || l.ncm.startsWith(termoNum)
        || (l.sugerido ?? "").startsWith(termoNum) || l.empate.some((n) => n.startsWith(termoNum));
    }
    return semAcento(l.item.descricao).includes(termo) || semAcento(l.item.codigo).includes(termo);
  });
}

export type ColunaOrdem = "situacao" | "codigo" | "ean" | "descricao" | "m1" | "ncm" | "sugerido" | "concordam" | "regime" | "quantidade" | "custo" | "valor" | "credito_situacao" | "credito" | "nota";
const PESO: Record<SituacaoNcm, number> = { DIVERGENTE: 0, PARTE: 1, INVALIDO: 2, SEM_REFERENCIA: 3, CERTO: 4 };

export function ordenarConferencia(linhas: LinhaConferencia[], coluna: ColunaOrdem, crescente: boolean): LinhaConferencia[] {
  const txt = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });
  const por: Record<ColunaOrdem, (a: LinhaConferencia, b: LinhaConferencia) => number> = {
    // Padrão: o que mais precisa de atenção primeiro e, dentro disso, o maior valor em estoque.
    situacao: (a, b) => PESO[a.situacao] - PESO[b.situacao] || (crescente ? 1 : -1) * (a.item.valor - b.item.valor) * -1,
    codigo: (a, b) => txt(a.item.codigo, b.item.codigo),
    ean: (a, b) => txt(a.item.ean, b.item.ean),
    descricao: (a, b) => txt(a.item.descricao, b.item.descricao),
    m1: (a, b) => txt(a.item.m1, b.item.m1),
    ncm: (a, b) => txt(a.ncm, b.ncm),
    sugerido: (a, b) => txt(a.sugerido ?? a.empate[0] ?? "", b.sugerido ?? b.empate[0] ?? ""),
    concordam: (a, b) => a.concordam - b.concordam || a.outros - b.outros,
    regime: (a, b) => txt(a.item.regimeHoje, b.item.regimeHoje),
    quantidade: (a, b) => a.item.quantidade - b.item.quantidade,
    custo: (a, b) => (a.item.custo ?? -Infinity) - (b.item.custo ?? -Infinity),
    valor: (a, b) => a.item.valor - b.item.valor,
    credito_situacao: (a, b) => txt(a.item.situacao, b.item.situacao),
    credito: (a, b) => a.item.credito - b.item.credito,
    nota: (a, b) => txt(a.item.ultimaEntrada, b.item.ultimaEntrada),
  };
  const sinal = crescente ? 1 : -1;
  return [...linhas].sort((a, b) => sinal * por[coluna](a, b) || txt(a.item.codigo, b.item.codigo));
}

// ---------------------------------------------------------------- ajuste em massa

export type OrigemAjuste = "sugerido" | "digitado";
export interface AjusteNcm {
  uid: string; codigo: string; ean: string; descricao: string;
  ncmAntigo: string; ncmNovo: string;
  /** quantos outros cadastros usam o NCM novo, e de quantos */
  concordam: number; outros: number;
  origem: OrigemAjuste;
}

const ajusteDe = (l: LinhaConferencia, ncmNovo: string, origem: OrigemAjuste, refs: Map<string, RefNcm[]>): AjusteNcm => ({
  uid: l.item.uid, codigo: l.item.codigo, ean: l.item.ean, descricao: l.item.descricao,
  ncmAntigo: l.ncm || digitos(l.item.ncm), ncmNovo,
  concordam: (l.eanValido ? refs.get(l.eanValido) : undefined)?.find((r) => r.ncm === ncmNovo)?.qtd ?? 0,
  outros: l.outros, origem,
});

/**
 * Aprova o NCM sugerido das linhas marcadas. Ficam de fora as sem sugestão (sem referência ou
 * empate) e as que já estão com o NCM sugerido.
 */
export function aprovarSugeridos(marcadas: LinhaConferencia[], refs: Map<string, RefNcm[]>): { ajustes: AjusteNcm[]; semSugestao: number; jaIguais: number } {
  const ajustes: AjusteNcm[] = [];
  let semSugestao = 0, jaIguais = 0;
  for (const l of marcadas) {
    if (!l.sugerido) semSugestao += 1;
    else if (l.sugerido === l.ncm) jaIguais += 1;
    else ajustes.push(ajusteDe(l, l.sugerido, "sugerido", refs));
  }
  return { ajustes, semSugestao, jaIguais };
}

/** Aplica um NCM digitado às linhas marcadas; null quando o NCM não tem 8 dígitos válidos. */
export function aplicarDigitado(marcadas: LinhaConferencia[], ncmDigitado: string, refs: Map<string, RefNcm[]>): { ajustes: AjusteNcm[]; jaIguais: number } | null {
  const ncm = /^\d{8}$/.test(ncmDigitado.trim()) ? ncmValido(ncmDigitado) : null;
  if (!ncm) return null;
  const mudam = marcadas.filter((l) => l.ncm !== ncm);
  return { ajustes: mudam.map((l) => ajusteDe(l, ncm, "digitado", refs)), jaIguais: marcadas.length - mudam.length };
}

export const CABECALHO_AJUSTES = ["Código", "Código de barras", "Descrição", "NCM antigo", "NCM novo", "Cadastros que concordam", "Origem"] as const;

/** Aba de ajustes para a planilha. Código, código de barras e NCM saem como TEXTO, para não perder zeros. */
export function planilhaAjustes(ajustes: AjusteNcm[]): XLSX.WorkSheet {
  const texto = (v: string): XLSX.CellObject => ({ t: "s", v, z: "@" });
  const linhas: (XLSX.CellObject | string)[][] = ajustes.map((a) => [
    texto(a.codigo), texto(a.ean), a.descricao, texto(a.ncmAntigo), texto(a.ncmNovo),
    a.outros > 0 ? `${a.concordam} de ${a.outros}` : "Sem referência", a.origem === "sugerido" ? "Sugerido" : "Digitado",
  ]);
  const ws = XLSX.utils.aoa_to_sheet([[...CABECALHO_AJUSTES], ...linhas]);
  ws["!cols"] = [12, 18, 48, 12, 12, 24, 12].map((wch) => ({ wch }));
  return ws;
}
