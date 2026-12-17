// Oportunidade de Festas: leitura do relatório `oportunidade_festas`.
// Regras puras (sem acesso à loja) para a tela poder filtrar, somar e
// selecionar sem refazer a consulta.
import { pick } from "@/lib/pick";
import { mercadologicoNivel1, mercadologicoNivel2, mercadologicoNivel3 } from "@/lib/mercadologico";

export const CENARIOS = [3, 5, 8, 10] as const;
export type Cenario = (typeof CENARIOS)[number];

export const PRIORIDADES = ["ALTA", "MEDIA", "ANALISAR"] as const;

export interface CenarioValores {
  preco: number | null;
  aumentoReal: number | null;
  margemProjetada: number | null;
  ganhoBruto: number | null;
}

export interface ItemFesta {
  uid: string;
  codigo: string;
  ean: string;
  descricao: string;
  m1: string;
  m2: string;
  m3: string;
  idFamilia: string;
  familia: string;
  itensFamilia: number;
  precosDistintosFamilia: number;
  classificacao: string;
  prioridade: string;
  termo: string;
  statusHistorico: string;
  qtdBase: number | null;
  qtdFestas: number | null;
  crescimentoVolume: number | null;
  faturamentoFestivo: number | null;
  estoque: number | null;
  cobertura: number | null;
  custo: number | null;
  precoAtual: number | null;
  margemAtual: number | null;
  emOferta: boolean;
  precoOferta: number | null;
  ofertaAte: string;
  cenarios: Record<Cenario, CenarioValores>;
}

/** Número vindo da loja; vazio continua vazio (nunca vira zero). */
export function numeroOuNulo(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[R$%\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const texto = (v: unknown) => String(v ?? "").trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const maiusculo = (v: unknown) => semAcento(texto(v)).toUpperCase();

export function verdadeiro(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return ["S", "SIM", "T", "TRUE", "1", "Y", "YES"].includes(maiusculo(v));
}

export function normalizarItens(dados: unknown[]): ItemFesta[] {
  const saida: ItemFesta[] = [];
  (dados || []).forEach((l, i) => {
    if (!l || typeof l !== "object") return;
    const codigo = texto(pick(l, "id_produto", "codigo", "codigo_produto"));
    const descricao = texto(pick(l, "descricaocompleta", "descricao", "produto"));
    if (!codigo && !descricao) return;
    const idFamiliaBruto = texto(pick(l, "id_familia"));
    const idFamilia = idFamiliaBruto && idFamiliaBruto !== "0" ? idFamiliaBruto : "";
    const cenarios = {} as Record<Cenario, CenarioValores>;
    for (const c of CENARIOS) {
      cenarios[c] = {
        preco: numeroOuNulo(pick(l, `preco_${c}`)),
        aumentoReal: numeroOuNulo(pick(l, `aumento_real_${c}`)),
        margemProjetada: numeroOuNulo(pick(l, `margem_projetada_${c}`)),
        ganhoBruto: numeroOuNulo(pick(l, `ganho_bruto_${c}`)),
      };
    }
    saida.push({
      uid: `${texto(pick(l, "id_loja"))}|${codigo}|${i}`,
      codigo,
      ean: texto(pick(l, "codigo_barras", "ean", "barras")),
      descricao,
      m1: mercadologicoNivel1(l) || "SEM MERCADOLÓGICO",
      m2: mercadologicoNivel2(l),
      m3: mercadologicoNivel3(l),
      idFamilia,
      familia: idFamilia ? texto(pick(l, "familia")) || `Família ${idFamilia}` : "",
      itensFamilia: numeroOuNulo(pick(l, "itens_familia")) ?? 0,
      precosDistintosFamilia: numeroOuNulo(pick(l, "precos_distintos_familia")) ?? 0,
      classificacao: texto(pick(l, "classificacao_produto")),
      prioridade: maiusculo(pick(l, "prioridade_analise")),
      termo: texto(pick(l, "termo_estrategico")),
      statusHistorico: maiusculo(pick(l, "status_historico")),
      qtdBase: numeroOuNulo(pick(l, "quantidade_base")),
      qtdFestas: numeroOuNulo(pick(l, "quantidade_festiva")),
      crescimentoVolume: numeroOuNulo(pick(l, "crescimento_volume")),
      faturamentoFestivo: numeroOuNulo(pick(l, "faturamento_festivo")),
      estoque: numeroOuNulo(pick(l, "estoque_atual")),
      cobertura: numeroOuNulo(pick(l, "cobertura_dias")),
      custo: numeroOuNulo(pick(l, "custo_atual")),
      precoAtual: numeroOuNulo(pick(l, "preco_atual")),
      margemAtual: numeroOuNulo(pick(l, "margem_atual")),
      emOferta: verdadeiro(pick(l, "em_oferta_hoje")),
      precoOferta: numeroOuNulo(pick(l, "preco_oferta")),
      ofertaAte: texto(pick(l, "oferta_ate")).slice(0, 10),
      cenarios,
    });
  });
  return saida;
}

export interface FiltrosFesta {
  prioridade: string;
  classificacao: string;
  m1: string;
  m2: string;
  m3: string;
  familia: string;
  esconderOferta: boolean;
  soComEstoque: boolean;
  busca: string;
}

export const TODOS = "__all__";

export const filtrosIniciais: FiltrosFesta = {
  prioridade: TODOS, classificacao: TODOS, m1: TODOS, m2: TODOS, m3: TODOS, familia: TODOS,
  esconderOferta: false, soComEstoque: false, busca: "",
};

export function filtrarItens(itens: ItemFesta[], f: FiltrosFesta): ItemFesta[] {
  const termo = semAcento(f.busca.trim()).toLowerCase();
  return itens.filter((i) => {
    if (f.prioridade !== TODOS && i.prioridade !== f.prioridade) return false;
    if (f.classificacao !== TODOS && i.classificacao !== f.classificacao) return false;
    if (f.m1 !== TODOS && i.m1 !== f.m1) return false;
    if (f.m2 !== TODOS && i.m2 !== f.m2) return false;
    if (f.m3 !== TODOS && i.m3 !== f.m3) return false;
    if (f.familia !== TODOS && i.idFamilia !== f.familia) return false;
    if (f.esconderOferta && i.emOferta) return false;
    if (f.soComEstoque && !((i.estoque ?? 0) > 0)) return false;
    if (termo && !(semAcento(i.descricao).toLowerCase().includes(termo) || i.codigo.includes(termo) || i.ean.includes(termo))) return false;
    return true;
  });
}

export interface ResumoFesta {
  itens: number;
  alta: number;
  ganhoBruto: number;
  margemAtualMedia: number | null;
  margemProjetadaMedia: number | null;
}

/** Médias de margem ponderadas pelo faturamento do período de festas. */
export function resumir(itens: ItemFesta[], cenario: Cenario): ResumoFesta {
  let ganho = 0, pesoAtual = 0, somaAtual = 0, pesoProj = 0, somaProj = 0, alta = 0;
  for (const i of itens) {
    if (i.prioridade === "ALTA") alta += 1;
    ganho += i.cenarios[cenario].ganhoBruto ?? 0;
    const peso = i.faturamentoFestivo ?? 0;
    if (peso <= 0) continue;
    if (i.margemAtual !== null) { pesoAtual += peso; somaAtual += i.margemAtual * peso; }
    const proj = i.cenarios[cenario].margemProjetada;
    if (proj !== null) { pesoProj += peso; somaProj += proj * peso; }
  }
  return {
    itens: itens.length,
    alta,
    ganhoBruto: ganho,
    margemAtualMedia: pesoAtual > 0 ? somaAtual / pesoAtual : null,
    margemProjetadaMedia: pesoProj > 0 ? somaProj / pesoProj : null,
  };
}

export function ganhoPorMercadologico(itens: ItemFesta[], cenario: Cenario): { nome: string; ganho: number }[] {
  const mapa = new Map<string, number>();
  for (const i of itens) mapa.set(i.m1, (mapa.get(i.m1) ?? 0) + (i.cenarios[cenario].ganhoBruto ?? 0));
  return [...mapa.entries()].map(([nome, ganho]) => ({ nome, ganho })).sort((a, b) => b.ganho - a.ganho);
}

const ordemPrioridade = (p: string) => {
  const i = (PRIORIDADES as readonly string[]).indexOf(p);
  return i === -1 ? PRIORIDADES.length : i;
};

/** Ordem padrão: prioridade (ALTA, MEDIA, ANALISAR) e depois maior ganho bruto. */
export function ordenarPadrao(itens: ItemFesta[], cenario: Cenario): ItemFesta[] {
  return [...itens].sort((a, b) =>
    ordemPrioridade(a.prioridade) - ordemPrioridade(b.prioridade)
    || (b.cenarios[cenario].ganhoBruto ?? -Infinity) - (a.cenarios[cenario].ganhoBruto ?? -Infinity)
    || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

export type ColunaOrdem =
  | "codigo" | "ean" | "descricao" | "m1" | "m2" | "m3" | "familia" | "prioridade" | "classificacao"
  | "statusHistorico" | "qtdBase" | "qtdFestas" | "crescimentoVolume" | "estoque" | "cobertura" | "custo"
  | "precoAtual" | "margemAtual" | "preco" | "aumentoReal" | "margemProjetada" | "ganhoBruto";

const valorOrdem = (i: ItemFesta, col: ColunaOrdem, cenario: Cenario): string | number | null => {
  if (col === "prioridade") return ordemPrioridade(i.prioridade);
  if (col === "preco" || col === "aumentoReal" || col === "margemProjetada" || col === "ganhoBruto") return i.cenarios[cenario][col];
  return i[col];
};

/** Ordena por uma coluna; valores vazios ficam sempre no fim. */
export function ordenarPor(itens: ItemFesta[], col: ColunaOrdem, dir: "asc" | "desc", cenario: Cenario): ItemFesta[] {
  const sinal = dir === "asc" ? 1 : -1;
  return [...itens].sort((a, b) => {
    const va = valorOrdem(a, col, cenario), vb = valorOrdem(b, col, cenario);
    const vazioA = va === null || va === "", vazioB = vb === null || vb === "";
    if (vazioA || vazioB) return vazioA === vazioB ? 0 : vazioA ? 1 : -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * sinal;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * sinal;
  });
}

export interface GrupoFamilia {
  idFamilia: string;
  nome: string;
  itens: ItemFesta[];
  ganhoBruto: number;
  precosDiferentes: boolean;
}

/** Junta os itens de cada família, mantendo a ordem em que a família aparece primeiro. */
export function agruparPorFamilia(itens: ItemFesta[], cenario: Cenario): { grupos: GrupoFamilia[]; avulsos: ItemFesta[] } {
  const mapa = new Map<string, GrupoFamilia>();
  const avulsos: ItemFesta[] = [];
  for (const i of itens) {
    if (!i.idFamilia) { avulsos.push(i); continue; }
    let g = mapa.get(i.idFamilia);
    if (!g) { g = { idFamilia: i.idFamilia, nome: i.familia, itens: [], ganhoBruto: 0, precosDiferentes: false }; mapa.set(i.idFamilia, g); }
    g.itens.push(i);
    g.ganhoBruto += i.cenarios[cenario].ganhoBruto ?? 0;
    if (i.precosDistintosFamilia > 1) g.precosDiferentes = true;
  }
  return { grupos: [...mapa.values()], avulsos };
}

/** Marcar ou desmarcar um item leva junto todos os itens da mesma família. */
export function alternarSelecao(selecionados: Set<string>, item: ItemFesta, todos: ItemFesta[], marcar: boolean): Set<string> {
  const alvo = item.idFamilia ? todos.filter((i) => i.idFamilia === item.idFamilia) : [item];
  const novo = new Set(selecionados);
  for (const i of alvo) { if (marcar) novo.add(i.uid); else novo.delete(i.uid); }
  return novo;
}

/**
 * O que vai para o envio e a exportação: só o que está marcado e pertence ao
 * mercadológico deixado no filtro. Trocar o departamento da tela tira do envio
 * os produtos marcados nos outros.
 */
export function selecionadosNoFiltro(itens: ItemFesta[], selecionados: Set<string>, f: Pick<FiltrosFesta, "m1" | "m2" | "m3">): ItemFesta[] {
  return itens.filter((i) => selecionados.has(i.uid)
    && (f.m1 === TODOS || i.m1 === f.m1) && (f.m2 === TODOS || i.m2 === f.m2) && (f.m3 === TODOS || i.m3 === f.m3));
}

export function linhasExportacao(itens: ItemFesta[], cenario: Cenario) {
  return itens.map((i) => ({
    "Código": i.codigo,
    "EAN": i.ean,
    "Descrição": i.descricao,
    "Preço atual": i.precoAtual,
    [`Preço novo (${cenario}%)`]: i.cenarios[cenario].preco,
  }));
}

/** Períodos padrão: base 08/11 a 19/11 e festas 20/12 a 31/12 do ano anterior. */
export function periodosPadrao(anoAtual: number) {
  const a = anoAtual - 1;
  return { inicioBase: `${a}-11-08`, fimBase: `${a}-11-19`, inicioFestivo: `${a}-12-20`, fimFestivo: `${a}-12-31` };
}
