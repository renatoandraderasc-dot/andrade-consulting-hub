// Estudo do crédito de CBS sobre o estoque (PDF da tela Inventário de 31/12).
// Só organiza, para apresentação, os itens e o resumo que a tela já calculou: nenhuma regra de
// crédito nasce aqui. Os totais vêm do resumo da tela, para o PDF e os cartões baterem sempre.
import { ALIQUOTA_CREDITO, PARCELAS, NOME_SITUACAO, naListaFechada, type ItemInventario, type ResumoInventario, type Situacao } from "@/lib/inventarioAbertura";

export const LIMITE_LISTA = 5;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Valor, em módulo, do saldo negativo de um item (zero quando o item não tem custo). */
export const valorNegativo = (i: ItemInventario) => (i.quantidade < 0 && i.custo !== null ? r2(Math.abs(i.quantidade) * i.custo) : 0);

/** Itens com saldo positivo, do maior valor para o menor. */
export function candidatosContar(itens: ItemInventario[]): ItemInventario[] {
  return itens.filter((i) => i.quantidade > 0 && i.valor > 0).sort((a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao, "pt-BR"));
}
/** Itens com saldo negativo, do maior valor em módulo para o menor. */
export function candidatosNegativos(itens: ItemInventario[]): ItemInventario[] {
  return itens.filter((i) => i.quantidade < 0).sort((a, b) => valorNegativo(b) - valorNegativo(a) || a.quantidade - b.quantidade || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

/**
 * Lista do diálogo: os primeiros da ordem até completar o limite de marcados. Um produto desmarcado
 * continua na lista (para poder voltar) e o próximo da ordem entra no lugar dele.
 */
export function listaComEscolha(candidatos: ItemInventario[], ocultos: ReadonlySet<string>, limite = LIMITE_LISTA) {
  const linhas: { item: ItemInventario; marcado: boolean }[] = [];
  const visiveis: ItemInventario[] = [];
  for (const item of candidatos) {
    if (visiveis.length >= limite) break;
    const marcado = !ocultos.has(item.uid);
    linhas.push({ item, marcado });
    if (marcado) visiveis.push(item);
  }
  return { linhas, visiveis };
}

export type GrupoSituacao = "ZERO" | "NORMAL" | "INDUSTRIA" | "OUTROS";
export const NOME_GRUPO_SITUACAO: Record<GrupoSituacao, string> = {
  ZERO: "Alíquota zero", NORMAL: "Tributação normal", INDUSTRIA: "Imposto pago na indústria", OUTROS: "Outros",
};
const grupoDe = (i: ItemInventario): GrupoSituacao =>
  i.regimeHoje === "ZERO" ? "ZERO" : i.regimeHoje === "TRIBUTADO" ? "NORMAL" : i.regimeHoje === "MONOFASICO" || i.regimeHoje === "ST" ? "INDUSTRIA" : "OUTROS";

export interface LinhaSituacao { grupo: GrupoSituacao; nome: string; itens: number; valor: number; parte: number; motivo: string }
export interface GrupoCredito { chave: "CIGARROS" | "HIGIENE" | "DEMAIS" | "CONFIRMAR"; nome: string; credito: number; itens: number }

export interface EstudoCredito {
  loja: string;
  /** data da posição consultada (AAAA-MM-DD) */
  data: string;
  /** data oficial do inventário a que a posição se refere */
  dataInventario: string;
  consultadoEm: string | null;
  regimeNome: string;
  criterioValor: string;
  quantidadeNome: string;
  semCredito: boolean;
  resumo: ResumoInventario;
  itensPositivos: number;
  /** parte do valor do estoque que gera crédito (0 a 1) */
  parteCredito: number;
  situacoes: LinhaSituacao[];
  maioresCreditos: ItemInventario[];
  grupos: GrupoCredito[];
  departamentos: { nome: string; valor: number; parte: number }[];
  maiorDepartamento: { nome: string; valor: number; parte: number } | null;
  contar: ItemInventario[];
  negativos: ItemInventario[];
  valorNegativos: number;
  semNotaValor: number;
  notaMaisAntiga: string;
}

export interface OpcoesEstudo {
  loja: string; data: string; dataInventario: string; consultadoEm: string | null;
  regimeNome: string; criterioValor: string; quantidadeNome: string; semCredito: boolean;
  /** linhas escolhidas no diálogo; desmarcar esconde a linha e não muda nenhum total */
  contar: ItemInventario[]; negativos: ItemInventario[];
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function montarEstudo(itens: ItemInventario[], resumo: ResumoInventario, o: OpcoesEstudo): EstudoCredito {
  const total = resumo.valorInventario;
  const parte = (v: number) => (total > 0 ? v / total : 0);

  // Situação de PIS/Cofins de hoje, só dos itens que compõem o valor do inventário.
  const acum = new Map<GrupoSituacao, { itens: number; valor: number; baseElegivel: number; motivos: Map<string, number> }>();
  const porDepto = new Map<string, number>();
  const grupos: Record<GrupoCredito["chave"], GrupoCredito> = {
    CIGARROS: { chave: "CIGARROS", nome: "Cigarros", credito: 0, itens: 0 },
    HIGIENE: { chave: "HIGIENE", nome: "Higiene, perfumaria e similares", credito: 0, itens: 0 },
    DEMAIS: { chave: "DEMAIS", nome: "Demais mercadorias", credito: 0, itens: 0 },
    CONFIRMAR: { chave: "CONFIRMAR", nome: "A confirmar", credito: 0, itens: 0 },
  };
  let valorNegativos = 0, semNotaValor = 0, notaMaisAntiga = "", itensPositivos = 0;
  const data = (d: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (!notaMaisAntiga || d < notaMaisAntiga)) notaMaisAntiga = d; };

  for (const i of itens) {
    if (i.quantidade > 0) itensPositivos += 1;
    if (i.quantidade < 0) valorNegativos += valorNegativo(i);
    if (i.quantidade > 0 && !i.ultimaNota) semNotaValor += i.valor;
    data(i.ultimaEntrada);
    for (const u of i.notas) data(u.data);
    if (i.valor > 0) {
      const g = grupoDe(i);
      const a = acum.get(g) ?? acum.set(g, { itens: 0, valor: 0, baseElegivel: 0, motivos: new Map() }).get(g)!;
      a.itens += 1; a.valor += i.valor;
      if (i.situacao === "ELEGIVEL") a.baseElegivel += i.base;
      const chave = `${i.situacao}|${i.motivo.split(";")[0].trim()}`;
      a.motivos.set(chave, (a.motivos.get(chave) ?? 0) + i.valor);
      porDepto.set(i.m1, (porDepto.get(i.m1) ?? 0) + i.valor);
    }
    if (i.credito > 0 && i.situacao !== "FORA") {
      const lista = i.situacao === "ELEGIVEL" ? naListaFechada(i.ncm) : null;
      const g = grupos[i.situacao === "CONFERIR" ? "CONFIRMAR" : lista === "cigarros" ? "CIGARROS" : lista ? "HIGIENE" : "DEMAIS"];
      g.credito += i.credito; g.itens += 1;
    }
  }

  const situacoes: LinhaSituacao[] = (["ZERO", "NORMAL", "INDUSTRIA", "OUTROS"] as GrupoSituacao[]).map((g) => {
    const a = acum.get(g);
    if (!a) return { grupo: g, nome: NOME_GRUPO_SITUACAO[g], itens: 0, valor: 0, parte: 0, motivo: "Nenhum item com valor nesta situação" };
    // O motivo é o que a tela já deu à maior parte do valor do grupo, então acompanha o regime escolhido.
    const [principal] = [...a.motivos.entries()].sort((x, y) => y[1] - x[1])[0];
    const [sit, texto] = [principal.slice(0, principal.indexOf("|")) as Situacao, principal.slice(principal.indexOf("|") + 1)];
    const base = r2(a.baseElegivel);
    const misto = base > 0 && base < r2(a.valor) - 0.005 ? ` Gera crédito sobre ${brl(base)} deste grupo.` : "";
    return { grupo: g, nome: NOME_GRUPO_SITUACAO[g], itens: a.itens, valor: r2(a.valor), parte: parte(a.valor), motivo: `${NOME_SITUACAO[sit]}. ${texto}.${misto}` };
  });

  const deptos = [...porDepto.entries()].map(([nome, valor]) => ({ nome, valor: r2(valor), parte: parte(valor) })).sort((a, b) => b.valor - a.valor);
  const outros = deptos.slice(11).reduce((s, d) => s + d.valor, 0);
  const departamentos = deptos.slice(0, 11);
  if (deptos.length > 11) departamentos.push({ nome: `Outros (${deptos.length - 11})`, valor: r2(outros), parte: parte(outros) });

  return {
    loja: o.loja, data: o.data, dataInventario: o.dataInventario, consultadoEm: o.consultadoEm,
    regimeNome: o.regimeNome, criterioValor: o.criterioValor, quantidadeNome: o.quantidadeNome, semCredito: o.semCredito,
    resumo, itensPositivos, parteCredito: parte(resumo.baseElegivel), situacoes,
    maioresCreditos: itens.filter((i) => i.credito > 0 && i.situacao !== "FORA").sort((a, b) => b.credito - a.credito || b.valor - a.valor).slice(0, 10),
    grupos: Object.values(grupos).map((g) => ({ ...g, credito: r2(g.credito) })),
    departamentos, maiorDepartamento: deptos[0] ?? null,
    contar: o.contar, negativos: o.negativos,
    valorNegativos: r2(valorNegativos), semNotaValor: r2(semNotaValor), notaMaisAntiga,
  };
}

export { ALIQUOTA_CREDITO, PARCELAS };
