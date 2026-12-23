import { diaVazioProvisorio } from "../_shared/hubDados.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { carregarConfigLoja } from "../_shared/consultaLoja.ts";
import { consultarComCache } from "../_shared/cacheRelatorio.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { validarGrupo } from "../_shared/whatsappGrupo.ts";
import { canonDept, dataDe, realizadoPic, statusPic, textoPic, type MetaDia } from "./pic.ts";
import { deveTentar, lojasPendentes, type LinhaEnvio, type ModoEnvio } from "./fila.ts";
import { brl, codigosForaMix, custoMaior, ler, linhas, margemNegativa, naoVendidos, NOMES, num, pct, pctMargem, produtosFrequentes, reconhecidas, somar, vendaDoDia, vendidosDoDia } from "./resumo.ts";

const Body = z.object({
  modo: z.enum(["diario", "nota", "frequentes"]),
  recebimento_id: z.string().uuid().optional(),
  contato_id: z.string().uuid().optional(), // envio de teste para um contato
  store_id: z.string().uuid().optional(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  previa: z.boolean().optional(), // com contato_id: devolve o texto sem enviar
  itens: z.array(z.string()).max(20).optional(), // só na prévia: itens no lugar dos marcados no contato
  reenviar: z.enum(["pendentes", "todos"]).optional(), // pedido pela tela de acompanhamento: envia de verdade e registra
  prazo_s: z.number().int().min(20).max(125).optional(), // tempo que a fila ainda tem para esta loja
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
        if (p.data.contato_id) {
          const { data: meu } = await restrito.from("whatsapp_contatos").select("id").eq("id", p.data.contato_id).maybeSingle();
          if (!meu) return json({ error: "Contato de loja não liberada para você" }, 403);
        } else {
          // Sem contato, só o envio pedido para uma loja liberada.
          const { data: ok } = p.data.store_id && p.data.reenviar ? await restrito.rpc("whatsapp_pode_gerir", { _store_id: p.data.store_id }) : { data: false };
          if (!ok) return json({ error: "Informe o contato ou uma loja liberada para você" }, 403);
        }
      }
    }
    const { modo, recebimento_id, contato_id } = p.data;
    if (p.data.previa && !contato_id) return json({ error: "A prévia precisa de um contato" }, 400);

    const canal = Deno.env.get("ZAPI_INSTANCE_ID")?.trim();
    const secret = (Deno.env.get("ZAPI_OMNI_SECRET") || Deno.env.get("STRIPE_LIVE_API_KEY"))?.trim();
    if (!canal || !secret) return json({ error: "Credenciais da Z-API Omni não configuradas" }, 500);
    const enviarTexto = async (phone: string, message: string) => {
      await validarGrupo(canal, secret, /@g\.us$/i.test(phone.trim()) ? phone.trim().replace(/@g\.us$/i, "-group") : phone.trim());
      // Sem resposta do WhatsApp não dá para saber se a mensagem saiu: quem chama não pode tentar de novo sozinho.
      const r = await fetch(`https://api.omni.z-api.io/v1/channels/${canal}/messages`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` }, body: JSON.stringify({ recipient: { identifier: /@g\.us$/i.test(phone.trim()) ? phone.trim().replace(/@g\.us$/i, "-group") : phone.endsWith("-group") ? phone.trim() : phone.replace(/\D/g, "") }, content: { type: "TEXT", body: { message } } }) }).catch((e) => { throw Object.assign(new Error(`Sem confirmação do WhatsApp: ${(e as Error).message}`), { incerto: true }); });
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
      const { data } = await db.from("relatorio_cache").select("id,params,linhas,atualizado_em").eq("store_id", store).eq("relatorio", "ranking_produtos").gte("fim", ini).lte("fim", fim).order("atualizado_em", { ascending: false }).limit(1000);
      const ids = new Map<string, string>();
      for (const r of data || []) {
        const pr = (r.params || {}) as Record<string, string>;
        // An empty day read too early is not a day without sales: it stays out of the count.
        if (diaVazioProvisorio("ranking_produtos", pr, r.linhas as number | null, r.atualizado_em as string)) continue;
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
    if (p.data.store_id) q = q.eq("store_id", p.data.store_id);
    const { data: contatos } = await q;
    if (p.data.previa && p.data.itens) for (const c of contatos || []) c.status_itens = p.data.itens;
    const alvo = (contatos || []).filter((c) => (c.status_itens || []).length);
    const textos = new Map<string, Record<string, string>>();
    const fimMes = addDias(addDias(inicioMes, 31).slice(0, 8) + "01", -1);
    // Resumo diário: nada vem de leitura salva. Cada número é consultado na loja na hora (uma consulta por vez,
    // dentro do prazo); a resposta fica guardada no Hub só como registro, e o que falhar é dito na mensagem.
    type Leitura = { fim: string; ls: Record<string, unknown>[]; erro: string };
    const prazo = Date.now() + Math.min(125, p.data.prazo_s ?? 125) * 1000; // cada chamada precisa responder antes do limite de quem chamou
    const cfgs = new Map<string, Awaited<ReturnType<typeof carregarConfigLoja>>>();
    const config = async (store: string) => {
      if (!cfgs.has(store)) cfgs.set(store, await carregarConfigLoja(url, service, store).catch(() => null));
      return cfgs.get(store) ?? null;
    };
    const aoVivo = async (store: string, relatorio: string, params: Record<string, unknown>): Promise<Leitura> => {
      const falha = (erro: string): Leitura => ({ fim: "", ls: [], erro });
      const cfg = await config(store);
      if (!cfg) return falha("a loja não tem conexão cadastrada");
      const resta = prazo - Date.now();
      if (resta < 8000) return falha("não houve tempo de consultar a loja");
      try {
        const r = await consultarComCache({ supabaseUrl: url, serviceKey: service, storeId: store, relatorio, params, cfg, forcar: true, origem: "job", timeoutMs: Math.min(60000, resta - 3000) });
        if (r.ok) return { fim: String(params.fim ?? ""), ls: linhas(r.dados), erro: "" };
        console.error("consulta", store, relatorio, r.erro);
        return falha(r.semConexao ? "a loja está sem conexão" : "a loja não respondeu à consulta");
      } catch (e) { console.error("consulta", store, relatorio, e); return falha("a loja não respondeu à consulta"); }
    };
    // Mês até `dia`, consultado na hora. Sem `tentar`, só pede relatórios que a loja já entregou alguma vez.
    const doMesAoVivo = async (store: string, relatorio: string, tentar = false): Promise<Leitura> => {
      if (!tentar) {
        const { data } = await db.from("relatorio_cache").select("id").eq("store_id", store).eq("relatorio", relatorio).gt("linhas", 0).limit(1);
        if (!data?.length) return { fim: "", ls: [], erro: "a loja não entrega este relatório" };
      }
      const r = await aoVivo(store, relatorio, { inicio: inicioMes, fim: dia });
      return r.ls.length ? r : { ...r, fim: "", erro: r.erro || "a loja não devolveu dados" };
    };
    // Status do PIC: mesmos departamentos e índices da tela PIC da loja, com os números consultados na hora.
    const blocoPic = async (store: string) => {
      // Uma consulta por vez: pontes lentas caem com consultas em paralelo.
      const porDia = await doMesAoVivo(store, "vendas_secao_dia");
      const porPeriodo = await doMesAoVivo(store, "vendas_secao_periodo", !porDia.ls.length);
      const [cfg, mapas, mm] = await Promise.all([
        db.from("site_content").select("id,data").in("id", ["pic_departments", "pic_kpis"]),
        db.from("vr_secao_departamento").select("secao_vr,department").eq("store_id", store),
        db.from("meta_mix").select("department,meta_mix").eq("store_id", store).eq("ano", Number(dia.slice(0, 4))).eq("mes", Number(dia.slice(5, 7))),
      ]);
      // Prefere o relatório com venda por dia; por último o total por departamento.
      const datado = (x: { ls: Record<string, unknown>[] }) => x.ls.length > 0 && x.ls.every((l) => dataDe(l));
      let venda = [porDia, porPeriodo].filter((x) => x.ls.length).sort((a, b) => Number(datado(b)) - Number(datado(a)))[0];
      if (!venda) venda = await doMesAoVivo(store, "kpis_pic_periodo");
      if (!venda.ls.length) return `🏁 Status do PIC: sem as vendas por departamento do mês (${porPeriodo.erro || venda.erro}).`;
      const mix = await doMesAoVivo(store, "mix_positivacao_periodo");
      const kpi = await doMesAoVivo(store, "kpis_periodo");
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
        real: realizadoPic(venda.ls, mix.ls, Object.fromEntries((mapas.data || []).map((m) => [chave(m.secao_vr), m.department]))),
        totalLoja: num(ler(kpi.ls[0] || {}, ["faturamento", "total_vendido", "vendas"])),
      });
      return textoPic(s, dia);
    };
    const blocos = async (store: string) => {
      if (textos.has(store)) return textos.get(store)!;
      const b: Record<string, string> = {};
      const quer = (...itens: string[]) => alvo.some((c) => c.store_id === store && itens.some((i) => c.status_itens.includes(i)));
      const diasDoMes: string[] = []; for (let x = inicioMes; x <= dia; x = addDias(x, 1)) diasDoMes.push(x);
      const semLigacao = !(await config(store)); // loja sem conexão não tem o que consultar: vale a venda lançada nas metas
      // Compras × Vendas, um dia por consulta, sempre na loja. O dia fechado vem primeiro.
      const cv = new Map<string, Record<string, unknown>[]>();
      const falhas = new Map<string, string>();
      const lerDia = async (x: string) => { const r = await aoVivo(store, "compras_vendas_periodo", { inicio: x, fim: x }); if (r.erro) falhas.set(x, r.erro); else cv.set(x, r.ls); };
      await lerDia(dia);
      const soma = (dias: string[], k: "venda" | "compra") => dias.reduce((s, x) => s + somar(cv.get(x) || [], NOMES[k]), 0);
      // Vendas por produto do dia: para as listas de produtos e como garantia da venda do dia.
      let rk: Record<string, unknown>[] | undefined;
      let semRk = "";
      if (quer("margem_negativa", "nao_vendidos") || soma([dia], "venda") <= 0) {
        const r = await aoVivo(store, "ranking_produtos", { inicio: dia, fim: dia, limite: 200000 });
        rk = r.ls; semRk = r.erro || (r.ls.length ? "" : "a loja não devolveu vendas por produto");
      }
      if (quer("pic")) {
        try { b.pic = await blocoPic(store); } catch (e) { console.error("pic", store, e); b.pic = "🏁 Status do PIC: não foi possível consultar a loja."; }
      }
      // Demais dias do mês (totais de compras e meta do mês), do mais recente para o mais antigo.
      // Se o dia fechado já falhou, não insiste nos outros.
      if (quer("meta_mes", "compras") && !semLigacao && cv.has(dia)) for (const x of diasDoMes.slice(0, -1).reverse()) await lerDia(x);
      const faltam = (dias: string[]) => (semLigacao ? [] : dias.filter((x) => !cv.has(x)));
      const motivoDe = (dias: string[]) => falhas.get(dias[dias.length - 1]) || falhas.get(dia) || "não houve tempo de consultar a loja";
      const { data: met } = await db.from("store_daily_metrics").select("date,meta_vendas,realizado_vendas").eq("store_id", store).eq("department", "LOJA").gte("date", inicioMes).lte("date", addDias(inicioMes, 31));
      const doMes = (met || []).filter((m) => m.date.slice(0, 7) === dia.slice(0, 7));
      const vendaRk = somar(rk || [], NOMES.venda);
      const realDe = (x: string) => vendaDoDia({ consultada: soma([x], "venda"), porProduto: x === dia ? vendaRk : 0, salva: num(doMes.find((m) => m.date === x)?.realizado_vendas), semLigacao });
      const metaDe = (x: string) => num(doMes.find((m) => m.date === x)?.meta_vendas);
      const comVenda = diasDoMes.filter((x) => realDe(x) > 0);
      const rDia = realDe(dia), mDia = metaDe(dia);
      b.__sem_venda = rDia > 0 ? "" : falhas.get(dia) || semRk || "a loja não devolveu venda";
      b.meta_dia = mDia > 0 && rDia > 0
        ? `${rDia >= mDia ? "✅ *Bateu a meta do dia*" : "❌ *Não bateu a meta do dia*"}\nVendido ${brl(rDia)} de ${brl(mDia)} (${pct(rDia / mDia)})`
        : mDia > 0 ? `Meta do dia: sem a venda do dia (${b.__sem_venda}).` : "Meta do dia: não cadastrada.";
      const metaMes = doMes.reduce((s, m) => s + num(m.meta_vendas), 0);
      const ultimo = comVenda[comVenda.length - 1];
      const metaAte = ultimo ? diasDoMes.filter((x) => x <= ultimo).reduce((s, x) => s + metaDe(x), 0) : 0;
      const realMes = comVenda.reduce((s, x) => s + realDe(x), 0);
      const faltaMes = faltam(diasDoMes.filter((x) => x !== dia || !rDia));
      b.meta_mes = !metaMes ? "Meta do mês: não cadastrada."
        : faltaMes.length ? `🎯 Meta do mês: faltou consultar ${faltaMes.length} dia(s) na loja (${motivoDe(faltaMes)}).`
        : `🎯 *Meta do mês*\nRealizado ${brl(realMes)} de ${brl(metaMes)} (${pct(realMes / metaMes)})\nMeta acumulada até ${ultimo ? dataBR(ultimo) : "-"}: ${brl(metaAte)} → ${realMes >= metaAte ? "à frente" : "atrás"} em ${brl(Math.abs(realMes - metaAte))}`;
      const cDia = soma([dia], "compra"), vDia = soma([dia], "venda");
      const totalCompras = (dias: string[]) => { const f = dias.filter((x) => !cv.has(x)); return f.length ? `faltou consultar ${f.length} dia(s) na loja (${motivoDe(f)})` : brl(soma(dias, "compra")); };
      const semDia = `não foi possível consultar a loja (${falhas.get(dia) || "a loja não tem conexão cadastrada"}).`;
      b.compras = cv.has(dia)
        ? `🛒 *Compras*\nDia: ${brl(cDia)}\nSemana: ${totalCompras(diasDoMes.filter((x) => x >= inicioSemana))}\nMês: ${totalCompras(diasDoMes)}`
        : `Compras: ${semDia}`;
      b.compras_vendas = cv.has(dia) && vDia > 0
        ? `⚖️ *Compras × Vendas do dia*\nCompras ${brl(cDia)} × Vendas ${brl(vDia)} = ${pct(cDia / vDia)}`
        : cv.has(dia) ? "Compras × Vendas: a loja não devolveu venda no dia." : `Compras × Vendas: ${semDia}`;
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
          ? `📉 *Vendidos com prejuízo (${neg.length})*\n` + neg.slice(0, 15).map((x) => `• ${x.produto}: margem ${pctMargem(x.margem)} (${brl(x.lucro)})`).join("\n") + (neg.length > 15 ? `\n…e mais ${neg.length - 15}` : "")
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
      textos.set(store, b);
      return b;
    };
    const modoEnvio: ModoEnvio = p.data.reenviar ?? "auto";
    const envios = () => db.from("whatsapp_status_envios");
    // Agendador: responde na hora e segue em segundo plano, uma loja por vez (uma chamada por loja, cada uma com
    // o seu prazo). O que não couber nesta rodada fica para a próxima; nada depende de quem chamou continuar esperando.
    if (!restrito && !contato_id && !p.data.store_id) {
      const { data: doDia, error } = await envios().select("contato_id,status,tentativas,atualizado_em").eq("tipo", "diario").eq("dia", dia);
      if (error) return json({ error: error.message }, 500);
      const lojas = lojasPendentes(alvo.map((c) => ({ id: c.id, store_id: c.store_id })), (doDia || []) as LinhaEnvio[], modoEnvio, Date.now());
      const fimRodada = Date.now() + 135_000;
      const rodar = async () => {
        for (const s of lojas) {
          const resta = fimRodada - Date.now();
          if (resta < 60_000) break; // o restante entra na próxima rodada
          const prazo_s = Math.min(125, Math.floor(resta / 1000) - 8);
          try {
            const r = await fetch(`${url}/functions/v1/whatsapp-status`, { method: "POST", headers: { Authorization: `Bearer ${service}`, "Content-Type": "application/json" }, body: JSON.stringify({ modo: "diario", store_id: s, data: dia, prazo_s, ...(p.data.reenviar ? { reenviar: p.data.reenviar } : {}) }), signal: AbortSignal.timeout(resta - 3000) });
            await r.text();
          } catch (e) { console.error("fila", s, e); }
        }
      };
      const fundo = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
      if (fundo?.waitUntil) fundo.waitUntil(rodar()); else await rodar();
      return json({ ok: true, dia, lojas: lojas.length, em_fila: true });
    }
    // Envio de uma loja ou de um contato. Só o teste da aba Status diário (contato sem `reenviar`) não é registrado.
    const registra = !contato_id || !!p.data.reenviar;
    const chaveDe = (id: string) => `diario:${dia}:${id}`;
    const gravar = async (id: string, campos: Record<string, unknown>) => {
      if (!registra) return true;
      const { data, error } = await envios().update({ ...campos, atualizado_em: new Date().toISOString() }).eq("chave", chaveDe(id)).select("id");
      if (error) console.error("registro do envio", id, error);
      return !error && !!data?.length;
    };
    // Reserva o contato antes de consultar a loja, para duas rodadas não enviarem a mesma mensagem.
    const reservar = async (c: { id: string; store_id: string | null }) => {
      const base = { status: "consultando", erro: null, atualizado_em: new Date().toISOString() };
      const { error } = await envios().insert({ chave: chaveDe(c.id), tipo: "diario", contato_id: c.id, store_id: c.store_id, dia, tentativas: 1, ...base });
      if (!error) return true;
      const { data: atual } = await envios().select("status,tentativas,atualizado_em").eq("chave", chaveDe(c.id)).maybeSingle();
      if (!atual || !deveTentar(atual as LinhaEnvio, modoEnvio, Date.now())) return false;
      const { data: meu } = await envios().update({ ...base, tentativas: atual.tentativas + 1 }).eq("chave", chaveDe(c.id)).eq("status", atual.status).eq("tentativas", atual.tentativas).select("id");
      return !!meu?.length;
    };
    const fila: typeof alvo = [];
    if (p.data.previa || !registra) fila.push(...alvo);
    else for (const c of alvo) if (await reservar(c)) fila.push(c);
    let n = 0; let motivo = contato_id && !alvo.length ? "Contato inativo, sem loja ou sem itens marcados." : !fila.length && alvo.length ? "Já enviado ou em andamento." : "";
    const resultados: { contato_id: string; status: string; motivo: string }[] = [];
    for (const c of fila) {
      let b: Record<string, string>;
      try { b = await blocos(c.store_id!); } catch (e) {
        console.error("resumo", c.store_id, e);
        motivo = `Não foi possível montar o resumo: ${(e as Error).message}`;
        await gravar(c.id, { status: "nao_enviado", erro: motivo });
        resultados.push({ contato_id: c.id, status: "nao_enviado", motivo });
        continue;
      }
      if (b.__sem_venda) { // sem venda registrada no dia anterior: não envia
        motivo = `Sem venda de ${dataBR(dia)} na consulta à loja (${b.__sem_venda}); o resumo não é enviado sem venda.`;
        if (!p.data.previa) await gravar(c.id, { status: "nao_enviado", erro: motivo });
        resultados.push({ contato_id: c.id, status: "nao_enviado", motivo });
        continue;
      }
      const msg = [`📊 *Resumo de ${dataBR(dia)} — ${await lojaNome(c.store_id!)}*`, ...ITENS.filter((i) => c.status_itens.includes(i)).map((i) => b[i])].join("\n\n");
      if (p.data.previa && contato_id) return json({ ok: true, dia, enviados: 0, previa: msg });
      // Só envia depois de registrar que está enviando; sem esse registro uma rodada seguinte mandaria de novo.
      if (!(await gravar(c.id, { status: "enviando", mensagem: msg }))) {
        motivo = "Não foi possível registrar o envio; nada foi enviado.";
        resultados.push({ contato_id: c.id, status: "nao_enviado", motivo });
        continue;
      }
      try {
        await enviarTexto(c.telefone, msg); n++;
        await gravar(c.id, { status: "enviado", erro: null });
        resultados.push({ contato_id: c.id, status: "enviado", motivo: "" });
      } catch (e) {
        motivo = `Falha no WhatsApp: ${(e as Error).message}`;
        // Envio sem confirmação fica como "enviando" (só uma pessoa decide reenviar); recusa confirmada vira erro.
        const incerto = !!(e as { incerto?: boolean }).incerto;
        await gravar(c.id, { status: incerto ? "enviando" : "erro", erro: String((e as Error).message) });
        resultados.push({ contato_id: c.id, status: incerto ? "enviando" : "erro", motivo });
      }
      await sleep(2000 + Math.random() * 2000);
    }
    return json({ ok: true, dia, enviados: n, motivo, resultados });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message) }, 500);
  }
});
