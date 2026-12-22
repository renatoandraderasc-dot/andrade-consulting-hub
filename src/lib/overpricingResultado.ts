// Resultado de uma campanha do Overpricing: compara a venda dos produtos durante a campanha com a
// media dos mesmos dias da semana nas semanas anteriores. Conta pura, sem banco e sem rede.

/** Linha da consulta overpricing_vendas da ponte (venda por produto e por dia). */
export interface VendaDia { codigo: string; data: string; quantidade: number; valor: number; custo: number }
export interface ItemCampanha { codigo: string; descricao: string | null; preco_original: number; preco_programado: number }
export interface Periodo { inicio: string; fim: string }

export const SEMANAS_BASE = 4;
const somarDias = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Os mesmos dias da semana da campanha, nas `semanas` semanas anteriores (mais recente primeiro). */
export function periodosBase(campanha: Periodo, semanas = SEMANAS_BASE): Periodo[] {
  const r: Periodo[] = [];
  for (let k = 1; k <= semanas; k++) r.push({ inicio: somarDias(campanha.inicio, -7 * k), fim: somarDias(campanha.fim, -7 * k) });
  return r;
}

export interface LinhaResultado {
  codigo: string; descricao: string | null; precoOriginal: number; precoProgramado: number;
  qtdCampanha: number; valorCampanha: number; lucroCampanha: number;
  /** media por periodo de comparacao */
  qtdBase: number; valorBase: number; lucroBase: number;
  /** quanto entrou acima do preco original no que foi vendido: valor vendido - quantidade x preco original */
  ganhoPreco: number;
  /** quanto a variacao de quantidade representa em venda, ao preco original */
  efeitoVolume: number;
  variacaoQtdPct: number | null;
}
export interface Resultado {
  linhas: LinhaResultado[];
  total: { produtos: number; comVenda: number; qtdCampanha: number; qtdBase: number; valorCampanha: number; valorBase: number; lucroCampanha: number; lucroBase: number; ganhoPreco: number; efeitoVolume: number };
  /** periodos de comparacao que tiveram alguma venda desses produtos (os outros nao entram na media) */
  periodosComVenda: number;
}

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const dia = (v: string) => String(v ?? "").slice(0, 10);

/**
 * `vendas` traz a campanha e os periodos de comparacao misturados; cada linha cai no periodo da sua data.
 * Periodo de comparacao sem nenhuma venda dos produtos (loja fechada, dado ausente) fica fora da media.
 */
export function calcularResultado(itens: ItemCampanha[], vendas: VendaDia[], campanha: Periodo, base: Periodo[]): Resultado {
  const codigos = new Set(itens.map((i) => String(i.codigo)));
  const dentro = (d: string, p: Periodo) => d >= p.inicio && d <= p.fim;
  type Soma = { q: number; v: number; c: number };
  const zero = (): Soma => ({ q: 0, v: 0, c: 0 });
  const camp = new Map<string, Soma>();
  const porBase = base.map(() => new Map<string, Soma>());
  for (const l of vendas) {
    const cod = String(l.codigo);
    if (!codigos.has(cod)) continue;
    const d = dia(l.data);
    const alvo = dentro(d, campanha) ? camp : porBase[base.findIndex((p) => dentro(d, p))];
    if (!alvo) continue;
    const s = alvo.get(cod) ?? zero();
    s.q += Number(l.quantidade) || 0; s.v += Number(l.valor) || 0; s.c += Number(l.custo) || 0;
    alvo.set(cod, s);
  }
  const validos = porBase.filter((m) => m.size > 0);
  const n = validos.length;
  const linhas: LinhaResultado[] = itens.map((i) => {
    const cod = String(i.codigo);
    const c = camp.get(cod) ?? zero();
    const b = zero();
    for (const m of validos) { const s = m.get(cod); if (s) { b.q += s.q; b.v += s.v; b.c += s.c; } }
    const qb = n ? b.q / n : 0, vb = n ? b.v / n : 0, lb = n ? (b.v - b.c) / n : 0;
    return {
      codigo: cod, descricao: i.descricao, precoOriginal: i.preco_original, precoProgramado: i.preco_programado,
      qtdCampanha: r2(c.q), valorCampanha: r2(c.v), lucroCampanha: r2(c.v - c.c),
      qtdBase: r2(qb), valorBase: r2(vb), lucroBase: r2(lb),
      ganhoPreco: r2(c.v - c.q * i.preco_original),
      efeitoVolume: r2((c.q - qb) * i.preco_original),
      variacaoQtdPct: qb > 0 ? r2((c.q / qb - 1) * 100) : null,
    };
  });
  const soma = (f: (l: LinhaResultado) => number) => r2(linhas.reduce((t, l) => t + f(l), 0));
  return {
    linhas: linhas.sort((a, b) => b.ganhoPreco - a.ganhoPreco),
    total: {
      produtos: linhas.length, comVenda: linhas.filter((l) => l.qtdCampanha > 0).length,
      qtdCampanha: soma((l) => l.qtdCampanha), qtdBase: soma((l) => l.qtdBase),
      valorCampanha: soma((l) => l.valorCampanha), valorBase: soma((l) => l.valorBase),
      lucroCampanha: soma((l) => l.lucroCampanha), lucroBase: soma((l) => l.lucroBase),
      ganhoPreco: soma((l) => l.ganhoPreco), efeitoVolume: soma((l) => l.efeitoVolume),
    },
    periodosComVenda: n,
  };
}
