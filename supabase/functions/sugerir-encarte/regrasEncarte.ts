// ============================================================================================
// regrasEncarte.ts  ->  supabase/functions/sugerir-encarte/regrasEncarte.ts
// Regras de selecao do encarte que nao dependem de banco nem de rede (funcoes puras):
//   - periodo do encarte (semana x fim de semana)
//   - regras de produto por texto: nunca entra / so na semana / so no fim de semana
//   - nao repetir o que saiu em outros encartes (por codigo ou por marca + tipo), olhando
//     tambem os encartes ja montados para depois
//   - corte de giro para a capa
//   - agenda: proximo periodo de um encarte recorrente e o dia de gerar o rascunho
// ============================================================================================
import { atendeObrigatoria, familiaMarcaTipo, semZeros } from "./respostaPromo.ts";

export type Periodo = "semana" | "fim_de_semana";
export type AcaoRegra = "nunca" | "so_semana" | "so_fim_de_semana";

export interface RegraProduto {
  nome: string;
  acao: AcaoRegra;
  face?: string | null;
  departamento?: string | null;
  termos: string[];
  exceto?: string[] | null;
}
export interface ProdutoRegra { descricao: string; secao?: string | null; departamento?: string | null }

const DIA = 86400000;
const ms = (dia: string) => Date.parse(`${dia.slice(0, 10)}T12:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const valido = (dia: string) => /^\d{4}-\d{2}-\d{2}/.test(dia ?? "") && !isNaN(ms(dia));
const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9]+/g, " ").trim();
const brData = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Encarte que pega sabado ou domingo e "fim de semana"; o resto e "semana". */
export function periodoDoEncarte(inicio: string, fim: string): Periodo {
  if (!valido(inicio)) return "semana";
  const ate = valido(fim) && ms(fim) >= ms(inicio) ? ms(fim) : ms(inicio);
  for (let t = ms(inicio), n = 0; t <= ate && n < 62; t += DIA, n++) {
    const d = new Date(t).getUTCDay();
    if (d === 0 || d === 6) return "fim_de_semana";
  }
  return "semana";
}

const mesmoDepartamento = (regra: string, ...nomes: (string | null | undefined)[]) => {
  const r = norm(regra);
  if (!r) return true;
  return nomes.some((n) => { const x = norm(n ?? ""); return !!x && (x.includes(r) || r.includes(x)); });
};

/**
 * A regra tira este produto desta face neste periodo?
 * `termos`: alternativas; em cada uma todas as palavras precisam estar na descricao.
 * Ex.: { nome: "Sal", acao: "nunca", termos: ["SAL REFINADO", "SAL FINO", "SAL GROSSO"] }
 *      { nome: "Figado", acao: "so_semana", departamento: "ACOUGUE", termos: ["FIGADO"] }
 */
export function regraBloqueia(regra: RegraProduto, p: ProdutoRegra, periodo: Periodo, face: string): boolean {
  if (regra.face && norm(regra.face) !== norm(face)) return false;
  if (regra.departamento && !mesmoDepartamento(regra.departamento, p.secao, p.departamento)) return false;
  if (!atendeObrigatoria(p.descricao, { termos: regra.termos, exceto: regra.exceto ?? [] })) return false;
  if (regra.acao === "nunca") return true;
  if (regra.acao === "so_semana") return periodo === "fim_de_semana";
  return periodo === "semana";
}

/** Primeira regra que bloqueia o produto, ou null. */
export function regraQueBloqueia(
  regras: RegraProduto[], p: ProdutoRegra, periodo: Periodo, face: string,
): RegraProduto | null {
  for (const r of regras) if (regraBloqueia(r, p, periodo, face)) return r;
  return null;
}

// ---------- nao repetir ---------------------------------------------------------------------

export interface ItemDeEncarte { codigo: string; descricao?: string | null; data_inicio: string; data_fim: string }
export interface OpcoesNaoRepetir {
  inicio: string;
  fim: string;
  /** dias para tras (e para frente, quando `futuros`) a partir do encarte que esta sendo montado */
  janelaDias: number;
  futuros: boolean;
  criterio: "codigo" | "marca_tipo";
}
export interface BloqueioRepeticao { codigos: Map<string, string>; familias: Map<string, string> }

/**
 * Monta o que nao pode repetir. `itens` sao os produtos dos OUTROS encartes da loja (aprovados,
 * rascunhos e importados), nunca os do proprio encarte. O valor guardado e o motivo, pronto para
 * a tela: "saiu de 11/12 a 13/12" ou "esta no encarte de 22/12 a 24/12".
 */
export function bloqueioNaoRepetir(itens: ItemDeEncarte[], o: OpcoesNaoRepetir): BloqueioRepeticao {
  const b: BloqueioRepeticao = { codigos: new Map(), familias: new Map() };
  if (!valido(o.inicio)) return b;
  const ini = ms(o.inicio), fim = valido(o.fim) ? ms(o.fim) : ini, janela = Math.max(0, o.janelaDias) * DIA;
  for (const it of itens) {
    if (!valido(it.data_inicio) || !valido(it.data_fim)) continue;
    const a = ms(it.data_inicio), z = ms(it.data_fim);
    const depois = a > fim;
    if (depois ? !(o.futuros && a <= fim + janela) : z < ini - janela) continue;
    const motivo = `${depois ? "está no encarte de" : "saiu de"} ${brData(it.data_inicio)} a ${brData(it.data_fim)}`;
    const cod = semZeros(String(it.codigo ?? ""));
    if (cod && !b.codigos.has(cod)) b.codigos.set(cod, motivo);
    if (o.criterio === "marca_tipo") {
      const f = familiaMarcaTipo(it.descricao ?? "");
      if (f && !b.familias.has(f)) b.familias.set(f, motivo);
    }
  }
  return b;
}

/** Motivo do bloqueio (texto) ou null quando o produto esta livre. */
export function motivoRepeticao(b: BloqueioRepeticao, codigo: string, descricao: string): string | null {
  const porCodigo = b.codigos.get(semZeros(String(codigo ?? "")));
  if (porCodigo) return porCodigo;
  if (!b.familias.size) return null;
  const f = familiaMarcaTipo(descricao ?? "");
  const porFamilia = f ? b.familias.get(f) : undefined;
  return porFamilia ? `mesma marca e tipo: ${porFamilia}` : null;
}

// ---------- capa ----------------------------------------------------------------------------

/**
 * Menor venda que ainda coloca o produto entre os `topPct`% de maior venda da lista.
 * 0 = sem corte (percentual nulo, 100 ou lista sem venda).
 */
export function corteGiroCapa(giros: number[], topPct: number | null | undefined): number {
  const pct = Number(topPct);
  if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return 0;
  const ordenado = giros.filter((g) => Number.isFinite(g) && g > 0).sort((a, b) => b - a);
  if (!ordenado.length) return 0;
  return ordenado[Math.max(0, Math.ceil(ordenado.length * pct / 100) - 1)];
}
export const passaCorteCapa = (giro: number, corte: number) => corte <= 0 || giro >= corte;

// ---------- agenda --------------------------------------------------------------------------

/**
 * Proxima ocorrencia de um encarte recorrente a partir de `hoje` (inclusive).
 * Dias da semana: 0 = domingo ... 6 = sabado. Sexta a domingo = (5, 0).
 */
export function proximoPeriodo(hoje: string, diaInicio: number, diaFim: number): { inicio: string; fim: string } | null {
  if (!valido(hoje) || ![diaInicio, diaFim].every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null;
  let t = ms(hoje);
  while (new Date(t).getUTCDay() !== diaInicio) t += DIA;
  let z = t;
  while (new Date(z).getUTCDay() !== diaFim) z += DIA;
  return { inicio: iso(t), fim: iso(z) };
}

/** Hoje ja e dia de gerar o rascunho do encarte que comeca em `inicio`? */
export function diaDeGerar(hoje: string, inicio: string, diasAntes: number): boolean {
  if (!valido(hoje) || !valido(inicio)) return false;
  const faltam = Math.round((ms(inicio) - ms(hoje)) / DIA);
  return faltam >= 0 && faltam <= Math.max(0, diasAntes);
}
