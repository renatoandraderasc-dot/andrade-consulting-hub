// Historico de promocoes e resposta de venda para a sugestao de encarte.
// Funcoes puras: os dados chegam dos dias salvos no Hub (relatorio_cache) e dos encartes
// aprovados/importados. Nada aqui consulta banco ou ponte.
//
// Destino: supabase/functions/sugerir-encarte/respostaPromo.ts
type Row = Record<string, unknown>;

/** Venda de um produto num dia, separada em com e sem promocao (quantidades e valores). */
export interface DiaVenda { qtdPromo: number; qtdNormal: number; valorPromo: number; valorNormal: number }
/** codigo -> dia (AAAA-MM-DD) -> venda */
export type SerieVendas = Map<string, Map<string, DiaVenda>>;

export type OrigemEvento = "erp" | "hub" | "importado";
export interface EventoPromo {
  codigo: string;
  inicio: string;
  fim: string;
  precoOferta: number | null;
  precoClube: number | null;
  origem: OrigemEvento;
}
export interface RespostaEvento extends EventoPromo {
  diasPromo: number;
  qtdPromo: number;
  qtdDiaPromo: number;
  /** dias sem promocao usados como base (antes do evento) */
  diasBase: number;
  qtdDiaNormal: number | null;
  /** venda por dia em promocao / venda por dia normal; null sem base suficiente */
  indice: number | null;
}
export interface ResumoPromo {
  eventos: number;
  /** eventos com base suficiente para comparar */
  eventosComparados: number;
  indiceMediano: number | null;
  qtdDiaPromo: number | null;
  qtdDiaNormal: number | null;
  ultimaPromocao: string | null;
  ultimoPrecoOferta: number | null;
  ultimoPrecoClube: number | null;
  ultimaOrigem: OrigemEvento | null;
}

const numero = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = String(v).trim();
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return isFinite(n) ? n : 0;
};
const campo = (r: Row, ...chaves: string[]): unknown => {
  for (const k of chaves) {
    const v = r[k] ?? r[k.toUpperCase()];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
};
export const semZeros = (c: string) => c.trim().replace(/^0+/, "") || c.trim();
const codigoDe = (r: Row) =>
  semZeros(String(campo(r, "codigo", "cod", "cod_produto", "id_produto", "codigo_interno") ?? ""));
const dataIso = (v: unknown): string => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : "";
};
const somaDias = (dia: string, n: number): string => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const arred = (v: number, casas = 3) => Math.round(v * 10 ** casas) / 10 ** casas;

const diaDe = (serie: SerieVendas, codigo: string, dia: string): DiaVenda => {
  let porDia = serie.get(codigo);
  if (!porDia) serie.set(codigo, porDia = new Map());
  let d = porDia.get(dia);
  if (!d) porDia.set(dia, d = { qtdPromo: 0, qtdNormal: 0, valorPromo: 0, valorNormal: 0 });
  return d;
};

/**
 * Soma um dia do relatorio `vendas_promo_dia` (uma linha por produto, ja separado pelo ERP em
 * venda com e sem oferta).
 */
export function somarDiaPromo(serie: SerieVendas, dia: string, linhas: Row[]): void {
  for (const l of linhas) {
    const cod = codigoDe(l);
    if (!cod) continue;
    const d = diaDe(serie, cod, dataIso(campo(l, "data", "dia")) || dia);
    d.qtdPromo += numero(campo(l, "qtd_promo", "volume_promo", "quantidade_promo"));
    d.qtdNormal += numero(campo(l, "qtd_normal", "volume_normal", "quantidade_normal"));
    d.valorPromo += numero(campo(l, "valor_promo", "vendas_promo"));
    d.valorNormal += numero(campo(l, "valor_normal", "vendas_normal"));
  }
}

/**
 * Soma um dia do `ranking_produtos` (venda total, sem marca de oferta). Tudo entra como venda
 * normal; quem diz o que foi promocao sao os periodos dos encartes (ver `respostaDoEvento`).
 * Um dia que ja veio do `vendas_promo_dia` nao e somado de novo.
 */
export function somarDiaVendas(serie: SerieVendas, dia: string, linhas: Row[], diasComPromo: ReadonlySet<string>): void {
  if (diasComPromo.has(dia)) return;
  for (const l of linhas) {
    const cod = codigoDe(l);
    if (!cod) continue;
    const d = diaDe(serie, cod, dia);
    d.qtdNormal += numero(campo(l, "quantidade", "qtd", "volume", "qtde", "qtd_venda"));
    d.valorNormal += numero(campo(l, "vendas", "total_vendido", "valor_venda", "faturamento"));
  }
}

/**
 * Periodos de promocao lidos da propria venda: dias seguidos em que a maior parte da quantidade
 * saiu em oferta. Um intervalo de ate `tolerancia` dias sem oferta nao quebra o periodo (loja
 * fechada, dia sem venda do item).
 */
export function eventosDoErp(serie: SerieVendas, tolerancia = 2, parteMinima = 0.5): EventoPromo[] {
  const eventos: EventoPromo[] = [];
  for (const [codigo, porDia] of serie) {
    const dias = [...porDia.entries()]
      .filter(([, d]) => d.qtdPromo > 0 && d.qtdPromo / (d.qtdPromo + d.qtdNormal) >= parteMinima)
      .map(([dia]) => dia).sort();
    let inicio = "", fim = "";
    const fechar = () => {
      if (!inicio) return;
      let qtd = 0, valor = 0;
      for (const [dia, d] of porDia) if (dia >= inicio && dia <= fim) { qtd += d.qtdPromo; valor += d.valorPromo; }
      eventos.push({
        codigo, inicio, fim, origem: "erp", precoClube: null,
        precoOferta: qtd > 0 && valor > 0 ? arred(valor / qtd, 2) : null,
      });
    };
    for (const dia of dias) {
      if (inicio && diasEntre(fim, dia) <= tolerancia + 1) { fim = dia; continue; }
      fechar();
      inicio = fim = dia;
    }
    fechar();
  }
  return eventos;
}

/** Linhas de encarte aprovado no Hub ou de historico importado viram eventos. */
export function eventosDoHub(linhas: Row[], origem: OrigemEvento = "hub"): EventoPromo[] {
  const eventos: EventoPromo[] = [];
  for (const l of linhas) {
    const codigo = codigoDe(l);
    const inicio = dataIso(campo(l, "data_inicio", "inicio"));
    const fim = dataIso(campo(l, "data_fim", "fim")) || inicio;
    if (!codigo || !inicio || fim < inicio) continue;
    eventos.push({
      codigo, inicio, fim, origem,
      precoOferta: numero(campo(l, "preco_oferta")) || null,
      precoClube: numero(campo(l, "preco_clube")) || null,
    });
  }
  return eventos;
}

const PRIORIDADE: Record<OrigemEvento, number> = { hub: 3, importado: 2, erp: 1 };

/**
 * Junta os eventos do mesmo produto que se encostam ou se sobrepoem. O periodo vira a uniao;
 * os precos vem da origem mais confiavel (encarte do Hub, depois importado, depois ERP), porque
 * o preco medio calculado da venda mistura oferta e clube.
 */
export function mesclarEventos(eventos: EventoPromo[]): EventoPromo[] {
  const porCodigo = new Map<string, EventoPromo[]>();
  for (const e of eventos) {
    const lista = porCodigo.get(e.codigo);
    if (lista) lista.push(e); else porCodigo.set(e.codigo, [e]);
  }
  const saida: EventoPromo[] = [];
  for (const lista of porCodigo.values()) {
    lista.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fim.localeCompare(b.fim));
    const juntos: EventoPromo[] = [];
    for (const e of lista) {
      const atual = juntos[juntos.length - 1];
      if (atual && e.inicio <= somaDias(atual.fim, 1)) {
        const melhor = PRIORIDADE[e.origem] > PRIORIDADE[atual.origem] ? e : atual;
        juntos[juntos.length - 1] = {
          codigo: atual.codigo, inicio: atual.inicio, fim: e.fim > atual.fim ? e.fim : atual.fim,
          origem: melhor.origem,
          precoOferta: melhor.precoOferta ?? atual.precoOferta ?? e.precoOferta,
          precoClube: melhor.precoClube ?? atual.precoClube ?? e.precoClube,
        };
      } else juntos.push({ ...e });
    }
    saida.push(...juntos);
  }
  return saida;
}

export interface OpcoesResposta {
  /** dias antes do evento olhados para achar a venda normal */
  janelaBaseDias?: number;
  /** minimo de dias sem promocao para a comparacao valer */
  minimoDiasBase?: number;
  /** primeiro e ultimo dia com venda salva; fora disso o dia e desconhecido, nao zero */
  primeiroDia: string;
  ultimoDia: string;
}

/**
 * Venda por dia durante a promocao contra a venda por dia normal antes dela. Dia sem linha
 * dentro do intervalo salvo conta como zero vendido; dia fora do intervalo salvo nao conta.
 * Dias de outra promocao do mesmo produto ficam fora da base.
 */
export function respostaDoEvento(
  evento: EventoPromo, serie: SerieVendas, outros: readonly EventoPromo[], op: OpcoesResposta,
): RespostaEvento {
  const janela = op.janelaBaseDias ?? 28;
  const minimo = op.minimoDiasBase ?? 7;
  const porDia = serie.get(evento.codigo) ?? new Map<string, DiaVenda>();
  const salvo = (dia: string) => dia >= op.primeiroDia && dia <= op.ultimoDia;
  const emPromo = (dia: string) => outros.some((o) => o.codigo === evento.codigo && dia >= o.inicio && dia <= o.fim);

  let diasPromo = 0, qtdPromo = 0;
  for (let dia = evento.inicio; dia <= evento.fim; dia = somaDias(dia, 1)) {
    if (!salvo(dia)) continue;
    diasPromo++;
    const d = porDia.get(dia);
    if (d) qtdPromo += d.qtdPromo + d.qtdNormal;
  }
  let diasBase = 0, qtdBase = 0;
  for (let i = 1; i <= janela; i++) {
    const dia = somaDias(evento.inicio, -i);
    if (!salvo(dia) || emPromo(dia)) continue;
    const d = porDia.get(dia);
    // venda marcada como oferta fora de evento conhecido nao e venda normal
    if (d && d.qtdPromo > 0 && d.qtdPromo >= d.qtdNormal) continue;
    diasBase++;
    if (d) qtdBase += d.qtdNormal;
  }
  const qtdDiaPromo = diasPromo > 0 ? qtdPromo / diasPromo : 0;
  const qtdDiaNormal = diasBase >= minimo ? qtdBase / diasBase : null;
  const indice = diasPromo > 0 && qtdDiaNormal != null && qtdDiaNormal > 0 ? qtdDiaPromo / qtdDiaNormal : null;
  return {
    ...evento, diasPromo, qtdPromo: arred(qtdPromo), qtdDiaPromo: arred(qtdDiaPromo), diasBase,
    qtdDiaNormal: qtdDiaNormal == null ? null : arred(qtdDiaNormal),
    indice: indice == null ? null : arred(indice, 2),
  };
}

const mediana = (v: number[]): number | null => {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Resumo do produto na janela: quantas vezes entrou, como respondeu e os ultimos precos. */
export function resumoDoProduto(respostas: RespostaEvento[], hoje: string, janelaDias = 180): ResumoPromo {
  const desde = somaDias(hoje, -janelaDias);
  const naJanela = respostas.filter((r) => r.fim >= desde && r.inicio <= hoje)
    .sort((a, b) => a.fim.localeCompare(b.fim));
  const comparados = naJanela.filter((r) => r.indice != null);
  const ultimo = naJanela[naJanela.length - 1] ?? null;
  const ultimoComPreco = [...naJanela].reverse().find((r) => r.precoOferta != null) ?? null;
  const ultimoComClube = [...naJanela].reverse().find((r) => r.precoClube != null) ?? null;
  const media = (v: number[]) => (v.length ? arred(v.reduce((a, b) => a + b, 0) / v.length) : null);
  const ind = mediana(comparados.map((r) => r.indice as number));
  return {
    eventos: naJanela.length,
    eventosComparados: comparados.length,
    indiceMediano: ind == null ? null : arred(ind, 2),
    qtdDiaPromo: media(comparados.map((r) => r.qtdDiaPromo)),
    qtdDiaNormal: media(comparados.map((r) => r.qtdDiaNormal as number)),
    ultimaPromocao: ultimo?.fim ?? null,
    ultimoPrecoOferta: ultimoComPreco?.precoOferta ?? null,
    ultimoPrecoClube: ultimoComClube?.precoClube ?? null,
    ultimaOrigem: ultimo?.origem ?? null,
  };
}

/**
 * Componente da nota (0 a 1). Sem comparacao possivel fica neutro (0,5) para o produto nao ser
 * punido por falta de historico. Indice 1 (promocao nao mudou a venda) vale 0,25; dobrar a venda
 * vale 0,625; triplicar ou mais vale 1. Com poucos eventos a nota fica mais perto do neutro.
 */
export function notaResposta(resumo: ResumoPromo | null, eventosParaConfiar = 3): number {
  if (!resumo || resumo.indiceMediano == null || resumo.eventosComparados === 0) return 0.5;
  const i = resumo.indiceMediano;
  const bruta = i <= 1 ? 0.25 * Math.max(0, i) : Math.min(1, 0.25 + 0.375 * (i - 1));
  const confianca = Math.min(1, resumo.eventosComparados / eventosParaConfiar);
  return arred(0.5 + (bruta - 0.5) * confianca);
}

/**
 * Estoque dinamico pela regra do Renato: entradas menos vendas dentro da mesma janela (4 semanas).
 * Devolve null quando os dias salvos nao cobrem a janela inteira, para nao aprovar nem reprovar
 * produto com dado incompleto.
 */
export function estoqueDinamicoJanela(
  entradas: ReadonlyMap<string, number> | undefined, vendas: ReadonlyMap<string, DiaVenda> | undefined,
  hoje: string, cobertura: { entradasDesde: string; vendasDesde: string }, dias = 28,
): { entradas: number; vendas: number; saldo: number } | null {
  const desde = somaDias(hoje, -dias);
  if (!cobertura.entradasDesde || !cobertura.vendasDesde) return null;
  if (cobertura.entradasDesde > desde || cobertura.vendasDesde > desde) return null;
  let e = 0, v = 0;
  for (const [dia, qtd] of entradas ?? []) if (dia > desde && dia <= hoje) e += qtd;
  for (const [dia, d] of vendas ?? []) if (dia > desde && dia <= hoje) v += d.qtdPromo + d.qtdNormal;
  return { entradas: arred(e), vendas: arred(v), saldo: arred(e - v) };
}

// ---------------------------------------------------------------------------------------------
// Familia por marca e tipo: "mesmo produto com fragrancia, sabor ou tamanho diferente".
// E uma aproximacao pela descricao do ERP: tipo do produto (uma ou duas palavras) + a palavra
// seguinte, que na maioria dos cadastros e a marca ou o corte. Revisar as excecoes na tela.
// ---------------------------------------------------------------------------------------------
const ABREV: Record<string, string> = {
  CERV: "CERVEJA", REFRI: "REFRIGERANTE", REFRIG: "REFRIGERANTE", DETERG: "DETERGENTE", DET: "DETERGENTE",
  DESINF: "DESINFETANTE", AMAC: "AMACIANTE", BISC: "BISCOITO", BLCHA: "BISCOITO", MAC: "MACARRAO",
  SAB: "SABAO", SABON: "SABONETE", ACUC: "ACUCAR", HIG: "HIGIENICO", PAP: "PAPEL", SHAM: "SHAMPOO",
  SHAMP: "SHAMPOO", COND: "CONDICIONADOR", MARG: "MARGARINA", IOG: "IOGURTE", LING: "LINGUICA",
  SANIT: "SANITARIA", FAR: "FARINHA", ACHOC: "ACHOCOLATADO", CR: "CREME", DEN: "DENTAL", DES: "DESODORANTE",
  LIMP: "LIMPADOR", ENERG: "ENERGETICO", HAMB: "HAMBURGUER", MIST: "MISTURA",
};
const DESCARTE = new Set([
  "DE", "DA", "DO", "EM", "E", "C", "S", "COM", "SEM", "PARA", "KG", "G", "GR", "GRS", "ML", "L", "LT", "LTS",
  "UN", "UND", "UNID", "UNI", "CX", "SC", "SACHE", "PET", "LATA", "VD", "GRF", "RT", "PCT", "PT", "FD", "TP",
  "LN", "REFIL", "POTE", "BANDEJA", "LONG", "NECK", "FRIOS", "TIPO",
]);
const TIPOS_DUPLOS = new Set([
  "LAVA ROUPAS", "PAPEL HIGIENICO", "AGUA SANITARIA", "SABAO PO", "LEITE CONDENSADO", "CREME LEITE",
  "ACUCAR CRISTAL", "ACUCAR REFINADO", "OLEO SOJA", "FARINHA TRIGO", "CREME DENTAL", "BATATA PALHA",
  "LEITE PO", "PAO QUEIJO", "MILHO VERDE", "EXTRATO TOMATE", "MOLHO TOMATE", "MULTI USO", "PAO FORMA",
  "MISTURA CREME", "SACO LIXO", "LA ACO", "AGUA MINERAL", "FILE PEITO", "COXA SOBRECOXA", "QUEIJO RALADO",
]);

/** Palavras da descricao que identificam o produto: sem medidas, embalagens e preposicoes. */
export function palavrasDoProduto(descricao: string): string[] {
  return descricao.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
    .replace(/[^A-Z0-9,]+/g, " ").split(" ")
    .map((t) => ABREV[t] ?? t)
    .filter((t) => t && /^[A-Z]+$/.test(t) && !DESCARTE.has(t));
}

/** Chave de marca e tipo: iguais para Tixan Maciez e Tixan Primavera; diferentes para outra marca. */
export function familiaMarcaTipo(descricao: string): string {
  const p = palavrasDoProduto(descricao);
  if (!p.length) return "";
  // Carnes: "BOVINO COXAO MOLE" e "BOVINO COXAO DURO" sao cortes diferentes; a 3a palavra separa.
  const carne = /^(BOVINO|SUINO|AVES)$/.test(p[0]);
  const duplo = carne || (p.length >= 2 && TIPOS_DUPLOS.has(`${p[0]} ${p[1]}`));
  return p.slice(0, duplo ? 3 : 2).join(" ");
}

/**
 * Categoria obrigatoria do encarte (ex.: sabao em po). `termos` lista alternativas; em cada uma
 * todas as palavras precisam aparecer na descricao; `exceto` derruba a combinacao.
 * Ex.: { termos: ["SABAO PO", "LAVA ROUPAS PO"], exceto: ["LIQUIDO", "LIQ", "BARRA"] }
 */
export function atendeObrigatoria(descricao: string, regra: { termos: string[]; exceto?: string[] }): boolean {
  const palavras = new Set(descricao.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ").split(" ").map((t) => ABREV[t] ?? t));
  // as palavras da regra passam pela mesma expansao de abreviacoes da descricao
  const chave = (w: string) => { const u = w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase(); return ABREV[u] ?? u; };
  if ((regra.exceto ?? []).some((x) => palavras.has(chave(x.trim())))) return false;
  return regra.termos.some((t) => {
    const ws = t.trim().split(/\s+/).filter(Boolean);
    return ws.length > 0 && ws.every((w) => palavras.has(chave(w)));
  });
}

/**
 * Um degrau de preco abaixo de `valor`, nas terminacoes usadas no encarte: ,99 ,79 ,49 ,29 ate
 * R$ 10; ,99 e ,49 ate R$ 50; ,99 acima disso. Usado quando o produto nao tem preco praticado
 * ou quando o ultimo preco ficou igual ou acima da venda atual.
 */
export function degrauAbaixo(valor: number): number | null {
  if (!(valor > 0.3)) return null;
  const finais = valor < 10 ? [99, 79, 49, 29] : valor < 50 ? [99, 49] : [99];
  const alvo = Math.round(valor * 100) - 1;
  for (let c = alvo; c > 0 && c >= alvo - 100; c--) if (finais.includes(c % 100)) return c / 100;
  return null;
}

/**
 * Precos do encarte no modo "ultimo praticado". Promocao: o ultimo preco, se ainda estiver
 * abaixo da venda; senao um degrau abaixo da venda. Clube: o ultimo clube, se ficar abaixo da
 * promocao; senao um degrau abaixo dela. Nunca abaixo do custo: nesse caso o campo fica vazio
 * para a pessoa decidir.
 */
export function precosPraticados(
  p: { precoVenda: number; custo: number }, resumo: ResumoPromo | null, usaClube: boolean,
): { oferta: number | null; clube: number | null; origem: "ultimo_praticado" | "sugerido" } {
  const acimaDoCusto = (v: number | null) => (v != null && v > p.custo ? v : null);
  const ultimo = resumo?.ultimoPrecoOferta ?? null;
  const repete = ultimo != null && ultimo < p.precoVenda;
  const oferta = acimaDoCusto(repete ? ultimo : degrauAbaixo(p.precoVenda));
  let clube: number | null = null;
  if (usaClube && oferta != null) {
    const uc = resumo?.ultimoPrecoClube ?? null;
    clube = acimaDoCusto(uc != null && uc < oferta ? uc : degrauAbaixo(oferta));
  }
  return { oferta, clube, origem: repete ? "ultimo_praticado" : "sugerido" };
}
