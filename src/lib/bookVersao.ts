// Versões do Book: Proprietário mostra os valores; Equipe mostra apenas percentuais.
import { fraseResultado, nomeMes, comparar, type DefIndicador, type TipoValor } from "@/lib/book";
import { somarMeses } from "@/lib/carteira";

export type VersaoBook = "proprietario" | "equipe";
export const VERSOES: { value: VersaoBook; label: string }[] = [
  { value: "proprietario", label: "Proprietário (com valores)" },
  { value: "equipe", label: "Equipe (só %)" },
];
export const versaoValida = (v: string | null): VersaoBook => (v === "equipe" ? "equipe" : "proprietario");

/** Indicador que já é um percentual (margem, compras sobre vendas, ruptura) aparece nas duas versões. */
export const ehPercentual = (tipo: TipoValor) => tipo === "pp";

const dec1 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Título da página na Versão Equipe: a variação, sem o valor. */
export function fraseSemValor(def: DefIndicador, mes: string, atual: number | null, anterior: number | null): string {
  if (ehPercentual(def.tipo)) return fraseResultado(def, mes, atual, anterior);
  if (atual == null) return `${def.titulo}: dado ainda não sincronizado`;
  const antes = nomeMes(somarMeses(mes, -1));
  const d = comparar(def, atual, anterior).delta;
  if (d == null) return `${def.titulo} de ${nomeMes(mes)}: sem histórico de ${antes} para comparar`;
  if (Math.abs(d) < 0.05) return `${def.titulo} ficou estável contra ${antes}`;
  return `${def.titulo} ${d > 0 ? "subiu" : "caiu"} ${dec1(Math.abs(d))}% contra ${antes}`;
}

/** Quanto um valor representa de uma base, em % (base = 100%). Sem base, null. */
export const indice = (valor: number | null, base: number | null): number | null =>
  valor == null || !base ? null : (valor / base) * 100;

/** Troca valores em reais escritos nos textos (insights e plano) para não aparecerem na Versão Equipe. */
export const ocultarValores = (texto: string): string =>
  texto.replace(/R\$\s*\d[\d.]*(,\d+)?(\s*(mil|milh[ãa]o|milh[õo]es|mi|k)\b)?/gi, "R$ •••");
