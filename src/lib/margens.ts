// Margens (/precificacao/margens): leitura dos relatórios `margem_sobre_venda`
// e `margem_fim_de_semana`. Regras puras, para a tela filtrar e recalcular sem
// consultar a loja de novo.
import { pick } from "@/lib/pick";
import { numeroOuNulo, verdadeiro } from "@/lib/oportunidadeFestas";

const texto = (v: unknown) => String(v ?? "").trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const chave = (v: unknown) => semAcento(texto(v)).toUpperCase();

export function contemBusca(busca: string, ...campos: string[]): boolean {
  const termo = chave(busca);
  return !termo || campos.some((c) => chave(c).includes(termo));
}

// ---------------- Aba 1: margem sobre venda ----------------

export const SITUACOES = ["OK", "EM OFERTA", "CUSTO ZERADO", "MARGEM NEGATIVA"] as const;

export interface ItemMargemVenda {
  uid: string;
  loja: string;
  codigo: string;
  ean: string;
  descricao: string;
  departamento: string;
  custo: number | null;
  precoVenda: number | null;
  margemCadastrada: number | null;
  markupVigente: number | null;
  margemVendaVigente: number | null;
  emOferta: boolean;
  precoOferta: number | null;
  ultimaVenda: string;
  situacao: string;
}

export function normalizarMargemVenda(dados: unknown[]): ItemMargemVenda[] {
  const saida: ItemMargemVenda[] = [];
  (dados || []).forEach((l, i) => {
    if (!l || typeof l !== "object") return;
    const codigo = texto(pick(l, "codigo", "id_produto", "codigo_produto"));
    const descricao = texto(pick(l, "descricao", "descricaocompleta", "produto"));
    if (!codigo && !descricao) return;
    const loja = texto(pick(l, "loja", "id_loja"));
    saida.push({
      uid: `${loja}|${codigo}|${i}`,
      loja, codigo, descricao,
      ean: texto(pick(l, "codigo_barras", "ean", "codigobarras")),
      departamento: texto(pick(l, "departamento")) || "SEM DEPARTAMENTO",
      custo: numeroOuNulo(pick(l, "custo")),
      precoVenda: numeroOuNulo(pick(l, "preco_venda", "preco")),
      margemCadastrada: numeroOuNulo(pick(l, "margem_cadastrada")),
      markupVigente: numeroOuNulo(pick(l, "markup_vigente")),
      margemVendaVigente: numeroOuNulo(pick(l, "margem_venda_vigente")),
      emOferta: verdadeiro(pick(l, "em_oferta")),
      precoOferta: numeroOuNulo(pick(l, "preco_oferta")),
      ultimaVenda: texto(pick(l, "ultima_venda")),
      situacao: chave(pick(l, "situacao")),
    });
  });
  return saida;
}

export interface FiltrosMargemVenda { busca: string; departamentos: string[]; situacoes: string[] }

export function filtrarMargemVenda(itens: ItemMargemVenda[], f: FiltrosMargemVenda): ItemMargemVenda[] {
  return itens.filter((i) =>
    (f.departamentos.length === 0 || f.departamentos.includes(i.departamento))
    && (f.situacoes.length === 0 || f.situacoes.includes(i.situacao))
    && contemBusca(f.busca, i.descricao, i.codigo, i.ean));
}

export function resumirMargemVenda(itens: ItemMargemVenda[]) {
  const ok = itens.filter((i) => i.situacao === "OK" && i.margemVendaVigente !== null);
  return {
    itens: itens.length,
    // Média simples (não ponderada) dos itens em situação OK.
    margemMedia: ok.length ? ok.reduce((s, i) => s + (i.margemVendaVigente as number), 0) / ok.length : null,
    custoZerado: itens.filter((i) => i.situacao === "CUSTO ZERADO").length,
    margemNegativa: itens.filter((i) => i.situacao === "MARGEM NEGATIVA").length,
  };
}

export function exportarMargemVenda(itens: ItemMargemVenda[]) {
  return itens.map((i) => ({
    "Loja": i.loja,
    "Código": i.codigo,
    "Código de barras": i.ean,
    "Descrição": i.descricao,
    "Departamento": i.departamento,
    "Custo": i.custo,
    "Preço de venda": i.precoVenda,
    "Margem cadastrada (%)": i.margemCadastrada,
    "Markup vigente (%)": i.markupVigente,
    "Margem sobre venda vigente (%)": i.margemVendaVigente,
    "Em oferta": i.emOferta ? "SIM" : "NÃO",
    "Preço de oferta": i.precoOferta,
    "Última venda": i.ultimaVenda,
    "Situação": i.situacao,
  }));
}

// ---------------- Aba 2: fim de semana ----------------

export const DIAS_OPCOES = [30, 60, 90, 180] as const;
export const NIVEIS = ["B", "C", "D"] as const;
export type Nivel = (typeof NIVEIS)[number];

export const STATUS_FDS = ["Entra", "Avaliar", "Fora: em oferta", "Fora: item de oferta", "Fora: margem negativa"] as const;
export type StatusFds = (typeof STATUS_FDS)[number];

export interface ParametrosFds { pontos: Record<Nivel, number>; maxOferta: number }
export const PARAMETROS_PADRAO: ParametrosFds = { pontos: { B: 2, C: 3, D: 5 }, maxOferta: 20 };

export interface ItemFds {
  uid: string;
  loja: string;
  codigo: string;
  ean: string;
  descricao: string;
  departamento: string;
  curva: string;
  nivel: string;
  vendas: number | null;
  volume: number | null;
  diasComVenda: number | null;
  pctVendasEmOferta: number | null;
  custo: number | null;
  precoAtual: number | null;
  margemVendaAtual: number | null;
  emOferta: boolean;
}

export interface LinhaFds extends ItemFds {
  margemFds: number | null;
  precoFds: number | null;
  diferenca: number | null;
  diferencaPct: number | null;
  status: StatusFds;
}

export function normalizarFds(dados: unknown[]): ItemFds[] {
  const saida: ItemFds[] = [];
  (dados || []).forEach((l, i) => {
    if (!l || typeof l !== "object") return;
    const codigo = texto(pick(l, "codigo", "id_produto", "codigo_produto"));
    const descricao = texto(pick(l, "descricao", "descricaocompleta", "produto"));
    if (!codigo && !descricao) return;
    const loja = texto(pick(l, "loja", "id_loja"));
    const curva = chave(pick(l, "curva"));
    saida.push({
      uid: `${loja}|${codigo}|${i}`,
      loja, codigo, descricao, curva,
      nivel: curva.charAt(0),
      ean: texto(pick(l, "codigo_barras", "ean", "codigobarras")),
      departamento: texto(pick(l, "departamento")) || "SEM DEPARTAMENTO",
      vendas: numeroOuNulo(pick(l, "vendas")),
      volume: numeroOuNulo(pick(l, "volume")),
      diasComVenda: numeroOuNulo(pick(l, "dias_com_venda")),
      pctVendasEmOferta: numeroOuNulo(pick(l, "pct_vendas_em_oferta")),
      custo: numeroOuNulo(pick(l, "custo")),
      precoAtual: numeroOuNulo(pick(l, "preco_atual", "preco_venda")),
      margemVendaAtual: numeroOuNulo(pick(l, "margem_venda_atual")),
      emOferta: verdadeiro(pick(l, "em_oferta")),
    });
  });
  return saida;
}

/** Sobe para a próxima terminação ,x9: 5,43 vira 5,49. */
export function precoTerminacao9(preco: number): number {
  // O arredondamento prévio evita que 5,4 × 10 = 54,00000001 suba uma casa a mais.
  const decimos = Math.ceil(Math.round(preco * 10 * 1e6) / 1e6);
  return Math.round((decimos / 10 - 0.01) * 100) / 100;
}

export function calcularFds(item: ItemFds, p: ParametrosFds): LinhaFds {
  const pontos = (p.pontos as Record<string, number>)[item.nivel] ?? 0;
  const margemFds = item.margemVendaAtual === null ? null : item.margemVendaAtual + pontos;
  let precoFds: number | null = null;
  if (margemFds !== null && margemFds < 95 && item.custo !== null && item.custo > 0) {
    precoFds = precoTerminacao9(item.custo / (1 - margemFds / 100));
  }
  const diferenca = precoFds !== null && item.precoAtual !== null ? Math.round((precoFds - item.precoAtual) * 100) / 100 : null;
  const diferencaPct = diferenca !== null && item.precoAtual ? (diferenca / item.precoAtual) * 100 : null;
  let status: StatusFds;
  if (item.emOferta) status = "Fora: em oferta";
  else if ((item.pctVendasEmOferta ?? 0) > p.maxOferta) status = "Fora: item de oferta";
  else if (item.precoAtual !== null && item.custo !== null && item.precoAtual < item.custo) status = "Fora: margem negativa";
  else if (item.nivel === "C" || item.nivel === "D") status = "Entra";
  else status = "Avaliar";
  return { ...item, margemFds, precoFds, diferenca, diferencaPct, status };
}

/** A caixa vem marcada para "Entra"; a escolha manual do usuário prevalece. */
export function estaSelecionada(linha: LinhaFds, manuais: Map<string, boolean>): boolean {
  return manuais.get(linha.uid) ?? linha.status === "Entra";
}

/**
 * O que vai para o envio e a exportação: só o que está marcado e pertence aos
 * departamentos deixados no filtro. Tirar um departamento da tela tira os
 * produtos dele do envio; sem departamento escolhido, valem todos.
 */
export function selecionadasParaEnvio(linhas: LinhaFds[], manuais: Map<string, boolean>, departamentos: string[]): LinhaFds[] {
  return linhas.filter((l) => (departamentos.length === 0 || departamentos.includes(l.departamento)) && estaSelecionada(l, manuais));
}

export interface FiltrosFds { busca: string; departamentos: string[]; niveis: string[]; status: string[] }

export function filtrarFds(linhas: LinhaFds[], f: FiltrosFds): LinhaFds[] {
  return linhas.filter((i) =>
    (f.departamentos.length === 0 || f.departamentos.includes(i.departamento))
    // O filtro aceita a letra (B, C, D) ou a subcurva exata (B1 ... D4).
    && (f.niveis.length === 0 || f.niveis.includes(i.nivel) || f.niveis.includes(i.curva))
    && (f.status.length === 0 || f.status.includes(i.status))
    && contemBusca(f.busca, i.descricao, i.codigo, i.ean));
}

/** Ganho de um fim de semana: (preço novo − preço atual) × volume ÷ dias × 2. */
export function resumirFds(selecionadas: LinhaFds[], dias: number) {
  let ganho = 0;
  const aumentos: number[] = [];
  for (const l of selecionadas) {
    if (l.diferenca !== null && l.volume !== null && dias > 0) ganho += (l.diferenca * l.volume / dias) * 2;
    if (l.diferencaPct !== null) aumentos.push(l.diferencaPct);
  }
  return {
    itens: selecionadas.length,
    ganho,
    aumentoMedio: aumentos.length ? aumentos.reduce((s, v) => s + v, 0) / aumentos.length : null,
  };
}

export function exportarFds(selecionadas: LinhaFds[]) {
  return selecionadas.map((l) => ({
    "codigo": l.codigo,
    "codigo_barras": l.ean,
    "descricao": l.descricao,
    "preco_atual": l.precoAtual,
    "preco_fds": l.precoFds,
  }));
}
