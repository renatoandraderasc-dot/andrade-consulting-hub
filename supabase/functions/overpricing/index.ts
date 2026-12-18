// ============================================================
// overpricing
// Acoes da tela do Overpricing. Toda gravacao do modulo passa por aqui: confere acesso a loja,
// permissao de gestao (aprovar, cancelar, configurar), regras comerciais e registra auditoria.
//
// Body: { acao, ... }
//   salvar          { campanha: {id?, store_id, nome, descricao, data_inicio, data_fim, tipo_reajuste, regra_retorno}, itens: [...] }
//   enviar_aprovacao{ campanha_id }
//   aprovar         { campanha_id }                gestor da loja; exige gravacao habilitada e sem conflito
//   devolver        { campanha_id }                volta para rascunho
//   cancelar        { campanha_id }                cancelamento antecipado / reversao: envia o lote de retorno
//   tentar_de_novo  { campanha_id }                recoloca itens com erro na fila
//   conferir        { campanha_id }                roda o motor agora para esta campanha
//   excluir         { campanha_id }                so rascunho
//   config          { store_id, config: {...} }    gestor; gravacao_habilitada e usuario do VR so administrador
//   usuarios_vr     { store_id }                   gestor; lista os usuarios do VR da loja para escolher o do lote
// ============================================================
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { carregarConfig, processarCampanha, STATUS_EM_ANDAMENTO } from "../_shared/overpricingMotor.ts";
import { agoraBrasilia, codigoVr, dataValida, periodosCruzam, r2, recusaItem, type RegraRetorno } from "../_shared/overpricingRegras.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS = ["percentual", "valor_fixo", "manual", "margem", "sugestao", "curva"];
const CURVAS = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D1", "D2", "D3", "D4", "SV"];
const REGRAS = ["original", "atual", "definido"];
const MAX_ITENS = 2000;
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const numOuNulo = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ erro: "nao autenticado" }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsError || !claimsData?.claims) return json({ erro: "nao autorizado" }, 401);
    const userId = String(claimsData.claims.sub);
    const service = createClient(supabaseUrl, serviceKey);
    const amb = { service, supabaseUrl, serviceKey, consultar: consultarRelatorioLoja };

    const body = await req.json().catch(() => null) as Record<string, any> | null;
    const acao = String(body?.acao ?? "");

    // Conta de demonstracao nunca chega ao ERP.
    const { data: demo } = await authClient.rpc("is_demo_account");
    if (demo === true) return json({ erro: "indisponivel na conta de demonstracao" }, 403);

    const [{ data: adminRows }, { data: perfil }] = await Promise.all([
      service.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
      service.from("profiles").select("full_name").eq("user_id", userId).maybeSingle(),
    ]);
    const admin = (adminRows?.length ?? 0) > 0;
    const autor = { id: userId, nome: texto(perfil?.full_name, 120) || texto(claimsData.claims.email, 120) || "usuario" };
    const temAcesso = async (storeId: string) => {
      if (admin) return true;
      const { data } = await service.from("user_store_access").select("id").eq("user_id", userId).eq("store_id", storeId).eq("approved", true);
      return (data?.length ?? 0) > 0;
    };
    const podeGerir = async (storeId: string) => {
      if (admin) return true;
      const { data } = await authClient.rpc("pode_gerenciar_loja", { _store_id: storeId });
      return data === true;
    };
    const auditar = (storeId: string, campanha: { id: string; nome: string } | null, tipo: string, mensagem: string, detalhe: Record<string, unknown> = {}) =>
      service.from("overpricing_eventos").insert({ store_id: storeId, campanha_id: campanha?.id ?? null, campanha_nome: campanha?.nome ?? null, tipo, mensagem, detalhe, usuario: autor.id, usuario_nome: autor.nome });

    // ---------- usuarios do VR da loja (para escolher quem recebe o lote) ----------
    if (acao === "usuarios_vr") {
      const storeId = String(body?.store_id ?? "");
      if (!UUID.test(storeId)) return json({ erro: "informe a loja" }, 400);
      if (!(await podeGerir(storeId))) return json({ erro: "somente o gestor da loja consulta os usuarios do ERP" }, 403);
      const { data: conexao } = await service.from("store_vr_config").select("api_url, api_key, sistema, codigo_loja").eq("store_id", storeId).maybeSingle();
      if (!conexao?.api_url || String(conexao.sistema ?? "VR").toUpperCase() !== "VR") return json({ erro: "esta loja nao tem VR Master conectado" });
      const r = await consultarRelatorioLoja({ supabaseUrl, serviceKey, storeId, relatorio: "overpricing_usuarios", cfg: conexao, timeoutMs: 40000 });
      if (!r.ok) return json({ erro: /404|nao encontrado|nao existe|disponiveis/i.test(r.erro ?? "") ? "a ponte desta loja ainda nao tem a consulta overpricing_usuarios instalada" : `o ERP nao respondeu: ${r.erro ?? "sem resposta"}` });
      const usuarios = r.dados.map((l) => ({ codigo: codigoVr(l.codigo), nome: texto(l.nome, 80), nome_completo: texto(l.nome_completo, 120), na_fila: Number(l.na_fila ?? 0) || 0 })).filter((u) => u.codigo !== null);
      return json({ ok: true, usuarios });
    }

    // ---------- configuracao da loja ----------
    if (acao === "config") {
      const storeId = String(body?.store_id ?? "");
      if (!UUID.test(storeId)) return json({ erro: "informe a loja" }, 400);
      if (!(await podeGerir(storeId))) return json({ erro: "somente o gestor da loja altera as configuracoes" }, 403);
      const atual = await carregarConfig(service, storeId);
      const c = body?.config ?? {};
      const limite = Number(c.limite_reajuste_pct ?? atual.limite_reajuste_pct);
      const hora = Number(c.hora_programacao ?? atual.hora_programacao);
      const min = c.margem_minima_pct === undefined ? atual.margem_minima_pct : numOuNulo(c.margem_minima_pct);
      const max = c.margem_maxima_pct === undefined ? atual.margem_maxima_pct : numOuNulo(c.margem_maxima_pct);
      if (!(limite > 0 && limite <= 100)) return json({ erro: "limite de reajuste deve ficar entre 0 e 100%" });
      if (!Number.isInteger(hora) || hora < 0 || hora > 23) return json({ erro: "hora de programacao invalida" });
      if (min !== null && max !== null && min > max) return json({ erro: "margem minima maior que a maxima" });
      const protegidos = Array.isArray(c.produtos_protegidos)
        ? [...new Set((c.produtos_protegidos as unknown[]).map((x) => String(x).trim()).filter((x) => codigoVr(x) !== null))].slice(0, 5000)
        : atual.produtos_protegidos;
      let gravacao = atual.gravacao_habilitada;
      if (c.gravacao_habilitada !== undefined && Boolean(c.gravacao_habilitada) !== atual.gravacao_habilitada) {
        if (!admin) return json({ erro: "somente o administrador liga ou desliga a gravacao no ERP" }, 403);
        gravacao = Boolean(c.gravacao_habilitada);
      }
      let usuarioVr = atual.vr_usuario_lote;
      let usuarioVrNome = atual.vr_usuario_nome;
      if (c.vr_usuario_lote !== undefined && (c.vr_usuario_lote === null ? null : codigoVr(c.vr_usuario_lote)) !== atual.vr_usuario_lote) {
        if (!admin) return json({ erro: "somente o administrador escolhe o usuario do VR que recebe o lote" }, 403);
        if (c.vr_usuario_lote !== null && codigoVr(c.vr_usuario_lote) === null) return json({ erro: "codigo do usuario do VR invalido" });
        // Trocar de usuario com lote parado na fila deixaria esses produtos sem acompanhamento.
        const { data: naFila } = await service.from("overpricing_itens").select("id").eq("store_id", storeId).in("status", ["programado", "retorno_programado"]).limit(1);
        if (naFila?.length) return json({ erro: "ha lote do Overpricing aguardando efetivacao no VR; efetive ou cancele antes de trocar o usuario" });
        usuarioVr = c.vr_usuario_lote === null ? null : codigoVr(c.vr_usuario_lote);
        usuarioVrNome = usuarioVr === null ? null : texto(c.vr_usuario_nome, 80) || null;
      }
      // Como o preco entra no VR: lote (alguem efetiva) ou vespera (preco do dia seguinte, o VR aplica na virada).
      let modo = atual.modo_aplicacao;
      if (c.modo_aplicacao !== undefined && c.modo_aplicacao !== atual.modo_aplicacao) {
        if (!admin) return json({ erro: "somente o administrador muda a forma de aplicar o preco no ERP" }, 403);
        if (c.modo_aplicacao !== "lote" && c.modo_aplicacao !== "vespera") return json({ erro: "forma de aplicar o preco invalida" });
        // Trocar com produto aguardando (no lote ou na virada) deixaria esses produtos sem acompanhamento.
        const { data: esperando } = await service.from("overpricing_itens").select("id").eq("store_id", storeId).in("status", ["programado", "retorno_programado"]).limit(1);
        if (esperando?.length) return json({ erro: "ha produtos do Overpricing aguardando o VR (lote a efetivar ou virada do dia); espere concluir ou cancele antes de mudar a forma de aplicar" });
        modo = c.modo_aplicacao;
      }
      const horaVespera = Number(c.hora_vespera ?? atual.hora_vespera);
      if (!Number.isInteger(horaVespera) || horaVespera < 12 || horaVespera > 23) return json({ erro: "a hora da gravacao na vespera deve ficar entre 12 e 23" });
      if (gravacao && modo === "lote" && !usuarioVr) return json({ erro: "escolha o usuario do VR que recebe o lote antes de habilitar o envio" });
      // Percentual padrao da loja por subcurva (A1 a D4 e SV = sem venda).
      let reajusteCurva = atual.reajuste_curva;
      if (c.reajuste_curva !== undefined) {
        const novo: Record<string, number> = {};
        for (const k of CURVAS) {
          const v = Number((c.reajuste_curva ?? {})[k]);
          if (!Number.isFinite(v) || v < 0 || v > 100) return json({ erro: `percentual invalido para a curva ${k}` });
          if (v > limite + 0.005) return json({ erro: `o percentual da curva ${k} (${v}%) passa do limite de reajuste da loja (${limite}%)` });
          novo[k] = Math.round(v * 100) / 100;
        }
        reajusteCurva = novo;
      }
      const etiqueta = c.etiqueta_eletronica === undefined ? atual.etiqueta_eletronica : Boolean(c.etiqueta_eletronica);
      const linha = { store_id: storeId, modo_aplicacao: modo, hora_vespera: horaVespera, reajuste_curva: reajusteCurva, etiqueta_eletronica: etiqueta, vr_usuario_lote: usuarioVr, vr_usuario_nome: usuarioVrNome, gravacao_habilitada: gravacao, limite_reajuste_pct: limite, margem_minima_pct: min, margem_maxima_pct: max, hora_programacao: hora, produtos_protegidos: protegidos, updated_at: new Date().toISOString(), updated_by: userId };
      const { error } = await service.from("overpricing_config").upsert(linha, { onConflict: "store_id" });
      if (error) return json({ erro: error.message });
      await auditar(storeId, null, "config_alterada", "configuracoes do Overpricing alteradas", { gravacao_habilitada: gravacao, limite_reajuste_pct: limite, margem_minima_pct: min, margem_maxima_pct: max, hora_programacao: hora, protegidos: protegidos.length, vr_usuario_lote: usuarioVr, vr_usuario_nome: usuarioVrNome, etiqueta_eletronica: etiqueta, modo_aplicacao: modo, hora_vespera: horaVespera });
      return json({ ok: true });
    }

    // ---------- salvar rascunho ----------
    if (acao === "salvar") {
      const c = body?.campanha ?? {};
      const storeId = String(c.store_id ?? "");
      if (!UUID.test(storeId)) return json({ erro: "informe a loja" }, 400);
      if (!(await temAcesso(storeId))) return json({ erro: "sem acesso a esta loja" }, 403);
      const nome = texto(c.nome, 120);
      if (!nome) return json({ erro: "informe o nome da campanha" });
      if (!dataValida(c.data_inicio) || !dataValida(c.data_fim) || c.data_fim < c.data_inicio) return json({ erro: "informe as datas de inicio e termino" });
      const { hoje } = agoraBrasilia();
      if (c.data_inicio < hoje) return json({ erro: "a data de inicio ja passou" });
      const tipo = TIPOS.includes(c.tipo_reajuste) ? c.tipo_reajuste : "manual";
      const regra = (REGRAS.includes(c.regra_retorno) ? c.regra_retorno : "original") as RegraRetorno;

      const entrada = Array.isArray(body?.itens) ? (body!.itens as any[]) : [];
      if (!entrada.length) return json({ erro: "inclua pelo menos um produto" });
      if (entrada.length > MAX_ITENS) return json({ erro: `no maximo ${MAX_ITENS} produtos por campanha` });
      const cfg = await carregarConfig(service, storeId);
      const recusados: string[] = [];
      const vistos = new Set<string>();
      const itens: Record<string, unknown>[] = [];
      // Mesma familia e mesmo preco atual => mesmo preco programado (sabores do mesmo produto nao saem com precos diferentes).
      const precoDaFamilia = new Map<string, number>();
      for (const i of entrada) {
        const cod = codigoVr(i?.codigo);
        const item = {
          codigo: String(cod ?? i?.codigo ?? ""), custo: numOuNulo(i?.custo), preco_original: r2(Number(i?.preco_original)),
          preco_programado: r2(Number(i?.preco_programado)), preco_retorno_definido: numOuNulo(i?.preco_retorno_definido),
        };
        const idFamilia = /^\d{1,9}$/.test(String(i?.id_familia ?? "")) && Number(i.id_familia) > 0 ? String(Number(i.id_familia)) : null;
        const chaveFamilia = idFamilia ? `${idFamilia}|${item.preco_original.toFixed(2)}` : null;
        const esperado = chaveFamilia ? precoDaFamilia.get(chaveFamilia) : undefined;
        const motivo = vistos.has(item.codigo) ? "produto repetido"
          : recusaItem(item, cfg, regra)
          ?? (esperado !== undefined && Math.abs(esperado - item.preco_programado) >= 0.005 ? `preco diferente do resto da familia (${esperado.toFixed(2)})` : null);
        if (chaveFamilia && esperado === undefined) precoDaFamilia.set(chaveFamilia, item.preco_programado);
        if (motivo) { recusados.push(`${item.codigo || "sem codigo"} ${texto(i?.descricao, 40)}: ${motivo}`); continue; }
        vistos.add(item.codigo);
        itens.push({
          store_id: storeId, codigo: item.codigo, ean: texto(i?.ean, 20) || null, descricao: texto(i?.descricao, 200) || null,
          m1: texto(i?.m1, 80) || null, m2: texto(i?.m2, 80) || null, m3: texto(i?.m3, 80) || null,
          id_familia: idFamilia, familia: idFamilia ? texto(i?.familia, 120) || null : null,
          curva: CURVAS.includes(String(i?.curva ?? "").toUpperCase()) ? String(i.curva).toUpperCase() : null,
          custo: item.custo, preco_original: item.preco_original, preco_programado: item.preco_programado,
          preco_retorno_definido: regra === "definido" ? r2(Number(item.preco_retorno_definido)) : null,
        });
      }
      if (recusados.length) return json({ erro: `nada foi salvo: ${recusados.length} produto(s) fora das regras`, recusados: recusados.slice(0, 200) });

      const dados = { store_id: storeId, nome, descricao: texto(c.descricao, 1000) || null, data_inicio: c.data_inicio, data_fim: c.data_fim, tipo_reajuste: tipo, regra_retorno: regra, updated_at: new Date().toISOString() };
      let id = String(c.id ?? "");
      if (id) {
        if (!UUID.test(id)) return json({ erro: "campanha invalida" }, 400);
        const { data: existente } = await service.from("overpricing_campanhas").select("id, store_id, status").eq("id", id).maybeSingle();
        if (!existente || existente.store_id !== storeId) return json({ erro: "campanha nao encontrada" }, 404);
        if (!["rascunho", "aguardando_aprovacao"].includes(existente.status)) return json({ erro: "so da para editar campanha em rascunho ou aguardando aprovacao" });
        const { error } = await service.from("overpricing_campanhas").update({ ...dados, status: "rascunho" }).eq("id", id);
        if (error) return json({ erro: error.message });
        await service.from("overpricing_itens").delete().eq("campanha_id", id);
      } else {
        const { data: nova, error } = await service.from("overpricing_campanhas").insert({ ...dados, status: "rascunho", responsavel: userId, responsavel_nome: autor.nome }).select("id").single();
        if (error || !nova) return json({ erro: error?.message ?? "nao foi possivel criar a campanha" });
        id = nova.id;
      }
      for (let k = 0; k < itens.length; k += 500) {
        const { error } = await service.from("overpricing_itens").insert(itens.slice(k, k + 500).map((x) => ({ ...x, campanha_id: id })));
        if (error) return json({ erro: `campanha salva, mas os produtos nao: ${error.message}`, campanha_id: id });
      }
      await auditar(storeId, { id, nome }, c.id ? "campanha_editada" : "campanha_criada", `${itens.length} produto(s), de ${c.data_inicio} a ${c.data_fim}`, { itens: itens.length, regra_retorno: regra, tipo_reajuste: tipo });
      return json({ ok: true, campanha_id: id, itens: itens.length });
    }

    // ---------- acoes sobre uma campanha ----------
    const campanhaId = String(body?.campanha_id ?? "");
    if (!UUID.test(campanhaId)) return json({ erro: "informe a campanha" }, 400);
    const { data: camp } = await service.from("overpricing_campanhas").select("id, store_id, nome, status, data_inicio, data_fim, regra_retorno, cancelado_em").eq("id", campanhaId).maybeSingle();
    if (!camp) return json({ erro: "campanha nao encontrada" }, 404);
    if (!(await temAcesso(camp.store_id))) return json({ erro: "sem acesso a esta loja" }, 403);
    const ref = { id: camp.id as string, nome: camp.nome as string };
    const agoraIso = new Date().toISOString();

    if (acao === "enviar_aprovacao") {
      if (camp.status !== "rascunho") return json({ erro: "so um rascunho pode ser enviado para aprovacao" });
      await service.from("overpricing_campanhas").update({ status: "aguardando_aprovacao", updated_at: agoraIso }).eq("id", camp.id);
      await auditar(camp.store_id, ref, "enviada_aprovacao", "campanha enviada para aprovacao");
      return json({ ok: true });
    }
    if (acao === "excluir") {
      if (camp.status !== "rascunho") return json({ erro: "so da para excluir rascunho" });
      await service.from("overpricing_campanhas").delete().eq("id", camp.id);
      await auditar(camp.store_id, null, "campanha_excluida", `rascunho "${camp.nome}" excluido`);
      return json({ ok: true });
    }
    if (acao === "conferir") {
      if (!STATUS_EM_ANDAMENTO.includes(camp.status)) return json({ erro: "a campanha nao esta em andamento" });
      const r = await processarCampanha(amb, camp.id, autor);
      return json(r.ok ? { ok: true, status: r.status, gravados: r.gravados } : { erro: r.erro, status: r.status });
    }

    // Daqui para baixo: so gestor da loja.
    if (!(await podeGerir(camp.store_id))) return json({ erro: "somente o gestor da loja pode aprovar, devolver, cancelar ou reprocessar" }, 403);

    if (acao === "devolver") {
      if (camp.status !== "aguardando_aprovacao") return json({ erro: "a campanha nao esta aguardando aprovacao" });
      await service.from("overpricing_campanhas").update({ status: "rascunho", updated_at: agoraIso }).eq("id", camp.id);
      await auditar(camp.store_id, ref, "devolvida", texto(body?.motivo, 300) || "campanha devolvida para ajuste");
      return json({ ok: true });
    }

    if (acao === "aprovar") {
      if (camp.status !== "aguardando_aprovacao") return json({ erro: "a campanha nao esta aguardando aprovacao" });
      const { hoje } = agoraBrasilia();
      if (camp.data_fim < hoje) return json({ erro: "a campanha ja terminou; ajuste as datas antes de aprovar" });
      const cfg = await carregarConfig(service, camp.store_id);
      if (cfg.modo_aplicacao === "lote" && !cfg.vr_usuario_lote) return json({ erro: "falta escolher o usuario do VR que recebe o lote desta loja (Configuracoes)" });
      if (!cfg.gravacao_habilitada) return json({ erro: "a gravacao no ERP ainda nao foi habilitada para esta loja (Configuracoes). Faca antes o teste com 1 produto" });
      if (cfg.modo_aplicacao === "vespera" && camp.data_fim <= hoje) return json({ erro: "nesta loja o preco troca na virada do dia: uma campanha que termina hoje nao chegaria a valer. Ajuste as datas" });
      const { data: conexao } = await service.from("store_vr_config").select("sistema, codigo_loja, api_url").eq("store_id", camp.store_id).maybeSingle();
      if (!conexao?.api_url || String(conexao.sistema ?? "VR").toUpperCase() !== "VR") return json({ erro: "o Overpricing so grava preco em lojas com VR Master conectado" });

      const { data: meus } = await service.from("overpricing_itens").select("codigo, custo, preco_original, preco_programado, preco_retorno_definido, descricao").eq("campanha_id", camp.id).limit(5000);
      if (!meus?.length) return json({ erro: "campanha sem produtos" });
      // As regras podem ter mudado depois que o rascunho foi salvo.
      const fora = (meus as any[]).map((i) => ({ i, m: recusaItem({ codigo: i.codigo, custo: numOuNulo(i.custo), preco_original: Number(i.preco_original), preco_programado: Number(i.preco_programado), preco_retorno_definido: numOuNulo(i.preco_retorno_definido) }, cfg, camp.regra_retorno) })).filter((x) => x.m);
      if (fora.length) return json({ erro: `${fora.length} produto(s) fora das regras atuais`, recusados: fora.slice(0, 100).map((x) => `${x.i.codigo} ${x.i.descricao ?? ""}: ${x.m}`) });

      // Bloqueio de campanhas conflitantes: mesmo produto, mesma loja, datas que se cruzam.
      const { data: outras } = await service.from("overpricing_campanhas").select("id, nome, data_inicio, data_fim").eq("store_id", camp.store_id).in("status", STATUS_EM_ANDAMENTO).neq("id", camp.id);
      const cruzadas = ((outras ?? []) as any[]).filter((o) => periodosCruzam(camp, o));
      if (cruzadas.length) {
        const codigos = new Set((meus as any[]).map((i) => String(i.codigo)));
        const { data: deles } = await service.from("overpricing_itens").select("campanha_id, codigo, status").in("campanha_id", cruzadas.map((o) => o.id)).not("status", "in", "(encerrado,erro,cancelado,conflito)").limit(20000);
        const choque = ((deles ?? []) as any[]).filter((d) => codigos.has(String(d.codigo)));
        if (choque.length) {
          const nomes = [...new Set(choque.map((d) => cruzadas.find((o) => o.id === d.campanha_id)?.nome))].join(", ");
          return json({ erro: `${new Set(choque.map((d) => d.codigo)).size} produto(s) ja estao em outra campanha no mesmo periodo: ${nomes}`, recusados: [...new Set(choque.map((d) => String(d.codigo)))].slice(0, 100) });
        }
      }
      await service.from("overpricing_campanhas").update({ status: "programada", aprovado_por: userId, aprovado_nome: autor.nome, aprovado_em: agoraIso, ultimo_erro: null, falhas_seguidas: 0, updated_at: agoraIso }).eq("id", camp.id);
      await auditar(camp.store_id, ref, "aprovada", `campanha aprovada: ${meus.length} produto(s), de ${camp.data_inicio} a ${camp.data_fim}`);
      return json({ ok: true });
    }

    if (acao === "cancelar") {
      if (!["rascunho", "aguardando_aprovacao", ...STATUS_EM_ANDAMENTO].includes(camp.status)) return json({ erro: "a campanha ja terminou" });
      if (["rascunho", "aguardando_aprovacao"].includes(camp.status)) {
        await service.from("overpricing_campanhas").update({ status: "cancelada", cancelado_por: userId, cancelado_em: agoraIso, updated_at: agoraIso }).eq("id", camp.id);
        await service.from("overpricing_itens").update({ status: "cancelado", encerrado_em: agoraIso }).eq("campanha_id", camp.id);
        await auditar(camp.store_id, ref, "cancelada", "campanha cancelada antes da aprovacao");
        return json({ ok: true, status: "cancelada" });
      }
      // Em andamento: marca o cancelamento e roda o motor, que retira da fila o que ainda nao foi
      // efetivado e envia o lote de retorno do que ja esta valendo (o preco volta quando alguem efetivar).
      const emAndamento = camp.status;
      await service.from("overpricing_campanhas").update({ status: emAndamento, cancelado_por: userId, cancelado_em: agoraIso, updated_at: agoraIso }).eq("id", camp.id);
      await auditar(camp.store_id, ref, "cancelada", texto(body?.motivo, 300) || "cancelamento antecipado com retorno dos precos");
      const r = await processarCampanha(amb, camp.id, autor);
      return json(r.ok ? { ok: true, status: r.status, gravados: r.gravados }
        : { ok: true, status: r.status ?? emAndamento, aviso: `cancelamento registrado, mas o ERP nao respondeu agora (${r.erro}). O Hub tenta de novo a cada hora.` });
    }

    if (acao === "tentar_de_novo") {
      if (["rascunho", "aguardando_aprovacao", "cancelada"].includes(camp.status)) return json({ erro: "nada para reprocessar nesta campanha" });
      const { data: parados } = await service.from("overpricing_itens").select("id, status").eq("campanha_id", camp.id).in("status", ["erro", "erro_retorno"]);
      for (const p of (parados ?? []) as any[]) {
        // Erro no retorno: volta a ser acompanhado como ativo (reenvia o lote de retorno). Erro no envio: volta para a fila do zero.
        const patch = p.status === "erro_retorno" ? { status: "ativo" } : { status: "pendente", programado_em: null };
        await service.from("overpricing_itens").update({ ...patch, tentativas: 0, encerrado_em: null, observacao: "recolocado na fila" }).eq("id", p.id);
      }
      await service.from("overpricing_campanhas").update({ status: camp.cancelado_em ? "encerrando" : "em_execucao", updated_at: agoraIso }).eq("id", camp.id);
      await auditar(camp.store_id, ref, "reprocessar", `${parados?.length ?? 0} produto(s) recolocado(s) na fila`);
      const r = await processarCampanha(amb, camp.id, autor);
      return json(r.ok ? { ok: true, status: r.status, gravados: r.gravados } : { erro: r.erro, status: r.status });
    }

    return json({ erro: "acao desconhecida" }, 400);
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
