// Inventário de 31/12 (Bloco H) e crédito presumido de CBS sobre o estoque de abertura.
// Regras puras, sem acesso à loja. Base: LC 214/2025, art. 381, e Decreto 12.955/2026, arts. 605 a
// 613 (lidos em 21/12/2026 por resumos de escritórios; conferir com a contabilidade antes de
// escriturar). O que a tela faz: mostra a posição de estoque, aponta o que impede um inventário
// válido e separa o que gera crédito, o que não gera e o que precisa de confirmação.
import { pick } from "@/lib/pick";
import { mercadologicoNivel1, mercadologicoNivel2 } from "@/lib/mercadologico";
import { digitosNcm, type RegimeHoje } from "@/lib/pricingTributarioNcm";
import { NOME_REGIME_HOJE, normalizarItens, numeroOuNulo, type ApoioFiscal, type Regime } from "@/lib/pricingTributario";

// Datas em que o inventário vale para o crédito de CBS:
//   31/12/2026: exigida pelo regulamento (Decreto 12.955/2026, art. 608);
//   28/02/2027: último dia de PIS e Cofins depois que a cobrança da CBS foi adiada para 1º/03/2027
//   (acordo homologado no STF em 21/12/2026, ADIs 8.053 e 8.071). A Receita ainda não disse qual das
//   duas datas vale como estoque de abertura, então a loja guarda os dois inventários.
export const DATAS_INVENTARIO = ["2026-12-31", "2027-02-28"] as const;
export const DATA_INVENTARIO = DATAS_INVENTARIO[0];
export const ehDataDeInventario = (dia: string) => (DATAS_INVENTARIO as readonly string[]).includes(dia);
/** Data oficial a que uma posição se refere: a primeira data de inventário que ainda não passou. */
export const dataDeInventarioPara = (dia: string): string => DATAS_INVENTARIO.find((d) => d >= dia) ?? DATAS_INVENTARIO[DATAS_INVENTARIO.length - 1];
/** Data com que a tela abre: hoje enquanto falta o primeiro inventário; depois, o último inventário já vencido. */
export const dataInicialDaTela = (hoje: string): string => (hoje < DATAS_INVENTARIO[0] ? hoje : [...DATAS_INVENTARIO].reverse().find((d) => d <= hoje) ?? DATAS_INVENTARIO[0]);
/** PIS 1,65% + Cofins 7,6% sobre o estoque comprado no Brasil. */
export const ALIQUOTA_CREDITO = 9.25;
export const PARCELAS = 12;

export type CustoBase = "SEM_IMPOSTO" | "COM_IMPOSTO" | "MEDIO" | "NOTAS";
export const CUSTOS: { valor: CustoBase; nome: string }[] = [
  { valor: "NOTAS", nome: "Custo das notas de compra que cobrem o estoque" },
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

// ---------------------------------------------------------------- notas que cobrem o estoque

/** Uma nota de compra de um produto, como a loja devolve na consulta inventario_notas. */
export interface NotaCompra {
  idNota: string;
  numero: string;
  serie: string;
  /** chave de acesso da NF-e (44 dígitos), quando a nota tem */
  chave: string;
  data: string;
  fornecedor: string;
  cnpj: string;
  tipo: string;
  /** quantidade do produto na nota, na unidade de estoque */
  quantidade: number;
  custo: number;
  /** CST de PIS/Cofins da entrada (2 dígitos), quando a nota guarda; "" quando não */
  cstEntrada: string;
}
/** CST de entrada em que a compra veio sem PIS/Cofins: a lei tira esses bens do crédito (art. 607, § 1º). */
export const CST_SEM_TRIBUTO: Record<string, string> = { "71": "isenção", "72": "suspensão", "73": "alíquota zero", "74": "sem incidência" };

/**
 * CST de PIS/Cofins do item da nota de compra, a partir do que o ERP guarda: um campo de CST direto
 * ou o id do tipo de PIS/Cofins (resolvido pela tabela de apoio). Devolve "" quando não reconhece.
 */
export function cstDaEntrada(fiscal: Record<string, unknown>, apoioPisCofins?: Map<string, Record<string, unknown>>): string {
  const doisDigitos = (v: unknown) => { const d = String(v ?? "").replace(/\D/g, ""); return d && d.length <= 2 ? d.padStart(2, "0") : ""; };
  for (const [k, v] of Object.entries(fiscal)) {
    if (/^id_/.test(k) || !/cst/.test(k) || !/(pis|cofins)/.test(k)) continue;
    const d = doisDigitos(v);
    if (d) return d;
  }
  for (const [k, v] of Object.entries(fiscal)) {
    if (!/^id_.*(pis|cofins)/.test(k) || v === null || v === undefined || v === "") continue;
    const linha = apoioPisCofins?.get(String(v).trim());
    const d = linha ? doisDigitos(linha.cstcredito ?? linha.cst_credito ?? linha.cstentrada ?? linha.cst ?? linha.codcst) : "";
    if (d) return d;
  }
  return "";
}
/** Parte de uma nota usada para cobrir o estoque de um item. */
export interface UsoNota extends NotaCompra { qtdUsada: number; valorUsado: number }
/** Notas por código do produto (sem zeros à esquerda), da mais recente para a mais antiga. */
export type NotasPorProduto = Map<string, NotaCompra[]>;

export function lerNotas(dados: unknown[], apoioPisCofins?: Map<string, Record<string, unknown>>): NotasPorProduto {
  const m: NotasPorProduto = new Map();
  const ordem = new Map<NotaCompra, number>();
  (dados ?? []).forEach((l, i) => {
    const cod = chaveCodigo(pick(l, "codigo", "id_produto", "codproduto"));
    const quantidade = numeroOuNulo(pick(l, "quantidade", "qtd"));
    if (!cod || quantidade === null || !(quantidade > 0)) return;
    const chave = String(pick(l, "chave_nfe", "chave", "chavenfe") ?? "").replace(/\D/g, "");
    const nota: NotaCompra = {
      idNota: String(pick(l, "id_nota", "idnotafiscal") ?? "").trim(),
      numero: String(pick(l, "numero_nota", "numeronota", "numero") ?? "").trim(),
      serie: String(pick(l, "serie") ?? "").trim(),
      chave: chave.length === 44 ? chave : "",
      data: String(pick(l, "data_entrada", "dataentrada", "data") ?? "").slice(0, 10),
      fornecedor: String(pick(l, "fornecedor") ?? "").trim(),
      cnpj: String(pick(l, "cnpj_fornecedor", "cnpj") ?? "").replace(/\D/g, ""),
      tipo: String(pick(l, "tipo_entrada") ?? "").trim(),
      quantidade,
      custo: numeroOuNulo(pick(l, "custo_unitario", "custo")) ?? 0,
      cstEntrada: cstDaEntrada({ ...objeto(pick(l, "fiscal_entrada")), ...(pick(l, "cst_entrada") != null ? { cst_pis_entrada: pick(l, "cst_entrada") } : {}) }, apoioPisCofins),
    };
    ordem.set(nota, numeroOuNulo(pick(l, "ordem")) ?? i);
    const lista = m.get(cod) ?? [];
    lista.push(nota);
    m.set(cod, lista);
  });
  for (const lista of m.values()) lista.sort((a, b) => (ordem.get(a)! - ordem.get(b)!) || b.data.localeCompare(a.data));
  return m;
}

/**
 * Cobre a quantidade em estoque com as notas de compra, da mais recente para a mais antiga, até a
 * soma fechar. A última nota entra só na parte que falta. O que sobrar sem nota fica em `falta`.
 */
export function cobrirComNotas(quantidade: number, notas: NotaCompra[] | undefined): { usos: UsoNota[]; coberta: number; falta: number; valor: number } {
  const usos: UsoNota[] = [];
  const total = Math.round(Math.max(0, quantidade) * 1000);
  let resta = total;
  let valor = 0;
  for (const nota of notas ?? []) {
    if (resta <= 0) break;
    const usada = Math.min(resta, Math.round(nota.quantidade * 1000));
    if (usada <= 0) continue;
    const valorUsado = Math.round((usada / 1000) * nota.custo * 100) / 100;
    usos.push({ ...nota, qtdUsada: usada / 1000, valorUsado });
    valor += valorUsado;
    resta -= usada;
  }
  return { usos, coberta: (total - resta) / 1000, falta: resta / 1000, valor: Math.round(valor * 100) / 100 };
}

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
  /** notas de compra que cobrem o estoque (vazio quando a consulta de notas não foi lida) */
  notas: UsoNota[];
  /** quantidade coberta por nota; null quando a consulta de notas não foi lida */
  qtdCoberta: number | null;
  /** true quando alguma nota que cobre o estoque veio com alíquota zero, isenção ou suspensão de PIS/Cofins */
  compraSemTributo: boolean;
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
  // "NOTAS" usa o custo das notas quando elas cobrem o item; a parte sem nota cai no custo com imposto.
  const ordem = base === "SEM_IMPOSTO" ? [sem, com, medio] : base === "MEDIO" ? [medio, com, sem] : [com, medio, sem];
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
  /** quando informado, cada item é coberto pelas notas de compra e o crédito vale só para a parte coberta */
  notasPorProduto?: NotasPorProduto,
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
    const custoCadastro = custoDo(l, custoBase);
    const cobertura = notasPorProduto && quantidade > 0 ? cobrirComNotas(quantidade, notasPorProduto.get(chaveCodigo(f.codigo))) : null;
    // Custo das notas: valor das notas usadas mais a parte sem nota pelo custo do cadastro.
    const valorPelasNotas = cobertura && custoBase === "NOTAS" && cobertura.coberta > 0 && (cobertura.falta === 0 || custoCadastro !== null)
      ? r2(cobertura.valor + cobertura.falta * (custoCadastro ?? 0)) : null;
    const custo = valorPelasNotas !== null ? valorPelasNotas / quantidade : custoCadastro;
    const unidade = unidadeDoCadastro(objeto(pick(l, "fiscal")));
    const ultimaNota = cobertura ? (cobertura.usos[0]?.numero || cobertura.usos[0]?.idNota || "") : texto(pick(l, "ultima_nota"));
    const pendencias: string[] = [];
    if (quantidade < 0) pendencias.push(usaDinamico ? "Estoque dinâmico negativo: vendeu mais do que comprou no período" : "Estoque negativo: contar e ajustar antes do inventário");
    if (custo === null) pendencias.push("Sem custo: o item entra com valor zero");
    if (digitosNcm(f.ncm).length < 8) pendencias.push("Sem NCM completo: o inventário exige NCM");
    if (cobertura && cobertura.falta > 0 && cobertura.coberta > 0) pendencias.push(`Notas dos últimos 24 meses cobrem ${fmtQtd(cobertura.coberta)} de ${fmtQtd(quantidade)}: a diferença fica sem documento e sem crédito`);
    else if (quantidade > 0 && !ultimaNota) pendencias.push("Sem nota de compra nos últimos 24 meses: sem documento, não há crédito");
    if (cobertura?.usos.some((u) => !u.chave)) pendencias.push("Nota de compra sem chave de acesso gravada");

    const valor = quantidade > 0 && custo !== null ? (valorPelasNotas ?? r2(quantidade * custo)) : 0;
    let { situacao, motivo } = enquadrarCredito(regime, f.regimeHoje, f.ncm);
    if (quantidade <= 0) { situacao = "FORA"; motivo = quantidade < 0 ? "Estoque negativo" : "Sem estoque"; }
    else if (custo === null) { situacao = "FORA"; motivo = "Sem custo cadastrado"; }
    else if (situacao === "ELEGIVEL" && !ultimaNota) { situacao = "CONFERIR"; motivo = `${motivo}; falta localizar a nota de compra`; }
    // Compra com alíquota zero, isenção ou suspensão na nota: a lei tira do crédito (art. 607, § 1º).
    // No monofásico comprado de distribuidor a alíquota zero é do próprio regime e o tema está em
    // disputa, então o item sai do valor seguro e vai para confirmar.
    const semTributo = cobertura?.usos.find((u) => CST_SEM_TRIBUTO[u.cstEntrada]);
    if (semTributo) {
      const aviso = `Nota ${semTributo.numero || semTributo.idNota} entrou com ${CST_SEM_TRIBUTO[semTributo.cstEntrada]} de PIS/Cofins (CST ${semTributo.cstEntrada})`;
      pendencias.push(`${aviso}: compra de distribuidor ou revendedor, crédito em disputa`);
      if (situacao === "ELEGIVEL") { situacao = "CONFERIR"; motivo = `${motivo}; ${aviso.charAt(0).toLowerCase()}${aviso.slice(1)}, crédito em disputa`; }
    }
    // Com as notas lidas, o crédito vale só para a quantidade que tem nota.
    const baseCoberta = !cobertura ? valor : valorPelasNotas !== null ? cobertura.valor : r2(valor * (cobertura.coberta / quantidade));
    const base = situacao === "FORA" ? 0 : baseCoberta;
    saida.push({
      uid: f.uid, loja: f.loja, codigo: f.codigo, ean: f.ean, descricao: f.descricao,
      m1: mercadologicoNivel1(l) || "SEM MERCADOLÓGICO", m2: mercadologicoNivel2(l),
      ncm: f.ncm, unidade, quantidade, saldoDeAgora: !usaDinamico && naData === null, dinamico: usaDinamico, custo, valor,
      regimeHoje: f.regimeHoje, origemHoje: f.origemHoje,
      ultimaNota,
      ultimaEntrada: cobertura ? (cobertura.usos[0]?.data ?? "") : texto(pick(l, "ultima_entrada")).slice(0, 10),
      ultimoFornecedor: cobertura ? (cobertura.usos[0]?.fornecedor ?? "") : texto(pick(l, "ultimo_fornecedor")),
      notas: cobertura?.usos ?? [], qtdCoberta: cobertura ? cobertura.coberta : null,
      compraSemTributo: !!semTributo,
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

function fmtQtd(v: number) { return v.toLocaleString("pt-BR", { maximumFractionDigits: 3 }); }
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

/**
 * Memória de cálculo com as notas: uma linha por item e por nota usada, com número, série e chave.
 * A quantidade usada de cada nota soma a quantidade coberta do item.
 */
export function linhasMemoriaNotas(itens: ItemInventario[]) {
  const linhas: Record<string, unknown>[] = [];
  for (const i of itens) {
    if (i.situacao === "FORA" || i.qtdCoberta === null) continue;
    const usado = i.notas.reduce((s, u) => s + u.valorUsado, 0);
    const comum = { "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "NCM": i.ncm, "Situação": NOME_SITUACAO[i.situacao], "Hipótese / motivo": i.motivo, "Qtd em estoque": n(i.quantidade, 3), "Qtd coberta por nota": n(i.qtdCoberta, 3) };
    if (!i.notas.length) { linhas.push({ ...comum, "Nº da nota": "SEM NOTA", "Série": "", "Chave de acesso": "", "Data da entrada": "", "Fornecedor": "", "CNPJ": "", "CST PIS/Cofins da entrada": "", "Qtd da nota": "", "Qtd usada": "", "Custo unitário da nota": "", "Base do crédito": 0, "Crédito (9,25%)": 0 }); continue; }
    // A base de cada nota segue a proporção do valor usado; a última leva o centavo de diferença.
    let resta = i.base;
    i.notas.forEach((u, k) => {
      const base = k === i.notas.length - 1 ? r2(resta) : (usado > 0 ? r2(i.base * (u.valorUsado / usado)) : 0);
      resta -= base;
      linhas.push({
        ...comum, "Nº da nota": u.numero || u.idNota, "Série": u.serie, "Chave de acesso": u.chave, "Data da entrada": u.data,
        "Fornecedor": u.fornecedor, "CNPJ": u.cnpj, "CST PIS/Cofins da entrada": u.cstEntrada, "Qtd da nota": n(u.quantidade, 3), "Qtd usada": n(u.qtdUsada, 3),
        "Custo unitário da nota": n(u.custo, 6), "Base do crédito": base, "Crédito (9,25%)": r2(base * ALIQUOTA_CREDITO / 100),
      });
    });
  }
  return linhas;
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
