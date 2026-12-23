import { fmtMargem } from "./formatoMargem";

export const CAMPOS_DIARIOS = ["meta_vendas", "realizado_vendas", "meta_lucro", "realizado_lucro", "meta_margem_pct", "realizado_margem_pct", "meta_volume", "realizado_volume", "meta_mix", "realizado_mix"];
export const CAMPOS_MENSAIS = ["faturamento", "margem", "meta_faturamento", "clientes", "ticket_medio"];
export type TipoAjuste = "diario" | "mensal" | "relatorio";
export interface LinhaAjuste {
  id: string | number;
  indice?: number;
  rotulo?: string;
  detalhe?: string;
  valores?: Record<string, unknown>;
  params?: Record<string, unknown>;
  linhas?: number;
  token: string;
  protegido?: boolean;
  ajuste_manual?: boolean;
}
export interface PaginaAjustes { rows: LinhaAjuste[]; total: number }

export function camposAjustaveis(tipo: TipoAjuste, valores: Record<string, unknown>): string[] {
  if (tipo !== "relatorio") return (tipo === "diario" ? CAMPOS_DIARIOS : CAMPOS_MENSAIS).filter((k) => k in valores);
  return Object.keys(valores).filter((k) => {
    const v = valores[k];
    return !/(codigo|cod_|^cod$|ean|gtin|^id$|_id$|referencia|ncm|cfop|cst|cest|aliquota|data|loja|secao|departamento)/i.test(k)
      && (typeof v === "number" && Number.isFinite(v) || typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v));
  });
}
export function numeroAjuste(texto: string): number {
  const v = texto.trim();
  if (!/^-?\d+(?:[.,]\d+)?$/.test(v)) throw new Error("Informe um número, como 1234,56, sem separador de milhares.");
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Error("Valor fora do limite permitido.");
  return n;
}
export const nomeCampoAjuste = (c: string) => c.replace(/_/g, " ").replace(/pct$/, "(%)").replace(/^./, (v) => v.toUpperCase());
export function valorAjuste(c: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (/margem/i.test(c)) return fmtMargem(Number(v));
  return Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}
export function rotuloAjuste(l: LinhaAjuste): string {
  if (l.rotulo) return [l.rotulo, l.detalhe].filter(Boolean).join(" · ");
  if (l.params) return `${l.params.inicio ?? l.params.data ?? ""} a ${l.params.fim ?? l.params.data ?? ""} · ${l.linhas ?? 0} linhas · leitura ${l.id}`;
  const v = l.valores ?? {};
  const identidade = [v.descricao, v.produto, v.nome, v.departamento, v.secao, v.codigo, v.ean].filter((x) => typeof x === "string" || typeof x === "number").join(" · ");
  return `${identidade || "Item"} · linha ${(l.indice ?? 0) + 1}`;
}