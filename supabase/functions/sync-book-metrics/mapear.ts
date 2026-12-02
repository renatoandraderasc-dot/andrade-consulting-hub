// Leitura dos relatórios book_kpis_mes e book_produtos_mes. Sem acesso a rede ou banco,
// para as regras de leitura poderem ser testadas.
export type Linha = Record<string, unknown>;

const chave = (k: string) =>
  k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_");

/** Padroniza os nomes das colunas: cada sistema devolve maiúsculas, acentos ou espaços. */
export const padronizar = (l: Linha): Linha =>
  Object.fromEntries(Object.entries(l || {}).map(([k, v]) => [chave(k), v]));

/** Número ou null (vazio e inválido nunca viram zero). Aceita "1.234,56". */
export function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[R$%\s]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return s !== "" && Number.isFinite(n) ? n : null;
}

const ler = (l: Linha, nomes: string[]): unknown => {
  for (const n of nomes) if (l[n] != null && l[n] !== "") return l[n];
  return null;
};
const texto = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const inteiro = (v: unknown) => { const n = num(v); return n == null ? null : Math.round(n); };

const LOJA_TODA = new Set(["", "LOJA", "LOJA TODA", "TOTAL", "GERAL", "TODOS", "TODAS"]);

export interface KpiMes {
  store_id: string; mes: string; departamento: string;
  cupons: number | null; mix_itens: number | null; volume: number | null;
  ruptura_pct: number | null; compras: number | null; atualizado_em: string;
}

/** Uma linha por departamento; departamento vazio (ou LOJA/TOTAL) é a loja toda. */
export function mapearKpis(dados: Linha[], storeId: string, mes: string, agora: string): KpiMes[] {
  const porDepto = new Map<string, KpiMes>();
  for (const bruto of dados || []) {
    const l = padronizar(bruto);
    const nome = (texto(ler(l, ["departamento", "depto", "secao", "department"])) || "").toUpperCase();
    const departamento = LOJA_TODA.has(nome) ? "" : nome;
    const r: KpiMes = {
      store_id: storeId, mes, departamento,
      cupons: inteiro(ler(l, ["cupons", "numero_cupons", "qtd_cupons", "qtde_cupons"])),
      mix_itens: inteiro(ler(l, ["mix_itens", "mix", "itens_vendidos"])),
      volume: num(ler(l, ["volume", "quantidade", "qtd_vendida", "qtde_venda", "qtd"])),
      ruptura_pct: num(ler(l, ["ruptura_pct", "ruptura", "pct_ruptura"])),
      compras: num(ler(l, ["compras", "compra", "total_compra", "total_compras", "valor_compra"])),
      atualizado_em: agora,
    };
    const temValor = [r.cupons, r.mix_itens, r.volume, r.ruptura_pct, r.compras].some((v) => v != null);
    if (temValor && !porDepto.has(departamento)) porDepto.set(departamento, r);
  }
  return [...porDepto.values()];
}

export interface ProdutoMes {
  store_id: string; mes: string; codigo: string; ean: string | null; descricao: string | null;
  departamento: string | null; quantidade: number | null; valor: number | null;
  estoque_fim_mes: number | null; atualizado_em: string;
}

/** Uma linha por código de produto; linhas sem código são ignoradas. */
export function mapearProdutos(dados: Linha[], storeId: string, mes: string, agora: string): ProdutoMes[] {
  const porCodigo = new Map<string, ProdutoMes>();
  for (const bruto of dados || []) {
    const l = padronizar(bruto);
    const codigo = texto(ler(l, ["codigo", "cod", "codigo_produto", "cod_produto", "id_produto", "produto_id"]));
    if (!codigo || porCodigo.has(codigo)) continue;
    const ean = (texto(ler(l, ["ean", "ean13", "codigo_barras", "cod_barras", "gtin"])) || "").replace(/\D/g, "");
    const depto = texto(ler(l, ["departamento", "depto", "secao", "department"]));
    porCodigo.set(codigo, {
      store_id: storeId, mes, codigo,
      ean: ean || null,
      descricao: texto(ler(l, ["descricao", "produto", "nome", "descricao_produto"])),
      departamento: depto ? depto.toUpperCase() : null,
      quantidade: num(ler(l, ["quantidade", "qtd", "qtde", "qtd_vendida", "qtde_venda", "volume"])),
      valor: num(ler(l, ["valor", "venda", "vendas", "total_vendido", "total_venda", "faturamento"])),
      estoque_fim_mes: num(ler(l, ["estoque_fim_mes", "estoque_final", "estoque"])),
      atualizado_em: agora,
    });
  }
  return [...porCodigo.values()];
}

export type StatusSync = "ok" | "sem_conexao" | "offline" | "sem_relatorio" | "vazio" | "erro" | "pendente";

/** Classifica a falha da ponte para a tela dizer o que fazer. */
export function classificarFalha(r: { semConfig?: boolean; semConexao?: boolean; erro?: string }): StatusSync {
  if (r.semConfig) return "sem_conexao";
  if (r.semConexao) return "offline";
  return /n[aã]o encontrado|n[aã]o existe|\b404\b|n[aã]o cadastrado|desconhecido|not found/i.test(r.erro || "")
    ? "sem_relatorio" : "erro";
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Último mês fechado (AAAA-MM) no fuso de Brasília. */
export function mesFechado(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" })
    .formatToParts(agora);
  let ano = Number(partes.find((p) => p.type === "year")!.value);
  let mes = Number(partes.find((p) => p.type === "month")!.value) - 1;
  if (mes === 0) { mes = 12; ano -= 1; }
  return `${ano}-${p2(mes)}`;
}

export function periodoDoMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return { inicio: `${mes}-01`, fim: `${mes}-${p2(new Date(Date.UTC(a, m, 0)).getUTCDate())}` };
}
