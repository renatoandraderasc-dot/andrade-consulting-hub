// Overpricing - contas da simulacao e textos da tela. Nada aqui grava ou consulta: a tela le as
// tabelas overpricing_* e toda gravacao passa pela funcao "overpricing", que confere as regras de novo.
// O preco so muda no VR quando alguem efetiva o lote que o Hub enviou a Administracao de Preco em Lote.

export type TipoReajuste = "percentual" | "valor_fixo" | "manual" | "margem" | "sugestao" | "curva";
export type RegraRetorno = "original" | "atual" | "definido";
export type StatusCampanha =
  | "rascunho" | "aguardando_aprovacao" | "programada" | "em_execucao" | "ativa" | "encerrando"
  | "encerrada" | "cancelada" | "executada_parcialmente" | "erro_integracao" | "erro_retorno";
export type StatusItem =
  | "pendente" | "programado" | "ativo" | "divergente" | "conflito"
  | "retorno_programado" | "encerrado" | "erro" | "erro_retorno" | "cancelado";

export interface Campanha {
  id: string; store_id: string; nome: string; descricao: string | null;
  data_inicio: string; data_fim: string; status: StatusCampanha;
  tipo_reajuste: TipoReajuste; regra_retorno: RegraRetorno;
  responsavel_nome: string | null; aprovado_nome: string | null; aprovado_em: string | null;
  cancelado_em: string | null; ultimo_erro: string | null; falhas_seguidas: number;
  ultima_execucao: string | null; created_at: string;
}
export interface ItemCampanha {
  id: string; campanha_id: string; codigo: string; ean: string | null; descricao: string | null;
  m1: string | null; m2: string | null; m3: string | null; custo: number | null;
  id_familia: string | null; familia: string | null; curva: string | null;
  preco_original: number; preco_programado: number; preco_retorno_definido: number | null;
  preco_erp_antes: number | null; preco_retorno_aplicado: number | null; preco_erp_ultimo: number | null;
  status: StatusItem; observacao: string | null; conferido_em: string | null;
}
export interface ConfigOverpricing {
  gravacao_habilitada: boolean; limite_reajuste_pct: number; margem_minima_pct: number | null;
  margem_maxima_pct: number | null; hora_programacao: number; produtos_protegidos: string[];
  /** codigo e nome do usuario do VR cuja fila de Administracao de Preco em Lote recebe os produtos */
  vr_usuario_lote: number | null; vr_usuario_nome: string | null;
  /** a loja inteira tem etiqueta eletronica de gondola */
  etiqueta_eletronica: boolean;
  /** percentual de reajuste padrao da loja para cada subcurva (A1 a D4 e SV) */
  reajuste_curva: Record<string, number>;
  /** como o preco entra no VR: "lote" (alguem efetiva o lote) ou "vespera" (preco do dia seguinte; o VR aplica na virada) */
  modo_aplicacao: ModoAplicacao;
  /** hora da noite em que o modo vespera grava o preco do dia seguinte (12 a 23) */
  hora_vespera: number;
}
export type ModoAplicacao = "lote" | "vespera";
export const MODOS_APLICACAO: { valor: ModoAplicacao; rotulo: string }[] = [
  { valor: "lote", rotulo: "Lote: alguém efetiva na Administração de Preço em Lote do VR" },
  { valor: "vespera", rotulo: "Automático: o VR troca o preço na virada do dia" },
];
/** Usuario do VR devolvido pela consulta da loja, com quantos produtos ele tem hoje na fila do lote. */
export interface UsuarioVr { codigo: number; nome: string; nome_completo: string; na_fila: number }
export const CONFIG_PADRAO: ConfigOverpricing = {
  gravacao_habilitada: false, limite_reajuste_pct: 15, margem_minima_pct: null, margem_maxima_pct: null, hora_programacao: 6, produtos_protegidos: [],
  vr_usuario_lote: null, vr_usuario_nome: null, etiqueta_eletronica: false, reajuste_curva: {},
  modo_aplicacao: "lote", hora_vespera: 20,
};

/** Produto na montagem da campanha (antes de salvar). */
export interface ItemRascunho {
  codigo: string; ean: string; descricao: string; m1: string; m2: string; m3: string;
  custo: number | null; precoAtual: number; precoProgramado: number; precoRetorno: number | null;
  emOferta?: boolean;
  /** familia do VR ("" = sem familia) e subcurva ABCD da loja (A1 a D4, SV = sem venda); vem da classificacao */
  idFamilia?: string; familia?: string; curva?: string;
  /** entrou sozinho por ser da mesma familia de um produto escolhido */
  pelaFamilia?: boolean;
  /** no cadastro do VR a familia tem produtos com preco de venda diferente: cada produto segue sozinho */
  familiaInconsistente?: boolean;
}

export const STATUS_CAMPANHA: Record<StatusCampanha, { rotulo: string; tom: "neutro" | "aviso" | "ok" | "erro" | "info" }> = {
  rascunho: { rotulo: "Rascunho", tom: "neutro" },
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", tom: "aviso" },
  programada: { rotulo: "Programada", tom: "info" },
  em_execucao: { rotulo: "Em execução", tom: "info" },
  ativa: { rotulo: "Ativa", tom: "ok" },
  encerrando: { rotulo: "Encerrando", tom: "info" },
  encerrada: { rotulo: "Encerrada", tom: "neutro" },
  cancelada: { rotulo: "Cancelada", tom: "neutro" },
  executada_parcialmente: { rotulo: "Executada parcialmente", tom: "aviso" },
  erro_integracao: { rotulo: "Erro de integração", tom: "erro" },
  erro_retorno: { rotulo: "Erro no retorno do preço", tom: "erro" },
};
export const STATUS_ITEM: Record<StatusItem, { rotulo: string; tom: "neutro" | "aviso" | "ok" | "erro" | "info" }> = {
  pendente: { rotulo: "Aguardando o início", tom: "neutro" },
  programado: { rotulo: "No lote do VR: efetivar", tom: "aviso" },
  ativo: { rotulo: "Preço aplicado", tom: "ok" },
  divergente: { rotulo: "Preço divergente", tom: "aviso" },
  conflito: { rotulo: "Conflito", tom: "aviso" },
  retorno_programado: { rotulo: "Retorno no lote do VR: efetivar", tom: "aviso" },
  encerrado: { rotulo: "Encerrado", tom: "neutro" },
  erro: { rotulo: "Erro", tom: "erro" },
  erro_retorno: { rotulo: "Erro no retorno", tom: "erro" },
  cancelado: { rotulo: "Cancelado", tom: "neutro" },
};
/** Rotulo do status do produto conforme a forma de aplicar da loja (no modo automatico nao ha lote a efetivar). */
export const rotuloItem = (status: StatusItem, modo: ModoAplicacao): string =>
  modo === "vespera" && status === "programado" ? "Gravado: troca na virada do dia"
    : modo === "vespera" && status === "retorno_programado" ? "Retorno gravado: volta na virada do dia"
      : STATUS_ITEM[status].rotulo;

export const EM_ANDAMENTO: StatusCampanha[] = ["programada", "em_execucao", "ativa", "encerrando"];
export const COM_PRECO_ALTERADO: StatusItem[] = ["ativo", "divergente", "retorno_programado"];

export const TIPOS_REAJUSTE: { valor: TipoReajuste; rotulo: string }[] = [
  { valor: "percentual", rotulo: "Aumento percentual" },
  { valor: "curva", rotulo: "Percentual por subcurva (A1 a D4)" },
  { valor: "valor_fixo", rotulo: "Acréscimo em reais" },
  { valor: "margem", rotulo: "Margem desejada" },
  { valor: "manual", rotulo: "Preço manual por produto" },
  { valor: "sugestao", rotulo: "Sugestão de outra tela (Festas ou Fim de semana)" },
];
export const REGRAS_RETORNO: { valor: RegraRetorno; rotulo: string; ajuda: string }[] = [
  { valor: "original", rotulo: "Voltar ao preço original", ajuda: "Volta ao preço lido no ERP quando o lote foi enviado. Se alguém mudar o preço durante a campanha, o produto fica em conflito e nada é sobrescrito." },
  { valor: "atual", rotulo: "Manter preço atualizado na campanha", ajuda: "Como a anterior, mas se o preço for alterado no ERP durante a campanha, vale o preço novo e o produto encerra sem conflito." },
  { valor: "definido", rotulo: "Voltar a um preço definido", ajuda: "Você informa o preço de retorno de cada produto." },
];
/** Finais de preco aceitos; a lista vazia deixa o preco como calculado. */
export const TERMINANTES: { valor: string; rotulo: string; centavos: number[] }[] = [
  { valor: "nenhum", rotulo: "Sem terminante", centavos: [] },
  { valor: "99", rotulo: ",99", centavos: [99] },
  { valor: "49_99", rotulo: ",49 ou ,99", centavos: [49, 99] },
  { valor: "festas", rotulo: ",49 ,69 ,79 ou ,99", centavos: [49, 69, 79, 99] },
  { valor: "9", rotulo: "Final 9 (,09 ,19 ... ,99)", centavos: [9, 19, 29, 39, 49, 59, 69, 79, 89, 99] },
];

/** As 16 faixas da curva ABCD da consultoria, da que mais vende para a que menos vende; SV = sem venda no periodo. */
export const CURVAS = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D1", "D2", "D3", "D4"] as const;
export const SEM_VENDA = "SV";
export const CURVAS_COM_SV = [...CURVAS, SEM_VENDA];
/** Posicao da curva na ordem (A1 = 0 ... D4 = 15, SV = 16, desconhecida = 17). */
export const ordemCurva = (c: string | undefined | null) => {
  const i = (CURVAS_COM_SV as string[]).indexOf(String(c ?? "").toUpperCase());
  return i < 0 ? CURVAS_COM_SV.length : i;
};
/** Percentuais iniciais quando a loja ainda nao definiu os seus: nada na curva A, crescendo ate a D. */
export const REAJUSTE_CURVA_PADRAO: Record<string, number> = {
  A1: 0, A2: 0, A3: 0, A4: 0, B1: 2, B2: 2, B3: 3, B4: 3, C1: 4, C2: 4, C3: 5, C4: 5, D1: 6, D2: 7, D3: 8, D4: 10, SV: 10,
};
export const percentuaisDaLoja = (cfg: Record<string, number> | undefined | null): Record<string, number> => {
  const saida = { ...REAJUSTE_CURVA_PADRAO };
  for (const c of CURVAS_COM_SV) { const v = Number(cfg?.[c]); if (cfg && c in cfg && Number.isFinite(v) && v >= 0) saida[c] = v; }
  return saida;
};

export const r2 = (v: number) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

/** Margem sobre a venda (mesma conta das outras telas de precificacao). Sem custo = sem margem. */
export const margemPct = (preco: number, custo: number | null) =>
  custo !== null && custo > 0 && preco > 0 ? ((preco - custo) / preco) * 100 : null;

/** Menor preco, igual ou acima do calculado, que termina em um dos centavos aceitos. */
export function aplicarTerminante(preco: number, centavos: number[]): number {
  if (!centavos.length || !(preco > 0)) return r2(preco);
  const alvo = Math.round(preco * 100);
  const reais = Math.floor(alvo / 100);
  for (const c of [...centavos].sort((a, b) => a - b)) {
    if (reais * 100 + c >= alvo) return (reais * 100 + c) / 100;
  }
  return ((reais + 1) * 100 + Math.min(...centavos)) / 100;
}

/** Preco programado a partir do tipo de reajuste. Devolve null quando nao da para calcular. */
export function calcularPreco(tipo: TipoReajuste, valor: number, base: { precoAtual: number; custo: number | null }, centavos: number[] = []): number | null {
  let bruto: number | null = null;
  if (tipo === "percentual" || tipo === "curva") bruto = base.precoAtual * (1 + valor / 100);
  else if (tipo === "valor_fixo") bruto = base.precoAtual + valor;
  else if (tipo === "margem") bruto = base.custo !== null && base.custo > 0 && valor < 100 ? base.custo / (1 - valor / 100) : null;
  else if (tipo === "manual") bruto = valor;
  if (bruto === null || !Number.isFinite(bruto) || !(bruto > 0)) return null;
  // Percentual zero (curva que nao sobe) mantem o preco: o terminante nao pode criar um aumento sozinho.
  if ((tipo === "percentual" || tipo === "curva") && valor === 0) return r2(base.precoAtual);
  return aplicarTerminante(bruto, centavos);
}

// ---------------- Familia e curva ----------------

/** Linha da consulta overpricing_classificar. */
export interface Classificacao { codigo: string; pedido: boolean; idFamilia: string; familia: string; curva: string; precovenda: number | null; custo: number | null }

export interface Familia {
  id: string; nome: string; itens: ItemRascunho[];
  /** todos os produtos com o mesmo preco de venda no cadastro (o custo varia a cada compra e nao desfaz a familia) */
  consistente: boolean;
  /** curva da familia = a do produto que mais vende; e ela que define o percentual de todos */
  curva: string;
  /** codigos ativos da familia no VR que nao estao na campanha */
  faltando: string[];
}

const mesmoValor = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.005);

/** Junta os produtos da campanha por familia. `membros` = codigos ativos de cada familia no VR. */
export function familiasDoRascunho(itens: ItemRascunho[], membros: Record<string, string[]> = {}): Familia[] {
  const mapa = new Map<string, Familia>();
  for (const i of itens) {
    if (!i.idFamilia) continue;
    let f = mapa.get(i.idFamilia);
    if (!f) { f = { id: i.idFamilia, nome: i.familia || `Família ${i.idFamilia}`, itens: [], consistente: true, curva: SEM_VENDA, faltando: [] }; mapa.set(i.idFamilia, f); }
    f.itens.push(i);
  }
  for (const f of mapa.values()) {
    const p = f.itens[0];
    f.consistente = !f.itens.some((i) => i.familiaInconsistente) && f.itens.every((i) => mesmoValor(i.precoAtual, p.precoAtual));
    f.curva = [...f.itens].sort((a, b) => ordemCurva(a.curva) - ordemCurva(b.curva))[0]?.curva || SEM_VENDA;
    const naCampanha = new Set(f.itens.map((i) => i.codigo));
    f.faltando = f.consistente ? (membros[f.id] ?? []).filter((c) => !naCampanha.has(c)) : [];
  }
  return [...mapa.values()];
}

/** Curva que vale para o preco do produto: a da familia quando ela e consistente, senao a do proprio produto. */
export function curvaEfetiva(item: ItemRascunho, familias: Map<string, Familia>): string {
  const f = item.idFamilia ? familias.get(item.idFamilia) : undefined;
  return (f && f.consistente ? f.curva : item.curva) || SEM_VENDA;
}

/**
 * Deixa todos os produtos de cada familia consistente com o mesmo preco programado (o maior entre eles)
 * e o mesmo preco de retorno. Familia inconsistente (cadastro com preco de venda diferente) nao e tocada.
 */
export function igualarFamilias(itens: ItemRascunho[]): ItemRascunho[] {
  const alvo = new Map<string, { preco: number; retorno: number | null }>();
  for (const f of familiasDoRascunho(itens)) {
    if (!f.consistente || f.itens.length < 2) continue;
    alvo.set(f.id, { preco: Math.max(...f.itens.map((i) => i.precoProgramado)), retorno: f.itens.find((i) => i.precoRetorno !== null)?.precoRetorno ?? null });
  }
  return itens.map((i) => {
    const a = i.idFamilia ? alvo.get(i.idFamilia) : undefined;
    return a ? { ...i, precoProgramado: a.preco, precoRetorno: a.retorno } : i;
  });
}

/** Recalcula o preco de todos pelo percentual da subcurva (a da familia, quando consistente) e iguala as familias. */
export function aplicarPorCurva(itens: ItemRascunho[], pct: Record<string, number>, centavos: number[]): ItemRascunho[] {
  const fams = new Map(familiasDoRascunho(itens).map((f) => [f.id, f]));
  return igualarFamilias(itens.map((i) => {
    const p = calcularPreco("curva", pct[curvaEfetiva(i, fams)] ?? 0, i, centavos);
    return p === null ? i : { ...i, precoProgramado: p };
  }));
}

/** Familias em que os produtos ativos do VR nao tem todos o mesmo preco de venda. */
export function familiasInconsistentes(linhas: Classificacao[]): Set<string> {
  const primeiro = new Map<string, Classificacao>();
  const ruins = new Set<string>();
  for (const l of linhas) {
    if (!l.idFamilia) continue;
    const p = primeiro.get(l.idFamilia);
    if (!p) { primeiro.set(l.idFamilia, l); continue; }
    if (!mesmoValor(l.precovenda, p.precovenda)) ruins.add(l.idFamilia);
  }
  return ruins;
}

/** Distancia do custo para a mediana da familia a partir da qual o produto e apontado (so aviso). */
export const CUSTO_DISTANTE_PCT = 30;

/**
 * Familias de preco igual em que algum produto tem o custo muito longe da mediana da familia.
 * Nao muda nada na campanha: serve para apontar produto na familia errada ou custo errado no cadastro.
 */
export function familiasCustoDistante(itens: ItemRascunho[]): { id: string; nome: string; mediana: number; fora: ItemRascunho[] }[] {
  const saida: { id: string; nome: string; mediana: number; fora: ItemRascunho[] }[] = [];
  for (const f of familiasDoRascunho(itens)) {
    if (!f.consistente) continue;
    const comCusto = f.itens.filter((i) => i.custo !== null && i.custo > 0);
    if (comCusto.length < 2) continue;
    const ord = comCusto.map((i) => i.custo as number).sort((a, b) => a - b);
    const meio = Math.floor(ord.length / 2);
    const mediana = ord.length % 2 ? ord[meio] : (ord[meio - 1] + ord[meio]) / 2;
    const fora = comCusto.filter((i) => (Math.abs((i.custo as number) - mediana) / mediana) * 100 > CUSTO_DISTANTE_PCT);
    if (fora.length) saida.push({ id: f.id, nome: f.nome, mediana, fora });
  }
  return saida;
}

/** Coloca familia e curva nos produtos a partir da classificacao da loja. */
export function aplicarClassificacao(itens: ItemRascunho[], linhas: Classificacao[]): ItemRascunho[] {
  const mapa = new Map(linhas.map((l) => [l.codigo, l]));
  const ruins = familiasInconsistentes(linhas);
  return itens.map((i) => {
    const c = mapa.get(i.codigo);
    return c ? { ...i, idFamilia: c.idFamilia, familia: c.familia, curva: c.curva, familiaInconsistente: !!c.idFamilia && ruins.has(c.idFamilia) } : i;
  });
}

/** Codigos de familia consistente que estao no VR e ainda nao estao na campanha (para incluir sozinho). */
export function faltandoDasFamilias(itens: ItemRascunho[], linhas: Classificacao[]): string[] {
  const ruins = familiasInconsistentes(linhas);
  const tenho = new Set(itens.map((i) => i.codigo));
  return [...new Set(linhas.filter((l) => l.idFamilia && !ruins.has(l.idFamilia) && !tenho.has(l.codigo)).map((l) => l.codigo))];
}

/** Codigos ativos de cada familia, como a consulta devolveu. */
export function membrosPorFamilia(linhas: Classificacao[]): Record<string, string[]> {
  const saida: Record<string, string[]> = {};
  for (const l of linhas) if (l.idFamilia) (saida[l.idFamilia] ??= []).push(l.codigo);
  return saida;
}

/** Problema de familia que impede salvar; null = tudo certo. Familia inconsistente gera aviso a parte, nao bloqueia. */
export function avisoFamilia(item: ItemRascunho, familias: Map<string, Familia>): string | null {
  const f = item.idFamilia ? familias.get(item.idFamilia) : undefined;
  if (!f || !f.consistente) return null;
  if (f.faltando.length) return `faltam ${f.faltando.length} produto(s) da família ${f.nome}`;
  if (f.itens.some((i) => Math.abs(i.precoProgramado - item.precoProgramado) >= 0.005)) return `família ${f.nome} com preços programados diferentes`;
  return null;
}

export interface Simulacao {
  aumentoReais: number; aumentoPct: number; margemOriginal: number | null; margemProgramada: number | null;
}
export function simular(i: { precoAtual: number; precoProgramado: number; custo: number | null }): Simulacao {
  return {
    aumentoReais: r2(i.precoProgramado - i.precoAtual),
    aumentoPct: i.precoAtual > 0 ? (i.precoProgramado / i.precoAtual - 1) * 100 : 0,
    margemOriginal: margemPct(i.precoAtual, i.custo),
    margemProgramada: margemPct(i.precoProgramado, i.custo),
  };
}

/** Aviso mostrado na simulacao. A funcao do servidor aplica as mesmas regras ao salvar e ao aprovar. */
export function avisoItem(i: ItemRascunho, cfg: ConfigOverpricing, regra: RegraRetorno): string | null {
  if (!/^\d{1,9}$/.test(i.codigo.trim()) || Number(i.codigo) <= 0) return "código de produto inválido";
  if (!(i.precoAtual > 0) || !(i.precoProgramado > 0)) return "preço inválido";
  if (cfg.produtos_protegidos.includes(i.codigo.trim())) return "produto protegido";
  if (r2(i.precoProgramado) <= r2(i.precoAtual)) return "o preço programado precisa ser maior que o atual";
  const s = simular(i);
  if (s.aumentoPct > cfg.limite_reajuste_pct + 0.005) return `reajuste de ${s.aumentoPct.toFixed(1)}% acima do limite de ${cfg.limite_reajuste_pct}%`;
  if (s.margemProgramada !== null && cfg.margem_maxima_pct !== null && s.margemProgramada > cfg.margem_maxima_pct + 0.005) return `margem de ${s.margemProgramada.toFixed(1)}% acima da máxima de ${cfg.margem_maxima_pct}%`;
  if (s.margemProgramada !== null && cfg.margem_minima_pct !== null && s.margemProgramada < cfg.margem_minima_pct - 0.005) return `margem de ${s.margemProgramada.toFixed(1)}% abaixo da mínima de ${cfg.margem_minima_pct}%`;
  if (regra === "definido" && !(Number(i.precoRetorno) > 0)) return "falta o preço de retorno";
  return null;
}

export interface ResumoSimulacao { produtos: number; reajusteMedio: number; margemOriginal: number | null; margemProgramada: number | null; comAviso: number }
/** Medias simples da simulacao (sem volume de vendas nao ha como ponderar). */
export function resumirSimulacao(itens: ItemRascunho[], cfg: ConfigOverpricing, regra: RegraRetorno, familias: Map<string, Familia> = new Map()): ResumoSimulacao {
  let somaPct = 0, somaMo = 0, nMo = 0, somaMp = 0, nMp = 0, comAviso = 0;
  for (const i of itens) {
    const s = simular(i);
    somaPct += s.aumentoPct;
    if (s.margemOriginal !== null) { somaMo += s.margemOriginal; nMo++; }
    if (s.margemProgramada !== null) { somaMp += s.margemProgramada; nMp++; }
    if (avisoItem(i, cfg, regra) || avisoFamilia(i, familias)) comAviso++;
  }
  return { produtos: itens.length, reajusteMedio: itens.length ? somaPct / itens.length : 0, margemOriginal: nMo ? somaMo / nMo : null, margemProgramada: nMp ? somaMp / nMp : null, comAviso };
}

/** Numero em formato brasileiro ou americano ("7,99", "1.234,50", "7.99") -> numero; invalido = null. */
export function numeroBr(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = String(v ?? "").replace(/[R$\s]/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const COL_CODIGO = ["codigo", "cod", "codigo interno", "codigo produto", "id", "id_produto", "produto"];
const COL_PRECO = ["preco programado", "preco novo", "novo preco", "preco sugerido", "preco", "preco campanha"];
const COL_RETORNO = ["preco de retorno", "preco retorno", "retorno"];

/**
 * Linhas de uma planilha (Excel ou CSV ja lidos como objetos) -> codigo e, se houver, preco.
 * Aceita tambem uma lista simples de codigos (uma coluna qualquer com numeros).
 */
export function lerPlanilha(linhas: Record<string, unknown>[]): { codigo: string; preco: number | null; retorno: number | null }[] {
  const saida = new Map<string, { codigo: string; preco: number | null; retorno: number | null }>();
  for (const l of linhas) {
    const chaves = Object.keys(l);
    const achar = (nomes: string[]) => chaves.find((k) => nomes.includes(semAcento(k)));
    const kCod = achar(COL_CODIGO) ?? chaves[0];
    const cod = String(l[kCod] ?? "").trim().replace(/\.0+$/, "");
    if (!/^\d{1,9}$/.test(cod) || Number(cod) <= 0) continue;
    const kPreco = achar(COL_PRECO);
    const kRet = achar(COL_RETORNO);
    const preco = kPreco ? numeroBr(l[kPreco]) : null;
    const retorno = kRet ? numeroBr(l[kRet]) : null;
    saida.set(String(Number(cod)), { codigo: String(Number(cod)), preco: preco !== null && preco > 0 ? r2(preco) : null, retorno: retorno !== null && retorno > 0 ? r2(retorno) : null });
  }
  return [...saida.values()];
}

/** Codigos digitados ou colados, separados por espaco, virgula, ponto e virgula ou quebra de linha. */
export const lerCodigos = (texto: string) =>
  [...new Set(texto.split(/[\s,;]+/).map((t) => t.trim()).filter((t) => /^\d{1,9}$/.test(t) && Number(t) > 0).map((t) => String(Number(t))))];

/** Dias em que cada campanha vale, para o calendario de vigencias. */
export function diasDoMes(ano: number, mes: number): string[] {
  const n = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return Array.from({ length: n }, (_, d) => `${ano}-${String(mes).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`);
}
export const valeNoDia = (c: { data_inicio: string; data_fim: string }, dia: string) => c.data_inicio <= dia && dia <= c.data_fim;

/** Passagem de produtos de outra tela (Oportunidade de Festas, Margens > Fim de semana) para a Nova Programacao, na mesma aba do navegador. */
export const CHAVE_IMPORTACAO = "overpricing_importar";
export interface PacoteImportacao {
  storeId: string; origem: string; itens: ItemRascunho[];
  /** sugestoes para o formulario da campanha; o usuario pode trocar */
  nome?: string; inicio?: string; fim?: string;
}

/** Sabado e domingo do proximo fim de semana. No sabado, e o de hoje; no domingo, o da semana seguinte. */
export function proximoFimDeSemana(hoje: string): { inicio: string; fim: string } {
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  const inicio = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 1);
  return { inicio, fim: d.toISOString().slice(0, 10) };
}
