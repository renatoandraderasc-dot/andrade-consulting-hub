import { pick } from "@/lib/pick";
import { rotuloItem, type Premissas } from "@/lib/saudeFinanceira";

// ============================================================
// Jornada financeira: leitura do relatorio jornada_financeira da
// ponte (linhas bloco / chave / rotulo / v1..v4) e as contas das
// seis etapas: resultado, destino do dinheiro, capital de giro,
// ponto de equilibrio, controladoria e plano de acao. Funcoes puras.
// ============================================================

export interface MesJornada {
  mes: string;
  venda: number; custo: number; taxa: number; cupons: number;
  compras: number; perda: number; linhasPerda: number;
  despesas: number; naturezas: number;
  pagar: number; prazo: number | null; titulos: number; baixados: number;
}
export interface DadosJornada {
  meses: MesJornada[];
  lojas: { loja: string; venda: number; custo: number }[];
  deptos: { nome: string; venda: number; custo: number; perda: number }[];
  credores: { nome: string; valor: number; titulos: number }[];
  credorTotal: number;
  despesas: { nome: string; valor: number; meses: number }[];
  crediario: { ano: string; saldo: number; vencido: number; titulos: number }[];
  estoque: { valor: number; produtos: number; negativos: number };
  recebimentos: { forma: string; valor: number }[];
}

export type Situacao = "ok" | "atencao" | "critico";

export interface AnaliseJornada {
  nMeses: number;
  venda: number; custo: number; taxa: number; lucroBruto: number; margem: number | null;
  cupons: number; ticket: number | null;
  piorMes: { mes: string; margem: number } | null;
  melhorMes: { mes: string; margem: number } | null;
  compras: number; compraSobreVenda: number | null;
  perda: number; perdaSobreLucro: number | null; piorMesPerda: { mes: string; perda: number } | null;
  credorPrincipal: { nome: string; participacao: number } | null;
  terceiros: number; terceirosPct: number | null;
  /** media dos ultimos meses (ate 3) */
  vendaMensal: number; cmvMensal: number; comprasMensal: number; taxaMensal: number;
  mesesComDespesa: string[];
  despesaLancadaMensal: number; despesaTotalMensal: number;
  resultadoMensal: number;
  pontoEquilibrio: number | null; folga: number | null;
  /** despesa nao lancada que zera o resultado na venda atual */
  limiteDespesaExtra: number | null;
  estoque: number; recebiveis: number; fornecedores: number; ncg: number; ncgSobreVenda: number | null;
  pme: number | null; pmr: number | null; pmp: number; ciclo: number | null; custoDoDia: number;
  crediarioAberto: number; crediarioVencido: number; crediarioAntigo: number;
  titulos: number; baixados: number; pctBaixa: number | null;
  ultimoMesComBaixa: string | null; mesesSemBaixa: number;
  situacoes: { resultado: Situacao; destino: Situacao; giro: Situacao; equilibrio: Situacao; controle: Situacao; plano: Situacao };
}

const numero = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? "").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const opcional = (v: unknown): number | null => (v === null || v === undefined || String(v).trim() === "" ? null : numero(v));
const texto = (v: unknown) => String(v ?? "").trim();
const norm = (v: unknown) => texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function lerJornada(linhas: unknown[]): DadosJornada {
  const meses = new Map<string, MesJornada>();
  const mes = (m: string): MesJornada => {
    let x = meses.get(m);
    if (!x) {
      x = { mes: m, venda: 0, custo: 0, taxa: 0, cupons: 0, compras: 0, perda: 0, linhasPerda: 0, despesas: 0, naturezas: 0, pagar: 0, prazo: null, titulos: 0, baixados: 0 };
      meses.set(m, x);
    }
    return x;
  };
  const d: DadosJornada = {
    meses: [], lojas: [], deptos: [], credores: [], credorTotal: 0, despesas: [], crediario: [],
    estoque: { valor: 0, produtos: 0, negativos: 0 }, recebimentos: [],
  };
  for (const l of linhas ?? []) {
    const bloco = texto(pick(l, "bloco")).toUpperCase();
    const chave = texto(pick(l, "chave"));
    const rotulo = texto(pick(l, "rotulo"));
    const v1 = numero(pick(l, "v1")), v2 = numero(pick(l, "v2")), v3 = numero(pick(l, "v3")), v4 = numero(pick(l, "v4"));
    if (bloco === "MES" && chave) { const x = mes(chave); x.venda += v1; x.custo += v2; x.taxa += v3; x.cupons += v4; }
    else if (bloco === "COMPRA_MES" && chave) mes(chave).compras += v1;
    else if (bloco === "PERDA_MES" && chave) { const x = mes(chave); x.perda += v1; x.linhasPerda += v4; }
    else if (bloco === "DESPESA_MES" && chave) { const x = mes(chave); x.despesas += v1; x.naturezas += v4; }
    else if (bloco === "PAGAR_MES" && chave) { const x = mes(chave); x.pagar += v1; x.prazo = opcional(pick(l, "v2")); x.titulos += v3; x.baixados += v4; }
    else if (bloco === "LOJA") d.lojas.push({ loja: chave, venda: v1, custo: v2 });
    else if (bloco === "DEPTO") d.deptos.push({ nome: rotulo || "Sem grupo", venda: v1, custo: v2, perda: v3 });
    else if (bloco === "CREDOR") d.credores.push({ nome: rotulo || "(sem nome)", valor: v1, titulos: v4 });
    else if (bloco === "CREDOR_TOTAL") d.credorTotal += v1;
    else if (bloco === "DESPESA") d.despesas.push({ nome: rotulo || "Sem natureza", valor: v1, meses: v4 });
    else if (bloco === "CREDIARIO") d.crediario.push({ ano: chave, saldo: v1, vencido: v2, titulos: v4 });
    else if (bloco === "ESTOQUE") d.estoque = { valor: v1, produtos: v3, negativos: v4 };
    else if (bloco === "RECEB") d.recebimentos.push({ forma: rotuloItem(rotulo) || "Outras formas", valor: v1 });
  }
  d.meses = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
  d.lojas.sort((a, b) => a.loja.localeCompare(b.loja));
  d.deptos.sort((a, b) => b.venda - a.venda);
  d.credores.sort((a, b) => b.valor - a.valor);
  d.despesas.sort((a, b) => b.valor - a.valor);
  d.crediario.sort((a, b) => a.ano.localeCompare(b.ano));
  d.recebimentos.sort((a, b) => b.valor - a.valor);
  return d;
}

const diasDaForma = (forma: string, p: Premissas): number => {
  const f = norm(forma);
  if (f.includes("credito")) return p.diasCredito;
  if (f.includes("debito")) return p.diasDebito;
  if (f.includes("terceiros")) return p.diasTerceiros;
  if (f.includes("carteira")) return p.diasCarteira;
  return 0;
};
const pior = (...s: Situacao[]): Situacao => (s.includes("critico") ? "critico" : s.includes("atencao") ? "atencao" : "ok");
const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

export function analisarJornada(d: DadosJornada, p: Premissas, anoBase: string): AnaliseJornada {
  const comVenda = d.meses.filter((m) => m.venda > 0);
  const nMeses = Math.max(1, comVenda.length);
  const soma = (f: (m: MesJornada) => number) => d.meses.reduce((s, m) => s + f(m), 0);
  const venda = soma((m) => m.venda), custo = soma((m) => m.custo), taxa = soma((m) => m.taxa);
  const lucroBruto = venda - custo;
  const margem = venda > 0 ? (lucroBruto / venda) * 100 : null;
  const cupons = soma((m) => m.cupons);
  const margens = comVenda.map((m) => ({ mes: m.mes, margem: ((m.venda - m.custo) / m.venda) * 100 }));
  const piorMes = margens.length ? margens.reduce((a, b) => (b.margem < a.margem ? b : a)) : null;
  const melhorMes = margens.length ? margens.reduce((a, b) => (b.margem > a.margem ? b : a)) : null;
  const compras = soma((m) => m.compras);
  const perda = soma((m) => m.perda);
  const comPerda = d.meses.filter((m) => m.perda > 0);
  const piorMesPerda = comPerda.length ? comPerda.reduce((a, b) => (b.perda > a.perda ? b : a)) : null;

  const recentes = comVenda.slice(-3);
  const vendaMensal = media(recentes.map((m) => m.venda));
  const cmvMensal = media(recentes.map((m) => m.custo));
  const comprasMensal = media(recentes.map((m) => m.compras));
  const taxaMensal = media(recentes.map((m) => m.taxa));

  // Despesa mensal: so os meses em que o lancamento parece completo (naturezas perto do maximo do periodo).
  const maxNat = Math.max(0, ...d.meses.map((m) => m.naturezas));
  const completos = d.meses.filter((m) => maxNat > 0 && m.naturezas >= maxNat * 0.6);
  const despesaLancadaMensal = media(completos.map((m) => m.despesas));
  const despesaTotalMensal = despesaLancadaMensal + p.despesaExtraMensal;
  const resultadoMensal = (lucroBruto + taxa) / nMeses - despesaTotalMensal;
  const pontoEquilibrio = margem !== null && margem > 0 ? Math.max(0, despesaTotalMensal - taxaMensal) / (margem / 100) : null;
  const folga = pontoEquilibrio !== null && vendaMensal > 0 ? ((vendaMensal - pontoEquilibrio) / vendaMensal) * 100 : null;
  const limiteDespesaExtra = margem !== null && margem > 0 ? vendaMensal * (margem / 100) + taxaMensal - despesaLancadaMensal : null;

  const recebidoMensal = d.recebimentos.reduce((s, r) => s + r.valor, 0) / nMeses;
  const recebiveis = d.recebimentos.reduce((s, r) => s + (r.valor / nMeses / 30) * diasDaForma(r.forma, p), 0);
  const comPrazo = d.meses.slice(-3).filter((m) => m.prazo !== null && m.pagar > 0);
  const pesoPrazo = comPrazo.reduce((s, m) => s + m.pagar, 0);
  const pmp = pesoPrazo > 0 ? comPrazo.reduce((s, m) => s + (m.prazo as number) * m.pagar, 0) / pesoPrazo : 0;
  const fornecedores = (comprasMensal / 30) * pmp;
  const custoDoDia = cmvMensal / 30;
  const pme = custoDoDia > 0 ? d.estoque.valor / custoDoDia : null;
  const pmr = recebidoMensal > 0 ? recebiveis / (recebidoMensal / 30) : null;
  const ciclo = pme !== null && pmr !== null ? pme + pmr - pmp : null;
  const ncg = d.estoque.valor + recebiveis - fornecedores;
  const ncgSobreVenda = vendaMensal > 0 ? (ncg / vendaMensal) * 100 : null;

  const crediarioAberto = d.crediario.reduce((s, c) => s + c.saldo, 0);
  const crediarioVencido = d.crediario.reduce((s, c) => s + c.vencido, 0);
  const crediarioAntigo = d.crediario.filter((c) => c.ano < anoBase).reduce((s, c) => s + c.vencido, 0);

  const comTitulo = d.meses.filter((m) => m.titulos > 0);
  const titulos = comTitulo.reduce((s, m) => s + m.titulos, 0);
  const baixados = comTitulo.reduce((s, m) => s + m.baixados, 0);
  const pctBaixa = titulos > 0 ? (baixados / titulos) * 100 : null;
  const comBaixa = comTitulo.filter((m) => m.baixados / m.titulos >= 0.5);
  const ultimoMesComBaixa = comBaixa.length ? comBaixa[comBaixa.length - 1].mes : null;
  let mesesSemBaixa = 0;
  for (let i = comTitulo.length - 1; i >= 0 && comTitulo[i].baixados === 0; i--) mesesSemBaixa++;

  const terceiros = d.recebimentos.filter((r) => norm(r.forma).includes("terceiros")).reduce((s, r) => s + r.valor, 0);
  const recebido = d.recebimentos.reduce((s, r) => s + r.valor, 0);
  const perdaSobreLucro = lucroBruto > 0 ? (perda / lucroBruto) * 100 : null;

  const resultado: Situacao = margem === null ? "atencao" : margem < 15 ? "critico" : margem < 25 ? "atencao" : "ok";
  const destino: Situacao = perdaSobreLucro === null ? "atencao" : perdaSobreLucro > 10 ? "critico" : perdaSobreLucro > 3 ? "atencao" : "ok";
  const giro: Situacao = ncgSobreVenda === null ? "atencao" : ncgSobreVenda > 100 ? "critico" : ncgSobreVenda > 60 ? "atencao" : "ok";
  const equilibrio: Situacao = folga === null ? "atencao" : folga < 0 ? "critico" : folga < 20 ? "atencao" : "ok";
  const controle: Situacao = mesesSemBaixa >= 3 ? "critico" : pctBaixa !== null && pctBaixa < 80 ? "atencao" : pctBaixa === null ? "atencao" : "ok";

  return {
    nMeses, venda, custo, taxa, lucroBruto, margem, cupons, ticket: cupons > 0 ? (venda + taxa) / cupons : null,
    piorMes, melhorMes, compras, compraSobreVenda: venda > 0 ? (compras / venda) * 100 : null,
    perda, perdaSobreLucro, piorMesPerda: piorMesPerda ? { mes: piorMesPerda.mes, perda: piorMesPerda.perda } : null,
    credorPrincipal: d.credores.length && d.credorTotal > 0 ? { nome: d.credores[0].nome, participacao: (d.credores[0].valor / d.credorTotal) * 100 } : null,
    terceiros, terceirosPct: recebido > 0 ? (terceiros / recebido) * 100 : null,
    vendaMensal, cmvMensal, comprasMensal, taxaMensal,
    mesesComDespesa: completos.map((m) => m.mes), despesaLancadaMensal, despesaTotalMensal, resultadoMensal,
    pontoEquilibrio, folga, limiteDespesaExtra,
    estoque: d.estoque.valor, recebiveis, fornecedores, ncg, ncgSobreVenda, pme, pmr, pmp, ciclo, custoDoDia,
    crediarioAberto, crediarioVencido, crediarioAntigo,
    titulos, baixados, pctBaixa, ultimoMesComBaixa, mesesSemBaixa,
    situacoes: { resultado, destino, giro, equilibrio, controle, plano: pior(resultado, destino, giro, equilibrio, controle) },
  };
}

/** Periodo padrao: os 12 meses fechados antes do mes de `hoje` (AAAA-MM-DD). */
export function periodoPadrao(hoje: string): { inicio: string; fim: string } {
  const [a, m] = hoje.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m - 1, 0));
  const inicio = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() - 11, 1));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { inicio: iso(inicio), fim: iso(fim) };
}
