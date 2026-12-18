// Filtros da tabela da Nova Programacao do Overpricing e correcao dos produtos com aviso.
// Nao muda as regras de aviso: usa avisoItem/avisoFamilia de overpricing.ts.
import { avisoItem, curvaEfetiva, r2, type ConfigOverpricing, type Familia, type ItemRascunho } from "@/lib/overpricing";

export interface FiltroRascunho {
  /** codigo, descricao ou barras */
  busca: string;
  /** mercadologico de nivel 1; "" = todos */
  departamento: string;
  /** letras da curva (A, B, C, D); vazio = todas */
  classes: string[];
  /** subcurva exata (A1 a D4 ou SV); "" = todas */
  subcurva: string;
  soComAviso: boolean;
}
export const FILTRO_VAZIO: FiltroRascunho = { busca: "", departamento: "", classes: [], subcurva: "", soComAviso: false };

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Departamentos (mercadologico 1) presentes na lista, em ordem alfabetica. */
export function departamentosDoRascunho(itens: ItemRascunho[]): string[] {
  return [...new Set(itens.map((i) => i.m1.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** So muda o que aparece na tabela: a campanha continua com todos os produtos da lista. */
export function filtrarRascunho(
  itens: ItemRascunho[], familias: Map<string, Familia>, f: FiltroRascunho, temAviso: (i: ItemRascunho) => unknown,
): ItemRascunho[] {
  const termo = semAcento(f.busca);
  return itens.filter((i) => {
    if (f.departamento && i.m1.trim() !== f.departamento) return false;
    const curva = curvaEfetiva(i, familias);
    if (f.classes.length && !f.classes.includes(curva[0])) return false;
    if (f.subcurva && curva !== f.subcurva) return false;
    if (f.soComAviso && !temAviso(i)) return false;
    if (termo && !semAcento(`${i.codigo} ${i.descricao} ${i.ean}`).includes(termo)) return false;
    return true;
  });
}

/**
 * Preco mais proximo do programado que passa nas regras da loja (acima do atual, dentro do limite de
 * reajuste e da faixa de margem). null = ja esta certo, ou nenhum preco resolve (produto protegido,
 * codigo ou preco invalido, margem minima acima do limite): nesses casos so resta tirar o produto.
 */
export function precoPermitido(i: ItemRascunho, cfg: ConfigOverpricing): number | null {
  if (avisoItem(i, cfg, "original") === null) return null;
  if (!(i.precoAtual > 0)) return null;
  const precoDaMargem = (m: number) => (i.custo !== null && i.custo > 0 && m < 100 ? i.custo / (1 - m / 100) : null);
  let teto = Math.floor(i.precoAtual * (1 + cfg.limite_reajuste_pct / 100) * 100 + 1e-6) / 100;
  let piso = r2(i.precoAtual + 0.01);
  const max = cfg.margem_maxima_pct === null ? null : precoDaMargem(cfg.margem_maxima_pct);
  if (max !== null) teto = Math.min(teto, Math.floor(max * 100 + 1e-6) / 100);
  const min = cfg.margem_minima_pct === null ? null : precoDaMargem(cfg.margem_minima_pct);
  if (min !== null) piso = Math.max(piso, Math.ceil(min * 100 - 1e-6) / 100);
  if (piso > teto) return null;
  const alvo = r2(Math.min(teto, Math.max(piso, i.precoProgramado > 0 ? i.precoProgramado : teto)));
  return avisoItem({ ...i, precoProgramado: alvo }, cfg, "original") === null ? alvo : null;
}
