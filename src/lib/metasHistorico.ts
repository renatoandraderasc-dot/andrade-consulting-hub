import { diasEntre, mesesDoIntervalo } from "../../supabase/functions/_shared/hubDados";

// ============================================================
// History of sales by department for Sugestão de Metas when the
// store cannot answer a whole year: one month at a time. A store
// that answers the month without the day column (DIRECTOR) is not
// asked again; its days come only from the single-day readings
// saved in the Hub (loaded in Conexões e Dados > Dados do cliente),
// because reading two years live would take hours.
// ============================================================

type Linha = Record<string, unknown>;
export interface LeitorHistorico {
  /** vendas por seção do mês, pedidas à loja (ou ao Hub quando já salvas) */
  periodo: (p: { inicio: string; fim: string }) => Promise<{ dados: Linha[]; falhou: boolean }>;
  /** dias únicos já salvos no Hub; dia ausente fica fora do mapa */
  diasSalvos: (dias: string[]) => Promise<Map<string, Linha[]>>;
}
export interface HistoricoMensal {
  dados: Linha[];
  diasFaltando: number;
  diasTotal: number;
  /** primeiro e último mês (AAAA-MM) com dia faltando */
  faltaDe: string | null;
  faltaAte: string | null;
  /** false quando a loja não devolve o período com a data de cada dia */
  respondePeriodo: boolean;
}

const temData = (l: Linha) => /^\d{4}-\d{2}-\d{2}/.test(String(l.data ?? l.DATA ?? l.dia ?? l.DIA ?? ""));

export async function historicoPorMes(intervalos: { inicio: string; fim: string }[], ler: LeitorHistorico): Promise<HistoricoMensal> {
  const meses = intervalos.flatMap((i) => mesesDoIntervalo(i.inicio, i.fim, i.fim)).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const out: HistoricoMensal = { dados: [], diasFaltando: 0, diasTotal: 0, faltaDe: null, faltaAte: null, respondePeriodo: true };
  for (const mes of meses) {
    const dias = diasEntre(mes.inicio, mes.fim);
    out.diasTotal += dias.length;
    if (out.respondePeriodo) {
      const r = await ler.periodo(mes);
      if (!r.falhou && r.dados.every(temData)) { out.dados.push(...r.dados); continue; }
      out.respondePeriodo = false;
    }
    const salvos = await ler.diasSalvos(dias);
    for (const dia of dias) {
      const linhas = salvos.get(dia);
      if (!linhas) {
        out.diasFaltando++;
        const chave = dia.slice(0, 7);
        if (!out.faltaDe || chave < out.faltaDe) out.faltaDe = chave;
        if (!out.faltaAte || chave > out.faltaAte) out.faltaAte = chave;
        continue;
      }
      for (const l of linhas) out.dados.push(temData(l) ? l : { ...l, data: dia });
    }
  }
  return out;
}

const mesBR = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
export function avisoHistorico(h: HistoricoMensal): string | null {
  if (!h.diasFaltando) return null;
  const onde = h.faltaDe === h.faltaAte ? `em ${mesBR(h.faltaDe!)}` : `entre ${mesBR(h.faltaDe!)} e ${mesBR(h.faltaAte!)}`;
  return `Histórico incompleto: faltam ${h.diasFaltando} de ${h.diasTotal} dias de vendas no Hub (${onde}). A sugestão usa só o que já está salvo. Carregue o restante em Conexões e Dados, no botão Dados do cliente.`;
}
