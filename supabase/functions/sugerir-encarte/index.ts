// ============================================================
// sugerir-encarte
// Monta a sugestao de produtos para cada slot do modelo de encarte,
// usando dados ao vivo do ERP da loja (relatorio `encarte_base`)
// via a edge function vr-proxy ja existente.
// Body: { store_id, calendario_id, modelo_id, data_inicio, data_fim,
//         encarte_id?: string,
//         completar?: { slots, manter, excluir }  -> so devolve itens para as posicoes pedidas, sem gravar }
// Chamada interna (agenda automatica): Authorization com a service role key + agenda_id.
// ============================================================
import { diaVazioProvisorio } from "../_shared/hubDados.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  chaveFamilia, expandirDescricao, familiaLivre, familiaProduto, podeSelecionarFamilia,
  type EscopoFamilia,
} from "./familia.ts";
import {
  calcularEstoqueDinamico, compararPrioridade, dataIso, entradaConfiavel, prioridadesDoProduto,
  somarVendasDoDia, ultimasEntradas, type EntradaProduto, type EstoqueDinamico,
} from "./estoqueDinamico.ts";
import {
  atendeObrigatoria, degrauAbaixo, estoqueDinamicoJanela, eventosDoErp, eventosDoHub, familiaMarcaTipo,
  mesclarEventos, notaResposta, precosPraticados, respostaDoEvento, resumoDoProduto, somarDiaPromo,
  somarDiaVendas, type EventoPromo, type RespostaEvento, type ResumoPromo, type SerieVendas,
} from "./respostaPromo.ts";
import {
  bloqueioNaoRepetir, corteGiroCapa, motivoRepeticao, passaCorteCapa, periodoDoEncarte, regraQueBloqueia,
  type BloqueioRepeticao, type ItemDeEncarte, type RegraProduto,
} from "./regrasEncarte.ts";
import { consultarComCache, ontemBrasilia, type ConfigLojaCache } from "../_shared/cacheRelatorio.ts";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { rodarAgenda } from "./agenda.ts";
import { dadosDoEncarte } from "./campanhaLoja.ts";

type Row = Record<string, unknown>;

const num = (v: unknown): number => {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = String(v).trim().replace(/\s/g, "");
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return isFinite(n) ? n : 0;
};
const txt = (v: unknown): string => (v == null ? "" : String(v).trim());
const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

const pick = (r: Row, ...keys: string[]): unknown => {
  for (const k of keys) {
    if (r[k] !== undefined && r[k] !== null && r[k] !== "") return r[k];
  }
  return null;
};

/** normaliza as chaves da linha para minusculo sem acento */
const lower = (r: Row): Row => {
  const o: Row = {};
  for (const [k, v] of Object.entries(r)) {
    o[k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()] = v;
  }
  return o;
};

/** terminacao psicologica */
function arredondar(p: number): number {
  if (p <= 0) return 0;
  // termina em ,99 acima de R$ 10 / ,90 entre R$ 2 e R$ 10 / ,49 ou ,99 abaixo de R$ 2
  const terminacoes = p >= 10 ? [0.99] : p >= 2 ? [0.9] : [0.49, 0.99];
  const inteiro = Math.floor(p);
  const opcoes: number[] = [];
  for (const t of terminacoes) {
    opcoes.push(inteiro + t, inteiro - 1 + t);
  }
  const abaixo = opcoes.filter((v) => v > 0 && v <= p + 0.0001);
  if (abaixo.length) return Math.max(...abaixo);
  return Math.max(0.49, Math.min(...opcoes.filter((v) => v > 0)));
}

const normaliza = (v: number, min: number, max: number) =>
  max <= min ? 0.5 : Math.min(1, Math.max(0, (v - min) / (max - min)));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) =>
    new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ erro: "nao autenticado" }, 401);
    const body = await req.json().catch(() => null) as Record<string, any> | null;

    // Schedule run (hourly cron): answers at once and generates the due drafts in the background.
    if (body?.modo === "agenda") {
      const chave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      if (authHeader !== `Bearer ${chave}` && authenticateCronRequest(req)) return json({ erro: "nao autorizado" }, 401);
      const url = Deno.env.get("SUPABASE_URL")!;
      const tarefa = rodarAgenda({ service: createClient(url, chave), supabaseUrl: url, serviceKey: chave })
        .then((r) => console.log(`[sugerir-encarte] agenda ${JSON.stringify(r)}`))
        .catch((e) => console.error(`[sugerir-encarte] agenda falhou: ${e instanceof Error ? e.message : e}`));
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(tarefa);
      return json({ ok: true, agenda: "iniciada" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const token = authHeader.replace("Bearer ", "");
    // Internal call (leaflet schedule): only the service role key is accepted, never a user token.
    const interno = token === serviceKey;
    let userId: string | null = null;
    if (!interno) {
      const { data: claims, error: claimsErr } = await authClient.auth.getClaims(token);
      if (claimsErr || !claims?.claims) return json({ erro: "nao autorizado" }, 401);
      userId = claims.claims.sub as string;
    }

    const { store_id, calendario_id, modelo_id, data_inicio, data_fim } = body ?? {};
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID.test(String(store_id ?? "")) || !UUID.test(String(modelo_id ?? ""))) {
      return json({ erro: "informe store_id e modelo_id" }, 400);
    }
    const campanhaId = UUID.test(String(body?.campanha_id ?? "")) ? String(body!.campanha_id) : null;
    const agendaId = interno && UUID.test(String(body?.agenda_id ?? "")) ? String(body!.agenda_id) : null;
    const encarteAtual = UUID.test(String(body?.encarte_id ?? "")) ? String(body!.encarte_id) : null;
    // "Completar": the screen sends the empty positions and the items that stay; nothing is saved here.
    const completar = Array.isArray(body?.completar?.slots);
    const slotsPedidos = completar ? (body.completar.slots as Row[]).slice(0, 200) : [];
    const mantidos = completar && Array.isArray(body.completar.manter) ? (body.completar.manter as Row[]).slice(0, 400) : [];
    const excluirPedidos = completar && Array.isArray(body.completar.excluir) ? (body.completar.excluir as Row[]).slice(0, 50) : [];

    const service = createClient(supabaseUrl, serviceKey);

    // Mesma regra das politicas de encarte_gerado/encarte_item, avaliada com o
    // login de quem chamou: admin, supervisor da loja ou modulo liberado na loja.
    if (!interno) {
      const { data: podeEditar, error: permErr } = await authClient.rpc("encarte_pode_editar", { _store_id: store_id });
      if (permErr || podeEditar !== true) {
        return json({ erro: "seu acesso nao permite gerar o encarte desta loja" }, 403);
      }
    }

    // ---------- configuracoes ----------
    const [cfgLoja, cal, slotsRes, catsRes, mapRes, vrCfg] = await Promise.all([
      service.from("encarte_config_loja").select("*").eq("store_id", store_id).maybeSingle(),
      calendario_id
        ? service.from("encarte_calendario").select("*").eq("id", calendario_id).maybeSingle()
        : Promise.resolve({ data: null }),
      service.from("encarte_modelo_slot").select("*").eq("modelo_id", modelo_id).order("face").order("posicao"),
      service.from("encarte_categoria").select("*").order("ordem"),
      service.from("encarte_categoria_map").select("*").eq("store_id", store_id),
      service.from("store_vr_config").select("sistema, codigo_loja").eq("store_id", store_id).maybeSingle(),
    ]);

    // VR / Oracle / Director / WebSac: todos respondem pelo relatorio
    // `encarte_base` atraves do vr-proxy.


    const slots = completar
      ? slotsPedidos.map((s) => ({
        face: txt(s.face) === "verso" ? "verso" : "capa", posicao: num(s.posicao),
        departamento: txt(s.departamento), tipo_faixa: txt(s.tipo_faixa), categoria: txt(s.categoria) || null,
      } as Row))
      : (slotsRes.data ?? []) as Row[];
    if (slots.length === 0) {
      return json({ erro: completar ? "nenhuma posicao vazia para completar" : "o modelo selecionado nao possui posicoes cadastradas" }, 400);
    }

    // Calendario Promocional da loja: a campanha escolhida na tela ou, sem ela, a que cobre
    // a data de inicio. Ela manda no nome, na faixa e no AGV; o calendario geral so completa.
    let campanha: Row | null = null;
    if (campanhaId) {
      const { data } = await service.from("calendario_promocional").select("id, nome, agv_pct, destaque")
        .eq("id", campanhaId).eq("store_id", store_id).maybeSingle();
      campanha = (data as Row | null) ?? null;
    }
    // sem campanha valida desta loja, vale a que cobre a data de inicio
    if (!campanha && /^\d{4}-\d{2}-\d{2}$/.test(String(data_inicio ?? ""))) {
      const { data } = await service.from("calendario_promocional").select("id, nome, agv_pct, destaque")
        .eq("store_id", store_id).lte("data_inicio", data_inicio).gte("data_fim", data_inicio).neq("nome", "")
        .order("data_inicio", { ascending: false }).limit(1);
      campanha = ((data ?? [])[0] as Row | undefined) ?? null;
    }
    const doEncarte = dadosDoEncarte(campanha, cal.data as Row | null);
    const faixaEncarte = doEncarte.faixa;
    const agvPct = doEncarte.agv;
    const { data: regra } = await service
      .from("encarte_regra_faixa").select("*").eq("tipo_faixa", faixaEncarte).maybeSingle();
    const reg = regra ?? {
      margem_minima_pct: 5, desconto_max_pct: 20, janela_giro_dias: 90,
      peso_giro: 0.35, peso_margem: 0.25, peso_concorrente: 0.25, peso_estoque: 0.15,
    };

    const cargaTrib = num(cfgLoja.data?.carga_tributaria_pct);
    const variacaoMax = num(cfgLoja.data?.variacao_max_pct) || 40;
    const janelaSemanas = Number(cfgLoja.data?.janela_nao_repetir_semanas ?? 4);
    const escopoCfg = txt(cfgLoja.data?.familia_escopo);
    const escopoFamilia: EscopoFamilia = escopoCfg === "face" || escopoCfg === "desligado" ? escopoCfg : "encarte";
    const repetirSemOpcao = txt(cfgLoja.data?.familia_sem_opcao) === "repetir";
    const promoDias = Number(cfgLoja.data?.prioridade_promocao_dias ?? 60);
    const estoqueAltoDias = Number(cfgLoja.data?.estoque_dinamico_alto_dias ?? 30);
    // Regras novas: com os valores padrao das colunas, nada muda na sugestao.
    const promoJanelaDias = Math.max(30, Number(cfgLoja.data?.promo_janela_dias ?? 180) || 180);
    const estoqueFiltro = txt(cfgLoja.data?.estoque_dinamico_modo) === "filtro";
    const estoqueJanelaDias = Math.max(1, Number(cfgLoja.data?.estoque_dinamico_janela_dias ?? 28) || 28);
    const precoUltimo = txt(cfgLoja.data?.preco_modo) === "ultimo_praticado";
    const familiaMarca = txt(cfgLoja.data?.familia_criterio) === "marca_tipo";
    const usaClube = cfgLoja.data?.usa_preco_clube === true;
    const naoRepetirRigido = cfgLoja.data?.nao_repetir_rigido === true;
    const naoRepetirMarca = txt(cfgLoja.data?.nao_repetir_criterio) === "marca_tipo";
    const naoRepetirFuturos = cfgLoja.data?.nao_repetir_futuros === true;
    const capaTopPct = cfgLoja.data?.capa_giro_top_pct == null ? null : Number(cfgLoja.data.capa_giro_top_pct);
    const pesoPromo = (reg as Row).peso_promo == null ? 0.15 : num((reg as Row).peso_promo);
    const somaDia = (dia: string, n: number) => {
      const d = new Date(`${dia}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    /** PostgREST caps each answer; read every page. */
    const paginar = async (consulta: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null }>): Promise<Row[]> => {
      const out: Row[] = [];
      for (let de = 0; de < 30000; de += 1000) {
        const { data } = await consulta(de, de + 999);
        out.push(...((data ?? []) as Row[]));
        if ((data?.length ?? 0) < 1000) break;
      }
      return out;
    };

    // ---------- base do ERP ----------
    // Algumas pontes registram o relatorio com prefixo (ex.: "02-encarte_base")
    // ou com nome alternativo ("candidatos_encarte"). Tentamos em cascata e,
    // se a ponte devolver a lista `disponiveis`, escolhemos o nome compativel.
    // Varias pontes so devolvem linhas quando recebem a janela de analise
    // (inicio/fim). Sem isso o relatorio volta vazio e a tela parecia "sem
    // relatorio instalado".
    const hojeIso = new Date().toISOString().slice(0, 10);
    const inicio90 = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const paramsBase = { inicio: inicio90, fim: hojeIso, limite: 5000, offset: 0 };

    let cfgInterna: ConfigLojaCache | null | undefined;
    const consultarVr = async (nome: string, parametros: Row = paramsBase) => {
      // vr-proxy only accepts a user session; the schedule asks the store with the same shared helpers.
      if (interno) {
        if (cfgInterna === undefined) {
          const { data } = await service.from("store_vr_config")
            .select("api_url, api_key, sistema, codigo_loja, modo_sync, max_dias_consulta, enabled")
            .eq("store_id", store_id).maybeSingle();
          cfgInterna = data && (data as Row).enabled !== false ? data as unknown as ConfigLojaCache : null;
        }
        if (!cfgInterna) return { erro: "loja sem conexao ativa cadastrada", dados: [] as Row[] };
        const base = { supabaseUrl, serviceKey, storeId: store_id as string, relatorio: nome, params: parametros, cfg: cfgInterna, timeoutMs: 90000 };
        const r = (cfgInterna.modo_sync ?? "ao_vivo") === "diario_d1"
          ? await consultarComCache({ ...base, forcar: false, origem: "proxy" })
          : await consultarRelatorioLoja(base);
        return { erro: r.ok ? "" : txt(r.erro) || "falha ao consultar o sistema da loja", dados: (r.dados ?? []) as Row[] };
      }
      const resp = await fetch(`${supabaseUrl}/functions/v1/vr-proxy`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader, apikey: anonKey },
        body: JSON.stringify({ store_id, relatorio: nome, params: parametros }),
      });
      const body = await resp.json().catch(() => null) as Row | null;
      return { erro: txt(body?.erro), dados: (body?.dados as Row[]) ?? [] };
    };

    const tentativas = ["candidatos_encarte", "encarte_base", "02-encarte_base"];

    let erroVr = "";
    let baseBruta: Row[] = [];
    const jaTentados = new Set<string>();

    // Some bridges cap each answer (e.g. 500 rows): keep asking for the next page, one at a
    // time, until it comes short, empty or repeated (bridge ignoring the offset).
    const codigoBruto = (r: Row) => {
      const l = lower(r);
      return txt(pick(l, "codigo", "cod", "codigo_interno", "cod_reduzido", "id_produto", "produto_id"));
    };
    const completarPaginas = async (nome: string) => {
      const pagina = baseBruta.length;
      if (pagina < 100 || pagina % 100 !== 0) return;
      const vistos = new Set(baseBruta.map(codigoBruto));
      for (let n = 1; n < 8 && baseBruta.length < 5000; n++) {
        let r: { erro: string; dados: Row[] };
        try { r = await consultarVr(nome, { ...paramsBase, offset: pagina * n }); } catch { break; }
        const novos = r.dados.filter((x) => !vistos.has(codigoBruto(x)));
        console.log(`[sugerir-encarte] relatorio=${nome} pagina=${n + 1} linhas=${r.dados.length} novas=${novos.length}`);
        if (novos.length === 0) break;
        for (const x of novos) vistos.add(codigoBruto(x));
        baseBruta = baseBruta.concat(novos);
        if (r.dados.length < pagina) break;
      }
    };

    const tentar = async (nome: string) => {
      if (jaTentados.has(nome)) return false;
      jaTentados.add(nome);
      // uma repeticao: a ponte as vezes devolve vazio na primeira chamada
      for (let t = 0; t < 2; t++) {
        const r = await consultarVr(nome);
        console.log(`[sugerir-encarte] relatorio=${nome} tentativa=${t + 1} linhas=${r.dados.length} erro=${r.erro.slice(0, 120)}`);
        if (r.dados.length > 0) {
          baseBruta = r.dados; erroVr = "";
          await completarPaginas(nome);
          return true;
        }
        if (r.erro) { erroVr = r.erro; if (/404|nao existe|not found/i.test(r.erro)) return false; }
      }
      return false;
    };

    for (const nome of tentativas) {
      if (await tentar(nome)) break;
      // extrai nomes disponiveis do erro e tenta o que casar com encarte
      const m = erroVr.match(/"disponiveis"\s*:\s*\[([^\]]*)/);
      if (m) {
        const nomes = m[1].split(",").map((s) => s.replace(/[\\"\s]/g, "")).filter(Boolean);
        const alvo = nomes.find((n) => /encarte_base$/i.test(n)) ?? nomes.find((n) => /encarte/i.test(n) && !/migration/i.test(n));
        if (alvo && await tentar(alvo)) break;
      }
    }


    if (erroVr && baseBruta.length === 0) {
      const faltaRelatorio = /404|nao encontrado|nao existe|nao cadastrado|not found/i.test(erroVr);
      return json({
        erro: faltaRelatorio
          ? "relatorio_ausente"
          : erroVr,
        detalhe: erroVr,
      }, 200);
    }
    if (baseBruta.length === 0) {
      return json({ erro: "a ponte da loja retornou o relatorio encarte_base vazio" }, 200);
    }


    const base = baseBruta.map(lower).map((r) => {
      const preco = num(pick(r, "preco_venda", "preco", "venda", "preco_atual"));
      const custo = num(pick(r, "custo", "custo_medio", "custo_liquido"));
      // algumas pontes publicam a margem em fracao (0,48 = 48%)
      let margem = num(pick(r, "margem_atual", "margem"));
      if (margem > 0 && margem <= 1.5) margem *= 100;
      if (!margem && preco > 0 && custo > 0) margem = ((preco - custo) / preco) * 100;
      // "candidatos_encarte" traz volume/faturamento do periodo consultado (90d)
      const volumePeriodo = num(pick(r, "volume_90d", "qtd_90d", "volume", "quantidade", "qtd"));
      const vendaPeriodo = num(pick(r, "venda_90d", "faturamento", "total_vendido", "valor_venda"));
      return {
        codigo: txt(pick(r, "codigo", "cod", "codigo_interno", "cod_reduzido", "id_produto", "produto_id")),
        descricao: txt(pick(r, "descricao", "produto", "nome")),
        ean: txt(pick(r, "ean", "codigo_barras", "cod_barras", "barcode", "gtin")),
        secao: txt(pick(r, "secao", "departamento", "n1")),
        grupo: txt(pick(r, "grupo", "categoria", "n2")),
        subgrupo: txt(pick(r, "subgrupo", "subcategoria", "n3")),
        familia: txt(pick(r, "id_familia", "codigo_familia", "cod_familia", "familia_id", "familia", "descricao_familia", "desc_familia")),
        preco_venda: preco,
        custo,
        custo_medio: num(pick(r, "custo_medio", "custo")),
        margem_atual: margem,
        estoque: num(pick(r, "estoque", "estoque_atual")),
        venda_7d: num(pick(r, "venda_7d")),
        venda_30d: num(pick(r, "venda_30d")) || vendaPeriodo / 3,
        venda_90d: vendaPeriodo,
        venda_365d: num(pick(r, "venda_365d")),
        volume_30d: num(pick(r, "volume_30d", "qtd_30d")) || volumePeriodo / 3,
        volume_90d: volumePeriodo,
        margem_90d: num(pick(r, "margem_90d")) || margem,
        cobertura_dias: num(pick(r, "cobertura_dias", "cobertura")),
        ultima_oferta_fim: txt(pick(r, "ultima_oferta_fim", "data_fim_ultima_oferta", "ultima_oferta")),
        ultima_oferta_preco: num(pick(r, "preco_ultima_oferta", "ultima_oferta_preco")),
        ofertas_90d: num(pick(r, "ofertas_90d")),
        ultima_entrada: dataIso(pick(r, "ultima_entrada", "data_ultima_entrada", "ultima_compra", "data_ultima_compra")),
        qtd_ultima_entrada: num(pick(r, "qtd_ultima_entrada", "quantidade_ultima_entrada", "qtd_entrada")),
        venda_desde_entrada: pick(r, "venda_desde_entrada", "qtd_venda_desde_entrada", "venda_apos_entrada"),
      };
    }).filter((p) => p.codigo && p.preco_venda > 0);


    // ---------- concorrencia por EAN ----------
    const eans = Array.from(new Set(base.map((p) => p.ean).filter((e) => e && e.length >= 8)));
    const concorrentePorEan = new Map<string, { preco: number; coletado_em: string; nome: string }>();
    // ultimo preco de cada concorrente, para mostrar na tela (a pontuacao segue usando o mais recente)
    const concorrentesPorEan = new Map<string, { nome: string; preco: number; coletado_em: string }[]>();
    for (let i = 0; i < eans.length; i += 400) {
      const lote = eans.slice(i, i + 400);
      const { data } = await service
        .from("precos_concorrente")
        .select("ean, preco, coletado_em, concorrente_id, concorrentes(nome)")
        .in("ean", lote)
        .eq("disponivel", true)
        .not("preco", "is", null)
        .order("coletado_em", { ascending: false })
        .limit(4000);
      for (const r of (data ?? []) as Row[]) {
        const ean = txt(r.ean);
        if (!ean) continue;
        const nomeConc = txt((r.concorrentes as Row | null)?.nome) || "concorrente";
        const lista = concorrentesPorEan.get(ean) ?? [];
        if (num(r.preco) > 0 && lista.length < 6 && !lista.some((c) => c.nome === nomeConc)) {
          lista.push({ nome: nomeConc, preco: num(r.preco), coletado_em: txt(r.coletado_em) });
          concorrentesPorEan.set(ean, lista);
        }
        if (concorrentePorEan.has(ean)) continue;
        concorrentePorEan.set(ean, {
          preco: num(r.preco),
          coletado_em: txt(r.coletado_em),
          nome: txt((r.concorrentes as Row | null)?.nome),
        });
      }
    }

    // ---------- historico (nao repetir) ----------
    const janelaDias = janelaSemanas * 7;
    const limite = new Date();
    limite.setDate(limite.getDate() - janelaDias);
    const { data: hist } = await service
      .from("encarte_historico_itens")
      .select("codigo, data_fim")
      .eq("store_id", store_id)
      .gte("data_fim", limite.toISOString().slice(0, 10));
    const hoje = new Date();
    const diasDesde = (d: string) => {
      const t = Date.parse(d);
      return isFinite(t) ? Math.floor((hoje.getTime() - t) / 86400000) : 9999;
    };
    const usadosRecentes = new Set((hist ?? []).map((h: Row) => txt(h.codigo)));
    const usadosMetadeJanela = new Set(
      (hist ?? [])
        .filter((h: Row) => diasDesde(txt(h.data_fim)) <= janelaDias / 2)
        .map((h: Row) => txt(h.codigo)),
    );

    // ---------- regras de produto e "nao repetir" (regrasEncarte.ts) ----------
    const inicioEncarte = dataIso(data_inicio) || hojeIso;
    const fimEncarte = dataIso(data_fim) >= inicioEncarte ? dataIso(data_fim) : inicioEncarte;
    const periodo = periodoDoEncarte(inicioEncarte, fimEncarte);
    const { data: regrasProdRows } = await service.from("encarte_regra_produto")
      .select("nome, acao, face, departamento, termos, exceto").eq("ativo", true)
      .or(`store_id.is.null,store_id.eq.${store_id}`);
    const regrasProduto = ((regrasProdRows ?? []) as unknown as RegraProduto[]).filter((r) => Array.isArray(r.termos) && r.termos.length > 0);

    // A loja rigida (ou por marca e tipo) conta a janela a partir do inicio do encarte e olha tambem
    // os rascunhos e os encartes importados; a loja sem essas opcoes segue a regra antiga, por codigo.
    const vazioRep: BloqueioRepeticao = { codigos: new Map(), familias: new Map() };
    let bloqueioCheio = vazioRep, bloqueioMetade = vazioRep;
    if (naoRepetirRigido || naoRepetirMarca) {
      const desdeRep = somaDia(inicioEncarte, -janelaDias);
      const ateRep = somaDia(fimEncarte, naoRepetirFuturos ? janelaDias : 0);
      const [doHub, importadosRep] = await Promise.all([
        paginar((de, ate) => service.from("encarte_historico_itens")
          .select("encarte_id, codigo, descricao, data_inicio, data_fim, status")
          .eq("store_id", store_id).gte("data_fim", desdeRep).lte("data_inicio", ateRep)
          .order("data_fim").order("encarte_id").order("codigo").range(de, ate)),
        paginar((de, ate) => service.from("encarte_promo_evento")
          .select("codigo, descricao, data_inicio, data_fim")
          .eq("store_id", store_id).gte("data_fim", desdeRep).lte("data_inicio", ateRep)
          .order("id").range(de, ate)),
      ]);
      // Rascunhos do MESMO periodo sao versoes anteriores deste encarte, nao outro encarte. O encarte
      // aberto na tela so e ignorado quando e deste mesmo periodo: com outras datas ele e outro encarte.
      const mesmoPeriodo = (h: Row) => dataIso(h.data_inicio) === inicioEncarte && dataIso(h.data_fim) === fimEncarte;
      const outros = doHub.filter((h) => txt(h.codigo) && txt(h.status) !== "cancelado" &&
        !(mesmoPeriodo(h) && (txt(h.status) === "rascunho" || txt(h.encarte_id) === encarteAtual)));
      const itensRep = [...outros, ...importadosRep].map((h) => ({
        codigo: txt(h.codigo), descricao: txt(h.descricao), data_inicio: dataIso(h.data_inicio), data_fim: dataIso(h.data_fim),
      } as ItemDeEncarte));
      const opcoes = { inicio: inicioEncarte, fim: fimEncarte, futuros: naoRepetirFuturos, criterio: naoRepetirMarca ? "marca_tipo" as const : "codigo" as const };
      bloqueioCheio = bloqueioNaoRepetir(itensRep, { ...opcoes, janelaDias });
      bloqueioMetade = bloqueioNaoRepetir(itensRep, { ...opcoes, janelaDias: Math.floor(janelaDias / 2) });
    }
    const memoRep = new Map<string, string | null>();
    /** Motivo de o produto repetir outro encarte (janela inteira), ou null. */
    const repeteCheio = (p: { codigo: string; descricao: string }): string | null => {
      if (!bloqueioCheio.codigos.size && !bloqueioCheio.familias.size) return null;
      let m = memoRep.get(p.codigo);
      if (m === undefined) memoRep.set(p.codigo, m = motivoRepeticao(bloqueioCheio, p.codigo, p.descricao));
      return m;
    };

    // ---------- ultima promocao ----------
    // Fontes: o sistema da loja (relatorio base / encarte_manual) e os encartes
    // APROVADOS no Hub. Rascunhos nao contam como promocao realizada.
    type Oferta = { preco: number | null; data: string | null; origem: string };
    const ofertaHub = new Map<string, Oferta>();
    {
      const { data: aprovados } = await service
        .from("encarte_historico_itens")
        .select("codigo, data_fim, preco_oferta")
        .eq("store_id", store_id).eq("status", "aprovado")
        .lte("data_fim", hojeIso)
        .order("data_fim", { ascending: false })
        .limit(5000);
      for (const h of (aprovados ?? []) as Row[]) {
        const cod = txt(h.codigo);
        if (!cod || ofertaHub.has(cod)) continue;
        ofertaHub.set(cod, { preco: num(h.preco_oferta) || null, data: txt(h.data_fim).slice(0, 10) || null, origem: "encarte do Hub" });
      }
    }
    const ofertaErp = new Map<string, Oferta>();
    const semZeros = (c: string) => c.replace(/^0+/, "") || c;
    const ultimaOfertaDe = (p: { codigo: string; ultima_oferta_fim: string; ultima_oferta_preco: number }): Oferta | null => {
      const fontes: Oferta[] = [];
      const erp = ofertaErp.get(semZeros(p.codigo));
      if (erp) fontes.push(erp);
      else if (p.ultima_oferta_fim || p.ultima_oferta_preco > 0) {
        fontes.push({ preco: p.ultima_oferta_preco || null, data: p.ultima_oferta_fim.slice(0, 10) || null, origem: "sistema da loja" });
      }
      const hub = ofertaHub.get(p.codigo);
      if (hub) fontes.push(hub);
      const res = resumoPorCodigo.get(semZeros(p.codigo));
      if (res?.ultimaPromocao && res.ultimaOrigem && res.ultimaOrigem !== "hub") {
        fontes.push({
          preco: res.ultimoPrecoOferta, data: res.ultimaPromocao,
          origem: res.ultimaOrigem === "importado" ? "encarte importado" : "venda em oferta",
        });
      }
      if (!fontes.length) return null;
      return fontes.sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""))[0];
    };

    // ---------- categorias liberadas para a faixa ----------
    const cats = (catsRes.data ?? []) as Row[];
    const mapa = (mapRes.data ?? []) as Row[];
    const catLiberada = (c: Row) => !!c[faixaEncarte as "vermelho" | "amarelo" | "neutro"];
    const catsFaixa = cats.filter(catLiberada);
    const mapaPorCat = new Map<string, Row[]>();
    for (const m of mapa) {
      const k = txt(m.categoria_id);
      mapaPorCat.set(k, [...(mapaPorCat.get(k) ?? []), m]);
    }

    type Prod = typeof base[number];
    const categoriaDoProduto = (p: Prod): Row | null => {
      const alvo = norm(`${p.secao} ${p.grupo} ${p.subgrupo} ${p.descricao} ${expandirDescricao(p.descricao)}`);
      for (const c of catsFaixa) {
        for (const m of mapaPorCat.get(txt(c.id)) ?? []) {
          const okSecao = !m.secao || norm(p.secao) === norm(txt(m.secao));
          const okGrupo = !m.grupo || norm(p.grupo) === norm(txt(m.grupo));
          const okSub = !m.subgrupo || norm(p.subgrupo) === norm(txt(m.subgrupo));
          if (okSecao && okGrupo && okSub) return c;
        }
      }
      // fallback por texto
      for (const c of catsFaixa) {
        const termos = ((c.termos as string[]) ?? []).map(norm).filter(Boolean);
        if (termos.some((t) => alvo.includes(t))) return c;
      }
      return null;
    };

    const catDe = new Map<string, Row | null>();
    for (const p of base) catDe.set(p.codigo, categoriaDoProduto(p));

    const pmzDe = (custo: number) => (cargaTrib > 0 ? custo / (1 - cargaTrib / 100) : custo);

    // ---------- regras de capa & verso ----------
    const { data: regrasPos } = await service
      .from("encarte_posicao_efetiva").select("*").eq("store_id", store_id).order("prioridade");
    const regras = (regrasPos ?? []) as Row[];
    const regraPorCodigo = new Map<string, Row>();
    const regraPorEan = new Map<string, Row>();
    const regraPorCategoria = new Map<string, Row>();
    const regraPorDep = new Map<string, Row>();
    for (const r of regras) {
      const tipo = txt(r.tipo_alvo);
      if (tipo === "produto") {
        if (txt(r.codigo)) { regraPorCodigo.set(txt(r.codigo), r); regraPorCodigo.set(semZeros(txt(r.codigo)), r); }
        if (txt(r.ean)) regraPorEan.set(txt(r.ean), r);
      } else if (tipo === "categoria" && txt(r.categoria_id)) {
        regraPorCategoria.set(txt(r.categoria_id), r);
      } else if (tipo === "departamento" && txt(r.departamento)) {
        regraPorDep.set(norm(txt(r.departamento)), r);
      }
    }

    type Prod2 = typeof base[number];
    /** produto (peso 1) > categoria (2) > departamento (3) */
    const regraDoProduto = (p: Prod2): Row | null => {
      const c = catDe.get(p.codigo);
      return regraPorCodigo.get(p.codigo) ?? regraPorCodigo.get(semZeros(p.codigo))
        ?? (p.ean ? regraPorEan.get(p.ean) ?? null : null)
        ?? (c ? regraPorCategoria.get(txt(c.id)) ?? null : null)
        ?? regraPorDep.get(norm(p.secao))
        ?? (c ? regraPorDep.get(norm(txt(c.departamento))) ?? null : null)
        ?? null;
    };
    const posicaoDoProduto = (p: Prod2): string => txt(regraDoProduto(p)?.posicao) || "ambos";
    const aceitaFace = (p: Prod2, face: string) => {
      const pos = posicaoDoProduto(p);
      if (pos === "excluir") return false;
      if (pos === "capa" || pos === "verso") return pos === face;
      return true;
    };

    // ---------- cortes configuraveis ----------
    const vendaMinima = num(cfgLoja.data?.venda_minima_periodo);
    const margemMinimaCfg = num(cfgLoja.data?.margem_minima_pct);
    const margemMinima = margemMinimaCfg > 0 ? margemMinimaCfg : 0;

    const margemDe = (p: Prod2) =>
      p.preco_venda > 0 ? ((p.preco_venda - pmzDe(p.custo)) / p.preco_venda) * 100 : -1;
    const teveVenda = (p: Prod2) =>
      (p.venda_365d > vendaMinima) || (p.venda_90d > vendaMinima) || (p.venda_30d > vendaMinima);

    // O EAN e usado apenas para cruzar com a concorrencia — nao pode ser
    // exigido, pois varias pontes nao publicam codigo de barras nesse relatorio.
    const semEanOuPreco = base.filter((p) => p.preco_venda <= 0).length;
    const poolBase = base.filter((p) => p.preco_venda > 0 && posicaoDoProduto(p) !== "excluir");
    const excluidos = base.length - poolBase.length - semEanOuPreco;

    console.log(`[sugerir-encarte] loja=${store_id} linhas_ponte=${baseBruta.length} pool=${poolBase.length} sem_ean_ou_preco=${semEanOuPreco} excluidos_por_regra=${excluidos}`);

    const janelaGiro = Number(reg.janela_giro_dias ?? 90);
    const giroDe = (p: Prod2) =>
      janelaGiro <= 30 ? p.venda_30d : janelaGiro <= 90 ? (p.venda_90d || p.venda_30d) : (p.venda_365d || p.venda_90d);

    // ---------- estoque dinamico ----------
    // Quantidade da ultima entrada menos o que vendeu desde essa entrada. A quantidade vem do
    // relatorio da loja (quando ele informa) ou das entradas salvas no Hub; as vendas, dos dias
    // salvos no Hub. Sem a entrada ou sem as vendas do periodo o valor fica desconhecido.
    type Indice = { id: number; fim: string; linhas: number | null; params: Row | null; atualizado_em: string };
    // one saved reading per day: the fullest one, then the newest
    const leiturasDiarias = async (relatorio: string, desde: string): Promise<Indice[]> => {
      const data = await paginar((de, ate) => service.from("relatorio_cache")
        .select("id, fim, linhas, params, atualizado_em")
        .eq("store_id", store_id).eq("relatorio", relatorio)
        .gte("fim", desde).lte("fim", hojeIso).gt("linhas", 0).order("id").range(de, ate));
      const porDia = new Map<string, Indice>();
      for (const r of data as unknown as Indice[]) {
        const pr = r.params ?? {};
        if (dataIso(pr.inicio) !== dataIso(pr.fim) || dataIso(pr.fim) !== r.fim) continue;
        const atual = porDia.get(r.fim);
        if (!atual || num(r.linhas) > num(atual.linhas) ||
          (num(r.linhas) === num(atual.linhas) && r.atualizado_em > atual.atualizado_em)) porDia.set(r.fim, r);
      }
      return [...porDia.values()].sort((a, b) => a.fim.localeCompare(b.fim));
    };
    const lerDados = async (ids: number[], cada: (fim: string, dados: Row[]) => void) => {
      for (let i = 0; i < ids.length; i += 8) {
        const { data } = await service.from("relatorio_cache")
          .select("fim, dados").in("id", ids.slice(i, i + 8));
        for (const r of (data ?? []) as { fim: string; dados: Row[] }[]) {
          if (Array.isArray(r.dados)) cada(r.fim, r.dados);
        }
      }
    };
    const dinamicoPorCodigo = new Map<string, EstoqueDinamico>();
    try {
      const entradas = new Map<string, EntradaProduto>();
      const pendentesHub: Prod2[] = [];
      for (const p of poolBase) {
        if (p.ultima_entrada && p.qtd_ultima_entrada > 0) {
          entradas.set(semZeros(p.codigo), { data: p.ultima_entrada, qtd: p.qtd_ultima_entrada });
        } else pendentesHub.push(p);
      }
      const inicio180 = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
      if (pendentesHub.length) {
        const diasCompras = await leiturasDiarias("analise_compras", inicio180);
        if (diasCompras.length) {
          const linhasCompras: Row[] = [];
          await lerDados(diasCompras.map((d) => d.id), (fim, dados) => {
            for (const l of dados) linhasCompras.push({ ...lower(l), data_entrada: dataIso(lower(l).data_entrada) || fim });
          });
          const salvas = ultimasEntradas(linhasCompras);
          const ultimoDia = diasCompras[diasCompras.length - 1].fim;
          for (const p of pendentesHub) {
            const e = entradaConfiavel(salvas.get(semZeros(p.codigo)), p.ultima_entrada, ultimoDia, hojeIso);
            if (e) entradas.set(semZeros(p.codigo), e);
          }
        }
      }

      if (entradas.size) {
        const vendido = new Map<string, number>();
        const comVendaInformada = new Set<string>();
        for (const p of poolBase) {
          if (p.venda_desde_entrada != null && entradas.has(semZeros(p.codigo))) {
            vendido.set(semZeros(p.codigo), num(p.venda_desde_entrada));
            comVendaInformada.add(semZeros(p.codigo));
          }
        }
        const aSomar = new Map([...entradas].filter(([c]) => !comVendaInformada.has(c)));
        let primeiroDia = "", ultimoDia = "";
        if (aSomar.size) {
          let desde = hojeIso;
          for (const e of aSomar.values()) if (e.data < desde) desde = e.data;
          if (desde < inicio180) desde = inicio180;
          const diasVendas = await leiturasDiarias("ranking_produtos", inicio180);
          if (diasVendas.length) {
            primeiroDia = diasVendas[0].fim;
            ultimoDia = diasVendas[diasVendas.length - 1].fim;
            await lerDados(diasVendas.filter((d) => d.fim >= desde).map((d) => d.id),
              (fim, dados) => somarVendasDoDia(vendido, fim, dados.map(lower), aSomar));
          }
        }
        for (const [cod, e] of entradas) {
          const d = comVendaInformada.has(cod)
            ? calcularEstoqueDinamico(e, vendido.get(cod) ?? 0, e.data, hojeIso)
            : calcularEstoqueDinamico(e, vendido.get(cod) ?? 0, primeiroDia, ultimoDia);
          if (d) dinamicoPorCodigo.set(cod, d);
        }
      }
      console.log(`[sugerir-encarte] estoque_dinamico entradas=${entradas.size} calculados=${dinamicoPorCodigo.size} pool=${poolBase.length}`);
    } catch (e) {
      console.log(`[sugerir-encarte] estoque dinamico nao calculado: ${e instanceof Error ? e.message : e}`);
    }
    const dinamicoDe = (p: Prod2): EstoqueDinamico | null => dinamicoPorCodigo.get(semZeros(p.codigo)) ?? null;

    // ---------- historico de promocoes e resposta de venda (respostaPromo.ts) ----------
    // Tudo vem dos dias salvos no Hub e dos encartes aprovados/importados; nenhuma consulta a loja.
    const resumoPorCodigo = new Map<string, ResumoPromo>();
    const respostasPorCodigo = new Map<string, RespostaEvento[]>();
    const serie: SerieVendas = new Map();
    const entradasPorCodigo = new Map<string, Map<string, number>>();
    let vendasDesde = "", entradasDesde = "";
    try {
      const desdePromo = somaDia(hojeIso, -(promoJanelaDias + 28));
      const desdeEstoque = somaDia(hojeIso, -estoqueJanelaDias);
      const codigosPool = new Set(poolBase.map((p) => semZeros(p.codigo)));
      const codLinha = (l: Row) => semZeros(txt(pick(l, "codigo", "cod", "cod_produto", "id_produto", "codigo_interno")));
      const [aprovadosPromo, importadosPromo] = await Promise.all([
        paginar((de, ate) => service.from("encarte_historico_itens")
          .select("codigo, data_inicio, data_fim, preco_oferta, preco_clube")
          .eq("store_id", store_id).eq("status", "aprovado").gte("data_fim", desdePromo)
          .order("data_fim").order("encarte_id").order("codigo").range(de, ate)),
        paginar((de, ate) => service.from("encarte_promo_evento")
          .select("codigo, data_inicio, data_fim, preco_oferta, preco_clube")
          .eq("store_id", store_id).gte("data_fim", desdePromo).order("id").range(de, ate)),
      ]);
      const eventosSalvos = [...eventosDoHub(aprovadosPromo, "hub"), ...eventosDoHub(importadosPromo, "importado")];
      const codigosEvento = new Set(eventosSalvos.map((e) => e.codigo));

      const diasPromo = await leiturasDiarias("vendas_promo_dia", desdePromo);
      const diasComPromo = new Set(diasPromo.map((d) => d.fim));
      await lerDados(diasPromo.map((d) => d.id), (fim, dados) =>
        somarDiaPromo(serie, fim, dados.map(lower).filter((l) => codigosPool.has(codLinha(l)))));
      // The plain sales ranking only matters for products with a known promotion and, in
      // "filtro" mode, for the stock window; reading every product of every day would not fit.
      const diasVendas = await leiturasDiarias("ranking_produtos", desdePromo);
      const usarDia = (fim: string) => !diasComPromo.has(fim) && (codigosEvento.size > 0 || (estoqueFiltro && fim > desdeEstoque));
      await lerDados(diasVendas.filter((d) => usarDia(d.fim)).map((d) => d.id), (fim, dados) =>
        somarDiaVendas(serie, fim, dados.map(lower).filter((l) => {
          const c = codLinha(l);
          return codigosEvento.has(c) || (estoqueFiltro && fim > desdeEstoque && codigosPool.has(c));
        }), diasComPromo));
      const diasSalvos = [...new Set([...diasComPromo, ...diasVendas.map((d) => d.fim)])].sort();
      const primeiroDia = diasSalvos[0] ?? "", ultimoDia = diasSalvos[diasSalvos.length - 1] ?? "";

      const porCodigoEv = new Map<string, EventoPromo[]>();
      for (const e of mesclarEventos([...eventosDoErp(serie), ...eventosSalvos])) {
        porCodigoEv.set(e.codigo, [...(porCodigoEv.get(e.codigo) ?? []), e]);
      }
      for (const [cod, evs] of porCodigoEv) {
        const respostas = evs.map((e) => respostaDoEvento(e, serie, evs, { primeiroDia, ultimoDia }));
        respostasPorCodigo.set(cod, respostas);
        resumoPorCodigo.set(cod, resumoDoProduto(respostas, hojeIso, promoJanelaDias));
      }

      if (estoqueFiltro) {
        // Vendas: todo dia da janela ate ontem precisa estar salvo; um dia faltando deixa o saldo
        // "nao conferido" em vez de aprovar o produto com venda a menos.
        const salvos = new Set(diasSalvos);
        const ontem = ontemBrasilia();
        // A day saved with no product was confirmed as "no sales" (shop closed): it counts as covered.
        const semVenda = await paginar((de, ate) => service.from("relatorio_cache").select("fim, params, linhas, atualizado_em")
          .eq("store_id", store_id).eq("relatorio", "ranking_produtos").eq("linhas", 0)
          .gt("fim", desdeEstoque).lte("fim", ontem).order("id").range(de, ate));
        for (const r of semVenda) {
          const pr = (r.params ?? {}) as Row;
          // read too early, the store may not have had the day yet: not confirmed, the balance stays unchecked
          if (diaVazioProvisorio("ranking_produtos", pr, 0, txt((r as Row).atualizado_em))) continue;
          if (dataIso(pr.inicio) === dataIso(pr.fim) && dataIso(pr.fim) === txt(r.fim)) salvos.add(txt(r.fim));
        }
        let completo = !!primeiroDia && primeiroDia <= desdeEstoque;
        for (let d = somaDia(desdeEstoque, 1); completo && d <= ontem; d = somaDia(d, 1)) if (!salvos.has(d)) completo = false;
        vendasDesde = completo ? primeiroDia : "";
        const { data: primeiraCompra } = await service.from("relatorio_cache").select("fim")
          .eq("store_id", store_id).eq("relatorio", "analise_compras")
          .gte("fim", somaDia(desdeEstoque, -10)).lte("fim", desdeEstoque).order("fim").limit(1);
        entradasDesde = txt((primeiraCompra ?? [])[0]?.fim);
        const diasCompras = await leiturasDiarias("analise_compras", desdeEstoque);
        await lerDados(diasCompras.map((d) => d.id), (fim, dados) => {
          for (const bruto of dados) {
            const l = lower(bruto);
            const cod = codLinha(l);
            const qtd = num(pick(l, "qtd_compra", "quantidade", "qtd_entrada"));
            if (!cod || !(qtd > 0) || !codigosPool.has(cod)) continue;
            const dia = dataIso(pick(l, "data_entrada")) || fim;
            const m = entradasPorCodigo.get(cod) ?? new Map<string, number>();
            m.set(dia, (m.get(dia) ?? 0) + qtd);
            entradasPorCodigo.set(cod, m);
          }
        });
      }
      console.log(`[sugerir-encarte] promo dias_promo=${diasPromo.length} dias_venda=${diasVendas.length} produtos_com_evento=${porCodigoEv.size} estoque_filtro=${estoqueFiltro} vendas_desde=${vendasDesde} entradas_desde=${entradasDesde}`);
    } catch (e) {
      console.log(`[sugerir-encarte] historico de promocoes nao calculado: ${e instanceof Error ? e.message : e}`);
    }
    type Janela = { entradas: number; vendas: number; saldo: number } | null;
    const memoJanela = new Map<string, Janela>();
    /** Entradas menos vendas na janela (modo filtro); null = dias salvos nao cobrem a janela. */
    const estoqueJanelaDe = (p: Prod2): Janela => {
      const cod = semZeros(p.codigo);
      let j = memoJanela.get(cod);
      if (j === undefined) {
        memoJanela.set(cod, j = estoqueDinamicoJanela(entradasPorCodigo.get(cod), serie.get(cod), hojeIso,
          { entradasDesde, vendasDesde }, estoqueJanelaDias));
      }
      return j;
    };
    const detalhePromo = (p: Prod2) => {
      const cod = semZeros(p.codigo);
      const r = resumoPorCodigo.get(cod) ?? null;
      return {
        promo: r ? {
          vezes: r.eventos, comparadas: r.eventosComparados, indice: r.indiceMediano,
          qtd_dia_promo: r.qtdDiaPromo, qtd_dia_normal: r.qtdDiaNormal, ultima_promocao: r.ultimaPromocao,
          ultimo_preco_oferta: r.ultimoPrecoOferta, ultimo_preco_clube: r.ultimoPrecoClube,
          origem: r.ultimaOrigem, nota: notaResposta(r),
          eventos: (respostasPorCodigo.get(cod) ?? []).slice(-8).map((e) => ({
            inicio: e.inicio, fim: e.fim, origem: e.origem, preco_oferta: e.precoOferta, preco_clube: e.precoClube,
            qtd_dia_promo: e.diasPromo > 0 ? e.qtdDiaPromo : null, qtd_dia_normal: e.qtdDiaNormal, indice: e.indice,
          })),
        } : null,
        estoque_janela: estoqueFiltro ? estoqueJanelaDe(p) : null,
      };
    };
    const prioridadesDe = (p: Prod2) => prioridadesDoProduto({
      ultimaOferta: ultimaOfertaDe(p)?.data ?? null,
      estoqueDinamico: dinamicoDe(p)?.estoque_dinamico ?? null,
      vendaDia: (p.volume_30d || p.volume_90d / 3) / 30,
    }, hojeIso, { promoDias, estoqueAltoDias });
    const detalheEstoque = (p: Prod2) => ({
      ...(dinamicoDe(p) ?? { estoque_dinamico: null }),
      ultima_entrada: dinamicoDe(p)?.entrada_data ?? (p.ultima_entrada || null),
      prioridades: prioridadesDe(p),
    });

    // ---------- montagem por slot ----------
    const usadosCodigos = new Set<string>();
    const usadasFamilias = new Set<string>();
    const memoFamilia = new Map<string, string>();
    const familiaDe = (p: Prod2) => {
      let f = memoFamilia.get(p.codigo);
      if (f === undefined) {
        f = (familiaMarca && familiaMarcaTipo(p.descricao)) || familiaProduto(p, txt(catDe.get(p.codigo)?.nome));
        memoFamilia.set(p.codigo, f);
      }
      return f;
    };
    const usadosCategoriaFace = new Set<string>();
    const itens: Row[] = [];
    const alternativasPorSlot: Record<string, Row[]> = {};
    const diagnostico: Row[] = [];

    const avaliar = (p: Prod2, candidatos: Prod2[]) => {
      const giros = candidatos.map(giroDe);
      const folgas = candidatos.map((c) => (c.preco_venda - pmzDe(c.custo)) / (c.preco_venda || 1));
      const cobs = candidatos.map((c) => c.cobertura_dias);
      const giro = normaliza(giroDe(p), Math.min(...giros), Math.max(...giros));
      const folga = normaliza(
        (p.preco_venda - pmzDe(p.custo)) / (p.preco_venda || 1),
        Math.min(...folgas), Math.max(...folgas),
      );
      const conc = concorrentePorEan.get(p.ean);
      const competitividade = conc && conc.preco > 0 && p.preco_venda > 0
        ? Math.min(1, Math.max(0, (conc.preco - p.preco_venda) / p.preco_venda / 0.3))
        : 0.5;
      const cobNorm = normaliza(p.cobertura_dias, Math.min(...cobs), Math.max(...cobs));
      const estoque = p.cobertura_dias > 60 ? cobNorm : 1 - cobNorm;
      const respostaPromo = notaResposta(resumoPorCodigo.get(semZeros(p.codigo)) ?? null);
      const somaPesos = num(reg.peso_giro) + num(reg.peso_margem) + num(reg.peso_concorrente) + num(reg.peso_estoque) + pesoPromo;
      const score = (
        num(reg.peso_giro) * giro +
        num(reg.peso_margem) * folga +
        num(reg.peso_concorrente) * competitividade +
        num(reg.peso_estoque) * estoque +
        pesoPromo * respostaPromo) / (somaPesos > 0 ? somaPesos : 1);
      return { score, componentes: { giro, folga_margem: folga, competitividade, estoque, resposta_promo: respostaPromo }, conc };
    };

    const precificar = (p: Prod2, concPreco: number | null) => {
      const pmz = pmzDe(p.custo);
      const baseP = p.preco_venda * (1 - agvPct / 100);
      const piso = pmz * (1 + num(reg.margem_minima_pct) / 100);
      const tetoDesc = p.preco_venda * (1 - num(reg.desconto_max_pct) / 100);
      const alvo = concPreco && concPreco > 0 ? concPreco * 0.99 : baseP;
      const preco = Math.max(piso, tetoDesc, Math.min(baseP, alvo));
      return { pmz, preco: arredondar(preco) };
    };

    const margemPct = (preco: number | null, pmz: number) => (preco != null && preco > 0 ? ((preco - pmz) / preco) * 100 : null);
    /** Preco do item conforme a regra da loja: calculado (margem e concorrente) ou ultimo praticado. */
    const precoDoItem = (p: Prod2, concPreco: number | null) => {
      if (!precoUltimo) {
        const { pmz, preco } = precificar(p, concPreco);
        return { pmz, preco: preco as number | null, clube: usaClube && preco > 0 ? degrauAbaixo(preco) : null, alertaPreco: null as string | null };
      }
      const pmz = pmzDe(p.custo);
      const resumo = resumoPorCodigo.get(semZeros(p.codigo)) ?? null;
      const pr = precosPraticados({ precoVenda: p.preco_venda, custo: p.custo }, resumo, usaClube);
      let alertaPreco: string | null = null;
      if (pr.oferta == null) alertaPreco = "sem preço: degrau ficaria abaixo do custo";
      else if (pr.clube != null && (margemPct(pr.clube, pmz) ?? 0) < 5) alertaPreco = "clube com margem abaixo de 5%";
      else if (resumo?.ultimoPrecoClube != null && p.custo > resumo.ultimoPrecoClube) alertaPreco = "custo subiu desde a última promoção";
      else if (pr.oferta >= p.preco_venda) alertaPreco = "oferta igual ao preço de venda";
      return { pmz, preco: pr.oferta, clube: pr.clube, alertaPreco };
    };

    const grupoDaCategoria = (nomeCat: string): Set<string> => {
      const g = new Set<string>();
      for (const p of poolBase) {
        const c = catDe.get(p.codigo);
        if (c && norm(txt(c.nome)) === norm(nomeCat) && p.grupo) g.add(norm(p.grupo));
      }
      return g;
    };

    const NIVEIS = [
      "todos os filtros",
      "janela de repeticao reduzida pela metade",
      "ignorando a janela de repeticao",
      "margem minima reduzida em 3 pontos",
      "ignorando estoque",
      "subindo da categoria para o grupo mercadologico",
      "qualquer categoria do mesmo departamento e faixa",
      "qualquer produto do departamento com venda no periodo",
    ];
    // Loja com "nunca relaxar": os dois niveis que afrouxam a janela de repeticao nao existem.
    const nivelValido = (n: number) => !(naoRepetirRigido && (n === 1 || n === 2));

    const memoRegra = new Map<string, RegraProduto | null>();
    /** Regra de produto (nunca entra / so na semana / so no fim de semana) que tira o produto desta face. */
    const regraDe = (p: Prod2, face: string, departamento: string): RegraProduto | null => {
      if (!regrasProduto.length) return null;
      const k = `${p.codigo}|${face}|${departamento}`;
      let r = memoRegra.get(k);
      if (r === undefined) {
        memoRegra.set(k, r = regraQueBloqueia(regrasProduto, { descricao: p.descricao, secao: p.secao, departamento }, periodo, face));
      }
      return r;
    };
    const passaRepeticao = (p: Prod2, nivel: number) => {
      if (naoRepetirRigido) return !repeteCheio(p);
      const bloqueio = nivel === 0 ? usadosRecentes : nivel === 1 ? usadosMetadeJanela : null;
      if (bloqueio?.has(p.codigo)) return false;
      if (naoRepetirMarca && nivel <= 1) {
        return nivel === 0 ? !repeteCheio(p) : !motivoRepeticao(bloqueioMetade, p.codigo, p.descricao);
      }
      return true;
    };
    const registrarUso = (p: Prod2, face: string) => {
      usadosCodigos.add(p.codigo);
      usadasFamilias.add(chaveFamilia(familiaDe(p), face, escopoFamilia));
      const cat = catDe.get(p.codigo) ?? null;
      if (cat) usadosCategoriaFace.add(`${face}|${txt(cat.nome)}`);
    };

    type Avaliado = ReturnType<typeof avaliar> & { p: Prod2; prioridades: ReturnType<typeof prioridadesDe> };
    const avaliarTodos = (candidatos: Prod2[]): Avaliado[] => candidatos
      .map((p) => ({ p, ...avaliar(p, candidatos), prioridades: prioridadesDe(p) }))
      .sort(compararPrioridade);

    const alternativaDe = (a: Avaliado, bloqueado: string | null = null): Row => {
      const cp = a.conc?.preco ?? null;
      const pr = precoDoItem(a.p, cp);
      return {
        codigo: a.p.codigo, descricao: a.p.descricao, ean: a.p.ean,
        familia: familiaDe(a.p),
        custo: a.p.custo, pmz: pr.pmz, preco_venda: a.p.preco_venda,
        margem_atual: a.p.preco_venda > 0 ? ((a.p.preco_venda - pr.pmz) / a.p.preco_venda) * 100 : 0,
        preco_oferta: pr.preco, preco_clube: pr.clube, margem_clube: margemPct(pr.clube, pr.pmz),
        score: a.score, motivo: a.componentes,
        categoria: txt(catDe.get(a.p.codigo)?.nome ?? ""),
        volume_30d: a.p.volume_30d, estoque: a.p.estoque,
        ...detalheEstoque(a.p),
        ...detalhePromo(a.p),
        preco_concorrente: cp, concorrente: a.conc?.nome ?? null,
        concorrentes: concorrentesPorEan.get(a.p.ean) ?? [],
        ultima_oferta_preco: ultimaOfertaDe(a.p)?.preco ?? null,
        ultima_oferta_fim: ultimaOfertaDe(a.p)?.data ?? null,
        ultima_oferta_origem: ultimaOfertaDe(a.p)?.origem ?? null,
        ...(bloqueado ? { bloqueado } : {}),
      };
    };

    /** Linha do encarte para o produto escolhido; `alertas` entram na ordem, so o primeiro que couber. */
    const itemSugerido = (
      slot: Row, a: Avaliado,
      o: { nivel: number; motivoEscolha: string; alertas?: (string | null)[]; capa?: Row | null },
    ): Row => {
      const p = a.p;
      const cat = catDe.get(p.codigo) ?? null;
      const concPreco = a.conc?.preco ?? null;
      const { pmz, preco, clube, alertaPreco } = precoDoItem(p, concPreco);
      const margemOferta = preco != null && preco > 0 ? ((preco - pmz) / preco) * 100 : 0;
      const variacao = preco != null && p.preco_venda > 0 ? ((p.preco_venda - preco) / p.preco_venda) * 100 : 0;

      let alerta: string | null = null;
      if (preco == null) alerta = alertaPreco;
      else if (preco < pmz) alerta = "abaixo do PMZ";
      else if (margemOferta < 0) alerta = "margem negativa";
      else if (Math.abs(variacao) > variacaoMax) alerta = "variação fora da faixa";
      else if (concPreco && p.preco_venda > 0 && Math.abs(concPreco - p.preco_venda) / p.preco_venda > 0.6) {
        alerta = "possível divergência de embalagem — conferir EAN";
      }
      const naoConferido = estoqueFiltro && estoqueJanelaDe(p) === null ? "estoque dinâmico não conferido" : null;
      for (const x of [alertaPreco, ...(o.alertas ?? []), naoConferido]) if (!alerta && x) alerta = x;

      return {
        face: txt(slot.face), posicao: slot.posicao, tipo_faixa: txt(slot.tipo_faixa),
        departamento: txt(slot.departamento), categoria: txt(cat?.nome ?? txt(slot.categoria)),
        codigo: p.codigo, descricao: p.descricao, ean: p.ean,
        custo: p.custo, pmz,
        venda_atual: p.preco_venda,
        margem_atual: p.preco_venda > 0 ? ((p.preco_venda - pmz) / p.preco_venda) * 100 : 0,
        preco_oferta: preco, margem_oferta: preco == null ? null : margemOferta,
        preco_clube: clube, margem_clube: margemPct(clube, pmz),
        estoque: p.estoque, giro_90d: p.venda_90d, volume_30d: p.volume_30d,
        score: a.score,
        origem: "sugerido",
        nivel_relaxamento: o.nivel,
        motivo_escolha: o.motivoEscolha,
        motivo: {
          familia: familiaDe(p),
          ...a.componentes,
          ...detalheEstoque(p),
          ...detalhePromo(p),
          ...(o.capa ? { capa: o.capa } : {}),
          preco_concorrente: concPreco,
          concorrente: a.conc?.nome ?? null,
          coletado_em: a.conc?.coletado_em ?? null,
          concorrentes: concorrentesPorEan.get(p.ean) ?? [],
          pesos: {
            peso_giro: num(reg.peso_giro), peso_margem: num(reg.peso_margem),
            peso_concorrente: num(reg.peso_concorrente), peso_estoque: num(reg.peso_estoque),
            peso_promo: pesoPromo,
          },
          agv_pct: agvPct,
          piso_margem_pct: num(reg.margem_minima_pct),
        },
        alerta,
      };
    };

    const montarSlot = (slot: Row) => {
      const face = txt(slot.face);
      const depSlot = txt(slot.departamento);
      const dep = norm(depSlot);
      const catFixa = txt(slot.categoria);
      const gruposDaCat = catFixa ? grupoDaCategoria(catFixa) : new Set<string>();

      const bateDepartamento = (p: Prod2, c: Row | null) => {
        if (!dep) return true;
        return norm(p.secao).includes(dep) || dep.includes(norm(p.secao)) ||
          (!!c && norm(txt(c.departamento)) === dep);
      };

      // Capa: so produtos entre os X% de maior venda do departamento da posicao (0 = sem corte).
      const corte = face === "capa" && capaTopPct
        ? corteGiroCapa(poolBase.filter((p) => bateDepartamento(p, catDe.get(p.codigo) ?? null) && teveVenda(p)).map(giroDe), capaTopPct)
        : 0;

      const funil = {
        candidatos_brutos: 0, apos_regras_produto: 0, apos_filtro_venda: 0, apos_filtro_margem: 0,
        apos_filtro_historico: 0, apos_filtro_estoque: 0, apos_filtro_estoque_dinamico: 0,
        apos_corte_capa: 0, apos_dedupe: 0,
      };

      type Opc = { repetirFamilia?: boolean; semRepeticao?: boolean; semCorte?: boolean };
      const filtrar = (nivel: number, registrar: boolean, o: Opc = {}): Prod2[] => {
        const saida: Prod2[] = [];
        for (const p of poolBase) {
          const c = catDe.get(p.codigo) ?? null;
          // escopo da categoria conforme o nivel
          let noEscopo: boolean;
          if (nivel <= 4) {
            noEscopo = !!c && (!catFixa || norm(txt(c.nome)) === norm(catFixa)) && bateDepartamento(p, c);
          } else if (nivel === 5) {
            noEscopo = bateDepartamento(p, c) && (!catFixa || (!!p.grupo && gruposDaCat.has(norm(p.grupo))));
          } else if (nivel === 6) {
            noEscopo = !!c && bateDepartamento(p, c);
          } else {
            noEscopo = bateDepartamento(p, c);
          }
          if (!noEscopo) continue;
          if (registrar) funil.candidatos_brutos++;

          // regra de produto: nunca relaxa
          if (regraDe(p, face, depSlot)) continue;
          if (registrar) funil.apos_regras_produto++;

          if (!teveVenda(p)) continue;
          if (registrar) funil.apos_filtro_venda++;

          const margemMin = nivel >= 3 ? margemMinima - 3 : margemMinima;
          if (margemDe(p) < margemMin) continue;
          if (registrar) funil.apos_filtro_margem++;

          if (!o.semRepeticao && !passaRepeticao(p, nivel)) continue;
          if (registrar) funil.apos_filtro_historico++;

          if (nivel < 4 && p.estoque <= 0) continue;
          if (registrar) funil.apos_filtro_estoque++;

          // estoque dinamico da janela (modo filtro): nunca relaxa; sem cobertura nao descarta
          if (estoqueFiltro) {
            const ej = estoqueJanelaDe(p);
            if (ej && ej.saldo <= 0) continue;
          }
          if (registrar) funil.apos_filtro_estoque_dinamico++;

          if (!o.semCorte && !passaCorteCapa(giroDe(p), corte)) continue;
          if (registrar) funil.apos_corte_capa++;

          if (usadosCodigos.has(p.codigo)) continue;
          if (!o.repetirFamilia && !familiaLivre(familiaDe(p), face, escopoFamilia, usadasFamilias)) continue;
          if (!aceitaFace(p, face)) continue;
          if (nivel <= 2 && c && usadosCategoriaFace.has(`${face}|${txt(c.nome)}`)) continue;
          if (registrar) funil.apos_dedupe++;

          saida.push(p);
        }
        return saida;
      };
      const procurar = (o: Opc = {}, registrar = false): { candidatos: Prod2[]; nivel: number } | null => {
        for (let n = 0; n < NIVEIS.length; n++) {
          if (!nivelValido(n)) continue;
          const c = filtrar(n, registrar && n === 0, o);
          if (c.length) return { candidatos: c, nivel: n };
        }
        return null;
      };

      let achado = procurar({}, true);
      // Capa sem item de giro alto: preenche assim mesmo e avisa.
      if (!achado && corte > 0) achado = procurar({ semCorte: true });
      // Store rule: with no other family left, fill the slot anyway and flag it.
      let familiaRepetida = false;
      if (!achado && repetirSemOpcao && escopoFamilia !== "desligado") {
        achado = procurar({ repetirFamilia: true, semCorte: true });
        familiaRepetida = !!achado;
      }

      const chave = `${face}|${slot.posicao}`;
      if (!achado) {
        // Loja rigida: mostra quem caberia na posicao se repetir fosse permitido, para a pessoa decidir.
        const repetindo = naoRepetirRigido ? procurar({ semRepeticao: true, semCorte: true }) : null;
        const bloqueados = repetindo
          ? avaliarTodos(repetindo.candidatos).filter((a) => repeteCheio(a.p))
            .sort((a, b) => giroDe(b.p) - giroDe(a.p)).slice(0, 5)
          : [];
        alternativasPorSlot[chave] = bloqueados.map((a) => alternativaDe(a, repeteCheio(a.p)));
        const motivo = bloqueados.length
          ? "sem produto que não repita"
          : funil.candidatos_brutos === 0
          ? "nenhum produto da loja casa com a categoria/departamento do slot"
          : funil.apos_regras_produto === 0
          ? "os produtos da categoria estao barrados por regra de produto"
          : funil.apos_filtro_venda === 0
            ? "os produtos da categoria nao tiveram venda no periodo"
            : funil.apos_filtro_margem === 0
              ? "os produtos da categoria estao abaixo da margem minima"
              : escopoFamilia === "desligado"
                ? "os produtos deste departamento ja foram usados em outras posicoes"
                : "todas as familias disponiveis deste departamento ja estao no encarte (regra de nao repetir familia)";
        diagnostico.push({
          slot: chave, posicao: slot.posicao, face,
          departamento: depSlot, faixa: txt(slot.tipo_faixa),
          categoria: catFixa || null, ...funil,
          escolhido: null, nivel_relaxamento: null, motivo, status: "pendente",
          ...(bloqueados.length
            ? { bloqueados: bloqueados.map((a) => ({ codigo: a.p.codigo, descricao: a.p.descricao, giro: giroDe(a.p), motivo: repeteCheio(a.p) })) }
            : {}),
        });
        itens.push({
          face, posicao: slot.posicao, tipo_faixa: txt(slot.tipo_faixa),
          departamento: depSlot, categoria: catFixa || null,
          codigo: null, descricao: null, nivel_relaxamento: 0,
          motivo_escolha: motivo, alerta: `PENDENTE — ${motivo}`,
        });
        return;
      }

      const nivel = achado.nivel;
      const avaliados = avaliarTodos(achado.candidatos);
      const melhor = avaliados[0];
      const p = melhor.p;
      const cat = catDe.get(p.codigo) ?? null;
      const capaSemGiro = corte > 0 && !passaCorteCapa(giroDe(p), corte);

      registrarUso(p, face);
      alternativasPorSlot[chave] = avaliados.slice(0, 10).map((a) => alternativaDe(a));
      // Loja rigida: a troca manual mostra tambem ate 5 produtos barrados so por repeticao, com o motivo.
      if (naoRepetirRigido) {
        const barrados = avaliarTodos(filtrar(nivel, false, { semRepeticao: true, semCorte: true }).filter((x) => repeteCheio(x)))
          .sort((a, b) => giroDe(b.p) - giroDe(a.p)).slice(0, 5);
        alternativasPorSlot[chave].push(...barrados.map((a) => alternativaDe(a, repeteCheio(a.p))));
      }

      const motivoEscolha = (nivel === 0
        ? "preenchido com todos os filtros"
        : `preenchido ${NIVEIS[nivel]}`) + (familiaRepetida ? " (repetindo familia por falta de opcao)" : "") +
        (capaSemGiro ? " (sem item de giro alto para a capa)" : "");

      diagnostico.push({
        slot: chave, posicao: slot.posicao, face,
        departamento: depSlot, faixa: txt(slot.tipo_faixa),
        categoria: txt(cat?.nome ?? catFixa), ...funil,
        escolhido: p.codigo, nivel_relaxamento: nivel, motivo: motivoEscolha,
        status: nivel === 0 && !familiaRepetida && !capaSemGiro ? "ok" : "relaxado",
      });

      itens.push(itemSugerido(slot, melhor, {
        nivel, motivoEscolha,
        alertas: [familiaRepetida ? "família repetida — sem outra opção" : null, capaSemGiro ? "capa sem item de giro alto" : null],
        capa: corte > 0 ? { corte, giro: giroDe(p) } : null,
      }));
    };

    // Itens que ficam (modo completar) e produtos retirados: ocupam codigo e familia.
    for (const m of mantidos) {
      const cod = txt(m.codigo);
      if (!cod) continue;
      const face = txt(m.face) === "verso" ? "verso" : "capa";
      const prod = poolBase.find((p) => p.codigo === cod || semZeros(p.codigo) === semZeros(cod));
      if (prod) { registrarUso(prod, face); continue; }
      usadosCodigos.add(cod);
      const fam = (familiaMarca && familiaMarcaTipo(txt(m.descricao))) || txt(m.familia);
      if (fam) usadasFamilias.add(chaveFamilia(fam, face, escopoFamilia));
    }
    for (const x of excluirPedidos) {
      const cod = txt(x.codigo);
      if (!cod) continue;
      usadosCodigos.add(cod);
      const prod = poolBase.find((p) => p.codigo === cod || semZeros(p.codigo) === semZeros(cod));
      if (prod) usadosCodigos.add(prod.codigo);
      const fam = prod ? familiaDe(prod) : (familiaMarca && familiaMarcaTipo(txt(x.descricao))) || txt(x.familia);
      if (fam) for (const face of ["capa", "verso"]) usadasFamilias.add(chaveFamilia(fam, face, escopoFamilia));
    }

    // ---------- 1) produtos fixos ----------
    const slotsLivres = [...slots];
    const fixos = completar ? [] : regras
      .filter((r) => txt(r.tipo_alvo) === "produto" && r.fixo === true && txt(r.posicao) !== "excluir")
      .sort((a, b) => num(a.prioridade) - num(b.prioridade));
    const pendenciasFixos: Row[] = [];

    for (const r of fixos) {
      const cod = txt(r.codigo);
      const prod = poolBase.find((p) => p.codigo === cod || (txt(r.ean) && p.ean === txt(r.ean)));
      if (!prod) {
        pendenciasFixos.push({ regra: cod, motivo: "produto nao encontrado na base da loja" });
        continue;
      }
      if (usadosCodigos.has(prod.codigo) ||
        (escopoFamilia === "encarte" && !podeSelecionarFamilia(familiaDe(prod), usadasFamilias))) {
        pendenciasFixos.push({ regra: cod, motivo: `${prod.descricao}: familia ja usada no encarte ou nao identificada` });
        continue;
      }
      const posRegra = txt(r.posicao);
      const faixaRegra = txt(r.tipo_faixa);
      const compativel = (s: Row) => {
        const face = txt(s.face);
        if (posRegra === "capa" || posRegra === "verso") { if (face !== posRegra) return false; }
        if (faixaRegra && norm(txt(s.tipo_faixa)) !== norm(faixaRegra)) return false;
        const dep = norm(txt(s.departamento));
        if (dep && !(norm(prod.secao).includes(dep) || dep.includes(norm(prod.secao)))) return false;
        return true;
      };
      const preferido = r.slot_preferido != null
        ? slotsLivres.find((s) => num(s.posicao) === num(r.slot_preferido) && compativel(s))
        : null;
      const slot = preferido ?? slotsLivres.find(compativel);
      if (!slot) {
        pendenciasFixos.push({
          regra: cod,
          motivo: `${txt(r.descricao) || cod} esta fixado como ${posRegra}, mas nao ha slot compativel livre`,
        });
        continue;
      }
      slotsLivres.splice(slotsLivres.indexOf(slot), 1);

      const conc = concorrentePorEan.get(prod.ean);
      const { pmz, preco, clube, alertaPreco } = precoDoItem(prod, conc?.preco ?? null);
      registrarUso(prod, txt(slot.face));
      const cat = catDe.get(prod.codigo) ?? null;
      // Fixed products still enter; a product rule that would bar them only raises an alert.
      const regraFixo = regraDe(prod, txt(slot.face), txt(slot.departamento));
      const chave = `${txt(slot.face)}|${slot.posicao}`;
      alternativasPorSlot[chave] = [];
      diagnostico.push({
        slot: chave, posicao: slot.posicao, face: txt(slot.face),
        departamento: txt(slot.departamento), faixa: txt(slot.tipo_faixa),
        categoria: txt(cat?.nome ?? ""), candidatos_brutos: 1, apos_filtro_venda: 1,
        apos_filtro_margem: 1, apos_filtro_historico: 1, apos_filtro_estoque: 1, apos_dedupe: 1,
        escolhido: prod.codigo, nivel_relaxamento: 0,
        motivo: "fixado na aba Capa & Verso", status: "fixo",
      });
      itens.push({
        face: txt(slot.face), posicao: slot.posicao, tipo_faixa: txt(slot.tipo_faixa),
        departamento: txt(slot.departamento), categoria: txt(cat?.nome ?? ""),
        codigo: prod.codigo, descricao: prod.descricao, ean: prod.ean,
        custo: prod.custo, pmz, venda_atual: prod.preco_venda,
        margem_atual: prod.preco_venda > 0 ? ((prod.preco_venda - pmz) / prod.preco_venda) * 100 : 0,
        preco_oferta: preco, margem_oferta: preco == null ? null : preco > 0 ? ((preco - pmz) / preco) * 100 : 0,
        preco_clube: clube, margem_clube: margemPct(clube, pmz),
        estoque: prod.estoque, giro_90d: prod.venda_90d, volume_30d: prod.volume_30d,
        score: null, origem: "fixo", travado: true, regra_posicao_id: r.id,
        nivel_relaxamento: 0, motivo_escolha: "fixado na aba Capa & Verso",
        motivo: {
          familia: familiaDe(prod),
          fixo: true,
          ...detalheEstoque(prod),
          ...detalhePromo(prod),
          preco_concorrente: conc?.preco ?? null, concorrente: conc?.nome ?? null,
          coletado_em: conc?.coletado_em ?? null,
          concorrentes: concorrentesPorEan.get(prod.ean) ?? [],
        },
        alerta: regraFixo ? `regra de produto: ${regraFixo.nome}` : alertaPreco,
      });
    }

    // ---------- 2) sugestao normal nos slots restantes ----------
    for (const slot of slotsLivres) montarSlot(slot);

    // ---------- 3) categorias obrigatorias ----------
    // Cada regra so e cobrada quando o encarte tem posicao do departamento dela. Faltando o item,
    // troca a posicao sugerida de menor nota (ou uma vazia) pelo melhor produto que atende a regra.
    const pendenciasObrigatorias: string[] = [];
    if (!completar) {
      const { data: obrigRows } = await service.from("encarte_categoria_obrigatoria")
        .select("nome, departamento, termos, exceto, quantidade").eq("ativo", true)
        .or(`store_id.is.null,store_id.eq.${store_id}`).order("nome");
      const obrigatorias = ((obrigRows ?? []) as Row[]).filter((o) => Array.isArray(o.termos) && (o.termos as unknown[]).length > 0)
        .map((o) => ({ nome: txt(o.nome), dep: norm(txt(o.departamento)), termos: o.termos as string[], exceto: (o.exceto as string[]) ?? [], quantidade: Math.max(1, num(o.quantidade) || 1) }));
      const atendeAlguma = (descricao: string) => obrigatorias.some((o) => atendeObrigatoria(descricao, o));
      const prodPorCodigo = new Map(poolBase.map((p) => [p.codigo, p]));
      for (const regra of obrigatorias) {
        const doDep = (i: Row) => { const d = norm(txt(i.departamento)); return !!d && !!regra.dep && (d.includes(regra.dep) || regra.dep.includes(d)); };
        if (!itens.some(doDep)) continue;
        let faltam = regra.quantidade - itens.filter((i) => i.codigo && atendeObrigatoria(txt(i.descricao), regra)).length;
        while (faltam > 0) {
          const trocaveis = itens
            .filter((i) => doDep(i) && txt(i.origem) !== "fixo" && i.travado !== true && !(i.codigo && atendeAlguma(txt(i.descricao))))
            .sort((a, b) => (a.codigo ? num(a.score) : -1) - (b.codigo ? num(b.score) : -1));
          let trocou = false;
          for (const alvo of trocaveis) {
            const face = txt(alvo.face);
            const anterior = alvo.codigo ? prodPorCodigo.get(txt(alvo.codigo)) : undefined;
            // libera codigo e familia do item que sai, para o candidato ser avaliado sem ele
            if (anterior) {
              usadosCodigos.delete(anterior.codigo);
              usadasFamilias.delete(chaveFamilia(familiaDe(anterior), face, escopoFamilia));
            }
            const candidatos = poolBase.filter((p) =>
              atendeObrigatoria(p.descricao, regra) && !usadosCodigos.has(p.codigo) &&
              !regraDe(p, face, txt(alvo.departamento)) && teveVenda(p) && margemDe(p) >= margemMinima &&
              passaRepeticao(p, 0) && p.estoque > 0 && !(estoqueFiltro && (estoqueJanelaDe(p)?.saldo ?? 1) <= 0) &&
              familiaLivre(familiaDe(p), face, escopoFamilia, usadasFamilias) && aceitaFace(p, face));
            if (!candidatos.length) {
              if (anterior) registrarUso(anterior, face);
              continue;
            }
            const melhor = avaliarTodos(candidatos)[0];
            registrarUso(melhor.p, face);
            const motivoEscolha = `categoria obrigatória: ${regra.nome}`;
            const slotAlvo = { face, posicao: alvo.posicao, tipo_faixa: alvo.tipo_faixa, departamento: alvo.departamento, categoria: alvo.categoria } as Row;
            itens[itens.indexOf(alvo)] = itemSugerido(slotAlvo, melhor, { nivel: 0, motivoEscolha });
            const chave = `${face}|${alvo.posicao}`;
            alternativasPorSlot[chave] = avaliarTodos(candidatos).slice(0, 10).map((a) => alternativaDe(a));
            const diag = diagnostico.find((d) => txt(d.slot) === chave);
            if (diag) Object.assign(diag, { escolhido: melhor.p.codigo, motivo: motivoEscolha, status: "ok", nivel_relaxamento: 0 });
            trocou = true;
            break;
          }
          if (!trocou) { pendenciasObrigatorias.push(`categoria obrigatória sem produto elegível: ${regra.nome}`); break; }
          faltam--;
        }
      }
    }

    // Alternatives were collected before later slots: exclude families used elsewhere too.
    for (const it of escopoFamilia === "desligado" ? [] : itens) {
      const chave = `${txt(it.face)}|${it.posicao}`;
      const outrasFamilias = new Set(itens
        .filter((outro) => outro !== it && outro.codigo &&
          (escopoFamilia === "encarte" || txt(outro.face) === txt(it.face)))
        .map((outro) => txt((outro.motivo as Row | null)?.familia)).filter(Boolean));
      alternativasPorSlot[chave] = (alternativasPorSlot[chave] ?? [])
        .filter((a) => !!a.bloqueado || podeSelecionarFamilia(txt(a.familia), outrasFamilias));
    }

    itens.sort((a, b) =>
      txt(a.face) === txt(b.face) ? num(a.posicao) - num(b.posicao) : txt(a.face) === "capa" ? -1 : 1);

    // ---------- ultima promocao dos escolhidos ----------
    // O relatorio encarte_manual devolve a ultima oferta de cada codigo. Se a
    // ponte nao tiver o relatorio, fica so o que veio da base e do Hub.
    const escolhidos = Array.from(new Set(itens.map((i) => txt(i.codigo)).filter(Boolean)));
    try {
      for (let i = 0; i < escolhidos.length; i += 100) {
        const lote = escolhidos.slice(i, i + 100);
        const r = await consultarVr("encarte_manual", {
          loja: txt(vrCfg.data?.codigo_loja), codigos: lote.join(","), ref: hojeIso,
        });
        if (r.erro && !r.dados.length) { console.log(`[sugerir-encarte] encarte_manual indisponivel: ${r.erro.slice(0, 120)}`); break; }
        for (const bruto of r.dados) {
          const l = lower(bruto);
          const cod = semZeros(txt(pick(l, "codigo", "codigo_interno", "cod_reduzido", "codigo_digitado")));
          const preco = num(pick(l, "preco_ultima_oferta"));
          const data = txt(pick(l, "data_fim_ultima_oferta")).slice(0, 10);
          if (cod && (preco > 0 || data)) ofertaErp.set(cod, { preco: preco || null, data: data || null, origem: "sistema da loja" });
        }
      }
    } catch (e) {
      console.log(`[sugerir-encarte] ultima oferta nao consultada: ${e instanceof Error ? e.message : e}`);
    }
    const porCodigo = new Map(base.map((p) => [p.codigo, p]));
    for (const it of itens) {
      const prod = porCodigo.get(txt(it.codigo));
      if (!prod) continue;
      const u = ultimaOfertaDe(prod);
      it.motivo = {
        ...((it.motivo as Row | null) ?? {}),
        ultima_oferta_preco: u?.preco ?? null,
        ultima_oferta_fim: u?.data ?? null,
        ultima_oferta_origem: u?.origem ?? null,
        prioridades: prioridadesDe(prod),
      };
    }

    const totalItensCfg = Number(cfgLoja.data?.total_itens ?? 0);
    const avisosConfig: string[] = [];
    if (!completar && totalItensCfg && totalItensCfg !== slots.length) {
      avisosConfig.push(`o modelo tem ${slots.length} slots e a configuração da loja pede ${totalItensCfg} itens`);
    }
    for (const p of pendenciasFixos) avisosConfig.push(txt(p.motivo));
    avisosConfig.push(...pendenciasObrigatorias);
    // ---------- persistencia ----------
    const resumoDiag = {
      slots: slots.length,
      preenchidos: itens.filter((i) => i.codigo).length,
      relaxados: diagnostico.filter((d) => txt(d.status) === "relaxado").length,
      fixos: diagnostico.filter((d) => txt(d.status) === "fixo").length,
      pendentes: diagnostico.filter((d) => txt(d.status) === "pendente").length,
      produtos_base: base.length,
      linhas_ponte: baseBruta.length,
      sem_ean_ou_preco: semEanOuPreco,
      excluidos_por_regra: excluidos,
      avisos: avisosConfig,
      periodo, gerado_automatico: !!agendaId,
    };

    // "Completar": a tela junta estas linhas ao encarte aberto; quem grava e o Salvar dela.
    if (completar) {
      return json({
        ok: true, completar: true,
        itens: itens.map((it) => ({ ...it, origem: txt(it.origem) || "sugerido", travado: false })),
        alternativas: alternativasPorSlot,
        diagnostico: { resumo: resumoDiag, slots: diagnostico },
      });
    }

    const nome = `${doEncarte.nome} — ${data_inicio ?? ""} a ${data_fim ?? ""}`;
    const { data: gerado, error: errG } = await service
      .from("encarte_gerado")
      .insert({
        store_id, nome, data_inicio: data_inicio || null, data_fim: data_fim || null,
        agv_pct: agvPct, criado_por: userId, calendario_id: calendario_id ?? null,
        modelo_id, tipo_faixa: faixaEncarte, status: "rascunho",
        gerado_automatico: !!agendaId, agenda_id: agendaId,
        diagnostico: { resumo: resumoDiag, slots: diagnostico },
      })
      .select("id").single();
    if (errG) return json({ erro: errG.message }, 500);

    const linhas = itens.map((it, idx) => ({
      encarte_id: gerado.id,
      ordem: idx + 1,
      face: it.face, posicao: it.posicao, tipo_faixa: it.tipo_faixa,
      departamento: it.departamento, categoria: it.categoria,
      codigo: it.codigo, descricao: it.descricao, ean: it.ean ?? null,
      custo: it.custo ?? null, pmz: it.pmz ?? null,
      venda_atual: it.venda_atual ?? null, margem_atual: it.margem_atual ?? null,
      preco_oferta: it.preco_oferta ?? null, margem_oferta: it.margem_oferta ?? null,
      preco_clube: it.preco_clube ?? null, margem_clube: it.margem_clube ?? null,
      estoque: it.estoque ?? null, giro_90d: it.giro_90d ?? null, volume_30d: it.volume_30d ?? null,
      score: it.score ?? null, origem: txt(it.origem) || "sugerido", motivo: it.motivo ?? null,
      alerta: it.alerta ?? null,
      travado: it.travado === true,
      nivel_relaxamento: num(it.nivel_relaxamento),
      motivo_escolha: it.motivo_escolha ?? null,
      regra_posicao_id: it.regra_posicao_id ?? null,
    }));
    const { error: errI } = await service.from("encarte_item").insert(linhas);
    if (errI) return json({ erro: errI.message }, 500);

    return json({
      ok: true,
      encarte_id: gerado.id,
      itens: linhas,
      alternativas: alternativasPorSlot,
      diagnostico: { resumo: resumoDiag, slots: diagnostico },
      avisos: avisosConfig,
      resumo: {
        ...resumoDiag,
        com_alerta: linhas.filter((l) => l.alerta).length,
        com_concorrente: concorrentePorEan.size,
      },
    });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});