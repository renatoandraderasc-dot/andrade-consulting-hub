/** Regras da Carteira: meses, variações, semáforos e situação geral. Sem acesso a banco. */

export type Cor = "verde" | "ambar" | "vermelho" | "cinza";
export type Situacao = "saudavel" | "atencao" | "critica" | "sem_historico";

export const SITUACOES: { value: Situacao; label: string }[] = [
  { value: "saudavel", label: "Saudável" },
  { value: "atencao", label: "Atenção" },
  { value: "critica", label: "Crítica" },
  { value: "sem_historico", label: "Sem histórico" },
];

const p2 = (n: number) => String(n).padStart(2, "0");

/** Último mês fechado (AAAA-MM) no fuso de Brasília. */
export function ultimoMesFechado(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" })
    .formatToParts(agora);
  const ano = Number(partes.find((p) => p.type === "year")!.value);
  const mes = Number(partes.find((p) => p.type === "month")!.value);
  return somarMeses(`${ano}-${p2(mes)}`, -1);
}

export function somarMeses(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${p2((total % 12) + 1)}`;
}

export const mesValido = (mes: string | null): mes is string => !!mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

/** Primeiro e último dia do mês, em AAAA-MM-DD, sem conversão de fuso. */
export function limitesMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { ano: a, mes: m, inicio: `${mes}-01`, fim: `${mes}-${p2(ultimo)}` };
}

/** AAAA-MM-DD → DD/MM/AAAA, sem conversão de fuso. */
export const dataBr = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

/** Número positivo ou null: zero e vazio contam como "sem dado". */
export function positivo(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Variação em %; null quando falta o período atual ou o de comparação. */
export function variacao(atual: number | null, base: number | null): number | null {
  if (atual == null || base == null || base <= 0) return null;
  return ((atual - base) / base) * 100;
}

/** % da meta atingido; null sem meta ou sem realizado. */
export function pctMeta(realizado: number | null, meta: number | null): number | null {
  if (realizado == null || meta == null || meta <= 0) return null;
  return (realizado / meta) * 100;
}

/** Variação: verde se positiva (ou estável), âmbar em queda de até 5%, vermelho abaixo disso. */
export function corVariacao(v: number | null): Cor {
  if (v == null) return "cinza";
  if (v >= 0) return "verde";
  return v >= -5 ? "ambar" : "vermelho";
}

/** Meta, faixas do PIC: verde a partir de 100%, âmbar de 80% a 99%, vermelho abaixo. */
export function corMeta(pct: number | null): Cor {
  if (pct == null) return "cinza";
  if (pct >= 100) return "verde";
  return pct >= 80 ? "ambar" : "vermelho";
}

/** Situação geral: o pior semáforo de venda (mês anterior, ano anterior e meta). */
export function situacaoGeral(cores: Cor[]): Situacao {
  const validas = cores.filter((c) => c !== "cinza");
  if (validas.length === 0) return "sem_historico";
  if (validas.includes("vermelho")) return "critica";
  if (validas.includes("ambar")) return "atencao";
  return "saudavel";
}

const primeira = (dados: unknown): Record<string, unknown> | null => {
  const l = Array.isArray(dados) ? dados[0] : dados;
  if (!l || typeof l !== "object") return null;
  // alguns sistemas devolvem as colunas em maiúsculas
  return Object.fromEntries(Object.entries(l as Record<string, unknown>).map(([k, v]) => [k.toLowerCase(), v]));
};

/** Faturamento do relatório de indicadores do mês; os sistemas usam nomes diferentes. */
export function faturamentoDeKpis(dados: unknown): number | null {
  const l = primeira(dados);
  if (!l) return null;
  return positivo(l.faturamento) ?? positivo(l.vendas) ?? positivo(l.total_vendido) ?? positivo(l.venda);
}

/** Compras informadas no próprio relatório de indicadores, quando o sistema manda. */
export const comprasDeKpis = (dados: unknown): number | null => positivo(primeira(dados)?.compras);

const CHAVES_COMPRA = ["compras", "compra", "total_compra", "total_compras", "valor_compra", "valor_compras"];

/** Compras do relatório Compras × Vendas do mês (soma das linhas). */
export function comprasDeRelatorio(dados: unknown): number | null {
  const linhas = Array.isArray(dados) ? dados : dados ? [dados] : [];
  let soma = 0;
  for (const l of linhas) {
    if (!l || typeof l !== "object") continue;
    const r = l as Record<string, unknown>;
    const k = CHAVES_COMPRA.find((c) => r[c] != null && r[c] !== "");
    if (k) soma += Number(r[k]) || 0;
  }
  return positivo(soma);
}

export interface ValoresMes { faturamento: number | null; compras: number | null }

export interface LinhaCarteira {
  id: string;
  nome: string;
  faturamento: number | null;
  varMes: number | null;
  varAno: number | null;
  compras: number | null;
  varCompras: number | null;
  meta: number | null;
  pctMeta: number | null;
  situacao: Situacao;
}

export function montarLinha(
  loja: { id: string; name: string },
  atual: ValoresMes | undefined,
  anterior: ValoresMes | undefined,
  anoAnterior: ValoresMes | undefined,
  meta: number | null,
): LinhaCarteira {
  const fat = atual?.faturamento ?? null;
  const varMes = variacao(fat, anterior?.faturamento ?? null);
  const varAno = variacao(fat, anoAnterior?.faturamento ?? null);
  const pct = pctMeta(fat, meta);
  return {
    id: loja.id,
    nome: loja.name,
    faturamento: fat,
    varMes,
    varAno,
    compras: atual?.compras ?? null,
    varCompras: variacao(atual?.compras ?? null, anterior?.compras ?? null),
    meta,
    pctMeta: pct,
    situacao: situacaoGeral([corVariacao(varMes), corVariacao(varAno), corMeta(pct)]),
  };
}

export type ColunaOrdem = "nome" | "faturamento" | "varMes" | "varAno" | "compras" | "pctMeta" | "situacao";
const PESO: Record<Situacao, number> = { critica: 0, atencao: 1, saudavel: 2, sem_historico: 3 };

/** Ordena; linhas sem valor ficam sempre no fim. */
export function ordenar(linhas: LinhaCarteira[], coluna: ColunaOrdem, dir: "asc" | "desc"): LinhaCarteira[] {
  const s = dir === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => {
    if (coluna === "nome") return s * a.nome.localeCompare(b.nome, "pt-BR");
    if (coluna === "situacao") return s * (PESO[a.situacao] - PESO[b.situacao]) || a.nome.localeCompare(b.nome, "pt-BR");
    const x = a[coluna], y = b[coluna];
    if (x == null && y == null) return a.nome.localeCompare(b.nome, "pt-BR");
    if (x == null) return 1;
    if (y == null) return -1;
    return s * (x - y);
  });
}

export const moeda = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
export const pctSinal = (v: number) => `${v > 0 ? "+" : ""}${pct(v)}`;
