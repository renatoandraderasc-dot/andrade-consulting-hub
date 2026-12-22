// Pricing Tributário: o que a troca de PIS/Cofins pela CBS (01/01/2027) faz com a margem de cada
// produto, e o preço que devolve a margem em reais. Regras puras, sem acesso à loja.
//
// O que o cálculo considera (e só isto):
// - Hoje: PIS/Cofins do regime da loja. Monofásico, substituição, alíquota zero e isento não pagam
//   na venda; no Simples, o monofásico sai do DAS só na fatia de PIS/Cofins.
// - 2027: CBS + IBS "por fora", com alíquota zero, redução de 60% ou cheia conforme o produto, e
//   crédito do que vier destacado na compra. No Simples a loja segue no DAS, sem a segregação do
//   monofásico e sem crédito.
// - ICMS (inclusive ST) é igual antes e depois em 2027 e fica de fora da comparação.
// - O custo de nota é mantido; a variação esperada no preço do fornecedor é um parâmetro.
import { pick } from "@/lib/pick";
import { mercadologicoNivel1, mercadologicoNivel2, mercadologicoNivel3 } from "@/lib/mercadologico";
import { digitosNcm, enquadrar2027, regimeHojePorNcm, type RegimeHoje, type Tratamento2027 } from "@/lib/pricingTributarioNcm";

export type Regime = "SIMPLES" | "PRESUMIDO" | "REAL";
export const REGIMES: { valor: Regime; nome: string }[] = [
  { valor: "SIMPLES", nome: "Simples Nacional" },
  { valor: "PRESUMIDO", nome: "Lucro Presumido" },
  { valor: "REAL", nome: "Lucro Real" },
];

export interface ConfigTributaria {
  regime: Regime;
  /** Alíquota efetiva do DAS sobre a venda (%), só Simples. */
  simplesAliquota: number;
  /** Fatia do DAS que é PIS + Cofins (%). Anexo I, faixas 1 a 5: 2,76 + 12,74 = 15,5. */
  simplesFatiaPisCofins: number;
  /** PIS + Cofins de hoje sobre a venda (%): 3,65 no Presumido, 9,25 no Real. */
  pisCofinsHoje: number;
  /** CBS + IBS de 2027 (%), alíquota cheia. */
  aliquota2027: number;
  /** Parte do preço que fica fora da base da CBS por ser ICMS destacado (%). 0 = não desconta. */
  icmsForaDaBase: number;
  /** Variação esperada no custo de compra em 2027 (%), por grupo. */
  varCusto: { monofasico: number; seletivo: number; demais: number };
  /** Terminações de preço aceitas, em centavos. */
  centavos: number[];
}

export const PIS_COFINS_PADRAO: Record<Regime, number> = { SIMPLES: 0, PRESUMIDO: 3.65, REAL: 9.25 };

export const CONFIG_PADRAO: ConfigTributaria = {
  regime: "PRESUMIDO",
  simplesAliquota: 8,
  simplesFatiaPisCofins: 15.5,
  pisCofinsHoje: PIS_COFINS_PADRAO.PRESUMIDO,
  aliquota2027: 10.5,
  icmsForaDaBase: 0,
  varCusto: { monofasico: 0, seletivo: 0, demais: 0 },
  centavos: [49, 69, 79, 99],
};

const limitar = (v: unknown, min: number, max: number, padrao: number) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

/** Lê uma configuração salva (ou digitada) sem deixar passar valor fora de faixa. */
export function lerConfig(v: unknown): ConfigTributaria {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const regime = (["SIMPLES", "PRESUMIDO", "REAL"] as Regime[]).includes(o.regime as Regime) ? (o.regime as Regime) : CONFIG_PADRAO.regime;
  const vc = (o.varCusto && typeof o.varCusto === "object" ? o.varCusto : {}) as Record<string, unknown>;
  const centavos = Array.isArray(o.centavos) ? [...new Set(o.centavos.map((c) => Math.round(Number(c))).filter((c) => c >= 0 && c <= 99))].sort((a, b) => a - b) : [];
  return {
    regime,
    simplesAliquota: limitar(o.simplesAliquota, 0, 30, CONFIG_PADRAO.simplesAliquota),
    simplesFatiaPisCofins: limitar(o.simplesFatiaPisCofins, 0, 60, CONFIG_PADRAO.simplesFatiaPisCofins),
    pisCofinsHoje: limitar(o.pisCofinsHoje, 0, 15, PIS_COFINS_PADRAO[regime]),
    aliquota2027: limitar(o.aliquota2027, 0, 40, CONFIG_PADRAO.aliquota2027),
    icmsForaDaBase: limitar(o.icmsForaDaBase, 0, 40, 0),
    varCusto: {
      monofasico: limitar(vc.monofasico, -50, 100, 0),
      seletivo: limitar(vc.seletivo, -50, 100, 0),
      demais: limitar(vc.demais, -50, 100, 0),
    },
    centavos: centavos.length ? centavos : CONFIG_PADRAO.centavos,
  };
}

// ---------------------------------------------------------------- leitura da loja

export type Origem = "erp" | "ncm" | "padrao";

export interface ItemTributario {
  uid: string;
  loja: string;
  codigo: string;
  ean: string;
  descricao: string;
  m1: string;
  m2: string;
  m3: string;
  idFamilia: string;
  familia: string;
  ncm: string;
  preco: number | null;
  /** custo de nota (com imposto) */
  custo: number | null;
  estoque: number | null;
  qtdPeriodo: number;
  vendaPeriodo: number;
  emOferta: boolean;
  regimeHoje: RegimeHoje;
  origemHoje: Origem;
  /** o que o cadastro fiscal do ERP diz, em texto, quando existe */
  cadastroErp: string;
  tratamento: Tratamento2027;
  possivel: Tratamento2027 | null;
  baseLegal: string;
  seletivo: string | null;
  alertas: string[];
  curva: string;
}

/** Número vindo da loja; vazio continua vazio (nunca vira zero). */
export function numeroOuNulo(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[R$%\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const texto = (v: unknown) => String(v ?? "").trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const objeto = (v: unknown): Record<string, unknown> => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string" && v.trim().startsWith("{")) { try { return JSON.parse(v); } catch { return {}; } }
  return {};
};

/** Tabelas de apoio do ERP (relatórios opcionais), indexadas pelo id. */
export interface ApoioFiscal {
  pisCofins: Map<string, Record<string, unknown>>;
  ncm: Map<string, Record<string, unknown>>;
}
export function lerApoio(dados: unknown[]): Map<string, Record<string, unknown>> {
  const m = new Map<string, Record<string, unknown>>();
  for (const l of dados ?? []) {
    const linha = objeto((l as Record<string, unknown>)?.linha ?? l);
    // VR usa "id"; o WebSac usa o código da própria tabela.
    const id = texto(linha.id ?? linha.codpiscofins ?? linha.codncm ?? linha.codembal ?? linha.codunidade);
    if (id) m.set(id, linha);
  }
  return m;
}

const doisDig = (v: unknown, n: number) => digitosNcm(v).padStart(n, "0");

/** NCM do produto a partir do que o ERP guarda: ncm, ncm1/2/3 ou id_ncm (com a tabela de apoio). */
export function ncmDoCadastro(fiscal: Record<string, unknown>, apoioNcm?: Map<string, Record<string, unknown>>): string {
  const partes = (o: Record<string, unknown>) => {
    if (o.ncm1 === undefined || o.ncm1 === null || o.ncm1 === "") return "";
    const n1 = digitosNcm(o.ncm1);
    if (!n1 || Number(n1) === 0) return "";
    return doisDig(o.ncm1, 4) + doisDig(o.ncm2, 2) + doisDig(o.ncm3, 2);
  };
  const direto = partes(fiscal) || digitosNcm(fiscal.ncm ?? fiscal.codigoncm ?? fiscal.codigo_ncm);
  if (direto.length >= 4) return direto.slice(0, 8);
  const id = texto(fiscal.id_ncm ?? fiscal.codncm);
  const linha = id && apoioNcm ? apoioNcm.get(id) : undefined;
  if (linha) {
    const viaTabela = partes(linha) || digitosNcm(linha.ncm ?? linha.codigoncm ?? linha.codigo);
    if (viaTabela.length >= 4) return viaTabela.slice(0, 8);
  }
  // Sem a tabela, um código de 8 dígitos já é o próprio NCM.
  return !linha && /^\d{8}$/.test(id) ? id : "";
}

/** Regime de PIS/Cofins pelo CST ou pela descrição da situação tributária cadastrada no ERP. */
export function regimePorCadastro(cst: unknown, descricao: unknown): RegimeHoje | null {
  const d = semAcento(texto(descricao));
  if (/MONOF/.test(d)) return "MONOFASICO";
  if (/SUBST/.test(d)) return "ST";
  if (/ALIQ.*ZERO|ZERO/.test(d)) return "ZERO";
  if (/ISENT|NAO TRIB|SEM INCID|SUSPENS|IMUN/.test(d)) return "ISENTO";
  const c = digitosNcm(cst);
  if (c) {
    const n = Number(c);
    if (n === 4) return "MONOFASICO";
    if (n === 5) return "ST";
    if (n === 6) return "ZERO";
    if (n >= 7 && n <= 9) return "ISENTO";
    if (n >= 1 && n <= 3) return "TRIBUTADO";
    if (n === 49 || n === 99) return "TRIBUTADO";
  }
  if (/TRIBUT/.test(d)) return "TRIBUTADO";
  return null;
}

/** Códigos de classificação da reforma já conferidos na tabela oficial. */
const CCLASSTRIB: Record<string, Tratamento2027> = { "200014": "ZERO", "200035": "RED60" };

function reformaPeloCadastro(fiscal: Record<string, unknown>): { t: Tratamento2027; de: string } | null {
  for (const [k, v] of Object.entries(fiscal)) {
    if (v === null || v === undefined || v === "") continue;
    if (/classtrib/i.test(k)) {
      const t = CCLASSTRIB[digitosNcm(v)];
      if (t) return { t, de: `cClassTrib ${digitosNcm(v)}` };
    }
    if (/reduc.*(cbs|ibs)|(cbs|ibs).*reduc/i.test(k)) {
      const n = numeroOuNulo(v);
      if (n !== null && n >= 99.5) return { t: "ZERO", de: "redução de 100% no cadastro" };
      if (n !== null && Math.abs(n - 60) < 0.5) return { t: "RED60", de: "redução de 60% no cadastro" };
    }
  }
  return null;
}

export const NOME_REGIME_HOJE: Record<RegimeHoje, string> = {
  MONOFASICO: "Monofásico", ST: "Substituição", ZERO: "Alíquota zero", ISENTO: "Isento", TRIBUTADO: "Tributado",
};
export const NOME_TRATAMENTO: Record<Tratamento2027, string> = { ZERO: "Alíquota zero", RED60: "Redução de 60%", PADRAO: "Alíquota cheia" };

const paga = (r: RegimeHoje) => r === "TRIBUTADO";

export function normalizarItens(dados: unknown[], apoio?: Partial<ApoioFiscal>): ItemTributario[] {
  const saida: ItemTributario[] = [];
  (dados || []).forEach((l, i) => {
    if (!l || typeof l !== "object") return;
    const codigo = texto(pick(l, "codigo", "id_produto", "codigo_produto"));
    const descricao = texto(pick(l, "descricao", "descricaocompleta", "produto"));
    if (!codigo && !descricao) return;
    const fiscal = { ...objeto(pick(l, "fiscal_loja")), ...objeto(pick(l, "fiscal")) };
    const ncm = ncmDoCadastro(fiscal, apoio?.ncm) || digitosNcm(pick(l, "ncm")).slice(0, 8);
    const alertas: string[] = [];

    // ---- hoje (PIS/Cofins) ----
    const idTipo = texto(fiscal.id_tipopiscofins ?? fiscal.id_tipopiscofinsdebito ?? fiscal.id_piscofins ?? fiscal.codpiscofinssai ?? fiscal.codpiscofins);
    const linhaTipo = idTipo && apoio?.pisCofins ? apoio.pisCofins.get(idTipo) : undefined;
    const cstDireto = fiscal.cstpiscofins ?? fiscal.cst_pis ?? fiscal.cstpis ?? fiscal.cst_piscofins ?? fiscal.cstpiscofinsdebito;
    const peloErp = linhaTipo
      ? regimePorCadastro(linhaTipo.cst ?? linhaTipo.cstdebito ?? linhaTipo.cst_debito ?? linhaTipo.cstsaida ?? linhaTipo.codcst ?? linhaTipo.cstpiscofins, linhaTipo.descricao)
      : regimePorCadastro(cstDireto, "");
    const peloNcm = regimeHojePorNcm(ncm);
    let regimeHoje: RegimeHoje = "TRIBUTADO";
    let origemHoje: Origem = "padrao";
    if (peloErp) { regimeHoje = peloErp; origemHoje = "erp"; } else if (peloNcm) { regimeHoje = peloNcm.regime; origemHoje = "ncm"; }
    if (peloErp && peloNcm && paga(peloErp) !== paga(peloNcm.regime)) {
      alertas.push(`Cadastro da loja: ${NOME_REGIME_HOJE[peloErp]}; pelo NCM seria ${NOME_REGIME_HOJE[peloNcm.regime]}`);
    }
    if (!peloErp && peloNcm?.conferir) alertas.push(peloNcm.conferir);
    const cadastroErp = linhaTipo
      ? [texto(linhaTipo.cst ?? linhaTipo.cstdebito ?? linhaTipo.codcst), texto(linhaTipo.descricao)].filter(Boolean).join(" · ")
      : cstDireto !== undefined && cstDireto !== null && cstDireto !== "" ? `CST ${texto(cstDireto)}` : idTipo ? `tipo ${idTipo}` : "";

    // ---- 2027 ----
    const e = enquadrar2027(ncm);
    const doErp = reformaPeloCadastro(fiscal);
    let tratamento = e.tratamento;
    let baseLegal = e.base;
    let possivel = e.possivel;
    if (doErp) {
      if (doErp.t !== e.tratamento && !(e.possivel && e.possivel === doErp.t)) alertas.push(`Cadastro da loja (${doErp.de}) difere do NCM: ${e.base}`);
      tratamento = doErp.t; baseLegal = `Cadastro da loja: ${doErp.de}`; possivel = null;
    } else if (e.conferir) {
      alertas.push(e.possivel ? `Pode ter ${NOME_TRATAMENTO[e.possivel].toLowerCase()}: ${e.conferir}` : e.conferir);
    }

    const idFamiliaBruto = texto(pick(l, "id_familia", "id_familiaproduto"));
    const idFamilia = idFamiliaBruto && idFamiliaBruto !== "0" ? idFamiliaBruto : "";
    const loja = texto(pick(l, "id_loja", "loja"));
    saida.push({
      uid: `${loja}|${codigo}|${i}`,
      loja, codigo,
      ean: texto(pick(l, "codigo_barras", "ean", "barras", "barcode")),
      descricao,
      m1: mercadologicoNivel1(l) || "SEM MERCADOLÓGICO",
      m2: mercadologicoNivel2(l),
      m3: mercadologicoNivel3(l),
      idFamilia,
      familia: idFamilia ? texto(pick(l, "familia")) || `Família ${idFamilia}` : "",
      ncm,
      preco: numeroOuNulo(pick(l, "preco_atual", "precovenda", "preco")),
      custo: numeroOuNulo(pick(l, "custo_com_imposto", "custocomimposto", "custo_atual", "custo")),
      estoque: numeroOuNulo(pick(l, "estoque_atual", "estoque")),
      qtdPeriodo: numeroOuNulo(pick(l, "quantidade_periodo", "quantidade", "volume")) ?? 0,
      vendaPeriodo: numeroOuNulo(pick(l, "venda_periodo", "vendas", "valor_venda")) ?? 0,
      emOferta: ["S", "SIM", "T", "TRUE", "1"].includes(semAcento(texto(pick(l, "em_oferta_hoje")))) || pick(l, "em_oferta_hoje") === true,
      regimeHoje, origemHoje, cadastroErp,
      tratamento, possivel, baseLegal, seletivo: e.seletivo,
      alertas,
      curva: "SV",
    });
  });
  return classificarCurva(saida);
}

/** Quais campos fiscais a loja mandou (para conferir a leitura do cadastro). */
export function camposFiscais(dados: unknown[]): string[] {
  const nomes = new Set<string>();
  for (const l of (dados ?? []).slice(0, 300)) {
    for (const k of Object.keys(objeto(pick(l, "fiscal")))) nomes.add(k);
    for (const k of Object.keys(objeto(pick(l, "fiscal_loja")))) nomes.add(`loja.${k}`);
  }
  return [...nomes].sort();
}

// Curva ABCD da consultoria: 4 níveis x 4 subníveis sobre o acumulado da venda.
const LIMITES_CURVA: [string, number][] = [
  ["A1", 20.3], ["A2", 31.5], ["A3", 40.5], ["A4", 45], ["B1", 56.3], ["B2", 62.5], ["B3", 67.5], ["B4", 70],
  ["C1", 79], ["C2", 84], ["C3", 88], ["C4", 90], ["D1", 94.5], ["D2", 97], ["D3", 99], ["D4", 100],
];
export const CURVAS = LIMITES_CURVA.map(([c]) => c);

export function classificarCurva<T extends { vendaPeriodo: number; curva: string }>(itens: T[]): T[] {
  const total = itens.reduce((s, i) => s + Math.max(0, i.vendaPeriodo), 0);
  if (total <= 0) return itens;
  const ordenados = [...itens].sort((a, b) => b.vendaPeriodo - a.vendaPeriodo);
  let acumulado = 0;
  for (const i of ordenados) {
    if (i.vendaPeriodo <= 0) { i.curva = "SV"; continue; }
    // A faixa é a do acumulado ANTES do item: o primeiro produto é sempre A1.
    const antes = (acumulado / total) * 100;
    acumulado += i.vendaPeriodo;
    i.curva = (LIMITES_CURVA.find(([, lim]) => antes < lim) ?? LIMITES_CURVA[LIMITES_CURVA.length - 1])[0];
  }
  return itens;
}

// ---------------------------------------------------------------- cálculo

export interface Calculo {
  /** imposto sobre a venda, em R$ por unidade */
  impostoHoje: number;
  imposto2027: number;
  /** custo líquido de crédito, em R$ por unidade */
  custoHoje: number;
  custo2027: number;
  /** margem em R$ por unidade (preço - imposto da venda - custo líquido) */
  margemHoje: number;
  margem2027: number;
  /** margem sobre o preço, em % */
  margemHojePct: number | null;
  margem2027Pct: number | null;
  /** margem2027 - margemHoje, por unidade, mantendo o preço atual */
  diferenca: number;
  /** diferença x quantidade vendida no período, levada a 30 dias */
  impactoMes: number;
  /** preço que devolve a margem em R$ de hoje (sem arredondar) */
  precoEquilibrio: number;
  /** preço de equilíbrio na terminação aceita */
  precoSugerido: number;
  /** variação do preço sugerido sobre o atual, em % */
  variacaoPct: number;
  margemSugeridoPct: number | null;
}

const aliquota2027Do = (t: Tratamento2027, cfg: ConfigTributaria) => (t === "ZERO" ? 0 : t === "RED60" ? cfg.aliquota2027 * 0.4 : cfg.aliquota2027) / 100;

/** Fração do preço de venda que vira imposto sobre o consumo em 2027. */
export function fracao2027(t: Tratamento2027, cfg: ConfigTributaria): number {
  if (cfg.regime === "SIMPLES") return cfg.simplesAliquota / 100;
  const a = aliquota2027Do(t, cfg);
  return (a * (1 - cfg.icmsForaDaBase / 100)) / (1 + a);
}

/** Fração do preço de venda que é PIS/Cofins hoje. */
export function fracaoHoje(r: RegimeHoje, cfg: ConfigTributaria): number {
  if (cfg.regime === "SIMPLES") {
    const das = cfg.simplesAliquota / 100;
    return paga(r) ? das : das * (1 - cfg.simplesFatiaPisCofins / 100);
  }
  return paga(r) ? cfg.pisCofinsHoje / 100 : 0;
}

/**
 * Menor preço com terminação aceita que não fica abaixo do preço calculado.
 * Arredonda para cima de propósito: é o preço que mantém a margem.
 */
export function arredondarTerminacao(preco: number, centavos: number[]): number {
  if (!(preco > 0)) return 0;
  const alvo = Math.round(preco * 100);
  const lista = centavos.length ? centavos : [99];
  let melhor = Infinity;
  const base = Math.floor(alvo / 100);
  for (const real of [base, base + 1]) {
    for (const c of lista) {
      const v = real * 100 + c;
      if (v >= alvo && v < melhor) melhor = v;
    }
  }
  return melhor / 100;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calcular(item: Pick<ItemTributario, "preco" | "custo" | "regimeHoje" | "tratamento" | "seletivo" | "qtdPeriodo">, cfg: ConfigTributaria, diasPeriodo: number): Calculo | null {
  const preco = item.preco, custo = item.custo;
  if (preco === null || custo === null || !(preco > 0) || !(custo > 0)) return null;
  const mono = item.regimeHoje === "MONOFASICO" || item.regimeHoje === "ST";

  // hoje
  const fHoje = fracaoHoje(item.regimeHoje, cfg);
  const creditoHoje = cfg.regime === "REAL" && paga(item.regimeHoje) ? cfg.pisCofinsHoje / 100 : 0;
  const impostoHoje = preco * fHoje;
  const custoHoje = custo * (1 - creditoHoje);
  const margemHoje = preco - impostoHoje - custoHoje;

  // 2027
  const var27 = (item.seletivo ? cfg.varCusto.seletivo : mono ? cfg.varCusto.monofasico : cfg.varCusto.demais) / 100;
  const custoNota27 = custo * (1 + var27);
  const a = aliquota2027Do(item.tratamento, cfg);
  const custo2027 = cfg.regime === "SIMPLES" ? custoNota27 : custoNota27 / (1 + a);
  const f27 = fracao2027(item.tratamento, cfg);
  const imposto2027 = preco * f27;
  const margem2027 = preco - imposto2027 - custo2027;

  const diferenca = margem2027 - margemHoje;
  const precoEquilibrio = (margemHoje + custo2027) / (1 - f27);
  // Diferença menor que meio centavo é ruído de arredondamento: o preço fica como está.
  const precoSugerido = Math.abs(precoEquilibrio - preco) < 0.005 ? preco : arredondarTerminacao(precoEquilibrio, cfg.centavos);
  const margemSug = precoSugerido - precoSugerido * f27 - custo2027;
  const dias = diasPeriodo > 0 ? diasPeriodo : 30;
  return {
    impostoHoje, imposto2027, custoHoje, custo2027, margemHoje, margem2027,
    margemHojePct: (margemHoje / preco) * 100,
    margem2027Pct: (margem2027 / preco) * 100,
    diferenca,
    impactoMes: (diferenca * item.qtdPeriodo * 30) / dias,
    precoEquilibrio: r2(precoEquilibrio),
    precoSugerido,
    variacaoPct: ((precoSugerido - preco) / preco) * 100,
    margemSugeridoPct: precoSugerido > 0 ? (margemSug / precoSugerido) * 100 : null,
  };
}

export interface LinhaTributaria extends ItemTributario { calc: Calculo | null }

/**
 * Calcula todos os itens e iguala o preço sugerido dentro da família: produtos da mesma família e com
 * o mesmo preço atual recebem o mesmo preço novo (o maior do grupo, que mantém a margem de todos).
 */
export function calcularTodos(itens: ItemTributario[], cfg: ConfigTributaria, diasPeriodo: number): LinhaTributaria[] {
  const linhas: LinhaTributaria[] = itens.map((i) => ({ ...i, calc: calcular(i, cfg, diasPeriodo) }));
  const grupos = new Map<string, LinhaTributaria[]>();
  for (const l of linhas) {
    if (!l.idFamilia || !l.calc || l.preco === null) continue;
    const k = `${l.loja}|${l.idFamilia}|${l.preco.toFixed(2)}`;
    (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(l);
  }
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const maior = Math.max(...g.map((l) => l.calc!.precoSugerido));
    for (const l of g) {
      const c = l.calc!;
      if (c.precoSugerido === maior || l.preco === null) continue;
      const f27 = fracao2027(l.tratamento, cfg);
      c.precoSugerido = maior;
      c.variacaoPct = ((maior - l.preco) / l.preco) * 100;
      c.margemSugeridoPct = ((maior - maior * f27 - c.custo2027) / maior) * 100;
    }
  }
  return linhas;
}

// ---------------------------------------------------------------- filtros e resumo

export const TODOS = "__all__";
export interface Filtros {
  m1: string; m2: string; curva: string; hoje: string; tratamento: string;
  soMonofasicos: boolean; soPerde: boolean; soAlertas: boolean; esconderOferta: boolean; busca: string;
}
export const filtrosIniciais: Filtros = {
  m1: TODOS, m2: TODOS, curva: TODOS, hoje: TODOS, tratamento: TODOS,
  soMonofasicos: false, soPerde: false, soAlertas: false, esconderOferta: false, busca: "",
};

/** Perda relevante: mais de um centavo por unidade. */
export const perde = (l: LinhaTributaria) => !!l.calc && l.calc.diferenca < -0.005;
export const ehMonofasico = (l: { regimeHoje: RegimeHoje }) => l.regimeHoje === "MONOFASICO" || l.regimeHoje === "ST";

export function filtrar(linhas: LinhaTributaria[], f: Filtros): LinhaTributaria[] {
  const termo = semAcento(f.busca.trim());
  return linhas.filter((l) => {
    if (f.m1 !== TODOS && l.m1 !== f.m1) return false;
    if (f.m2 !== TODOS && l.m2 !== f.m2) return false;
    if (f.curva !== TODOS && (f.curva.length === 1 ? l.curva[0] !== f.curva : l.curva !== f.curva)) return false;
    if (f.hoje !== TODOS && l.regimeHoje !== f.hoje) return false;
    if (f.tratamento !== TODOS && (f.tratamento === "SELETIVO" ? !l.seletivo : l.tratamento !== f.tratamento)) return false;
    if (f.soMonofasicos && !ehMonofasico(l)) return false;
    if (f.soPerde && !perde(l)) return false;
    if (f.soAlertas && l.alertas.length === 0) return false;
    if (f.esconderOferta && l.emOferta) return false;
    if (termo && !(semAcento(l.descricao).includes(termo) || l.codigo.includes(termo) || l.ean.includes(termo) || l.ncm.includes(termo))) return false;
    return true;
  });
}

export interface Resumo {
  itens: number;
  semCalculo: number;
  monofasicos: number;
  impactoMes: number;
  impactoMonofasicos: number;
  perdem: number;
  /** venda mensal dos itens calculados */
  vendaMes: number;
  /** reajuste médio sugerido, ponderado pela venda */
  reajusteMedioPct: number | null;
  margemHojePct: number | null;
  margem2027Pct: number | null;
}

export function resumir(linhas: LinhaTributaria[], diasPeriodo: number): Resumo {
  const fator = 30 / (diasPeriodo > 0 ? diasPeriodo : 30);
  const r: Resumo = { itens: linhas.length, semCalculo: 0, monofasicos: 0, impactoMes: 0, impactoMonofasicos: 0, perdem: 0, vendaMes: 0, reajusteMedioPct: null, margemHojePct: null, margem2027Pct: null };
  let peso = 0, somaReaj = 0, margemHoje = 0, margem27 = 0, receita = 0;
  for (const l of linhas) {
    if (ehMonofasico(l)) r.monofasicos += 1;
    if (!l.calc || l.preco === null) { r.semCalculo += 1; continue; }
    r.impactoMes += l.calc.impactoMes;
    if (ehMonofasico(l)) r.impactoMonofasicos += l.calc.impactoMes;
    if (perde(l)) r.perdem += 1;
    r.vendaMes += l.vendaPeriodo * fator;
    if (l.qtdPeriodo > 0) {
      const rec = l.preco * l.qtdPeriodo;
      peso += rec; somaReaj += l.calc.variacaoPct * rec;
      receita += rec; margemHoje += l.calc.margemHoje * l.qtdPeriodo; margem27 += l.calc.margem2027 * l.qtdPeriodo;
    }
  }
  if (peso > 0) r.reajusteMedioPct = somaReaj / peso;
  if (receita > 0) { r.margemHojePct = (margemHoje / receita) * 100; r.margem2027Pct = (margem27 / receita) * 100; }
  return r;
}

export function impactoPorDepartamento(linhas: LinhaTributaria[]): { nome: string; impacto: number }[] {
  const m = new Map<string, number>();
  for (const l of linhas) if (l.calc) m.set(l.m1, (m.get(l.m1) ?? 0) + l.calc.impactoMes);
  return [...m.entries()].map(([nome, impacto]) => ({ nome, impacto })).filter((d) => Math.abs(d.impacto) >= 0.005).sort((a, b) => a.impacto - b.impacto);
}

export type ColunaOrdem =
  | "codigo" | "descricao" | "m1" | "curva" | "ncm" | "regimeHoje" | "tratamento" | "custo" | "preco"
  | "margemHojePct" | "margem2027Pct" | "diferenca" | "impactoMes" | "precoSugerido" | "variacaoPct" | "margemSugeridoPct" | "qtdPeriodo";

const valorOrdem = (l: LinhaTributaria, col: ColunaOrdem): string | number | null => {
  switch (col) {
    case "codigo": return Number(l.codigo) || l.codigo;
    case "descricao": case "m1": case "curva": case "ncm": case "regimeHoje": case "tratamento": return l[col];
    case "custo": case "preco": case "qtdPeriodo": return l[col];
    default: return l.calc ? l.calc[col] : null;
  }
};

/** Ordena por uma coluna; valores vazios ficam sempre no fim. */
export function ordenarPor(linhas: LinhaTributaria[], col: ColunaOrdem, dir: "asc" | "desc"): LinhaTributaria[] {
  const sinal = dir === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => {
    const va = valorOrdem(a, col), vb = valorOrdem(b, col);
    const vazioA = va === null || va === "", vazioB = vb === null || vb === "";
    if (vazioA || vazioB) return vazioA === vazioB ? 0 : vazioA ? 1 : -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * sinal;
    return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * sinal;
  });
}

/** Marcar ou desmarcar um item leva junto a família (mesma loja e mesmo preço atual). */
export function alternarSelecao(selecionados: Set<string>, item: LinhaTributaria, todos: LinhaTributaria[], marcar: boolean): Set<string> {
  const alvo = item.idFamilia ? todos.filter((l) => l.loja === item.loja && l.idFamilia === item.idFamilia && l.preco === item.preco) : [item];
  const novo = new Set(selecionados);
  for (const l of alvo) { if (marcar) novo.add(l.uid); else novo.delete(l.uid); }
  return novo;
}

/** Só entra no envio quem tem preço novo diferente do atual. */
export const mudaPreco = (l: LinhaTributaria) => !!l.calc && l.preco !== null && Math.abs(l.calc.precoSugerido - l.preco) >= 0.005;

export function linhasExportacao(linhas: LinhaTributaria[]) {
  const n = (v: number | null | undefined, casas = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Number(v.toFixed(casas)));
  return linhas.map((l) => ({
    "Código": l.codigo,
    "EAN": l.ean,
    "Descrição": l.descricao,
    "Departamento": l.m1,
    "Curva": l.curva,
    "NCM": l.ncm,
    "PIS/Cofins hoje": NOME_REGIME_HOJE[l.regimeHoje],
    "Origem": l.origemHoje === "erp" ? "Cadastro da loja" : l.origemHoje === "ncm" ? "NCM" : "Sem informação",
    "2027": NOME_TRATAMENTO[l.tratamento] + (l.seletivo ? " + Seletivo" : ""),
    "Base": l.baseLegal,
    "Custo": n(l.custo),
    "Preço atual": n(l.preco),
    "Margem hoje %": n(l.calc?.margemHojePct),
    "Margem 2027 %": n(l.calc?.margem2027Pct),
    "Diferença R$/un": n(l.calc?.diferenca, 4),
    "Impacto no mês R$": n(l.calc?.impactoMes),
    "Preço de equilíbrio": n(l.calc?.precoEquilibrio),
    "Preço sugerido": n(l.calc?.precoSugerido),
    "Variação %": n(l.calc?.variacaoPct),
    "Qtd no período": n(l.qtdPeriodo, 3),
    "Alertas": l.alertas.join(" | "),
  }));
}

/** Janela padrão de vendas: os últimos 90 dias até ontem. */
export function periodoPadrao(hoje: string, dias = 90): { inicio: string; fim: string; dias: number } {
  const fim = new Date(Date.parse(`${hoje}T00:00:00Z`) - 86400000);
  const inicio = new Date(fim.getTime() - (dias - 1) * 86400000);
  return { inicio: inicio.toISOString().slice(0, 10), fim: fim.toISOString().slice(0, 10), dias };
}
