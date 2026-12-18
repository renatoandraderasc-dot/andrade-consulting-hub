// ============================================================
// Oportunidade de Festas montada no Hub.
// A consulta unica da ponte (consultas/oportunidade_festas.sql) testa cada
// produto do cadastro contra ~150 expressoes e nao termina em lojas com
// cadastro grande, qualquer que seja o periodo. Aqui a mesma regra e
// aplicada sobre relatorios leves que a ponte ja responde em segundos:
// produtos, estoque_atual e ranking_produtos (um por periodo).
// O relatorio opcional oportunidade_festas_apoio traz o que eles nao tem:
// familia, oferta de hoje, quantidade vendida em oferta e itens fora de linha.
// Modulo puro (sem Deno) para poder ser testado.
// ============================================================

export const LISTA_ESTRATEGICA = [
  // embalagens e descartaveis
  "PAPEL ALUM", "PAP ALUM", "FILME PVC", "FILME PLAST", "PAPEL FILME",
  "SACO FREEZER", "SACO P/ FREEZER", "SACO PARA FREEZER",
  "SACO ASSAR", "SACO P/ ASSAR", "SACO PARA ASSAR", "SACO ZIP",
  "PAPEL MANTEIGA",
  "PRATO DESC", "COPO DESC", "GARFO DESC", "FACA DESC", "COLHER DESC", "TACA DESC",
  "^ASSADEIRA", "FORMA ALUM", "FORMA DESC", "BANDEJA LAM",
  "^PALITO", "ESPETO BAMBU", "POTE PLAST",
  "PAPEL TOALHA", "^GUARDANAPO", "TOALHA MESA", "TOALHA DE MESA",
  "SACO LIXO", "SACO DE LIXO", "^ESPONJA", "PANO MULTIUSO", "LUVA LIMPEZA",
  // temperos
  "^ALECRIM", "CHIMICHURRI", "ERVAS FINAS", "NOZ MOSCADA", "NOZ-MOSCADA",
  "^CRAVO", "^CANELA", "^PAPRICA", "^PIMENTA DO REINO",
  "TEMPERO AVES", "TEMPERO PARA AVES", "TEMPERO P/ AVES",
  // frutas secas, conservas e confeitaria
  "^UVA PASSA", "^UVA-PASSA", "FRUTA CRISTAL", "FRUTAS CRISTAL", "^CEREJA",
  "AZEITONA PRETA", "AZEITONA RECH", "^ALCAPARRA", "^CHAMPIGNON",
  "CEBOLA CONSERVA", "CEBOLA EM CONSERVA", "^TOMATE SECO",
  "ESSENCIA BAUNILHA", "ESSENCIA DE BAUNILHA", "GELATINA INCOLOR",
  "^CHANTILLY", "CREME CHANTILLY", "^GRANULADO", "CONFEITO GRANULADO", "^COCO RALADO",
  "ACUCAR CONFEITEIRO", "ACUCAR DE CONFEITEIRO",
  "COBERTURA SORVETE", "COBERTURA PARA SORVETE", "COBERTURA P/ SORVETE",
  "CORANTE ALIM", "BISCOITO CHAMP",
  // molhos
  "MOLHO INGLES", "^SHOYU", "MOLHO SHOYU", "^BARBECUE", "MOLHO BARBECUE",
  "MOSTARDA DIJON", "MOLHO ALHO", "MOLHO DE ALHO", "MOLHO PIMENTA", "MOLHO DE PIMENTA",
  "BALSAMICO", "GELEIA PIMENTA", "GELEIA DE PIMENTA",
  "MOLHO SALADA", "MOLHO PARA SALADA", "MOLHO P/ SALADA",
  "PATE AZEITONA", "PATE DE AZEITONA",
  // oleaginosas e petiscos
  "^AMENDOA", "^NOZES", "^NOZ ", "^CASTANHA", "^PISTACHE", "^DAMASCO", "^TAMARA",
  "^AMEIXA SECA", "^TORRADA", "^CESTINHA", "^GRISSINI",
  // utilidades de festa
  "SACA ROLHA", "SACA-ROLHA", "^ABRIDOR", "^CANUDO",
  "FORMA GELO", "FORMA PARA GELO", "FORMA P/ GELO",
  "BALDE GELO", "BALDE PARA GELO", "BALDE P/ GELO",
  "PEGADOR GELO", "PEGADOR DE GELO",
  "VELA DECOR", "^MEXEDOR",
  "EMBALAGEM PRESENTE", "EMBALAGEM PARA PRESENTE", "EMBALAGEM P/ PRESENTE", "LACO PRESENTE",
] as const;

const MERC_EXCLUIDO = ["ACOUGUE", "CARNE", "PEIXARIA", "HORTI", "FLV", "PADARIA", "BEBIDA"];
const COMMODITY = /^(ARROZ|FEIJAO|LEITE|ACUCAR|OLEO|CAFE|CERV|REFRIG|PANET|CHOCOT|PERNIL|CHESTER|PERU|FRANGO|TENDER|LOMBO|BACALHAU|ESPUMANTE|VINHO|SIDRA)/;

export const CRESCIMENTO_MINIMO = 30;
export const VOLUME_MINIMO = 10;
export const BASE_MINIMA = 5;
/** Produto sem venda nesta janela (ate ontem) nao entra na lista por conta propria. */
export const DIAS_VENDA_RECENTE = 183;

/** Primeiro dia da janela de venda recente que termina em `fim`. */
export function inicioVendaRecente(fim: string, dias = DIAS_VENDA_RECENTE): string {
  return new Date(Date.parse(`${fim}T00:00:00Z`) - (dias - 1) * 86400000).toISOString().slice(0, 10);
}

type Linha = Record<string, unknown>;

const ACENTOS = /[\u0300-\u036f]/g;
export const normalizar = (v: unknown) => String(v ?? "").normalize("NFD").replace(ACENTOS, "").toUpperCase();

const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? "").trim());
  return Number.isFinite(n) ? n : 0;
};
const txt = (v: unknown) => String(v ?? "").trim();
const campo = (l: Linha, ...nomes: string[]): unknown => {
  for (const n of nomes) if (l[n] !== undefined && l[n] !== null && l[n] !== "") return l[n];
  return undefined;
};
const sim = (v: unknown) => v === true || v === 1 || ["T", "TRUE", "S", "SIM", "1"].includes(normalizar(v));

/** Arredonda como o ROUND do PostgreSQL (meio para longe do zero). */
export function arredondar(v: number, casas = 2): number {
  const f = 10 ** casas;
  const r = Math.round((Math.abs(v) + 1e-9) * f) / f;
  return v < 0 ? -r : r;
}
const arr = (v: number | null, casas = 2) => (v === null || !Number.isFinite(v) ? null : arredondar(v, casas));
const div = (a: number, b: number): number | null => (b === 0 ? null : a / b);

const PALAVRA = /[\p{L}\p{N}_]/u;

/** Mesmo criterio do SQL: `^TERMO` no inicio da descricao; os demais no inicio de uma palavra. */
export function termoEstrategico(descricaoNormalizada: string): string | null {
  let achado: string | null = null;
  for (const termo of LISTA_ESTRATEGICA) {
    let bate = false;
    if (termo[0] === "^") bate = descricaoNormalizada.startsWith(termo.slice(1));
    else {
      let i = descricaoNormalizada.indexOf(termo);
      while (i >= 0 && !bate) {
        bate = i === 0 || !PALAVRA.test(descricaoNormalizada[i - 1]);
        i = descricaoNormalizada.indexOf(termo, i + 1);
      }
    }
    if (bate) {
      const limpo = termo.replace("^", "");
      if (achado === null || limpo < achado) achado = limpo;
    }
  }
  return achado;
}

/** Preco com final ,49 ,69 ,79 ,99 mais proximo do alvo e acima do preco atual. */
export function precoComFinal(alvo: number, precoAtual: number): number | null {
  const base = Math.floor(alvo + 1e-9);
  let melhor: number | null = null;
  for (const c of [-0.01, 0.49, 0.69, 0.79, 0.99]) {
    const p = arredondar(base + c);
    if (!(p > precoAtual + 1e-9)) continue;
    if (melhor === null) { melhor = p; continue; }
    const d = Math.abs(p - alvo), dm = Math.abs(melhor - alvo);
    if (d < dm - 1e-9 || (Math.abs(d - dm) <= 1e-9 && p < melhor)) melhor = p;
  }
  return melhor;
}

export function diasDoPeriodo(inicio: string, fim: string): number {
  const d = Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000) + 1;
  return Number.isFinite(d) && d > 0 ? d : 1;
}

/** Divide um periodo em fatias de ate `tamanho` dias (pontes lentas caem em consultas longas). */
export function fatiasDoPeriodo(inicio: string, fim: string, tamanho = 31): { inicio: string; fim: string }[] {
  const saida: { inicio: string; fim: string }[] = [];
  const ultimo = Date.parse(`${fim}T00:00:00Z`);
  let cursor = Date.parse(`${inicio}T00:00:00Z`);
  if (!Number.isFinite(cursor) || !Number.isFinite(ultimo)) return saida;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  while (cursor <= ultimo) {
    const ate = Math.min(ultimo, cursor + (tamanho - 1) * 86400000);
    saida.push({ inicio: iso(cursor), fim: iso(ate) });
    cursor = ate + 86400000;
  }
  return saida;
}

interface Venda { quantidade: number; faturamento: number; custo: number }

/** Soma as linhas de ranking_produtos (uma ou varias fatias) por produto. */
export function somarVendas(linhas: Linha[]): Map<string, Venda> {
  const mapa = new Map<string, Venda>();
  for (const l of linhas) {
    const id = txt(campo(l, "id_produto", "codigo", "codigo_produto"));
    if (!id) continue;
    const v = mapa.get(id) ?? { quantidade: 0, faturamento: 0, custo: 0 };
    v.quantidade += num(campo(l, "volume", "quantidade", "qtde_venda"));
    v.faturamento += num(campo(l, "vendas", "faturamento", "total_venda"));
    v.custo += num(campo(l, "cmv", "custo_total"));
    mapa.set(id, v);
  }
  return mapa;
}

export interface EntradaFestas {
  loja: string | number;
  inicioBase: string; fimBase: string; inicioFestivo: string; fimFestivo: string;
  produtos: Linha[];
  estoque: Linha[];
  vendasBase: Linha[];
  vendasFestas: Linha[];
  /** Linhas de oportunidade_festas_apoio; null quando a ponte ainda nao tem o relatorio. */
  apoio: Linha[] | null;
  /**
   * Vendas dos ultimos DIAS_VENDA_RECENTE dias (ranking_produtos). Quando informado, produto parado
   * nesse periodo so entra como familia de um item selecionado; sem ele, nada e filtrado.
   */
  vendasRecentes?: Linha[] | null;
}

export function montarOportunidadeFestas(e: EntradaFestas): Linha[] {
  const diasBase = diasDoPeriodo(e.inicioBase, e.fimBase);
  const diasFestivo = diasDoPeriodo(e.inicioFestivo, e.fimFestivo);
  const base = somarVendas(e.vendasBase);
  const festas = somarVendas(e.vendasFestas);
  const recentes = e.vendasRecentes ? somarVendas(e.vendasRecentes) : null;

  const estoque = new Map<string, number>();
  for (const l of e.estoque) {
    const id = txt(campo(l, "id_produto", "codigo"));
    if (id) estoque.set(id, num(campo(l, "estoque", "estoque_atual")));
  }
  const apoio = new Map<string, Linha>();
  for (const l of e.apoio ?? []) {
    const id = txt(campo(l, "id_produto", "codigo"));
    if (id) apoio.set(id, l);
  }

  interface Item {
    id: string; idNum: number; ean: string; descricao: string; m1: string; m2: string; m3: string;
    idFamilia: string; familia: string; estoque: number; preco: number; custo: number;
    qr: number | null;
    precoOferta: number | null; ofertaAte: string | null;
    qb: number; qbOferta: number; qf: number; fb: number; ff: number; cb: number; cf: number;
    termo: string | null; statusHistorico: string; crescVolume: number | null;
    mediaBase: number; mediaFestiva: number; ordemDireta: number | null;
  }
  const itens: Item[] = [];
  const vistos = new Set<string>();

  for (const p of e.produtos) {
    const id = txt(campo(p, "id_produto", "codigo", "codigo_produto"));
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    const preco = num(campo(p, "preco_venda", "precovenda", "preco"));
    if (!(preco > 0)) continue;
    const ap = apoio.get(id);
    if (ap && (sim(ap.descontinuado) || sim(ap.cestabasica))) continue;

    const descricao = txt(campo(p, "descricao", "descricaocompleta", "produto"));
    const dn = normalizar(descricao);
    const m1 = txt(campo(p, "secao", "mercadologico1", "departamento"));
    const vb = base.get(id), vf = festas.get(id);
    const qb = vb?.quantidade ?? 0, qf = vf?.quantidade ?? 0;
    const est = estoque.get(id) ?? 0;
    const termo = termoEstrategico(dn);
    const m1n = normalizar(m1);
    const deptoExcluido = MERC_EXCLUIDO.some((t) => m1n.includes(t));
    const commodity = COMMODITY.test(dn);
    const mediaBase = arredondar(qb / diasBase), mediaFestiva = arredondar(qf / diasFestivo);
    const crescBruto = qb === 0 ? null : ((qf / diasFestivo) / (qb / diasBase) - 1) * 100;
    const crescVolume = arr(crescBruto);
    const oportunidade = qf >= VOLUME_MINIMO && (qb < BASE_MINIMA || (crescVolume !== null && crescVolume >= CRESCIMENTO_MINIMO));
    const qbOferta = ap ? num(ap.quantidade_base_oferta) : 0;
    const statusHistorico = qb === 0 && qf === 0 ? "SEM VENDA NOS DOIS PERIODOS"
      : qb === 0 && qf > 0 ? "SEM VENDA NO PERIODO BASE"
      : qb < BASE_MINIMA ? "BASE PEQUENA"
      : qbOferta > qb * 0.5 ? "BASE EM OFERTA"
      : "COMPARAVEL";
    const estrategico = termo !== null;
    const qr = recentes ? recentes.get(id)?.quantidade ?? 0 : null;
    const parado = qr !== null && !(qr > 0);
    const ordemDireta = parado ? null
      : estrategico && oportunidade ? 1
      : estrategico && (qb > 0 || qf > 0 || est > 0) ? 2
      : !estrategico && oportunidade && !commodity && !deptoExcluido ? 3
      : null;
    const idFamiliaNum = ap ? num(ap.id_familia) : 0;
    const idFamilia = idFamiliaNum > 0 ? String(idFamiliaNum) : "";
    if (ordemDireta === null && !idFamilia) continue; // nunca entra no resultado

    const precoOferta = ap && campo(ap, "preco_oferta") !== undefined ? num(ap.preco_oferta) : null;
    itens.push({
      id, idNum: Number(id), ean: txt(campo(p, "codigo_barras", "ean", "barras")), descricao,
      m1, m2: txt(campo(p, "grupo", "mercadologico2")), m3: txt(campo(p, "subgrupo", "mercadologico3")),
      idFamilia, familia: idFamilia ? txt(ap?.familia) : "", estoque: est, preco, custo: num(campo(p, "custo", "custocomimposto")),
      precoOferta, ofertaAte: ap && ap.oferta_ate ? String(ap.oferta_ate).slice(0, 10) : null,
      qb, qbOferta, qf, fb: vb?.faturamento ?? 0, ff: vf?.faturamento ?? 0, cb: vb?.custo ?? 0, cf: vf?.custo ?? 0,
      termo, statusHistorico, crescVolume, mediaBase, mediaFestiva, ordemDireta, qr,
    });
  }

  // Familia: basta um item selecionado para a familia inteira entrar na analise.
  const ordemFamilia = new Map<string, number>();
  const infoFamilia = new Map<string, { itens: number; precos: Set<number> }>();
  for (const i of itens) {
    if (!i.idFamilia) continue;
    const info = infoFamilia.get(i.idFamilia) ?? { itens: 0, precos: new Set<number>() };
    info.itens += 1; info.precos.add(i.preco);
    infoFamilia.set(i.idFamilia, info);
    if (i.ordemDireta !== null) ordemFamilia.set(i.idFamilia, Math.min(ordemFamilia.get(i.idFamilia) ?? 9, i.ordemDireta));
  }

  const saida: (Linha & { __ordem: number; __ganho5: number; __id: number })[] = [];
  for (const i of itens) {
    const daFamilia = i.idFamilia ? ordemFamilia.get(i.idFamilia) : undefined;
    if (i.ordemDireta === null && daFamilia === undefined) continue;
    const ordem = i.ordemDireta ?? (daFamilia as number);
    const info = i.idFamilia ? infoFamilia.get(i.idFamilia) : undefined;
    const linha: Linha & { __ordem: number; __ganho5: number; __id: number } = {
      __ordem: ordem, __ganho5: 0, __id: Number.isFinite(i.idNum) ? i.idNum : 0,
      id_loja: e.loja,
      id_produto: Number.isFinite(i.idNum) ? i.idNum : i.id,
      codigo_barras: i.ean || null,
      descricaocompleta: i.descricao,
      mercadologico1: i.m1 || null, mercadologico2: i.m2 || null, mercadologico3: i.m3 || null,
      id_familia: i.idFamilia ? Number(i.idFamilia) : null,
      familia: i.familia || null,
      itens_familia: info?.itens ?? null,
      precos_distintos_familia: info?.precos.size ?? null,
      classificacao_produto: i.ordemDireta === 1 ? "ESTRATEGICO + HISTORICO"
        : i.ordemDireta === 2 ? "LISTA ESTRATEGICA"
        : i.ordemDireta === 3 ? "OPORTUNIDADE HISTORICA"
        : "FAMILIA DE ITEM SELECIONADO",
      prioridade_analise: ordem === 1 ? "ALTA" : ordem === 2 ? "MEDIA" : "ANALISAR",
      termo_estrategico: i.termo,
      status_historico: i.statusHistorico,
      quantidade_base: arredondar(i.qb, 3),
      quantidade_festiva: arredondar(i.qf, 3),
      quantidade_6m: i.qr === null ? null : arredondar(i.qr, 3),
      media_diaria_base: i.mediaBase,
      media_diaria_festiva: i.mediaFestiva,
      crescimento_volume: i.crescVolume,
      faturamento_base: arredondar(i.fb),
      faturamento_festivo: arredondar(i.ff),
      crescimento_faturamento: i.fb === 0 ? null : arr(((i.ff / diasFestivo) / (i.fb / diasBase) - 1) * 100),
      margem_base: arr(i.fb === 0 ? null : (i.fb - i.cb) / i.fb * 100),
      margem_festiva: arr(i.ff === 0 ? null : (i.ff - i.cf) / i.ff * 100),
      estoque_atual: arredondar(i.estoque),
      cobertura_dias: arr(div(i.estoque, i.mediaFestiva)),
      custo_atual: arredondar(i.custo),
      preco_atual: arredondar(i.preco),
      margem_atual: arr((i.preco - i.custo) / i.preco * 100),
      em_oferta_hoje: i.precoOferta !== null,
      preco_oferta: i.precoOferta === null ? null : arredondar(i.precoOferta),
      oferta_ate: i.ofertaAte,
    };
    let completo = true;
    for (const c of [3, 5, 8, 10]) {
      const alvo = arredondar(i.preco * (1 + c / 100));
      const preco = precoComFinal(alvo, i.preco);
      if (preco === null) { completo = false; break; }
      linha[`preco_${c}`] = preco;
      linha[`aumento_real_${c}`] = arredondar((preco / i.preco - 1) * 100);
      linha[`margem_projetada_${c}`] = arredondar((preco - i.custo) / preco * 100);
      linha[`ganho_bruto_${c}`] = arredondar(i.qf * (preco - i.preco));
    }
    if (!completo) continue;
    linha.__ganho5 = Number(linha.ganho_bruto_5);
    saida.push(linha);
  }

  saida.sort((a, b) => a.__ordem - b.__ordem || b.__ganho5 - a.__ganho5 || a.__id - b.__id);
  return saida.map(({ __ordem: _o, __ganho5: _g, __id: _i, ...resto }) => resto);
}
