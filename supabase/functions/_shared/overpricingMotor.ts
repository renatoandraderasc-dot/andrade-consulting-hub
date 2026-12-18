// Motor do Overpricing: le os precos no ERP, decide (overpricingRegras.ts) e envia os produtos para a
// fila da Administracao de Preco em Lote do VR, no usuario do VR configurado para a loja. O preco so
// muda quando alguem efetiva o lote na tela do VR; o motor confere e acompanha. Usado pela execucao
// agendada (overpricing-executar) e pelas acoes da tela (cancelar, tentar de novo, conferir agora).
//
// Seguro para repetir: o produto so entra na fila se o preco de venda for o esperado, reenviar nao
// duplica a linha, e cada campanha tem uma trava de execucao (executando_ate).
// deno-lint-ignore-file no-explicit-any
import {
  MAX_TENTATIVAS, TERMINAIS, agoraBrasilia, decidir, igual, janelaAplicar, lerGravados, lerPrecos, montarGravacao, periodosCruzam, readotar, statusCampanha,
  type Acao, type Herdado, type CampanhaMotor, type ConfigMotor, type ItemMotor, type PrecoErp, type StatusCampanha, type StatusItem,
} from "./overpricingRegras.ts";

export const STATUS_EM_ANDAMENTO: StatusCampanha[] = ["programada", "em_execucao", "ativa", "encerrando"];
const LOTE_LEITURA = 150;
const LOTE_GRAVACAO = 60;
const TRAVA_MINUTOS = 6;
/** Depois de quantas horas com lote parado na fila do VR a campanha passa a mostrar aviso. */
const HORAS_AVISO_ESPERA = 3;

/** Consulta a ponte da loja (consultarRelatorioLoja). Vem de fora para o motor ser testado sem rede. */
export type Consultar = (opts: { supabaseUrl: string; serviceKey: string; storeId: string; relatorio: string; params?: Record<string, unknown>; cfg?: any; timeoutMs?: number })
  => Promise<{ ok: boolean; dados: Record<string, unknown>[]; erro?: string }>;
export interface Ambiente { service: any; supabaseUrl: string; serviceKey: string; consultar: Consultar }
export interface Autor { id: string | null; nome: string | null }
export interface ResultadoMotor { ok: boolean; status?: StatusCampanha; gravados?: number; alterados?: number; erro?: string; ocupado?: boolean }

export const CONFIG_PADRAO = {
  gravacao_habilitada: false, limite_reajuste_pct: 15, margem_minima_pct: null as number | null,
  margem_maxima_pct: null as number | null, hora_programacao: 6, produtos_protegidos: [] as string[],
  vr_usuario_lote: null as number | null, vr_usuario_nome: null as string | null, etiqueta_eletronica: false,
  reajuste_curva: {} as Record<string, number>,
};

export async function carregarConfig(service: any, storeId: string) {
  const { data } = await service.from("overpricing_config").select("*").eq("store_id", storeId).maybeSingle();
  return {
    ...CONFIG_PADRAO, ...(data ?? {}),
    limite_reajuste_pct: Number(data?.limite_reajuste_pct ?? CONFIG_PADRAO.limite_reajuste_pct),
    margem_minima_pct: data?.margem_minima_pct == null ? null : Number(data.margem_minima_pct),
    margem_maxima_pct: data?.margem_maxima_pct == null ? null : Number(data.margem_maxima_pct),
    produtos_protegidos: ((data?.produtos_protegidos ?? []) as string[]).map((c) => String(c).trim()),
    hora_programacao: Number(data?.hora_programacao ?? CONFIG_PADRAO.hora_programacao),
    vr_usuario_lote: data?.vr_usuario_lote == null ? null : Number(data.vr_usuario_lote),
    vr_usuario_nome: data?.vr_usuario_nome == null ? null : String(data.vr_usuario_nome),
    etiqueta_eletronica: data?.etiqueta_eletronica === true,
    reajuste_curva: (data?.reajuste_curva && typeof data.reajuste_curva === "object" ? data.reajuste_curva : {}) as Record<string, number>,
  };
}

const lotes = <T>(lista: T[], n: number): T[][] => {
  const r: T[][] = [];
  for (let i = 0; i < lista.length; i += n) r.push(lista.slice(i, i + n));
  return r;
};
/**
 * Le todas as linhas de uma consulta, pagina por pagina. A API do banco devolve no maximo 1000 linhas
 * por chamada, mesmo com limit maior: sem isto, campanha com mais de 1000 produtos era lida pela metade.
 */
export async function todasAsLinhas(montar: () => any, pagina = 1000): Promise<any[]> {
  const tudo: any[] = [];
  for (let de = 0; de < 200000; de += pagina) {
    const { data, error } = await montar().order("id").range(de, de + pagina - 1);
    if (error) throw new Error(error.message ?? String(error));
    tudo.push(...(data ?? []));
    if (!data || data.length < pagina) break;
  }
  return tudo;
}
const faltaConsulta = (erro?: string) => /404|nao encontrado|nao existe|nao cadastrado|disponiveis/i.test(erro ?? "");

export async function processarCampanha(amb: Ambiente, campanhaId: string, autor: Autor = { id: null, nome: null }, agora = new Date()): Promise<ResultadoMotor> {
  const { service, supabaseUrl, serviceKey, consultar: consultarRelatorioLoja } = amb;
  const { hoje, hora } = agoraBrasilia(agora);

  // Trava: so uma execucao por campanha.
  const ate = new Date(agora.getTime() + TRAVA_MINUTOS * 60000).toISOString();
  const { data: travada } = await service.from("overpricing_campanhas")
    .update({ executando_ate: ate }).eq("id", campanhaId)
    .or(`executando_ate.is.null,executando_ate.lt.${agora.toISOString()}`)
    .select("id, store_id, nome, status, data_inicio, data_fim, regra_retorno, cancelado_em, falhas_seguidas").maybeSingle();
  if (!travada) return { ok: false, ocupado: true, erro: "a campanha esta sendo processada agora; tente em alguns minutos" };

  const camp = travada as { id: string; store_id: string; nome: string; status: StatusCampanha; falhas_seguidas: number } & CampanhaMotor;
  const eventos: Record<string, unknown>[] = [];
  const evento = (tipo: string, mensagem: string, codigo: string | null = null, detalhe: Record<string, unknown> = {}) =>
    eventos.push({ store_id: camp.store_id, campanha_id: camp.id, campanha_nome: camp.nome, codigo, tipo, mensagem, detalhe, usuario: autor.id, usuario_nome: autor.nome ?? "Hub (automatico)" });
  const fechar = async (patch: Record<string, unknown>) => {
    if (eventos.length) await service.from("overpricing_eventos").insert(eventos);
    await service.from("overpricing_campanhas").update({ ...patch, executando_ate: null, ultima_execucao: agora.toISOString(), updated_at: agora.toISOString() }).eq("id", camp.id);
  };
  const falha = async (erro: string): Promise<ResultadoMotor> => {
    const n = (camp.falhas_seguidas ?? 0) + 1;
    // Uma linha de auditoria na primeira falha e depois a cada 6, para nao encher o historico.
    if (n === 1 || n % 6 === 0) evento("falha_integracao", erro, null, { falhas_seguidas: n });
    await fechar({ ultimo_erro: erro.slice(0, 400), falhas_seguidas: n });
    return { ok: false, erro };
  };

  try {
    if (!STATUS_EM_ANDAMENTO.includes(camp.status)) { await fechar({}); return { ok: true, status: camp.status, gravados: 0, alterados: 0 }; }

    const linhas = await todasAsLinhas(() => service.from("overpricing_itens")
      .select("id, codigo, preco_programado, preco_retorno_definido, preco_erp_antes, preco_retorno_aplicado, preco_erp_ultimo, status, tentativas, programado_em, retorno_programado_em")
      .eq("campanha_id", camp.id));
    const ultimoVisto = new Map<string, number | null>(linhas.map((l) => [String(l.id), l.preco_erp_ultimo == null ? null : Number(l.preco_erp_ultimo)]));
    const itens = (linhas as any[]).map((l) => ({
      ...l, codigo: String(l.codigo), preco_programado: Number(l.preco_programado),
      preco_retorno_definido: l.preco_retorno_definido == null ? null : Number(l.preco_retorno_definido),
      preco_erp_antes: l.preco_erp_antes == null ? null : Number(l.preco_erp_antes),
      preco_retorno_aplicado: l.preco_retorno_aplicado == null ? null : Number(l.preco_retorno_aplicado),
    })) as ItemMotor[];
    // Itens em conflito durante a vigencia sao relidos: se o preco que esta no ERP foi o Hub que colocou,
    // voltam a ser acompanhados (senao ficariam de fora do retorno automatico).
    const relerConflitos = !travada.cancelado_em && hoje >= camp.data_inicio && hoje <= camp.data_fim;
    const conflitos = relerConflitos ? itens.filter((i) => i.status === "conflito") : [];
    const abertos = itens.filter((i) => !TERMINAIS.includes(i.status));

    const cfgLoja = await carregarConfig(service, camp.store_id);
    const cfg: ConfigMotor = { limite_reajuste_pct: cfgLoja.limite_reajuste_pct, hora_programacao: cfgLoja.hora_programacao, produtos_protegidos: cfgLoja.produtos_protegidos };

    if (!abertos.length && !conflitos.length) {
      const st = statusCampanha(camp.status, itens, camp);
      if (st !== camp.status) evento("campanha_status", `campanha passou para ${st}`);
      await fechar({ status: st, ultimo_erro: null, falhas_seguidas: 0 });
      return { ok: true, status: st, gravados: 0, alterados: 0 };
    }
    // Nada a fazer antes do inicio: nem consulta o ERP.
    if (!camp.cancelado_em && !conflitos.length && abertos.every((i) => i.status === "pendente") && !janelaAplicar(camp, hoje, hora, cfg) && hoje <= camp.data_fim) {
      await fechar({});
      return { ok: true, status: camp.status, gravados: 0, alterados: 0 };
    }

    const { data: conexao } = await service.from("store_vr_config").select("api_url, api_key, sistema, codigo_loja").eq("store_id", camp.store_id).maybeSingle();
    if (!conexao?.api_url) return await falha("loja sem conexao com o ERP cadastrada");
    if (String(conexao.sistema ?? "VR").toUpperCase() !== "VR") return await falha("o Overpricing so grava preco em lojas com VR Master");
    const loja = Number(String(conexao.codigo_loja ?? "").trim());
    if (!Number.isInteger(loja) || loja <= 0) return await falha("loja sem codigo do VR cadastrado em Conexoes");

    const usuarioVr = cfgLoja.vr_usuario_lote;
    const quem = cfgLoja.vr_usuario_nome ? `${cfgLoja.vr_usuario_nome} (${usuarioVr})` : `usuario ${usuarioVr}`;

    // 1) Leitura dos precos e da fila do lote no ERP
    const precos = new Map<string, PrecoErp>();
    for (const lote of lotes([...abertos, ...conflitos].map((i) => i.codigo), LOTE_LEITURA)) {
      const r = await consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId: camp.store_id, relatorio: "overpricing_precos", cfg: conexao, timeoutMs: 60000, params: { loja, usuario: usuarioVr ?? 0, itens: lote.join(",") } });
      if (!r.ok) return await falha(faltaConsulta(r.erro) ? "a ponte desta loja ainda nao tem a consulta overpricing_precos instalada" : `o ERP nao respondeu a leitura de precos: ${r.erro ?? "sem resposta"}`);
      for (const [k, v] of lerPrecos(r.dados)) precos.set(k, v);
    }

    // 2) Decisao por item
    const agoraIso = agora.toISOString();
    const patches: { id: string; patch: Record<string, unknown> }[] = [];
    const gravar: { item: ItemMotor; acao: Extract<Acao, { tipo: "gravar" }> }[] = [];
    const retirar: { item: ItemMotor; acao: Extract<Acao, { tipo: "retirar" }> }[] = [];

    // 2a) Conflitos que na verdade estao no preco que o Hub colocou: voltam a ser acompanhados.
    const herdados = new Map<string, Herdado>();
    const semAntes = conflitos.filter((i) => i.preco_erp_antes == null && precos.has(i.codigo));
    if (semAntes.length) {
      const { data: outras } = await service.from("overpricing_campanhas").select("id, nome, status, data_inicio, data_fim").eq("store_id", camp.store_id).neq("id", camp.id);
      const paradas = ((outras ?? []) as any[]).filter((o) => !STATUS_EM_ANDAMENTO.includes(o.status) && !["rascunho", "aguardando_aprovacao"].includes(o.status) && periodosCruzam(camp, o));
      for (const lote of paradas.length ? lotes(semAntes.map((i) => i.codigo), LOTE_LEITURA) : []) {
        const { data: deles } = await service.from("overpricing_itens").select("campanha_id, codigo, preco_programado, preco_erp_antes")
          .in("campanha_id", paradas.map((o) => o.id)).in("codigo", lote).not("preco_erp_antes", "is", null).limit(1000);
        for (const d of (deles ?? []) as any[]) {
          const erp = precos.get(String(d.codigo));
          if (!erp || !igual(erp.precovenda, Number(d.preco_programado))) continue;
          herdados.set(String(d.codigo), { preco: Number(d.preco_programado), antes: Number(d.preco_erp_antes), campanha: String(paradas.find((o) => o.id === d.campanha_id)?.nome ?? "") });
        }
      }
    }
    for (const item of conflitos) {
      const erp = precos.get(item.codigo);
      const volta = readotar(item, camp, erp, hoje, herdados.get(item.codigo));
      if (!volta || !erp) continue;
      patches.push({ id: item.id, patch: { status: "ativo", preco_programado: volta.preco_programado, preco_erp_antes: volta.preco_erp_antes, observacao: volta.observacao, tentativas: 0, encerrado_em: null, confirmado_em: agoraIso, preco_erp_ultimo: erp.precovenda, conferido_em: agoraIso } });
      evento("item_readotado", volta.observacao, item.codigo, { preco_erp: erp.precovenda, preco_programado_antes: item.preco_programado, retorno: volta.preco_erp_antes });
      item.status = "ativo"; item.preco_programado = volta.preco_programado; item.preco_erp_antes = volta.preco_erp_antes;
    }

    for (const item of abertos) {
      const erp = precos.get(item.codigo);
      const acao = decidir(item, camp, cfg, erp, hoje, hora);
      const visto = erp ? { preco_erp_ultimo: erp.precovenda, conferido_em: agoraIso } : {};
      if (acao.tipo === "gravar") { gravar.push({ item, acao }); continue; }
      if (acao.tipo === "retirar") { retirar.push({ item, acao }); continue; }
      if (acao.tipo === "status") {
        const final: Record<string, unknown> = { status: acao.status, observacao: acao.observacao, ...visto };
        if (acao.status === "ativo") final.confirmado_em = agoraIso;
        if (TERMINAIS.includes(acao.status)) final.encerrado_em = agoraIso;
        patches.push({ id: item.id, patch: final });
        item.status = acao.status;
        evento(acao.evento, acao.observacao, item.codigo, { preco_erp: erp?.precovenda ?? null, preco_programado: item.preco_programado });
      } else if (acao.tipo === "tentativa") {
        patches.push({ id: item.id, patch: { ...visto, tentativas: acao.zerar ? 0 : item.tentativas + 1, observacao: acao.observacao } });
      } else if (erp && !igual(ultimoVisto.get(item.id) ?? null, erp.precovenda)) {
        // So regrava a leitura quando o preco mudou: em campanha grande, regravar tudo a cada hora nao cabe no tempo da execucao.
        patches.push({ id: item.id, patch: visto });
      }
    }

    // 3) Envio para a fila do lote no VR (e retirada do que foi cancelado ou venceu sem ser efetivado)
    let gravados = 0;
    let erroGravacao: string | null = null;
    if ((gravar.length || retirar.length) && !cfgLoja.gravacao_habilitada) {
      erroGravacao = "envio de lote ao ERP desabilitado para esta loja (Configuracoes do Overpricing)";
    } else if ((gravar.length || retirar.length) && !usuarioVr) {
      erroGravacao = "falta escolher o usuario do VR que recebe o lote (Configuracoes do Overpricing)";
    } else {
      for (const lote of lotes(retirar, LOTE_GRAVACAO)) {
        const texto = montarGravacao(lote.map((g) => ({ codigo: g.item.codigo, preco: g.acao.preco, esperado: g.acao.preco })));
        const r = await consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId: camp.store_id, relatorio: "overpricing_lote_retirar", cfg: conexao, timeoutMs: 60000, params: { loja, usuario: usuarioVr, itens: texto } });
        if (!r.ok) {
          erroGravacao = faltaConsulta(r.erro) ? "a ponte desta loja ainda nao tem a consulta overpricing_lote_retirar instalada" : `o ERP nao confirmou a retirada do lote: ${r.erro ?? "sem resposta"}`;
          break;
        }
        const ok = lerGravados(r.dados);
        for (const { item, acao } of lote) {
          if (!ok.has(item.codigo)) continue;
          patches.push({ id: item.id, patch: { status: acao.status, observacao: acao.observacao, encerrado_em: agoraIso, preco_erp_ultimo: precos.get(item.codigo)?.precovenda ?? null, conferido_em: agoraIso } });
          item.status = acao.status;
          evento(acao.evento, acao.observacao, item.codigo);
        }
      }
      for (const lote of erroGravacao ? [] : lotes(gravar, LOTE_GRAVACAO)) {
        const texto = montarGravacao(lote.map((g) => ({ codigo: g.item.codigo, preco: g.acao.preco, esperado: g.acao.esperado })));
        const r = await consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId: camp.store_id, relatorio: "overpricing_lote_enviar", cfg: conexao, timeoutMs: 60000, params: { loja, usuario: usuarioVr, itens: texto } });
        if (!r.ok) {
          erroGravacao = faltaConsulta(r.erro) ? "a ponte desta loja ainda nao tem a consulta overpricing_lote_enviar instalada" : `o ERP nao confirmou o envio do lote: ${r.erro ?? "sem resposta"}`;
          break;
        }
        const ok = lerGravados(r.dados);
        for (const { item, acao } of lote) {
          const erp = precos.get(item.codigo)!;
          const base = { preco_erp_ultimo: erp.precovenda, conferido_em: agoraIso };
          if (!ok.has(item.codigo)) {
            const t = item.tentativas + 1;
            const esgotou = t >= MAX_TENTATIVAS;
            const st: StatusItem = esgotou ? (acao.etapa === "aplicar" ? "erro" : "erro_retorno") : item.status;
            const obs = "o VR nao aceitou o produto no lote: o preco de venda mudou durante a operacao ou o usuario do lote nao existe";
            patches.push({ id: item.id, patch: { ...base, tentativas: t, observacao: obs, status: st, ...(esgotou ? { encerrado_em: agoraIso } : {}) } });
            if (esgotou) { item.status = st; evento(acao.etapa === "aplicar" ? "item_erro" : "item_erro_retorno", obs, item.codigo); }
            continue;
          }
          gravados++;
          if (acao.etapa === "aplicar") {
            patches.push({ id: item.id, patch: { ...base, status: "programado", preco_erp_antes: acao.antes, programado_em: agoraIso, tentativas: 0, observacao: `preco ${acao.preco.toFixed(2)} enviado ao lote do VR (${quem}); aguardando efetivacao` } });
            item.status = "programado";
            evento("lote_enviado", `enviado ao lote do VR (${quem}): ${acao.preco.toFixed(2)} (preco de venda ${acao.esperado.toFixed(2)})`, item.codigo, { de: acao.esperado, para: acao.preco, usuario_vr: usuarioVr });
          } else {
            patches.push({ id: item.id, patch: { ...base, status: "retorno_programado", preco_retorno_aplicado: acao.preco, retorno_programado_em: agoraIso, tentativas: 0, observacao: `retorno para ${acao.preco.toFixed(2)} enviado ao lote do VR (${quem}); aguardando efetivacao` } });
            item.status = "retorno_programado";
            evento("lote_retorno_enviado", `retorno enviado ao lote do VR (${quem}): ${acao.preco.toFixed(2)} (preco de venda ${acao.esperado.toFixed(2)})`, item.codigo, { de: acao.esperado, para: acao.preco, usuario_vr: usuarioVr });
          }
        }
      }
    }

    // 4) Persistencia
    for (const grupo of lotes(patches, 25)) {
      await Promise.all(grupo.map((p) => service.from("overpricing_itens").update(p.patch).eq("id", p.id)));
    }
    const st = statusCampanha(camp.status, itens, camp);
    if (st !== camp.status) evento("campanha_status", `campanha passou para ${st}`);
    if (erroGravacao) {
      const n = (camp.falhas_seguidas ?? 0) + 1;
      if (n === 1 || n % 6 === 0) evento("falha_integracao", erroGravacao, null, { falhas_seguidas: n });
      await fechar({ status: st, ultimo_erro: erroGravacao.slice(0, 400), falhas_seguidas: n });
      return { ok: false, status: st, gravados, alterados: patches.length, erro: erroGravacao };
    }
    // Lote parado na fila do VR ha horas: a campanha depende de alguem efetivar. Vira aviso na tela.
    const limite = agora.getTime() - HORAS_AVISO_ESPERA * 3600000;
    const parados = itens.filter((i) => (i.status === "programado" && i.programado_em && Date.parse(i.programado_em) < limite)
      || (i.status === "retorno_programado" && i.retorno_programado_em && Date.parse(i.retorno_programado_em) < limite));
    const aviso = parados.length
      ? `${parados.length} produto(s) aguardando ha mais de ${HORAS_AVISO_ESPERA}h a efetivacao do lote${parados.some((i) => i.status === "retorno_programado") ? " de retorno" : ""} na Administracao de Preco em Lote do VR (${quem})`
      : null;
    await fechar({ status: st, ultimo_erro: aviso, falhas_seguidas: 0 });
    return { ok: true, status: st, gravados, alterados: patches.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await service.from("overpricing_campanhas").update({ executando_ate: null, ultimo_erro: msg.slice(0, 400) }).eq("id", camp.id);
    return { ok: false, erro: msg };
  }
}

/** Execucao agendada: todas as campanhas em andamento, uma de cada vez. */
export async function processarTodas(amb: Ambiente, agora = new Date()) {
  const { data } = await amb.service.from("overpricing_campanhas").select("id").in("status", STATUS_EM_ANDAMENTO).order("data_inicio").limit(500);
  const resumo = { campanhas: 0, gravados: 0, falhas: 0 };
  for (const c of (data ?? []) as { id: string }[]) {
    const r = await processarCampanha(amb, c.id, { id: null, nome: null }, agora);
    resumo.campanhas++;
    resumo.gravados += r.gravados ?? 0;
    if (!r.ok && !r.ocupado) resumo.falhas++;
  }
  return resumo;
}
