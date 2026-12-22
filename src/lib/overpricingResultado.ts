// Resultado de uma campanha do Overpricing: compara a venda dos produtos da campanha com o mesmo
// fim de semana do mes (1o, 2o, 3o...) nos meses anteriores. Conta pura, sem banco e sem rede.

/** Linha da consulta overpricing_vendas da ponte (venda por produto e por dia). */
export interface VendaDia { codigo: string; data: string; quantidade: number; valor: number; custo: number; valorCustoAtual?: number }
export interface ItemCampanha { codigo: string; descricao: string | null; preco_original: number; preco_programado: number }
export interface Periodo { inicio: string; fim: string }
export interface PeriodoNomeado extends Periodo { rotulo: string; /** rotulo curto para grafico: "dez · 18 a 20/12" */ curto: string; campanha: boolean }

export const MESES_BASE = 3;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const somarDias = (d: string, n: number) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const diasEntre = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86400000);
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Dia que da o numero do fim de semana: o primeiro sabado dentro do periodo; sem sabado, o primeiro dia. */
function ancora(p: Periodo): string {
  for (let d = p.inicio; d <= p.fim; d = somarDias(d, 1)) if (utc(d).getUTCDay() === 6) return d;
  return p.inicio;
}

/**
 * A campanha e o mesmo periodo nos `meses` meses anteriores (mais recente primeiro): mesmo numero de
 * ordem do dia-ancora no mes (3o sabado -> 3o sabado) e mesma duracao. Mes sem a 5a ocorrencia usa a ultima.
 */
export function periodosComparacao(campanha: Periodo, meses = MESES_BASE): PeriodoNomeado[] {
  const a = ancora(campanha);
  const ordem = Math.ceil(Number(a.slice(8, 10)) / 7);
  const diaSemana = utc(a).getUTCDay();
  const antes = diasEntre(campanha.inicio, a);
  const duracao = diasEntre(campanha.inicio, campanha.fim);
  const fimDeSemana = diaSemana === 6;
  const nome = (ini: string, fim: string, ref: string, n: number) =>
    `${n}º ${fimDeSemana ? "fim de semana" : "período"} de ${MESES[Number(ref.slice(5, 7)) - 1]} (${dm(ini)} a ${dm(fim)})`;
  const curto = (ini: string, fim: string, ref: string) => `${MESES[Number(ref.slice(5, 7)) - 1]} · ${ini.slice(5, 7) === fim.slice(5, 7) ? ini.slice(8, 10) : dm(ini)} a ${dm(fim)}`;
  const lista: PeriodoNomeado[] = [{ ...campanha, rotulo: nome(campanha.inicio, campanha.fim, a, ordem), curto: curto(campanha.inicio, campanha.fim, a), campanha: true }];
  for (let k = 1; k <= meses; k++) {
    const m = new Date(Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1 - k, 1, 12));
    const ano = m.getUTCFullYear(), mes = m.getUTCMonth();
    const ocorrencias: string[] = [];
    for (let d = new Date(Date.UTC(ano, mes, 1, 12)); d.getUTCMonth() === mes; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() === diaSemana) ocorrencias.push(iso(d));
    const n = Math.min(ordem, ocorrencias.length);
    const ref = ocorrencias[n - 1];
    const inicio = somarDias(ref, -antes);
    const fim = somarDias(inicio, duracao);
    lista.push({ inicio, fim, rotulo: nome(inicio, fim, ref, n), curto: curto(inicio, fim, ref), campanha: false });
  }
  return lista;
}

export interface ResumoPeriodo {
  periodo: PeriodoNomeado;
  quantidade: number; faturamento: number; custo: number; lucro: number;
  /** lucro / faturamento, em %; null sem venda */
  margemPct: number | null;
  /** produtos diferentes vendidos */
  mix: number;
  /** cupons com pelo menos um produto da campanha; null quando nao foram lidos */
  cupons: number | null;
  /** parte da venda cujo custo veio do cadastro atual (cupom ainda sem custo gravado), em % */
  custoAtualPct: number;
}
export interface LinhaProduto {
  codigo: string; descricao: string | null; precoOriginal: number; precoProgramado: number;
  /** quantidade e faturamento por periodo, na ordem de `periodos` (a campanha e o primeiro) */
  quantidades: number[]; faturamentos: number[];
  qtdMedia: number; fatMedio: number;
  /** quanto entrou acima do preco original no que foi vendido na campanha */
  ganhoPreco: number;
  variacaoQtdPct: number | null;
}
export interface Resultado {
  periodos: ResumoPeriodo[];
  /** media dos periodos de comparacao que tiveram venda */
  media: { quantidade: number; faturamento: number; lucro: number; margemPct: number | null; mix: number; cupons: number | null; periodos: number };
  ganhoPreco: number;
  produtos: LinhaProduto[];
  totalProdutos: number;
}

/**
 * `vendas` traz todos os periodos misturados; cada linha cai no periodo da sua data.
 * `cupons[i]` = quantidade de cupons do periodo i (ou null). Periodo de comparacao sem venda fica fora da media.
 */
export function calcularResultado(itens: ItemCampanha[], vendas: VendaDia[], periodos: PeriodoNomeado[], cupons: (number | null)[] = []): Resultado {
  const codigos = new Set(itens.map((i) => String(i.codigo)));
  type Soma = { q: number; v: number; c: number };
  const mapas = periodos.map(() => new Map<string, Soma>());
  const custoAtual = periodos.map(() => 0);
  for (const l of vendas) {
    const cod = String(l.codigo);
    if (!codigos.has(cod)) continue;
    const d = String(l.data ?? "").slice(0, 10);
    const k = periodos.findIndex((p) => d >= p.inicio && d <= p.fim);
    if (k < 0) continue;
    const s = mapas[k].get(cod) ?? { q: 0, v: 0, c: 0 };
    s.q += Number(l.quantidade) || 0; s.v += Number(l.valor) || 0; s.c += Number(l.custo) || 0;
    mapas[k].set(cod, s);
    custoAtual[k] += Number(l.valorCustoAtual) || 0;
  }
  const resumos: ResumoPeriodo[] = periodos.map((periodo, k) => {
    let q = 0, v = 0, c = 0, mix = 0;
    for (const s of mapas[k].values()) { q += s.q; v += s.v; c += s.c; if (s.q > 0) mix++; }
    return {
      periodo, quantidade: r2(q), faturamento: r2(v), custo: r2(c), lucro: r2(v - c),
      margemPct: v > 0 ? r2(((v - c) / v) * 100) : null, mix, cupons: cupons[k] ?? null,
      custoAtualPct: v > 0 ? r2((custoAtual[k] / v) * 100) : 0,
    };
  });
  const base = resumos.map((r, k) => ({ r, k })).filter((x) => !x.r.periodo.campanha && x.r.faturamento > 0);
  const n = base.length;
  const med = (f: (r: ResumoPeriodo) => number) => (n ? r2(base.reduce((t, x) => t + f(x.r), 0) / n) : 0);
  const fatBase = base.reduce((t, x) => t + x.r.faturamento, 0), lucroBase = base.reduce((t, x) => t + x.r.lucro, 0);
  const comCupons = base.filter((x) => x.r.cupons !== null);
  const iCamp = periodos.findIndex((p) => p.campanha);
  const produtos: LinhaProduto[] = itens.map((i) => {
    const cod = String(i.codigo);
    const quantidades = mapas.map((m) => r2(m.get(cod)?.q ?? 0));
    const faturamentos = mapas.map((m) => r2(m.get(cod)?.v ?? 0));
    const qtdMedia = n ? r2(base.reduce((t, x) => t + quantidades[x.k], 0) / n) : 0;
    const fatMedio = n ? r2(base.reduce((t, x) => t + faturamentos[x.k], 0) / n) : 0;
    const qc = iCamp >= 0 ? quantidades[iCamp] : 0, vc = iCamp >= 0 ? faturamentos[iCamp] : 0;
    return {
      codigo: cod, descricao: i.descricao, precoOriginal: i.preco_original, precoProgramado: i.preco_programado,
      quantidades, faturamentos, qtdMedia, fatMedio,
      ganhoPreco: r2(vc - qc * i.preco_original),
      variacaoQtdPct: qtdMedia > 0 ? r2((qc / qtdMedia - 1) * 100) : null,
    };
  });
  return {
    periodos: resumos,
    media: {
      quantidade: med((r) => r.quantidade), faturamento: med((r) => r.faturamento), lucro: med((r) => r.lucro),
      margemPct: fatBase > 0 ? r2((lucroBase / fatBase) * 100) : null, mix: Math.round(med((r) => r.mix)),
      cupons: comCupons.length ? Math.round(comCupons.reduce((t, x) => t + (x.r.cupons ?? 0), 0) / comCupons.length) : null, periodos: n,
    },
    ganhoPreco: r2(produtos.reduce((t, p) => t + p.ganhoPreco, 0)),
    produtos: produtos.sort((a, b) => b.ganhoPreco - a.ganhoPreco),
    totalProdutos: itens.length,
  };
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const int = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const var_ = (a: number, b: number) => (b > 0 ? (a / b - 1) * 100 : null);

/** Resumo em frases, na ordem em que o gestor le: preco, faturamento, volume, margem, mix, cupons, destaques. */
export function resumoEmTexto(r: Resultado): string[] {
  const c = r.periodos.find((p) => p.periodo.campanha);
  if (!c) return [];
  const m = r.media;
  const f: string[] = [];
  f.push(`Ganho de preço: ${brl(r.ganhoPreco)}. É o que entrou acima do preço original nos produtos vendidos na campanha (venda menos quantidade × preço original).`);
  if (!m.periodos) { f.push("Nenhum dos meses anteriores teve venda desses produtos no mesmo período, então não há comparação."); return f; }
  const comp = `a média dos ${m.periodos} ${m.periodos === 1 ? "mês anterior" : "meses anteriores"}`;
  const vf = var_(c.faturamento, m.faturamento), vq = var_(c.quantidade, m.quantidade), vl = var_(c.lucro, m.lucro);
  if (vf !== null) f.push(`Faturamento desses produtos: ${brl(c.faturamento)}, contra ${brl(m.faturamento)} d${comp} (${pct(vf)}, ${c.faturamento >= m.faturamento ? "+" : ""}${brl(c.faturamento - m.faturamento)}).`);
  if (vq !== null) f.push(`Volume: ${int(c.quantidade)} unidades, contra ${int(m.quantidade)} (${pct(vq)}).${vq < 0 && vf !== null && vf >= 0 ? " Vendeu menos unidades, mas o preço maior compensou no faturamento." : vq < 0 ? " Vendeu menos unidades e o preço maior não compensou no faturamento." : ""}`);
  if (c.margemPct !== null && m.margemPct !== null) {
    f.push(`Margem: ${c.margemPct.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%, contra ${m.margemPct.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}% (${(c.margemPct - m.margemPct > 0 ? "+" : "")}${(c.margemPct - m.margemPct).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} p.p.). Lucro bruto de ${brl(c.lucro)}, contra ${brl(m.lucro)}${vl !== null ? ` (${pct(vl)})` : ""}.`);
    if (c.custoAtualPct > 20) f.push(`Atenção na margem: ${c.custoAtualPct.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% da venda da campanha ainda não tinha custo gravado no cupom; nesses itens foi usado o custo atual do cadastro.`);
  }
  f.push(`Mix: ${int(c.mix)} produtos diferentes vendidos de ${int(r.totalProdutos)} da campanha, contra ${int(m.mix)} em média.`);
  if (c.cupons !== null && m.cupons !== null) {
    const vc = var_(c.cupons, m.cupons);
    f.push(`Cupons com esses produtos: ${int(c.cupons)}, contra ${int(m.cupons)} em média${vc !== null ? ` (${pct(vc)})` : ""}.`);
  }
  const ganhos = r.produtos.filter((p) => p.ganhoPreco > 0).slice(0, 5);
  if (ganhos.length) f.push(`Maiores ganhos de preço: ${ganhos.map((p) => `${p.descricao ?? p.codigo} (${brl(p.ganhoPreco)})`).join("; ")}.`);
  const iCamp = r.periodos.findIndex((p) => p.periodo.campanha);
  const quedas = r.produtos.filter((p) => p.qtdMedia >= 3 && p.variacaoQtdPct !== null && p.variacaoQtdPct <= -30)
    .sort((a, b) => (a.quantidades[iCamp] - a.qtdMedia) * a.precoOriginal - (b.quantidades[iCamp] - b.qtdMedia) * b.precoOriginal).slice(0, 5);
  if (quedas.length) f.push(`Maiores quedas de volume: ${quedas.map((p) => `${p.descricao ?? p.codigo} (${int(p.quantidades[iCamp])} un contra ${int(p.qtdMedia)}, ${pct(p.variacaoQtdPct!)})`).join("; ")}.`);
  f.push("Os meses anteriores são semanas comuns. Em datas como Natal e Réveillon a venda muda por si só; por isso o ganho de preço é o número mais firme e os demais são referência.");
  return f;
}
