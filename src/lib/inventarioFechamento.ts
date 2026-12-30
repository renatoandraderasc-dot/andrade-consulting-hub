// Fechamento do Inventário de 31/12 para a contabilidade: crédito por departamento, total da
// empresa (soma das lojas) e controle mensal do uso das 12 parcelas. Regras puras, sem acesso à loja.
import { PARCELAS, type ItemInventario, type ResumoInventario } from "@/lib/inventarioAbertura";

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------- crédito por departamento

/** Aba do Excel: inventário e crédito de cada departamento, com a linha de total no fim. */
export function linhasDepartamento(itens: ItemInventario[]) {
  type Soma = { itens: number; valor: number; baseEleg: number; credEleg: number; baseConf: number; credConf: number };
  const zero = (): Soma => ({ itens: 0, valor: 0, baseEleg: 0, credEleg: 0, baseConf: 0, credConf: 0 });
  const porDepto = new Map<string, Soma>();
  const total = zero();
  for (const i of itens) {
    if (i.valor <= 0) continue;
    const d = porDepto.get(i.m1) ?? porDepto.set(i.m1, zero()).get(i.m1)!;
    for (const s of [d, total]) {
      s.itens += 1; s.valor += i.valor;
      if (i.situacao === "ELEGIVEL") { s.baseEleg += i.base; s.credEleg += i.credito; }
      if (i.situacao === "CONFERIR") { s.baseConf += i.base; s.credConf += i.credito; }
    }
  }
  const linha = (nome: string, s: Soma) => ({
    "Departamento": nome, "Itens com estoque": s.itens, "Valor do inventário": r2(s.valor),
    "Base que gera crédito": r2(s.baseEleg), "Crédito (9,25%)": r2(s.credEleg), "Parcela (1/12)": r2(s.credEleg / PARCELAS),
    "Base a confirmar": r2(s.baseConf), "Crédito a confirmar": r2(s.credConf),
    "Valor sem crédito": r2(s.valor - s.baseEleg - s.baseConf),
  });
  const linhas = [...porDepto.entries()].sort((a, b) => b[1].credEleg + b[1].credConf - (a[1].credEleg + a[1].credConf) || b[1].valor - a[1].valor).map(([nome, s]) => linha(nome, s));
  if (linhas.length) linhas.push(linha("TOTAL", total));
  return linhas;
}

// ---------------------------------------------------------------- total da empresa

/** Uma loja da empresa: `resumo` fica nulo quando não há leitura salva da data. */
export interface LojaEmpresa {
  storeId: string;
  nome: string;
  resumo: ResumoInventario | null;
  /** quando a leitura foi salva no Hub */
  lidoEm: string | null;
  /** true = a leitura das notas de compra dessa loja não está salva: o crédito não foi limitado às notas */
  semNotas: boolean;
}
export interface TotalEmpresa {
  lojas: number;
  comLeitura: number;
  itens: number;
  valorInventario: number;
  baseElegivel: number;
  creditoElegivel: number;
  /** soma das parcelas das lojas (cada loja escritura o próprio F150) */
  parcela: number;
  creditoConferir: number;
}

export function totalEmpresa(lojas: LojaEmpresa[]): TotalEmpresa {
  const t: TotalEmpresa = { lojas: lojas.length, comLeitura: 0, itens: 0, valorInventario: 0, baseElegivel: 0, creditoElegivel: 0, parcela: 0, creditoConferir: 0 };
  for (const l of lojas) {
    if (!l.resumo) continue;
    t.comLeitura += 1; t.itens += l.resumo.itensValorados;
    t.valorInventario += l.resumo.valorInventario; t.baseElegivel += l.resumo.baseElegivel;
    t.creditoElegivel += l.resumo.creditoElegivel; t.parcela += l.resumo.parcela; t.creditoConferir += l.resumo.creditoConferir;
  }
  for (const k of ["valorInventario", "baseElegivel", "creditoElegivel", "parcela", "creditoConferir"] as const) t[k] = r2(t[k]);
  return t;
}

/** Aba do Excel: uma linha por loja da empresa e o total. */
export function linhasEmpresa(lojas: LojaEmpresa[]) {
  const linha = (nome: string, r: Pick<ResumoInventario, "valorInventario" | "baseElegivel" | "creditoElegivel" | "parcela" | "creditoConferir"> & { itens: number }, obs: string) => ({
    "Loja": nome, "Itens com estoque": r.itens, "Valor do inventário": r.valorInventario, "Base que gera crédito": r.baseElegivel,
    "Crédito (9,25%)": r.creditoElegivel, "Parcela (1/12)": r.parcela, "Crédito a confirmar": r.creditoConferir, "Observação": obs,
  });
  const linhas: Record<string, unknown>[] = lojas.map((l) => l.resumo
    ? linha(l.nome, { ...l.resumo, itens: l.resumo.itensValorados }, l.semNotas ? "Sem a leitura das notas de compra: crédito não limitado às notas" : "")
    : { "Loja": l.nome, "Observação": "Sem leitura salva desta data: fora do total" });
  const t = totalEmpresa(lojas);
  if (t.comLeitura) linhas.push(linha("TOTAL DA EMPRESA", t, t.comLeitura < t.lojas ? `Soma de ${t.comLeitura} de ${t.lojas} lojas` : ""));
  return linhas;
}

// ---------------------------------------------------------------- controle mensal do crédito

/** Meses em que o F150 pode ser escriturado (NT EFD-Contribuições 013/2026): janeiro a junho de 2027. */
export const MESES_APROPRIACAO = ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"] as const;

export interface LancamentoMes { utilizado: number | null; obs: string }
export interface ControleCredito {
  /** mês (AAAA-MM) da escrituração em que o F150 entrou */
  mesApropriacao: string;
  /** crédito escriturado no F150 (as 12 parcelas somadas); fica fixo depois de escriturado */
  creditoApropriado: number;
  /** data do inventário que serviu de base (31/12/2026 ou 28/02/2027) */
  dataInventario: string;
  /** uso informado em cada mês, pela chave AAAA-MM */
  meses: Record<string, LancamentoMes>;
}
export const controleVazio = (): ControleCredito => ({ mesApropriacao: MESES_APROPRIACAO[0], creditoApropriado: 0, dataInventario: "", meses: {} });

/** Lê o controle salvo (banco ou navegador) sem confiar no formato. */
export function lerControle(bruto: unknown): ControleCredito {
  const c = controleVazio();
  if (!bruto || typeof bruto !== "object") return c;
  const o = bruto as Record<string, unknown>;
  if (typeof o.mesApropriacao === "string" && (MESES_APROPRIACAO as readonly string[]).includes(o.mesApropriacao)) c.mesApropriacao = o.mesApropriacao;
  const cred = Number(o.creditoApropriado);
  if (Number.isFinite(cred) && cred > 0) c.creditoApropriado = r2(cred);
  if (typeof o.dataInventario === "string") c.dataInventario = o.dataInventario;
  if (o.meses && typeof o.meses === "object") {
    for (const [mes, v] of Object.entries(o.meses as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}$/.test(mes) || !v || typeof v !== "object") continue;
      const l = v as Record<string, unknown>;
      const u = l.utilizado === null || l.utilizado === undefined || l.utilizado === "" ? null : Number(l.utilizado);
      c.meses[mes] = { utilizado: u !== null && Number.isFinite(u) && u >= 0 ? r2(u) : null, obs: typeof l.obs === "string" ? l.obs : "" };
    }
  }
  return c;
}

/** Os 12 meses de uso: começam no mês seguinte ao da escrituração (parcelas mensais e sucessivas). */
export function mesesDeUso(mesApropriacao: string): string[] {
  const [a, m] = mesApropriacao.split("-").map(Number);
  return Array.from({ length: PARCELAS }, (_, k) => {
    const d = new Date(Date.UTC(a, m - 1 + k + 1, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export interface LinhaControle {
  mes: string;
  parcela: number;
  utilizado: number | null;
  /** utilizado − parcela; nulo enquanto o mês não foi informado */
  diferenca: number | null;
  /** crédito apropriado menos tudo o que foi utilizado até este mês */
  saldo: number;
  obs: string;
}
export interface ResumoControle {
  linhas: LinhaControle[];
  totalUtilizado: number;
  saldo: number;
  /** soma das parcelas dos meses já informados menos o utilizado neles (positivo = ficou crédito sem usar) */
  naoUtilizado: number;
  mesesInformados: number;
}

/** Monta as 12 linhas: parcelas iguais, com os centavos da divisão na última. */
export function montarControle(c: ControleCredito): ResumoControle {
  const parcela = Math.floor((c.creditoApropriado / PARCELAS) * 100) / 100;
  let acumulado = 0; let previstoInformado = 0; let informados = 0;
  const linhas = mesesDeUso(c.mesApropriacao).map((mes, k) => {
    const p = k === PARCELAS - 1 ? r2(c.creditoApropriado - parcela * (PARCELAS - 1)) : parcela;
    const l = c.meses[mes];
    const utilizado = l?.utilizado ?? null;
    if (utilizado !== null) { acumulado += utilizado; previstoInformado += p; informados += 1; }
    return { mes, parcela: p, utilizado, diferenca: utilizado === null ? null : r2(utilizado - p), saldo: r2(c.creditoApropriado - acumulado), obs: l?.obs ?? "" };
  });
  return { linhas, totalUtilizado: r2(acumulado), saldo: r2(c.creditoApropriado - acumulado), naoUtilizado: r2(previstoInformado - acumulado), mesesInformados: informados };
}

const NOMES_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const nomeMes = (mes: string) => `${NOMES_MES[Number(mes.slice(5, 7)) - 1] ?? mes.slice(5, 7)}/${mes.slice(0, 4)}`;

/** Aba do Excel: o controle mês a mês. */
export function linhasControle(c: ControleCredito) {
  const r = montarControle(c);
  const n = (v: number | null) => (v === null ? "" : v);
  const linhas: Record<string, unknown>[] = r.linhas.map((l, k) => ({
    "Parcela": `${k + 1}/${PARCELAS}`, "Mês": nomeMes(l.mes), "Parcela prevista": l.parcela, "Utilizado": n(l.utilizado),
    "Diferença": n(l.diferenca), "Saldo a utilizar": l.saldo, "Observação": l.obs,
  }));
  linhas.push({ "Parcela": "TOTAL", "Mês": "", "Parcela prevista": c.creditoApropriado, "Utilizado": r.totalUtilizado, "Diferença": "", "Saldo a utilizar": r.saldo, "Observação": "" });
  return linhas;
}
