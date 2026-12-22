// Inventário de 31/12 (Bloco H) e crédito presumido de CBS sobre o estoque de abertura.
// Regras puras, sem acesso à loja. Base: LC 214/2025, art. 381, e Decreto 12.955/2026, arts. 605 a
// 613 (lidos em 21/12/2026 por resumos de escritórios; conferir com a contabilidade antes de
// escriturar). O que a tela faz: mostra a posição de estoque, aponta o que impede um inventário
// válido e separa o que gera crédito, o que não gera e o que precisa de confirmação.
import { pick } from "@/lib/pick";
import { mercadologicoNivel1, mercadologicoNivel2 } from "@/lib/mercadologico";
import { digitosNcm, type RegimeHoje } from "@/lib/pricingTributarioNcm";
import { NOME_REGIME_HOJE, normalizarItens, numeroOuNulo, type ApoioFiscal, type Regime } from "@/lib/pricingTributario";

export const DATA_INVENTARIO = "2026-12-31";
/** PIS 1,65% + Cofins 7,6% sobre o estoque comprado no Brasil. */
export const ALIQUOTA_CREDITO = 9.25;
export const PARCELAS = 12;

export type CustoBase = "SEM_IMPOSTO" | "COM_IMPOSTO" | "MEDIO";
export const CUSTOS: { valor: CustoBase; nome: string }[] = [
  { valor: "SEM_IMPOSTO", nome: "Custo sem imposto (sem os impostos recuperáveis)" },
  { valor: "COM_IMPOSTO", nome: "Custo com imposto (custo de nota)" },
  { valor: "MEDIO", nome: "Custo médio com imposto" },
];

/** Regime da loja em 2027 para o crédito: o Simples pode ficar no DAS ou apurar a CBS por fora. */
export type RegimeCredito = Regime | "SIMPLES_REGULAR";
export const REGIMES_CREDITO: { valor: RegimeCredito; nome: string }[] = [
  { valor: "SIMPLES", nome: "Simples Nacional (CBS no DAS)" },
  { valor: "SIMPLES_REGULAR", nome: "Simples Nacional (CBS pelo regime regular)" },
  { valor: "PRESUMIDO", nome: "Lucro Presumido" },
  { valor: "REAL", nome: "Lucro Real" },
];

/** De onde vem a quantidade do inventário. */
export type BaseQuantidade = "SISTEMA" | "DINAMICO";
export const BASES_QUANTIDADE: { valor: BaseQuantidade; nome: string }[] = [
  { valor: "SISTEMA", nome: "Estoque do sistema" },
  { valor: "DINAMICO", nome: "Estoque dinâmico (compras − vendas)" },
];
/** Estoque dinâmico por código (sem zeros à esquerda), só dos produtos em que ele foi calculado. */
export type EstoqueDinamico = Map<string, number>;
const chaveCodigo = (v: unknown) => String(v ?? "").trim().replace(/^0+(?=\d)/, "");

export type Situacao = "ELEGIVEL" | "CONFERIR" | "FORA";
export const NOME_SITUACAO: Record<Situacao, string> = { ELEGIVEL: "Gera crédito", CONFERIR: "Confirmar", FORA: "Não gera" };

// Monofásicos e substituição que a lista fechada do decreto aceita (art. 605, II), pelo NCM:
// farmacêuticos, perfumaria e higiene (Lei 10.147/2000), pneus e câmaras (Lei 10.485/2002) e
// cigarros. Autopeças e veículos também estão na lista, mas não dá para reconhecer só pelo NCM.
const LISTA_FECHADA: { p: string; nome: string }[] = [
  { p: "3003", nome: "medicamentos" }, { p: "3004", nome: "medicamentos" },
  { p: "3303", nome: "perfumaria" }, { p: "3304", nome: "perfumaria" }, { p: "3305", nome: "higiene pessoal" }, { p: "3307", nome: "higiene pessoal" },
  { p: "34011190", nome: "higiene pessoal" }, { p: "34012010", nome: "higiene pessoal" }, { p: "96032100", nome: "higiene pessoal" },
  { p: "4011", nome: "pneus" }, { p: "4013", nome: "câmaras de ar" },
  { p: "2402", nome: "cigarros" },
];
// Monofásicos que ficaram FORA da lista: bebidas frias (Lei 13.097/2015).
const BEBIDAS_FRIAS = ["2201", "2202", "2203"];

export function naListaFechada(ncm: string): string | null {
  let melhor: { p: string; nome: string } | null = null;
  for (const r of LISTA_FECHADA) if (ncm.startsWith(r.p) && (!melhor || r.p.length > melhor.p.length)) melhor = r;
  return melhor?.nome ?? null;
}

export interface ItemInventario {
  uid: string;
  loja: string;
  codigo: string;
  ean: string;
  descricao: string;
  m1: string;
  m2: string;
  ncm: string;
  /** como o ERP guarda a unidade (código ou sigla), para conferência */
  unidade: string;
  /** quantidade usada: a da data do inventário, quando a loja tem; senão o saldo de agora */
  quantidade: number;
  /** true quando a quantidade é o saldo de agora, não a posição da data pedida */
  saldoDeAgora: boolean;
  /** true quando a quantidade é o estoque dinâmico (calculado), não o saldo do sistema */
  dinamico: boolean;
  custo: number | null;
  valor: number;
  regimeHoje: RegimeHoje;
  origemHoje: "erp" | "ncm" | "padrao";
  ultimaNota: string;
  ultimaEntrada: string;
  ultimoFornecedor: string;
  pendencias: string[];
  situacao: Situacao;
  motivo: string;
  /** base do crédito (valor do item quando gera ou pode gerar crédito) */
  base: number;
  credito: number;
}

const texto = (v: unknown) => String(v ?? "").trim();
const objeto = (v: unknown): Record<string, unknown> => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  // O WebSac devolve tudo como texto, inclusive o cadastro fiscal.
  if (typeof v === "string" && v.trim().startsWith("{")) { try { return JSON.parse(v); } catch { return {}; } }
  return {};
};

/**
 * Como o ERP guarda a unidade do produto. VR: código do tipo de embalagem. WebSac: código da
 * embalagem de venda ("emb:5") ou da unidade ("un:3"), resolvidos por montarUnidades.
 */
export function unidadeDoCadastro(fiscal: Record<string, unknown>): string {
  const direto = fiscal.unidade ?? fiscal.id_tipoembalagem ?? fiscal.id_tipoembalagemvolume ?? fiscal.embalagem;
  if (direto !== undefined && direto !== null && direto !== "") return texto(direto);
  const emb = fiscal.codembalvda ?? fiscal.codembal;
  if (emb !== undefined && emb !== null && emb !== "") return `emb:${texto(emb)}`;
  const un = fiscal.codunidade;
  return un !== undefined && un !== null && un !== "" ? `un:${texto(un)}` : "";
}

/**
 * Junta as tabelas de unidade do ERP num só índice usado pelo Bloco H.
 * VR: a tabela de tipos de embalagem já traz a sigla. WebSac: a embalagem aponta para a unidade.
 */
export function montarUnidades(
  embalagens?: Map<string, Record<string, unknown>>, base?: Map<string, Record<string, unknown>>,
): Map<string, Record<string, unknown>> | undefined {
  if (!embalagens && !base) return undefined;
  const m = new Map<string, Record<string, unknown>>();
  for (const [id, u] of base ?? []) m.set(`un:${id}`, u);
  for (const [id, e] of embalagens ?? []) {
    m.set(id, e);
    const un = e.codunidade !== undefined && e.codunidade !== null ? base?.get(texto(e.codunidade)) : undefined;
    // Sem a tabela de unidades, a descrição da embalagem ("CAIXA C/12") não serve de sigla.
    m.set(`emb:${id}`, un ?? (e.sigla ? e : {}));
  }
  return m;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

function custoDo(l: unknown, base: CustoBase): number | null {
  const sem = numeroOuNulo(pick(l, "custo_sem_imposto"));
  const com = numeroOuNulo(pick(l, "custo_com_imposto"));
  const medio = numeroOuNulo(pick(l, "custo_medio_com_imposto"));
  const ordem = base === "SEM_IMPOSTO" ? [sem, com, medio] : base === "COM_IMPOSTO" ? [com, medio, sem] : [medio, com, sem];
  return ordem.find((v) => v !== null && v > 0) ?? null;
}

/** Em qual hipótese do crédito o item cai, para o regime da loja. */
export function enquadrarCredito(regime: RegimeCredito, regimeHoje: RegimeHoje, ncm: string): { situacao: Situacao; motivo: string } {
  if (regime === "SIMPLES") return { situacao: "FORA", motivo: "Loja no Simples com a CBS no DAS: o crédito é só do regime regular" };
  if (regimeHoje === "ZERO" || regimeHoje === "ISENTO") return { situacao: "FORA", motivo: `${NOME_REGIME_HOJE[regimeHoje]} de PIS/Cofins: fora do crédito` };
  const lista = naListaFechada(ncm);
  const bebidaFria = BEBIDAS_FRIAS.some((p) => ncm.startsWith(p));
  const mono = regimeHoje === "MONOFASICO" || regimeHoje === "ST";
  if (regime === "REAL") {
    if (lista && mono) return { situacao: "ELEGIVEL", motivo: `Monofásico ou substituição da lista (${lista})` };
    if (lista) return { situacao: "CONFERIR", motivo: `NCM de ${lista}, mas o cadastro da loja não está como monofásico` };
    if (mono && bebidaFria) return { situacao: "FORA", motivo: "Bebida fria (Lei 13.097/2015): monofásico fora da lista do decreto" };
    if (mono) return { situacao: "CONFERIR", motivo: "Monofásico que não reconheci na lista pelo NCM (autopeças e veículos entram)" };
    return { situacao: "FORA", motivo: "Lucro Real já toma crédito de PIS/Cofins na compra" };
  }
  // Lucro Presumido (cumulativo) e Simples que apura a CBS pelo regime regular
  if (lista && mono) return { situacao: "ELEGIVEL", motivo: `Monofásico ou substituição da lista (${lista})` };
  if (mono && bebidaFria) return { situacao: "CONFERIR", motivo: "Bebida fria (Lei 13.097/2015): monofásico fora da lista; confirmar se entra pela hipótese do regime cumulativo" };
  if (mono) return { situacao: "CONFERIR", motivo: "Monofásico que não reconheci na lista pelo NCM" };
  if (regime === "SIMPLES_REGULAR") return { situacao: "CONFERIR", motivo: "Simples no regime regular da CBS: a Receita reconheceu o direito (ADI RFB 10/2026); confirmar a hipótese com o contador" };
  return { situacao: "ELEGIVEL", motivo: "Comprado sem crédito de PIS/Cofins (regime cumulativo)" };
}

export function montarInventario(
  dados: unknown[], regime: RegimeCredito, custoBase: CustoBase, apoio?: Partial<ApoioFiscal>,
  /** quando informado, a quantidade dos produtos calculados passa a ser o estoque dinâmico */
  dinamico?: EstoqueDinamico,
): ItemInventario[] {
  // A leitura fiscal (NCM e PIS/Cofins de hoje) é a mesma do Pricing Tributário.
  const fiscais = normalizarItens(dados, apoio);
  const porPosicao = new Map(fiscais.map((f) => [f.uid.split("|")[2], f]));
  const saida: ItemInventario[] = [];
  (dados || []).forEach((l, i) => {
    const f = porPosicao.get(String(i));
    if (!f) return;
    const naData = numeroOuNulo(pick(l, "estoque_na_data"));
    const agora = numeroOuNulo(pick(l, "estoque_atual"));
    const qtdDinamica = dinamico?.get(chaveCodigo(f.codigo));
    const usaDinamico = qtdDinamica !== undefined && Number.isFinite(qtdDinamica);
    const quantidade = usaDinamico ? Number(qtdDinamica.toFixed(3)) : naData ?? agora ?? 0;
    const custo = custoDo(l, custoBase);
    const unidade = unidadeDoCadastro(objeto(pick(l, "fiscal")));
    const ultimaNota = texto(pick(l, "ultima_nota"));
    const pendencias: string[] = [];
    if (quantidade < 0) pendencias.push(usaDinamico ? "Estoque dinâmico negativo: vendeu mais do que comprou no período" : "Estoque negativo: contar e ajustar antes do inventário");
    if (custo === null) pendencias.push("Sem custo: o item entra com valor zero");
    if (digitosNcm(f.ncm).length < 8) pendencias.push("Sem NCM completo: o inventário exige NCM");
    if (quantidade > 0 && !ultimaNota) pendencias.push("Sem nota de compra nos últimos 24 meses: sem documento, não há crédito");

    const valor = quantidade > 0 && custo !== null ? r2(quantidade * custo) : 0;
    let { situacao, motivo } = enquadrarCredito(regime, f.regimeHoje, f.ncm);
    if (quantidade <= 0) { situacao = "FORA"; motivo = quantidade < 0 ? "Estoque negativo" : "Sem estoque"; }
    else if (custo === null) { situacao = "FORA"; motivo = "Sem custo cadastrado"; }
    else if (situacao === "ELEGIVEL" && !ultimaNota) { situacao = "CONFERIR"; motivo = `${motivo}; falta localizar a nota de compra`; }
    const base = situacao === "FORA" ? 0 : valor;
    saida.push({
      uid: f.uid, loja: f.loja, codigo: f.codigo, ean: f.ean, descricao: f.descricao,
      m1: mercadologicoNivel1(l) || "SEM MERCADOLÓGICO", m2: mercadologicoNivel2(l),
      ncm: f.ncm, unidade, quantidade, saldoDeAgora: !usaDinamico && naData === null, dinamico: usaDinamico, custo, valor,
      regimeHoje: f.regimeHoje, origemHoje: f.origemHoje,
      ultimaNota, ultimaEntrada: texto(pick(l, "ultima_entrada")).slice(0, 10), ultimoFornecedor: texto(pick(l, "ultimo_fornecedor")),
      pendencias, situacao, motivo, base, credito: r2(base * ALIQUOTA_CREDITO / 100),
    });
  });
  return saida;
}

export interface ResumoInventario {
  itens: number;
  /** itens com saldo positivo e custo: o que compõe o valor do inventário */
  itensValorados: number;
  valorInventario: number;
  negativos: number;
  semCusto: number;
  semNcm: number;
  semNota: number;
  baseElegivel: number;
  creditoElegivel: number;
  parcela: number;
  baseConferir: number;
  creditoConferir: number;
  /** quantos itens usam o saldo de agora por falta da posição da data */
  comSaldoDeAgora: number;
  /** quantos itens usam o estoque dinâmico */
  comDinamico: number;
}

export function resumirInventario(itens: ItemInventario[]): ResumoInventario {
  const r: ResumoInventario = { itens: itens.length, itensValorados: 0, valorInventario: 0, negativos: 0, semCusto: 0, semNcm: 0, semNota: 0, baseElegivel: 0, creditoElegivel: 0, parcela: 0, baseConferir: 0, creditoConferir: 0, comSaldoDeAgora: 0, comDinamico: 0 };
  for (const i of itens) {
    if (i.valor > 0) { r.itensValorados += 1; r.valorInventario += i.valor; }
    if (i.quantidade < 0) r.negativos += 1;
    if (i.custo === null) r.semCusto += 1;
    if (digitosNcm(i.ncm).length < 8) r.semNcm += 1;
    if (i.quantidade > 0 && !i.ultimaNota) r.semNota += 1;
    if (i.saldoDeAgora) r.comSaldoDeAgora += 1;
    if (i.dinamico) r.comDinamico += 1;
    if (i.situacao === "ELEGIVEL") { r.baseElegivel += i.base; r.creditoElegivel += i.credito; }
    if (i.situacao === "CONFERIR") { r.baseConferir += i.base; r.creditoConferir += i.credito; }
  }
  for (const k of ["valorInventario", "baseElegivel", "creditoElegivel", "baseConferir", "creditoConferir"] as const) r[k] = r2(r[k]);
  r.parcela = r2(r.creditoElegivel / PARCELAS);
  return r;
}

export function creditoPorDepartamento(itens: ItemInventario[]): { nome: string; elegivel: number; conferir: number }[] {
  const m = new Map<string, { elegivel: number; conferir: number }>();
  for (const i of itens) {
    if (i.situacao === "FORA" || i.credito <= 0) continue;
    const d = m.get(i.m1) ?? m.set(i.m1, { elegivel: 0, conferir: 0 }).get(i.m1)!;
    if (i.situacao === "ELEGIVEL") d.elegivel += i.credito; else d.conferir += i.credito;
  }
  return [...m.entries()].map(([nome, v]) => ({ nome, elegivel: r2(v.elegivel), conferir: r2(v.conferir) })).sort((a, b) => (b.elegivel + b.conferir) - (a.elegivel + a.conferir));
}

export const TODOS = "__all__";
export interface FiltrosInventario { m1: string; situacao: string; soPendencias: boolean; busca: string }
export const filtrosInventarioIniciais: FiltrosInventario = { m1: TODOS, situacao: TODOS, soPendencias: false, busca: "" };

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export function filtrarInventario(itens: ItemInventario[], f: FiltrosInventario): ItemInventario[] {
  const termo = semAcento(f.busca.trim());
  return itens.filter((i) => {
    if (f.m1 !== TODOS && i.m1 !== f.m1) return false;
    if (f.situacao !== TODOS && i.situacao !== f.situacao) return false;
    if (f.soPendencias && i.pendencias.length === 0) return false;
    if (termo && !(semAcento(i.descricao).includes(termo) || i.codigo.includes(termo) || i.ean.includes(termo) || i.ncm.includes(termo))) return false;
    return true;
  });
}

const n = (v: number | null | undefined, casas = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Number(v.toFixed(casas)));

/** Aba 1: o inventário item a item, como o Livro de Inventário pede (só saldo positivo). */
export function linhasLivro(itens: ItemInventario[]) {
  return itens.filter((i) => i.quantidade > 0).map((i) => ({
    "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "NCM": i.ncm, "Unidade (cadastro)": i.unidade,
    "Quantidade": n(i.quantidade, 3), "Base da quantidade": i.dinamico ? "Estoque dinâmico" : "Estoque do sistema",
    "Valor unitário": n(i.custo, 4), "Valor total": n(i.valor), "Departamento": i.m1,
    "Origem": "Nacional (conferir importados)",
  }));
}

/** Aba 2: memória de cálculo do crédito, item a item, com a nota de compra. */
export function linhasMemoria(itens: ItemInventario[]) {
  return itens.filter((i) => i.situacao !== "FORA").map((i) => ({
    "Código": i.codigo, "Descrição": i.descricao, "NCM": i.ncm, "PIS/Cofins hoje": NOME_REGIME_HOJE[i.regimeHoje],
    "Situação": NOME_SITUACAO[i.situacao], "Hipótese / motivo": i.motivo,
    "Quantidade": n(i.quantidade, 3), "Valor unitário": n(i.custo, 4), "Base do crédito": n(i.base),
    "Crédito (9,25%)": n(i.credito), "Parcela (1/12)": n(i.credito / PARCELAS),
    "Última nota": i.ultimaNota, "Data da nota": i.ultimaEntrada, "Fornecedor": i.ultimoFornecedor,
  }));
}

/** Aba 3: o que acertar antes da contagem. */
export function linhasPendencias(itens: ItemInventario[]) {
  return itens.filter((i) => i.pendencias.length > 0).map((i) => ({
    "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "Departamento": i.m1,
    "Quantidade": n(i.quantidade, 3), "Custo": n(i.custo, 4), "NCM": i.ncm, "Pendências": i.pendencias.join(" | "),
  }));
}
