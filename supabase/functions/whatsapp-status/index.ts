import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { carregarConfigLoja } from "../_shared/consultaLoja.ts";
import { consultarComCache } from "../_shared/cacheRelatorio.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { validarGrupo } from "../_shared/whatsappGrupo.ts";
import { canonDept, dataDe, realizadoPic, statusPic, textoPic, type MetaDia } from "./pic.ts";
import { brl, codigosForaMix, custoMaior, faltaAteDia, ler, linhas, margemNegativa, naoVendidos, NOMES, num, pct, produtosFrequentes, reconhecidas, somar, vendidosDoDia } from "./resumo.ts";

const Body = z.object({
  modo: z.enum(["diario", "nota", "frequentes"]),
  recebimento_id: z.string().uuid().optional(),
  contato_id: z.string().uuid().optional(), // envio de teste para um contato
  store_id: z.string().uuid().optional(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  previa: z.boolean().optional(), // com contato_id: devolve o texto sem enviar
  itens: z.array(z.string()).max(20).optional(), // só na prévia: itens no lugar dos marcados no contato
});
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ITENS = ["meta_dia", "meta_mes", "pic", "compras", "compras_vendas", "margem_negativa", "nao_vendidos"] as const;

const ontemSP = () => { const d = new Date(Date.now() - 3 * 3600e3 - 86400e3); return d.toISOString().slice(0, 10); };
const addDias = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dataBR = (s: string) => s.split("-").reverse().join("/");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, service);
    const auth = req.headers.get("Authorization") || "";
    const cronOk = auth === `Bearer ${service}` || (!!Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null);
    let restrito: ReturnType<typeof createClient> | null = null;
    if (!cronOk) {
      const uc = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
      const { data: u } = await uc.auth.getUser();
      if (!u.user) return json({ error: "Não autenticado" }, 401);
      const { data: adm } = await db.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      if (!adm) {
        const { data: mod } = await uc.rpc("whatsapp_tem_modulo");
        if (!mod) return json({ error: "Sem permissão" }, 403);
        restrito = uc;
      }
    }
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return json({ error: p.error.flatten().fieldErrors }, 400);
    // Quem não é administrador geral só consulta as próprias lojas e só envia para um contato delas.
    if (restrito) {
      if (p.data.modo === "frequentes") {
        const { data: ok } = p.data.store_id ? await restrito.rpc("whatsapp_pode_gerir", { _store_id: p.data.store_id }) : { data: false };
        if (!ok) return json({ error: "Loja não liberada para você" }, 403);
      } else {
        if (!p.data.contato_id) return json({ error: "Informe o contato" }, 403);
        const { data: meu } = await restrito.from("whatsapp_contatos").select("id").eq("id", p.data.contato_id).maybeSingle();
        if (!meu) return json({ error: "Contato de loja não liberada para você" }, 403);
      }
    }
    const { modo, recebimento_id, contato_id } = p.data;

    const canal = Deno.env.get("ZAPI_INSTANCE_ID")?.trim();
    const secret = (Deno.env.get("ZAPI_OMNI_SECRET") || Deno.env.get("STRIPE_LIVE_API_KEY"))?.trim();
    if (!canal || !secret) return json({ error: "Credenciais da Z-API Omni não configuradas" }, 500);
    const enviarTexto = async (phone: string, message: string) => {
      await validarGrupo(canal, secret, /@g\.us$/i.test(phone.trim()) ? phone.trim().replace(/@g\.us$/i, "-group") : phone.trim());
      const r = await fetch(`https://api.omni.z-api.io/v1/channels/${canal}/messages`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` }, body: JSON.stringify({ recipient: { identifier: /@g\.us$/i.test(phone.trim()) ? phone.trim().replace(/@g\.us$/i, "-group") : phone.endsWith("-group") ? phone.trim() : phone.replace(/\D/g, "") }, content: { type: "TEXT", body: { message } } }) });
      if (!r.ok) throw new Error(`[${r.status}] ${(await r.text()).slice(0, 300)}`);
    };
    const registrar = async (chave: string, tipo: string, contato: string, mensagem: string, teste: boolean) => {
      if (!teste) {
        const { error } = await db.from("whatsapp_status_envios").insert({ chave, tipo, contato_id: contato, mensagem });
        if (error) return false; // já enviado
      }
      return true;
    };
    const lojaNome = async (id: string) => (await db.from("stores").select("name").eq("id", id).single()).data?.name ?? "Loja";
    const cache = async (store: string, relatorio: string, inicio: string, fim: string) => {
      const { data } = await db.from("relatorio_cache").select("dados,params,atualizado_em").eq("store_id", store).eq("relatorio", relatorio).gte("fim", inicio).lte("fim", fim).order("atualizado_em", { ascending: false }).limit(200);
      const porDia = new Map<string, Record<string, unknown>[]>();
      for (const r of data || []) {
        const pr = (r.params || {}) as Record<string, string>;
        if (pr.inicio !== pr.fim || porDia.has(pr.fim)) continue; // só consultas de um dia, a mais recente
        porDia.set(pr.fim, linhas(r.dados));
      }
      return porDia;
    };
    // Produtos que venderam em >= 85% dos últimos 60 dias salvos no Hub (antes de `ate`).
    const frequentes = async (store: string, ate: string) => {
      const ini = addDias(ate, -60), fim = addDias(ate, -1);
      // Escolhe a leitura de cada dia sem trazer as linhas; depois lê poucas por vez e guarda só código e nome
      // de quem vendeu, para lojas grandes não estourarem a memória da função.
      const { data } = await db.from("relatorio_cache").select("id,params,atualizado_em").eq("store_id", store).eq("relatorio", "ranking_produtos").gte("fim", ini).lte("fim", fim).order("atualizado_em", { ascending: false }).limit(1000);
      const ids = new Map<string, string>();
      for (const r of data || []) {
        const pr = (r.params || {}) as Record<string, string>;
        if (pr.inicio === pr.fim && !ids.has(pr.fim)) ids.set(pr.fim, r.id as string);
      }
      const dias: Record<string, unknown>[][] = [];
      const lista = [...ids.values()];
      for (let i = 0; i < lista.length; i += 3) {
        const { data: lote, error } = await db.from("relatorio_cache").select("dados").in("id", lista.slice(i, i + 3));
        if (error) throw new Error(`Leitura das vendas por produto: ${error.message}`);
        for (const r of lote || []) dias.push(vendidosDoDia(linhas(r.dados)));
      }
      return { dias: dias.length, produtos: produtosFrequentes(dias, 0.85) };
    };

    if (modo === "frequentes") {
      if (!p.data.store_id) return json({ error: "store_id obrigatório" }, 400);
      return json({ ok: true, ...(await frequentes(p.data.store_id, p.data.data || addDias(ontemSP(), 1))) });
    }

    if (modo === "nota") {
      if (!recebimento_id) return json({ error: "recebimento_id obrigatório" }, 400);
      const { data: rec } = await db.from("recebimentos").select("*").eq("id", recebimento_id).single();
      if (!rec) return json({ error: "Nota não encontrada" }, 404);
      const { data: cts } = await db.from("whatsapp_contatos").select("id,telefone").eq("ativo", true).eq("aviso_nota", true).eq("store_id", rec.store_id);
      if (!cts?.length) return json({ ok: true, enviados: 0 });
      const { data: itens } = await db.from("recebimento_itens").select("codproduto,descricao_xml,descricao_produto,preco_xml,fator").eq("recebimento_id", recebimento_id);
      const { data: crit } = await db.from("recebimento_criterios").select("nome,resultado").eq("recebimento_id", recebimento_id);
      const hoje = new Date().toISOString().slice(0, 10);
      const compras = await cache(rec.store_id, "analise_compras", addDias(hoje, -180), hoje);
      const ultimo = new Map<number, number>();
      [...compras.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).forEach(([, linhas]) => linhas.forEach((l) => {
        const c = num(ler(l, NOMES.codigo)), cu = num(ler(l, NOMES.custoUnit)); if (c && num(ler(l, NOMES.nota)) !== num(rec.numero_nf) && !ultimo.has(c) && cu > 0) ultimo.set(c, cu);
      }));
      const altas = custoMaior((itens || []).map((i) => ({ codproduto: i.codproduto, descricao: i.descricao_produto || i.descricao_xml, custo: num(i.preco_xml) / (num(i.fator) || 1) })), ultimo);
      const avisos = (crit || []).filter((c) => c.resultado !== "OK").map((c) => `${c.nome}: ${c.resultado}`);
      let msg = `📦 *Entrada de nota — ${await lojaNome(rec.store_id)}*\nFornecedor: ${rec.nome_emitente ?? "-"}\nNF ${rec.numero_nf ?? "-"} • ${brl(num(rec.total_nf))} • ${(itens || []).length} itens`;
      msg += avisos.length ? `\nConferência: ${avisos.join(" • ")}` : "\nConferência: sem divergências";
      if (altas.length) msg += `\n\n🔺 *Chegaram mais caros que a última compra:*\n` + altas.slice(0, 15).map((a) => `• ${a.descricao}: ${brl(a.anterior)} → ${brl(a.custo)} (+${pct(a.alta)})`).join("\n");
      else msg += "\n\nNenhum item mais caro que a última compra.";
      let n = 0;
      for (const c of cts.filter((c) => !contato_id || c.id === contato_id)) {
        if (!(await registrar(`nota:${recebimento_id}:${c.id}`, "nota", c.id, msg, !!contato_id))) continue;
        try { await enviarTexto(c.telefone, msg); n++; } catch (e) { await db.from("whatsapp_status_envios").update({ status: "erro", erro: String((e as Error).message) }).eq("chave", `nota:${recebimento_id}:${c.id}`); }
        await sleep(1500);
      }
      return json({ ok: true, enviados: n });
    }

    // ---- Resumo diário (dia anterior fechado) ----
    const dia = p.data.data || ontemSP();
    const inicioMes = dia.slice(0, 8) + "01";
    const dow = new Date(dia + "T12:00:00Z").getUTCDay();
    const inicioSemana = addDias(dia, -((dow + 6) % 7)); // segunda-feira
    let q = db.from("whatsapp_contatos").select("id,telefone,store_id,status_itens").eq("ativo", true).not("store_id", "is", null);
    if (contato_id) q = q.eq("id", contato_id);
    const { data: contatos } = await q;
    if (p.data.previa && p.data.itens) for (const c of contatos || []) c.status_itens = p.data.itens;
    const alvo = (contatos || []).filter((c) => (c.status_itens || []).length);
    const textos = new Map<string, Record<string, string>>();
    const fimMes = addDias(addDias(inicioMes, 31).slice(0, 8) + "01", -1);
    // Leitura mais recente salva no Hub do início do mês até `dia` (ou até o último dia salvo antes dele).
    const doMesSalvo = async (store: string, relatorio: string) => {
      const { data } = await db.from("relatorio_cache").select("dados,fim").eq("store_id", store).eq("relatorio", relatorio).eq("params->>inicio", inicioMes).gte("fim", inicioMes).lte("fim", dia).gt("linhas", 0).order("fim", { ascending: false }).order("atualizado_em", { ascending: false }).limit(1);
      return { fim: String(data?.[0]?.fim ?? ""), ls: linhas(data?.[0]?.dados) };
    };
    // Consulta a loja na hora, só para o que falta até `dia`, e guarda no Hub. Devolve "" ou o motivo da falha.
    const prazo = Date.now() + (contato_id ? 100_000 : 300_000); // teste na tela precisa responder antes do limite do navegador
    const cfgs = new Map<string, Awaited<ReturnType<typeof carregarConfigLoja>>>();
    const consultarLoja = async (store: string, relatorio: string, params: Record<string, unknown>): Promise<string> => {
      const resta = prazo - Date.now();
      if (resta < 8000) return "não houve tempo de consultar a loja";
      if (!cfgs.has(store)) cfgs.set(store, await carregarConfigLoja(url, service, store).catch(() => null));
      const cfg = cfgs.get(store);
      if (!cfg) return "a loja não tem conexão cadastrada";
      try {
        const r = await consultarComCache({ supabaseUrl: url, serviceKey: service, storeId: store, relatorio, params, cfg, forcar: true, origem: "job", timeoutMs: Math.min(60000, resta - 3000) });
        if (r.ok) return "";
        console.error("consulta", store, relatorio, r.erro);
        return r.semConexao ? "a loja está sem conexão" : "a loja não respondeu à consulta";
      } catch (e) { console.error("consulta", store, relatorio, e); return "a loja não respondeu à consulta"; }
    };
    // Leitura do mês até `dia`: se o Hub parou antes, consulta a loja (só relatórios que ela já entregou, ou `tentar`).
    const doMesAteDia = async (store: string, relatorio: string, tentar = false) => {
      const r = await doMesSalvo(store, relatorio);
      if (!faltaAteDia(r.fim, r.ls.length, dia)) return r;
      if (!tentar && !r.fim) {
        const { data } = await db.from("relatorio_cache").select("id").eq("store_id", store).eq("relatorio", relatorio).gt("linhas", 0).limit(1);
        if (!data?.length) return r;
      }
      return (await consultarLoja(store, relatorio, { inicio: inicioMes, fim: dia })) ? r : await doMesSalvo(store, relatorio);
    };
    // Status do PIC: mesmos departamentos e índices da tela PIC da loja, só com dados salvos no Hub.
    const blocoPic = async (store: string) => {
      // Uma consulta por vez: pontes lentas caem com consultas em paralelo.
      const porDia = await doMesAteDia(store, "vendas_secao_dia");
      const porPeriodo = await doMesAteDia(store, "vendas_secao_periodo", !porDia.ls.length);
      const [cfg, mapas, mm] = await Promise.all([
        db.from("site_content").select("id,data").in("id", ["pic_departments", "pic_kpis"]),
        db.from("vr_secao_departamento").select("secao_vr,department").eq("store_id", store),
        db.from("meta_mix").select("department,meta_mix").eq("store_id", store).eq("ano", Number(dia.slice(0, 4))).eq("mes", Number(dia.slice(5, 7))),
      ]);
      // Prefere o relatório com venda por dia; depois o mais atualizado; por último o total por departamento.
      const datado = (x: { ls: Record<string, unknown>[] }) => x.ls.length > 0 && x.ls.every((l) => dataDe(l));
      let venda = [porDia, porPeriodo].filter((x) => x.ls.length).sort((a, b) => Number(datado(b)) - Number(datado(a)) || (a.fim < b.fim ? 1 : -1))[0];
      if (!venda) venda = await doMesSalvo(store, "kpis_pic_periodo");
      if (!venda.ls.length) return "🏁 Status do PIC: vendas por departamento do mês ainda não salvas no Hub.";
      const mix = await doMesAteDia(store, "mix_positivacao_periodo");
      const kpi = await doMesAteDia(store, "kpis_periodo");
      const metas: MetaDia[] = [];
      for (let de = 0; ; de += 1000) {
        const { data } = await db.from("store_daily_metrics").select("date,department,meta_vendas,meta_lucro,meta_volume,meta_mix").eq("store_id", store).gte("date", inicioMes).lte("date", fimMes).order("date").order("department").range(de, de + 999);
        metas.push(...((data || []) as MetaDia[]));
        if ((data || []).length < 1000) break;
      }
      const lista = (id: string) => { const v = ((cfg.data || []).find((x) => x.id === id)?.data as Record<string, unknown> | null)?.[store]; return Array.isArray(v) && v.length ? v.map(String) : null; };
      const chave = (x: unknown) => String(x ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
      const s = statusPic({
        visiveis: lista("pic_departments"), kpis: lista("pic_kpis"), metas, dia,
        metaMix: Object.fromEntries((mm.data || []).map((m) => [canonDept(m.department), num(m.meta_mix)])),
        real: realizadoPic(venda.ls, mix.fim === venda.fim ? mix.ls : [], Object.fromEntries((mapas.data || []).map((m) => [chave(m.secao_vr), m.department]))),
        totalLoja: kpi.fim === venda.fim ? num(ler(kpi.ls[0] || {}, ["faturamento", "total_vendido", "vendas"])) : 0,
      });
      return textoPic(s, dia);
    };
    const blocos = async (store: string) => {
      if (textos.has(store)) return textos.get(store)!;
      const b: Record<string, string> = {};
      const diasDoMes: string[] = []; for (let x = inicioMes; x <= dia; x = addDias(x, 1)) diasDoMes.push(x);
      // Compras × Vendas: consulta a loja antes de enviar os dias do mês que ainda estão vazios no Hub.
      let cv = await cache(store, "compras_vendas_periodo", inicioMes, dia);
      const vazios = diasDoMes.filter((x) => !(cv.get(x) || []).length).slice(-2);
      if (vazios.length) {
        for (const x of vazios) await consultarLoja(store, "compras_vendas_periodo", { inicio: x, fim: x });
        cv = await cache(store, "compras_vendas_periodo", inicioMes, dia);
      }
      const soma = (dias: string[], k: "venda" | "compra") => dias.reduce((s, x) => s + somar(cv.get(x) || [], NOMES[k]), 0);
      const todos = [...cv.keys()];
      const { data: met } = await db.from("store_daily_metrics").select("date,meta_vendas,realizado_vendas").eq("store_id", store).eq("department", "LOJA").gte("date", inicioMes).lte("date", addDias(inicioMes, 31));
      const doMes = (met || []).filter((m) => m.date.slice(0, 7) === dia.slice(0, 7));
      // Realizado do dia: métrica salva ou, se zerada, a venda do Compras × Vendas.
      let rk = (await cache(store, "ranking_produtos", dia, dia)).get(dia);
      // Sem vendas por produto do dia no Hub: consulta a loja na hora e guarda.
      let semRk = "";
      if (!rk?.length) {
        semRk = await consultarLoja(store, "ranking_produtos", { inicio: dia, fim: dia, limite: 200000 });
        if (!semRk) rk = (await cache(store, "ranking_produtos", dia, dia)).get(dia);
        if (!rk?.length && !semRk) semRk = "a loja não devolveu vendas por produto";
      }
      // Garantia extra: venda do dia somada pelos produtos, quando o Compras × Vendas não traz o valor.
      const vendaRk = somar(rk || [], NOMES.venda);
      const realDe = (x: string) => { const r = num(doMes.find((m) => m.date === x)?.realizado_vendas); if (r > 0) return r; const v = soma([x], "venda"); return v > 0 ? v : x === dia ? vendaRk : 0; };
      const metaDe = (x: string) => num(doMes.find((m) => m.date === x)?.meta_vendas);
      const comVenda = diasDoMes.filter((x) => realDe(x) > 0);
      b.__sem_venda = realDe(dia) > 0 ? "" : "1";
      const rDia = realDe(dia), mDia = metaDe(dia);
      b.meta_dia = mDia > 0 && rDia > 0
        ? `${rDia >= mDia ? "✅ *Bateu a meta do dia*" : "❌ *Não bateu a meta do dia*"}\nVendido ${brl(rDia)} de ${brl(mDia)} (${pct(rDia / mDia)})`
        : "Meta do dia: sem meta ou venda registrada.";
      const metaMes = doMes.reduce((s, m) => s + num(m.meta_vendas), 0);
      const ultimo = comVenda[comVenda.length - 1];
      const metaAte = ultimo ? diasDoMes.filter((x) => x <= ultimo).reduce((s, x) => s + metaDe(x), 0) : 0;
      const realMes = comVenda.reduce((s, x) => s + realDe(x), 0);
      b.meta_mes = metaMes > 0
        ? `🎯 *Meta do mês*\nRealizado ${brl(realMes)} de ${brl(metaMes)} (${pct(realMes / metaMes)})\nMeta acumulada até ${ultimo ? dataBR(ultimo) : "-"}: ${brl(metaAte)} → ${realMes >= metaAte ? "à frente" : "atrás"} em ${brl(Math.abs(realMes - metaAte))}`
        : "Meta do mês: não cadastrada.";
      const cDia = soma([dia], "compra"), vDia = soma([dia], "venda");
      b.compras = cv.has(dia)
        ? `🛒 *Compras*\nDia: ${brl(cDia)}\nSemana: ${brl(soma(todos.filter((x) => x >= inicioSemana), "compra"))}\nMês: ${brl(soma(todos, "compra"))}`
        : "Compras: dados do dia ainda não salvos no Hub.";
      b.compras_vendas = cv.has(dia) && vDia > 0
        ? `⚖️ *Compras × Vendas do dia*\nCompras ${brl(cDia)} × Vendas ${brl(vDia)} = ${pct(cDia / vDia)}`
        : "Compras × Vendas: dados do dia ainda não salvos no Hub.";
      const fora = await (async () => {
        const fm: { codigo: string | null }[] = [];
        for (let de = 0; ; de += 1000) {
          const { data, error } = await db.from("produtos_fora_mix").select("codigo").eq("store_id", store).order("id").range(de, de + 999);
          if (error) { console.error("fora do mix", store, error); return null; }
          fm.push(...(data || []));
          if ((data || []).length < 1000) return codigosForaMix(fm);
        }
      })();
      if (rk?.length && !reconhecidas(rk)) {
        // Formato de colunas ainda não mapeado: avisa em vez de afirmar que nada vendeu.
        console.error("ranking_produtos em formato desconhecido", store, Object.keys(rk[0]));
        b.margem_negativa = b.nao_vendidos = "Vendas por produto do dia: formato não reconhecido, avise a consultoria.";
      } else if (rk?.length && !fora) {
        // Sem a lista de fora do mix, não reexibe produtos que a loja escondeu.
        b.margem_negativa = b.nao_vendidos = "Listas de produtos: não foi possível ler os produtos fora do mix.";
      } else if (rk?.length && fora) {
        const neg = margemNegativa(rk).filter((x) => !fora.has(x.codigo));
        b.margem_negativa = neg.length
          ? `📉 *Vendidos com prejuízo (${neg.length})*\n` + neg.slice(0, 15).map((x) => `• ${x.produto}: margem ${pct(x.margem)} (${brl(x.lucro)})`).join("\n") + (neg.length > 15 ? `\n…e mais ${neg.length - 15}` : "")
          : "📉 Nenhum produto vendido com prejuízo.";
        const { data: manual } = await db.from("whatsapp_produtos_diarios").select("codigo,descricao").eq("store_id", store);
        const auto = (await frequentes(store, dia)).produtos;
        const mapa = new Map<number, { codigo: number; descricao: string | null }>();
        for (const x of [...auto, ...(manual || [])]) mapa.set(Number(x.codigo), { codigo: Number(x.codigo), descricao: x.descricao });
        const lista = [...mapa.values()].filter((x) => !fora.has(x.codigo));
        const nv = naoVendidos(lista || [], rk);
        b.nao_vendidos = !lista?.length ? "Produtos de venda diária: nenhum produto escolhido."
          : nv.length ? `🚫 *Não venderam no dia (${nv.length})*\n` + nv.map((x) => `• ${x.codigo} ${x.descricao ?? ""}`).join("\n") : "✅ Todos os produtos de venda diária venderam.";
      } else {
        b.margem_negativa = `📉 Vendidos com prejuízo: sem as vendas por produto de ${dataBR(dia)} (${semRk}).`;
        b.nao_vendidos = `🚫 Não venderam no dia: sem as vendas por produto de ${dataBR(dia)} (${semRk}).`;
      }
      if (alvo.some((c) => c.store_id === store && c.status_itens.includes("pic"))) {
        try { b.pic = await blocoPic(store); } catch (e) { console.error("pic", store, e); b.pic = "🏁 Status do PIC: não foi possível ler os dados salvos."; }
      }
      textos.set(store, b);
      return b;
    };
    let n = 0; let motivo = contato_id && !alvo.length ? "Contato inativo, sem loja ou sem itens marcados." : "";
    for (const c of alvo) {
      const b = await blocos(c.store_id!);
      if (b.__sem_venda) { motivo = `Não há venda registrada no Hub para ${dataBR(dia)} nesta loja; o resumo não é enviado sem venda.`; continue; } // sem venda registrada no dia anterior: não envia
      const msg = [`📊 *Resumo de ${dataBR(dia)} — ${await lojaNome(c.store_id!)}*`, ...ITENS.filter((i) => c.status_itens.includes(i)).map((i) => b[i])].join("\n\n");
      if (p.data.previa && contato_id) return json({ ok: true, dia, enviados: 0, previa: msg });
      const chave = `diario:${dia}:${c.id}`;
      if (!(await registrar(chave, "diario", c.id, msg, !!contato_id))) continue;
      try { await enviarTexto(c.telefone, msg); n++; } catch (e) { motivo = `Falha no WhatsApp: ${(e as Error).message}`; await db.from("whatsapp_status_envios").update({ status: "erro", erro: String((e as Error).message) }).eq("chave", chave); }
      await sleep(2000 + Math.random() * 2000);
    }
    return json({ ok: true, dia, enviados: n, motivo });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message) }, 500);
  }
});
