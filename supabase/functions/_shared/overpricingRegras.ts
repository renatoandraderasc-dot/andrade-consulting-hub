// Regras puras do Overpricing (sem banco, sem rede), para serem testadas sozinhas.
//
// Mecanismo: o Hub NAO altera preco de venda. Ele coloca os produtos e precos na fila da
// Administracao de Preco em Lote do VR, no usuario do VR reservado para o Overpricing, e uma pessoa
// efetiva o lote na tela do VR Master (o VR grava o log de preco e atualiza os PDVs). Entao:
//   - no dia de inicio (a partir de hora_programacao) envia o lote com os precos da campanha;
//   - a cada hora confere se o lote foi efetivado e acompanha os precos;
//   - no dia seguinte ao termino (a partir de hora_programacao) envia o lote de retorno;
//   - a cada hora confere se o retorno foi efetivado.
//
// Modo "vespera" (loja em que o VR aplica sozinho o preco do dia seguinte na rotina de encerramento):
// o Hub grava produtocomplemento.precodiaseguinte na noite anterior e o proprio VR troca o preco de
// venda na virada do dia (VREncerramento), gravando o log de preco. Ninguem efetiva lote. Entao:
//   - na vespera do inicio (a partir de hora_vespera) grava o preco da campanha para o dia seguinte;
//   - no ultimo dia (a partir de hora_vespera) grava o preco de retorno para o dia seguinte;
//   - "programado" e "retorno_programado" passam a significar "gravado, aguardando a virada".

export type StatusItem =
  | "pendente" | "programado" | "ativo" | "divergente" | "conflito"
  | "retorno_programado" | "encerrado" | "erro" | "erro_retorno" | "cancelado";

export type StatusCampanha =
  | "rascunho" | "aguardando_aprovacao" | "programada" | "em_execucao" | "ativa" | "encerrando"
  | "encerrada" | "cancelada" | "executada_parcialmente" | "erro_integracao" | "erro_retorno";

export type RegraRetorno = "original" | "atual" | "definido";

export interface ItemMotor {
  id: string;
  codigo: string;
  preco_programado: number;
  preco_retorno_definido: number | null;
  preco_erp_antes: number | null;
  preco_retorno_aplicado: number | null;
  status: StatusItem;
  tentativas: number;
  programado_em: string | null;
  retorno_programado_em: string | null;
}

export interface CampanhaMotor {
  data_inicio: string; // AAAA-MM-DD
  data_fim: string;
  regra_retorno: RegraRetorno;
  cancelado_em: string | null;
}

export type ModoAplicacao = "lote" | "vespera";

export interface ConfigMotor {
  limite_reajuste_pct: number;
  hora_programacao: number;
  produtos_protegidos: string[];
  /** "lote" (padrao): fila da Administracao de Preco em Lote. "vespera": preco do dia seguinte, aplicado pelo VR na virada. */
  modo?: ModoAplicacao;
  /** hora da noite em que o modo vespera grava o preco do dia seguinte */
  hora_vespera?: number;
}
export const HORA_VESPERA_PADRAO = 20;
const ehVespera = (cfg: ConfigMotor) => cfg.modo === "vespera";
const horaVespera = (cfg: ConfigMotor) => cfg.hora_vespera ?? HORA_VESPERA_PADRAO;

/** Leitura do ERP para um produto (relatorio overpricing_precos). */
export interface PrecoErp {
  precovenda: number;
  ofertaInicio: string | null;
  ofertaTermino: string | null;
  /** o produto esta na fila de lote do usuario do Overpricing */
  naFila: boolean;
  /** o produto esta na fila de lote de outro usuario do VR (alguem da loja esta mexendo no preco) */
  filaOutros: boolean;
  /** preco gravado no VR para o dia seguinte (so vem na leitura do modo vespera) */
  diaSeguinte?: number | null;
}

export const MAX_TENTATIVAS = 6;
/** Leituras seguidas sem o produto na fila (e sem o preco mudar) para concluir que foi retirado do lote no VR. */
export const LEITURAS_FORA_DA_FILA = 2;
export const TERMINAIS: StatusItem[] = ["encerrado", "erro", "erro_retorno", "cancelado", "conflito"];

export const r2 = (v: number) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
export const igual = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && Math.abs(r2(a) - r2(b)) < 0.005;

/** Data e hora de Brasilia (as lojas atendidas estao todas nesse fuso). */
export function agoraBrasilia(agora = new Date()): { hoje: string; hora: number } {
  const hoje = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(agora));
  return { hoje, hora };
}

export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const dataValida = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

/** Codigo de produto do VR: inteiro positivo de ate 9 digitos. */
export const codigoVr = (v: unknown): number | null => {
  const t = String(v ?? "").trim();
  if (!/^\d{1,9}$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
};

/** Parametro "itens" dos relatorios overpricing_lote_enviar e overpricing_lote_retirar: produto:preco:preco_esperado,... */
export const montarGravacao = (linhas: { codigo: string; preco: number; esperado: number }[]) =>
  linhas.map((l) => `${codigoVr(l.codigo)}:${r2(l.preco).toFixed(2)}:${r2(l.esperado).toFixed(2)}`).join(",");

const numero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const verdadeiro = (v: unknown) => v === true || v === "t" || v === "true" || v === 1;
const dataDe = (v: unknown): string | null => {
  const t = String(v ?? "").slice(0, 10);
  return dataValida(t) ? t : null;
};

/** Linhas do relatorio overpricing_precos -> mapa por codigo. Linha sem preco de venda e ignorada. */
export function lerPrecos(dados: Record<string, unknown>[]): Map<string, PrecoErp> {
  const m = new Map<string, PrecoErp>();
  for (const l of dados ?? []) {
    const cod = codigoVr(l.codigo);
    const venda = numero(l.precovenda);
    if (cod === null || venda === null) continue;
    m.set(String(cod), {
      precovenda: r2(venda), ofertaInicio: dataDe(l.oferta_inicio), ofertaTermino: dataDe(l.oferta_termino),
      naFila: verdadeiro(l.na_fila), filaOutros: verdadeiro(l.fila_outros),
      ...("precodiaseguinte" in l ? { diaSeguinte: numero(l.precodiaseguinte) === null ? null : r2(numero(l.precodiaseguinte) as number) } : {}),
    });
  }
  return m;
}

/** Linhas dos relatorios overpricing_lote_* -> codigos efetivamente gravados. */
export function lerGravados(dados: Record<string, unknown>[]): Set<string> {
  const s = new Set<string>();
  for (const l of dados ?? []) {
    const cod = codigoVr(l.codigo);
    if (cod !== null && verdadeiro(l.gravado)) s.add(String(cod));
  }
  return s;
}

/** Ja pode enviar o lote da campanha? (do dia de inicio, depois da hora combinada, ate o ultimo dia) */
export function janelaAplicar(c: CampanhaMotor, hoje: string, hora: number, cfg: ConfigMotor): boolean {
  if (c.cancelado_em) return false;
  if (ehVespera(cfg)) {
    // Da vespera do inicio ate a vespera do ultimo dia: gravar no ultimo dia so valeria depois do termino.
    const vespera = somarDias(c.data_inicio, -1);
    if (hoje < vespera || hoje >= c.data_fim) return false;
    return hoje > vespera || hora >= horaVespera(cfg);
  }
  if (hoje < c.data_inicio || hoje > c.data_fim) return false;
  return hoje > c.data_inicio || hora >= cfg.hora_programacao;
}
/** Passou a ultima chance de aplicar a campanha? */
export const prazoPerdido = (c: CampanhaMotor, hoje: string, cfg: ConfigMotor) => (ehVespera(cfg) ? hoje >= c.data_fim : hoje > c.data_fim);
/** Ja pode enviar o lote de retorno? (dia seguinte ao termino, depois da hora combinada) */
export function janelaRetorno(c: CampanhaMotor, hoje: string, hora: number, cfg: ConfigMotor): boolean {
  if (c.cancelado_em) return true;
  // Vespera: grava na noite do ultimo dia, para o preco voltar na virada.
  if (ehVespera(cfg)) return hoje > c.data_fim || (hoje === c.data_fim && hora >= horaVespera(cfg));
  const volta = somarDias(c.data_fim, 1);
  return hoje > volta || (hoje === volta && hora >= cfg.hora_programacao);
}

export type Acao =
  | { tipo: "nada" }
  | { tipo: "status"; status: StatusItem; observacao: string; evento: string }
  | { tipo: "gravar"; preco: number; esperado: number; etapa: "aplicar" | "retorno"; antes?: number }
  | { tipo: "retirar"; preco: number; status: StatusItem; observacao: string; evento: string }
  | { tipo: "tentativa"; observacao: string; zerar?: boolean };

/**
 * Decide o que fazer com um item, dado o que o ERP mostra agora.
 * `erp` indefinido = o produto nao veio na leitura (nao existe nessa loja).
 */
export function decidir(
  item: ItemMotor, c: CampanhaMotor, cfg: ConfigMotor, erp: PrecoErp | undefined, hoje: string, hora: number,
): Acao {
  const cancelada = !!c.cancelado_em;
  const vespera = ehVespera(cfg);
  const alvo = r2(item.preco_programado);
  // Vespera: "na fila" = o preco do dia seguinte no VR ainda e o que o Hub gravou;
  // "de outro" = ja existe no VR uma troca de preco para amanha que nao foi o Hub que gravou.
  const aguardando = (e: PrecoErp, preco: number | null) => (vespera ? igual(e.diaSeguinte, preco) : e.naFila);
  const trocaDeOutro = (e: PrecoErp) => (vespera ? !igual(e.diaSeguinte, e.precovenda) : e.filaOutros);
  const retornoAlvo = (): number | null =>
    c.regra_retorno === "definido" && item.preco_retorno_definido ? r2(item.preco_retorno_definido) : item.preco_erp_antes;
  const enviarRetorno = (e: PrecoErp): Acao => {
    const volta = retornoAlvo();
    if (volta === null || !(volta > 0)) return { tipo: "status", status: "erro_retorno", observacao: "sem preco de retorno registrado", evento: "item_erro_retorno" };
    if (igual(volta, e.precovenda)) return { tipo: "status", status: "encerrado", observacao: "o preco de retorno ja e o preco atual", evento: "item_encerrado" };
    if (vespera && trocaDeOutro(e) && !igual(e.diaSeguinte, volta)) {
      return { tipo: "status", status: "conflito", observacao: `ja existe no VR uma troca de preco para amanha (${e.diaSeguinte == null ? "sem valor" : e.diaSeguinte.toFixed(2)}); o retorno nao foi gravado para nao sobrescrever`, evento: "item_conflito" };
    }
    return { tipo: "gravar", preco: r2(volta), esperado: e.precovenda, etapa: "retorno" };
  };

  if (TERMINAIS.includes(item.status)) return { tipo: "nada" };

  if (!erp) {
    if (item.status === "pendente") {
      return cancelada
        ? { tipo: "status", status: "cancelado", observacao: "campanha cancelada antes de enviar o lote", evento: "item_cancelado" }
        : janelaAplicar(c, hoje, hora, cfg) || prazoPerdido(c, hoje, cfg)
          ? { tipo: "status", status: "erro", observacao: "produto nao encontrado nesta loja no ERP", evento: "item_erro" }
          : { tipo: "nada" };
    }
    return { tipo: "tentativa", observacao: "produto nao veio na leitura do ERP" };
  }

  switch (item.status) {
    case "pendente": {
      if (cancelada) return { tipo: "status", status: "cancelado", observacao: "campanha cancelada antes de enviar o lote", evento: "item_cancelado" };
      if (prazoPerdido(c, hoje, cfg)) return { tipo: "status", status: "erro", observacao: vespera ? "o preco nao foi gravado a tempo: no ultimo dia a troca so valeria depois do termino" : "o lote nao foi enviado a tempo: a campanha terminou", evento: "item_erro" };
      if (!janelaAplicar(c, hoje, hora, cfg)) return { tipo: "nada" };
      if (cfg.produtos_protegidos.includes(item.codigo)) {
        return { tipo: "status", status: "conflito", observacao: "produto protegido nas configuracoes", evento: "item_conflito" };
      }
      if (erp.ofertaTermino && erp.ofertaInicio && erp.ofertaInicio <= c.data_fim && erp.ofertaTermino >= hoje) {
        return { tipo: "status", status: "conflito", observacao: `produto em oferta no ERP de ${erp.ofertaInicio} a ${erp.ofertaTermino}`, evento: "item_conflito" };
      }
      if (trocaDeOutro(erp)) {
        return { tipo: "status", status: "conflito", observacao: vespera ? "ja existe no VR uma troca de preco para o dia seguinte neste produto" : "o produto ja esta em um lote de preco de outro usuario no VR", evento: "item_conflito" };
      }
      if (alvo <= erp.precovenda) {
        return { tipo: "status", status: "conflito", observacao: `preco atual no ERP (${erp.precovenda.toFixed(2)}) ja e igual ou maior que o programado`, evento: "item_conflito" };
      }
      const pct = (alvo / erp.precovenda - 1) * 100;
      if (pct > cfg.limite_reajuste_pct + 0.005) {
        return { tipo: "status", status: "conflito", observacao: `o preco no ERP mudou para ${erp.precovenda.toFixed(2)}; o reajuste passaria do limite de ${cfg.limite_reajuste_pct}%`, evento: "item_conflito" };
      }
      return { tipo: "gravar", preco: alvo, esperado: erp.precovenda, etapa: "aplicar", antes: erp.precovenda };
    }

    // Lote enviado, aguardando alguem efetivar na tela do VR.
    case "programado": {
      if (igual(erp.precovenda, alvo)) {
        // Efetivado. Se a campanha ja acabou ou foi cancelada, emenda o retorno na mesma passada.
        return janelaRetorno(c, hoje, hora, cfg) ? enviarRetorno(erp) : { tipo: "status", status: "ativo", observacao: vespera ? "preco aplicado pelo VR na virada do dia" : "lote efetivado no VR: preco aplicado", evento: "item_ativo" };
      }
      // Lote: saiu da fila sem o preco mudar (alguem tirou o produto do lote no VR).
      // Vespera: o preco do dia seguinte no VR nao e mais o que o Hub gravou. Confirma em mais uma leitura.
      const fora = (): Acao => item.tentativas + 1 >= LEITURAS_FORA_DA_FILA
        ? { tipo: "status", status: cancelada ? "cancelado" : "conflito", observacao: vespera ? "o preco do dia seguinte foi alterado no VR antes da virada" : "produto retirado do lote no VR sem ser efetivado", evento: cancelada ? "item_cancelado" : "item_conflito" }
        : { tipo: "tentativa", observacao: vespera ? "o preco do dia seguinte no VR nao e mais o gravado pelo Hub; conferindo de novo" : "produto nao esta mais na fila do lote; conferindo de novo" };
      // Na vespera nao ha o que desfazer se o valor gravado ja nao esta la; no lote a ordem original e mantida.
      if (vespera && !aguardando(erp, alvo)) return fora();
      if (cancelada) return { tipo: "retirar", preco: alvo, status: "cancelado", observacao: vespera ? "campanha cancelada: troca de preco desfeita antes da virada" : "campanha cancelada: produto retirado do lote antes de ser efetivado", evento: "item_cancelado" };
      if (janelaRetorno(c, hoje, hora, cfg)) {
        return { tipo: "retirar", preco: alvo, status: "erro", observacao: vespera ? "o VR nao aplicou o preco na virada durante a vigencia; troca desfeita" : "o lote nao foi efetivado no VR durante a vigencia; produto retirado da fila", evento: "item_erro" };
      }
      if (!vespera && !aguardando(erp, alvo)) return fora();
      return item.tentativas > 0 ? { tipo: "tentativa", observacao: vespera ? "preco gravado, aguardando a virada do dia no VR" : "lote enviado, aguardando efetivacao no VR", zerar: true } : { tipo: "nada" };
    }

    case "ativo": {
      if (!igual(erp.precovenda, alvo)) {
        return { tipo: "status", status: "divergente", observacao: `preco alterado fora da campanha para ${erp.precovenda.toFixed(2)}`, evento: "item_divergente" };
      }
      return janelaRetorno(c, hoje, hora, cfg) ? enviarRetorno(erp) : { tipo: "nada" };
    }

    case "divergente": {
      // Voltou a bater com o programado (alguem corrigiu no ERP): volta a ser acompanhado.
      if (igual(erp.precovenda, alvo)) return { tipo: "status", status: "ativo", observacao: "preco voltou a ser o programado", evento: "item_ativo" };
      if (!janelaRetorno(c, hoje, hora, cfg)) return { tipo: "nada" };
      // Nunca manda sobrescrever um preco mais recente que nao foi o Overpricing que colocou.
      return c.regra_retorno === "atual" || cancelada
        ? { tipo: "status", status: "encerrado", observacao: `mantido o preco que esta no ERP (${erp.precovenda.toFixed(2)}), alterado fora da campanha`, evento: "item_encerrado" }
        : { tipo: "status", status: "conflito", observacao: `preco alterado fora da campanha (${erp.precovenda.toFixed(2)}); o retorno nao foi enviado para nao sobrescrever`, evento: "item_conflito" };
    }

    // Lote de retorno enviado, aguardando alguem efetivar na tela do VR.
    case "retorno_programado": {
      const volta = item.preco_retorno_aplicado;
      if (igual(erp.precovenda, volta)) return { tipo: "status", status: "encerrado", observacao: vespera ? "preco de retorno aplicado pelo VR na virada do dia" : "lote de retorno efetivado no VR", evento: "item_encerrado" };
      if (!aguardando(erp, volta)) {
        return item.tentativas + 1 >= LEITURAS_FORA_DA_FILA
          ? { tipo: "status", status: "erro_retorno", observacao: vespera ? `o preco de retorno gravado para o dia seguinte foi alterado no VR; o preco continua em ${erp.precovenda.toFixed(2)}` : `produto retirado do lote de retorno no VR sem ser efetivado; o preco continua em ${erp.precovenda.toFixed(2)}`, evento: "item_erro_retorno" }
          : { tipo: "tentativa", observacao: vespera ? "o preco de retorno no VR nao e mais o gravado pelo Hub; conferindo de novo" : "produto nao esta mais na fila do lote de retorno; conferindo de novo" };
      }
      return item.tentativas > 0 ? { tipo: "tentativa", observacao: vespera ? "retorno gravado, aguardando a virada do dia no VR" : "lote de retorno enviado, aguardando efetivacao no VR", zerar: true } : { tipo: "nada" };
    }
  }
  return { tipo: "nada" };
}

/** Status da campanha a partir dos itens. `atual` e devolvido quando nada mudou de fase. */
export function statusCampanha(atual: StatusCampanha, itens: { status: StatusItem }[], c: CampanhaMotor): StatusCampanha {
  if (!itens.length) return atual;
  const n = (s: StatusItem) => itens.filter((i) => i.status === s).length;
  if (n("erro_retorno") > 0) return "erro_retorno";
  if (n("retorno_programado") > 0) return "encerrando";
  const abertos = itens.filter((i) => !TERMINAIS.includes(i.status)).length;
  if (abertos === 0) {
    if (c.cancelado_em) return "cancelada";
    if (n("encerrado") === itens.length) return "encerrada";
    return n("encerrado") > 0 ? "executada_parcialmente" : "erro_integracao";
  }
  if (n("ativo") + n("divergente") > 0) return "ativa";
  if (n("programado") > 0) return "em_execucao";
  return atual;
}

/** Duas campanhas da mesma loja se chocam quando as datas (com o dia do retorno) se cruzam. */
export const periodosCruzam = (a: { data_inicio: string; data_fim: string }, b: { data_inicio: string; data_fim: string }) =>
  a.data_inicio <= somarDias(b.data_fim, 1) && b.data_inicio <= somarDias(a.data_fim, 1);

export interface ItemEntrada { codigo: string; custo: number | null; preco_original: number; preco_programado: number; preco_retorno_definido?: number | null }
export interface LimitesValidacao { limite_reajuste_pct: number; margem_minima_pct: number | null; margem_maxima_pct: number | null; produtos_protegidos: string[] }

/** Margem sobre a venda, a mesma conta das telas de precificacao do Hub. */
export const margemPct = (preco: number, custo: number | null) => (custo !== null && custo > 0 && preco > 0 ? ((preco - custo) / preco) * 100 : null);

/** Motivo pelo qual o item nao pode entrar na campanha; null = pode. */
export function recusaItem(i: ItemEntrada, lim: LimitesValidacao, regra: RegraRetorno): string | null {
  if (codigoVr(i.codigo) === null) return "codigo de produto invalido";
  if (!(i.preco_original > 0) || !(i.preco_programado > 0)) return "preco invalido";
  if (lim.produtos_protegidos.includes(String(i.codigo).trim())) return "produto protegido";
  if (r2(i.preco_programado) <= r2(i.preco_original)) return "o preco programado precisa ser maior que o atual";
  const pct = (i.preco_programado / i.preco_original - 1) * 100;
  if (pct > lim.limite_reajuste_pct + 0.005) return `reajuste de ${pct.toFixed(1)}% acima do limite de ${lim.limite_reajuste_pct}%`;
  const m = margemPct(i.preco_programado, i.custo);
  if (m !== null && lim.margem_maxima_pct !== null && m > lim.margem_maxima_pct + 0.005) return `margem de ${m.toFixed(1)}% acima da maxima de ${lim.margem_maxima_pct}%`;
  if (m !== null && lim.margem_minima_pct !== null && m < lim.margem_minima_pct - 0.005) return `margem de ${m.toFixed(1)}% abaixo da minima de ${lim.margem_minima_pct}%`;
  if (regra === "definido" && !(Number(i.preco_retorno_definido) > 0)) return "falta o preco de retorno";
  return null;
}
