// "Encarte do mês" da Sugestão de Encarte: as opções vêm do Calendário Promocional
// da própria loja; o calendário geral só aparece quando a loja ainda não tem o dela.

export interface CampanhaLoja {
  id: string;
  nome: string;
  data_inicio: string;
  data_fim: string;
  agv_pct: number | null;
  destaque: boolean;
}

export interface Periodo { inicio: string; fim: string }

const paraData = (iso: string) => new Date(`${iso}T12:00:00Z`);
const paraIso = (d: Date) => d.toISOString().slice(0, 10);
const somar = (iso: string, dias: number) => {
  const d = paraData(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return paraIso(d);
};
const domingo = (iso: string) => paraData(iso).getUTCDay() === 0;
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Loja que fecha no domingo: o encarte que terminaria no domingo termina no sábado e o que
 * começaria no domingo começa na segunda. Devolve null quando o período era só o domingo.
 */
export function ajustarDomingo(inicio: string, fim: string, fechaDomingo: boolean): Periodo | null {
  if (!inicio || !fim) return null;
  if (!fechaDomingo) return { inicio, fim };
  const i = domingo(inicio) ? somar(inicio, 1) : inicio;
  const f = domingo(fim) ? somar(fim, -1) : fim;
  return i <= f ? { inicio: i, fim: f } : null;
}

/** Faixa do encarte pela cor da campanha no calendário da loja: destaque é vermelho. */
export const faixaDaCampanha = (destaque: boolean) => (destaque ? "vermelho" : "amarelo");

export interface OpcaoEncarte {
  id: string;
  nome: string;
  tipo_faixa: string;
  agv_pct: number | null;
  inicio: string;
  fim: string;
  rotulo: string;
}

/** Campanhas da loja com nome, já com as datas ajustadas; a que cai só no domingo sai da lista. */
export function opcoesDaLoja(campanhas: CampanhaLoja[], fechaDomingo: boolean): OpcaoEncarte[] {
  return campanhas
    .filter((c) => c.nome.trim())
    .map((c) => ({ c, p: ajustarDomingo(c.data_inicio, c.data_fim, fechaDomingo) }))
    .filter((x): x is { c: CampanhaLoja; p: Periodo } => !!x.p)
    .sort((a, b) => a.p.inicio.localeCompare(b.p.inicio))
    .map(({ c, p }) => {
      const faixa = faixaDaCampanha(c.destaque);
      const datas = p.inicio === p.fim ? br(p.inicio) : `${br(p.inicio)} a ${br(p.fim)}`;
      const agv = c.agv_pct != null ? ` · AGV ${Number(c.agv_pct).toLocaleString("pt-BR")}%` : "";
      return {
        id: c.id, nome: c.nome.trim(), tipo_faixa: faixa, agv_pct: c.agv_pct, inicio: p.inicio, fim: p.fim,
        rotulo: `${datas} · ${c.nome.trim()}${agv} · faixa ${faixa === "vermelho" ? "Vermelho" : "Amarelo"}`,
      };
    });
}

/** Campanha da loja que cobre a data de início de um encarte já gravado. */
export function campanhaDoPeriodo(opcoes: OpcaoEncarte[], inicio: string | null | undefined): OpcaoEncarte | null {
  if (!inicio) return null;
  return opcoes.find((o) => o.inicio <= inicio && inicio <= o.fim) ?? null;
}
