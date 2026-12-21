/** Regras do Book: leitura das fontes por mês, indicadores, comparações e listas. Sem acesso a banco. */
import { CASAS_MARGEM } from "@/lib/formatoMargem";
import { pick } from "@/lib/pick";
import { mercadologicoNivel1, mercadologicoNivel2 } from "@/lib/mercadologico";
import { corMeta, corVariacao, limitesMes, pctMeta, positivo, somarMeses, variacao, type Cor } from "@/lib/carteira";

type Linha = Record<string, unknown>;

export interface HistoricoCompra { departamento: string; venda: unknown; cmv: unknown; compra: unknown }
export interface BookKpi {
  departamento: string; cupons: number | null; mix_itens: number | null; volume: number | null;
  ruptura_pct: number | null; compras: number | null;
}
/** Tudo o que existe salvo de uma loja em um mês. */
export interface FontesMes {
  kpis?: unknown;
  secoes?: Linha[];
  comprasVendas?: Linha[];
  historico?: HistoricoCompra[];
  book?: BookKpi[];
}

export interface Indicadores {
  faturamento: number | null; margemPct: number | null; cupons: number | null; ticket: number | null;
  mix: number | null; volume: number | null; compras: number | null; comprasVendasPct: number | null;
  rupturaPct: number | null;
}

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(x) ? x : 0;
};
const numOuNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : null;
};

/** Chave do departamento para casar fontes que escrevem o nome com e sem acento. */
export const chaveDepto = (s: unknown) =>
  String(s ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

const TOTAIS = new Set(["LOJA", "GERAL", "TOTAL"]);
const VENDA = ["vendas", "venda", "total_vendido", "total_venda", "valor", "faturamento"];
const CUSTO = ["custo", "cmv", "custo_total"];
const VOLUME = ["volume", "qtde", "quantidade", "qtd", "qtde_venda", "qtd_vendida"];
const COMPRA = ["compras", "compra", "total_compra", "total_compras", "valor_compra"];

export interface DeptoMes {
  chave: string; nome: string; faturamento: number; lucro: number | null; volume: number;
  categorias: Record<string, number>;
}

/** Venda por departamento no mês, a partir das seções salvas ou, se faltarem, do histórico de compras. */
export function deptosDoMes(f: FontesMes | undefined): Map<string, DeptoMes> {
  const out = new Map<string, DeptoMes>();
  const de = (nome: string) => {
    const chave = chaveDepto(nome);
    let d = out.get(chave);
    if (!d) { d = { chave, nome: nome.trim().toUpperCase(), faturamento: 0, lucro: null, volume: 0, categorias: {} }; out.set(chave, d); }
    return d;
  };
  for (const l of f?.secoes || []) {
    const nome = mercadologicoNivel1(l);
    if (!nome || TOTAIS.has(chaveDepto(nome))) continue;
    const d = de(nome);
    const venda = n(pick(l, ...VENDA)), custo = n(pick(l, ...CUSTO));
    const lucro = custo > 0 ? venda - custo : numOuNull(pick(l, "lucro"));
    d.faturamento += venda;
    if (lucro != null) d.lucro = (d.lucro ?? 0) + lucro;
    d.volume += n(pick(l, ...VOLUME));
    const cat = mercadologicoNivel2(l);
    if (cat) d.categorias[cat] = (d.categorias[cat] || 0) + venda;
  }
  if (out.size === 0) {
    for (const h of f?.historico || []) {
      if (!h.departamento || TOTAIS.has(chaveDepto(h.departamento))) continue;
      const d = de(h.departamento);
      d.faturamento += n(h.venda);
      if (n(h.cmv) > 0) d.lucro = (d.lucro ?? 0) + n(h.venda) - n(h.cmv);
    }
  }
  for (const [k, d] of out) if (d.faturamento <= 0) out.delete(k);
  return out;
}

const somaHistorico = (f: FontesMes | undefined, campo: "venda" | "compra", depto?: string) =>
  (f?.historico || [])
    .filter((h) => !TOTAIS.has(chaveDepto(h.departamento)) && (!depto || chaveDepto(h.departamento) === depto))
    .reduce((s, h) => s + n(h[campo]), 0);

const somaComprasVendas = (f: FontesMes | undefined, depto?: string) =>
  (f?.comprasVendas || [])
    .filter((l) => !depto || chaveDepto(mercadologicoNivel1(l)) === depto)
    .reduce((s, l) => s + n(pick(l, ...COMPRA)), 0);

const VAZIO: Indicadores = {
  faturamento: null, margemPct: null, cupons: null, ticket: null, mix: null, volume: null,
  compras: null, comprasVendasPct: null, rupturaPct: null,
};

/** Indicadores do mês para a loja toda ou para um departamento (pela chave). Sem dado = null, nunca zero. */
export function indicadoresDoMes(f: FontesMes | undefined, depto?: string): Indicadores {
  if (!f) return { ...VAZIO };
  const book = (f.book || []).find((b) => chaveDepto(b.departamento) === (depto || ""));
  let fat: number | null, margem: number | null = null, cupons: number | null, mix: number | null,
    volume: number | null, compras: number | null, ticketInformado: number | null = null;

  if (!depto) {
    const k = (Array.isArray(f.kpis) ? f.kpis[0] : f.kpis) as Linha | undefined;
    fat = positivo(pick(k, "faturamento", "vendas", "total_vendido", "venda")) ??
      positivo(somaHistorico(f, "venda")) ??
      positivo([...deptosDoMes(f).values()].reduce((s, d) => s + d.faturamento, 0));
    const cmv = n(pick(k, "cmv", "custo", "custo_total"));
    const lucro = numOuNull(pick(k, "lucro", "arrecadacao"));
    const informada = numOuNull(pick(k, "margem_pct", "margem"));
    if (fat && cmv > 0) margem = ((fat - cmv) / fat) * 100;
    else if (fat && lucro != null) margem = (lucro / fat) * 100;
    else if (informada != null) margem = Math.abs(informada) <= 1 ? informada * 100 : informada;
    cupons = positivo(pick(k, "cupons")) ?? positivo(book?.cupons);
    ticketInformado = positivo(pick(k, "ticket_medio"));
    mix = positivo(pick(k, "mix")) ?? positivo(book?.mix_itens);
    volume = positivo(pick(k, "volume")) ?? positivo(book?.volume);
    compras = positivo(somaHistorico(f, "compra")) ?? positivo(somaComprasVendas(f)) ??
      positivo(pick(k, "compras")) ?? positivo(book?.compras);
  } else {
    const d = deptosDoMes(f).get(depto);
    fat = positivo(d?.faturamento) ?? positivo(somaHistorico(f, "venda", depto));
    if (fat && d?.lucro != null) margem = (d.lucro / fat) * 100;
    cupons = positivo(book?.cupons);
    mix = positivo(book?.mix_itens);
    volume = positivo(d?.volume) ?? positivo(book?.volume);
    compras = positivo(somaHistorico(f, "compra", depto)) ?? positivo(somaComprasVendas(f, depto)) ?? positivo(book?.compras);
  }
  return {
    faturamento: fat, margemPct: margem, cupons,
    ticket: fat && cupons ? fat / cupons : ticketInformado,
    mix, volume, compras,
    comprasVendasPct: fat && compras ? (compras / fat) * 100 : null,
    rupturaPct: book?.ruptura_pct ?? null,
  };
}

export type TipoValor = "moeda" | "moeda2" | "inteiro" | "pp";
export interface DefIndicador {
  id: string; titulo: string; campo: keyof Indicadores; tipo: TipoValor; subirRuim?: boolean;
  /** Casas decimais de um percentual; a margem usa 2 (regra do dono). */
  casas?: number;
}
/** Páginas 2 a 9, na ordem do book. */
export const INDICADORES: DefIndicador[] = [
  { id: "faturamento", titulo: "Faturamento", campo: "faturamento", tipo: "moeda" },
  { id: "mix", titulo: "Mix de itens vendidos", campo: "mix", tipo: "inteiro" },
  { id: "volume", titulo: "Volume", campo: "volume", tipo: "inteiro" },
  { id: "cupons", titulo: "Número de cupons", campo: "cupons", tipo: "inteiro" },
  { id: "ticket", titulo: "Ticket médio", campo: "ticket", tipo: "moeda2" },
  { id: "margem", titulo: "Margem", campo: "margemPct", tipo: "pp", casas: CASAS_MARGEM },
  { id: "compras_vendas", titulo: "Compras sobre vendas", campo: "comprasVendasPct", tipo: "pp", subirRuim: true },
  { id: "ruptura", titulo: "Ruptura", campo: "rupturaPct", tipo: "pp", subirRuim: true },
];

const dec = (v: number, casas: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function formatarValor(tipo: TipoValor, v: number, casas = 1): string {
  if (tipo === "moeda") return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  if (tipo === "moeda2") return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "inteiro") return dec(v, 0);
  return `${dec(v, casas)}%`;
}

export interface Comparacao { delta: number | null; texto: string; cor: Cor }

/** Mês atual contra uma referência: variação em % (ou em pontos percentuais) e o semáforo. */
export function comparar(def: Pick<DefIndicador, "tipo" | "subirRuim" | "casas">, atual: number | null, base: number | null): Comparacao {
  if (atual == null || base == null) return { delta: null, texto: "sem histórico", cor: "cinza" };
  const relativa = base !== 0 ? ((atual - base) / Math.abs(base)) * 100 : atual === 0 ? 0 : null;
  const cor = relativa == null ? "cinza" : corVariacao(def.subirRuim ? -relativa : relativa);
  if (def.tipo === "pp") {
    const d = atual - base;
    return { delta: d, texto: `${d > 0 ? "+" : ""}${dec(d, def.casas ?? 1)} p.p.`, cor };
  }
  if (relativa == null) return { delta: null, texto: "sem histórico", cor: "cinza" };
  return { delta: relativa, texto: `${relativa > 0 ? "+" : ""}${dec(relativa, 1)}%`, cor };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
export const nomeMesCurto = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)}/${mes.slice(2, 4)}`;

/** Título da página: o resultado em uma frase. */
export function fraseResultado(def: DefIndicador, mes: string, atual: number | null, anterior: number | null): string {
  if (atual == null) return `${def.titulo}: dado ainda não sincronizado`;
  const valor = formatarValor(def.tipo, atual, def.casas);
  if (anterior == null) return `${def.titulo} de ${valor} em ${nomeMes(mes)}`;
  const c = comparar(def, atual, anterior);
  const d = c.delta ?? 0;
  if (Math.abs(d) < 0.05) return `${def.titulo} ficou estável em ${valor} contra ${nomeMes(somarMeses(mes, -1))}`;
  const quanto = def.tipo === "pp" ? `${dec(Math.abs(d), def.casas ?? 1)} p.p.` : `${dec(Math.abs(d), 1)}%`;
  return `${def.titulo} ${d > 0 ? "subiu" : "caiu"} ${quanto} contra ${nomeMes(somarMeses(mes, -1))}, para ${valor}`;
}

/** Meses que o book lê: o ano anterior inteiro e o ano atual até o mês escolhido. */
export function mesesDoBook(mes: string): string[] {
  const { ano, mes: m } = limitesMes(mes);
  const p2 = (x: number) => String(x).padStart(2, "0");
  return [
    ...Array.from({ length: 12 }, (_, i) => `${ano - 1}-${p2(i + 1)}`),
    ...Array.from({ length: m }, (_, i) => `${ano}-${p2(i + 1)}`),
  ];
}

export interface LinhaAcumulado {
  chave: string; nome: string; acumulado: number;
  varAno: number | null; varMes: number | null; varMesAno: number | null;
}

/** Página 11: acumulado de janeiro até o mês, por departamento, com as três variações. */
export function acumuladoPorDepartamento(fontes: Record<string, FontesMes>, mes: string): LinhaAcumulado[] {
  const { ano, mes: m } = limitesMes(mes);
  const p2 = (x: number) => String(x).padStart(2, "0");
  const cache = new Map<string, Map<string, DeptoMes>>();
  const do_ = (k: string) => { if (!cache.has(k)) cache.set(k, deptosDoMes(fontes[k])); return cache.get(k)!; };
  const fat = (k: string, chave: string) => positivo(do_(k).get(chave)?.faturamento);

  const nomes = new Map<string, string>();
  for (let i = 1; i <= m; i++) for (const d of do_(`${ano}-${p2(i)}`).values()) if (!nomes.has(d.chave)) nomes.set(d.chave, d.nome);

  const out: LinhaAcumulado[] = [];
  for (const [chave, nome] of nomes) {
    let acumulado = 0, comumAno = 0, comumAnt = 0;
    for (let i = 1; i <= m; i++) {
      const a = fat(`${ano}-${p2(i)}`, chave), b = fat(`${ano - 1}-${p2(i)}`, chave);
      if (a != null) acumulado += a;
      // o ano anterior só compara nos meses em que os dois anos têm dado
      if (a != null && b != null) { comumAno += a; comumAnt += b; }
    }
    const atual = fat(mes, chave);
    out.push({
      chave, nome, acumulado,
      varAno: variacao(positivo(comumAno), positivo(comumAnt)),
      varMes: variacao(atual, fat(somarMeses(mes, -1), chave)),
      varMesAno: variacao(atual, fat(somarMeses(mes, -12), chave)),
    });
  }
  return out.sort((a, b) => b.acumulado - a.acumulado);
}

export interface VariacaoCategoria { categoria: string; atual: number; anterior: number; diferenca: number }

/** Categorias do departamento que mais cresceram e mais caíram contra o mês anterior (em R$). */
export function categoriasQueMaisVariaram(atual: Record<string, number>, anterior: Record<string, number>, limite = 5) {
  const todas: VariacaoCategoria[] = [...new Set([...Object.keys(atual), ...Object.keys(anterior)])].map((categoria) => ({
    categoria, atual: atual[categoria] || 0, anterior: anterior[categoria] || 0,
    diferenca: (atual[categoria] || 0) - (anterior[categoria] || 0),
  }));
  return {
    cresceram: todas.filter((c) => c.diferenca > 0).sort((a, b) => b.diferenca - a.diferenca).slice(0, limite),
    cairam: todas.filter((c) => c.diferenca < 0).sort((a, b) => a.diferenca - b.diferenca).slice(0, limite),
  };
}

export interface ProdutoMes {
  codigo: string; ean: string | null; descricao: string | null; departamento: string | null;
  valor: number | null; quantidade: number | null; estoque_fim_mes: number | null;
}
export interface ProdutoParado {
  codigo: string; ean: string | null; descricao: string | null; departamento: string | null;
  vendaAnterior: number; vendaAtual: number; estoque: number | null; vendaPerdida: number;
}

/** Página 13: vendeu no mês anterior e zerou, ou caiu mais de 50%, no mês atual. */
export function produtosQueDeixaramDeVender(anterior: ProdutoMes[], atual: ProdutoMes[]): ProdutoParado[] {
  const hoje = new Map(atual.map((p) => [p.codigo, p]));
  const out: ProdutoParado[] = [];
  for (const p of anterior) {
    const antes = n(p.valor);
    if (antes <= 0) continue;
    const a = hoje.get(p.codigo);
    const agora = Math.max(n(a?.valor), 0);
    if (agora !== 0 && agora >= antes * 0.5) continue;
    out.push({
      codigo: p.codigo, ean: a?.ean ?? p.ean, descricao: a?.descricao ?? p.descricao,
      departamento: a?.departamento ?? p.departamento,
      vendaAnterior: antes, vendaAtual: agora, estoque: a?.estoque_fim_mes ?? null, vendaPerdida: antes - agora,
    });
  }
  return out.sort((x, y) => y.vendaPerdida - x.vendaPerdida);
}

/** Sem mapa cadastrado, deduz o departamento do PIC pelo nome da seção (mesma regra do PIC). */
function inferirDepartamento(secao: string): string | null {
  if (/\bACOUGUE\b|CARNE|AVES|SUINO|BOVIN|FRIGORIFIC/.test(secao)) return "ACOUGUE";
  if (/HORTIFRUTI|HORTI|FLV|FRUTA|VERDURA|LEGUME/.test(secao)) return "HORTIFRUTI";
  if (/PADARIA|PANIFIC|CONFEITAR/.test(secao)) return "PADARIA";
  return null;
}

export interface MetaPic { department: string; meta_vendas: unknown; realizado_vendas: unknown }
export interface LinhaPic { departamento: string; meta: number; realizado: number | null; pct: number | null; cor: Cor }

/** Página 10: % da meta de vendas atingido por departamento do PIC, com as cores do PIC. */
export function picPorDepartamento(
  metas: MetaPic[], f: FontesMes | undefined, mapaSecoes: Record<string, string>,
): LinhaPic[] {
  const porDepto = new Map<string, { nome: string; meta: number; lancado: number }>();
  for (const m of metas) {
    const chave = chaveDepto(m.department);
    const d = porDepto.get(chave) ?? { nome: String(m.department).trim().toUpperCase(), meta: 0, lancado: 0 };
    d.meta += n(m.meta_vendas);
    d.lancado += n(m.realizado_vendas);
    porDepto.set(chave, d);
  }
  const vendaPorPic = new Map<string, number>();
  for (const l of f?.secoes || []) {
    const secao = chaveDepto(mercadologicoNivel1(l));
    const dep = chaveDepto(mapaSecoes[secao] ?? inferirDepartamento(secao) ?? secao);
    vendaPorPic.set(dep, (vendaPorPic.get(dep) || 0) + n(pick(l, ...VENDA)));
  }
  const loja = indicadoresDoMes(f).faturamento;
  const out: LinhaPic[] = [];
  for (const [chave, d] of porDepto) {
    if (d.meta <= 0) continue;
    const realizado = TOTAIS.has(chave) ? loja ?? positivo(d.lancado) : positivo(vendaPorPic.get(chave)) ?? positivo(d.lancado);
    const pct = pctMeta(realizado, d.meta);
    out.push({ departamento: d.nome, meta: d.meta, realizado, pct, cor: corMeta(pct) });
  }
  return out.sort((a, b) => (TOTAIS.has(chaveDepto(a.departamento)) ? -1 : TOTAIS.has(chaveDepto(b.departamento)) ? 1 : b.meta - a.meta));
}
