// ============================================================
// enviar-cotacao-vr
// Grava a lista "Enviar para cotacao" (produtos_gestao_cotacoes) de uma
// loja/data na fila do coletor da Pre-Cotacao Fornecedor do VR Master
// (tabela precotacaofornecedorcoletor), pelo relatorio cotacao_coletor_enviar
// da ponte. O comprador importa no VR pela tela "Importacao de Item Coletor".
//
// Body: { store_id, mes: 'AAAA-MM-01', data_envio: 'AAAA-MM-DD' }
//
// NAO passa pelo vr-proxy: la uma falha devolve a ultima leitura em cache,
// o que aqui viraria um falso "enviado". Aqui so conta o que a ponte confirmou.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { hojeSaoPaulo, lerResposta, lotes, novaSenha, separarItens, type ItemCotacao } from "./lote.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const RELATORIO = "cotacao_coletor_enviar";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) =>
    new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ erro: "nao autenticado" }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsError || !claimsData?.claims) return json({ erro: "nao autorizado" }, 401);
    const userId = claimsData.claims.sub;

    const { store_id, mes, data_envio } = await req.json();
    const dataOk = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!store_id || !dataOk(mes) || !dataOk(data_envio)) return json({ erro: "informe store_id, mes e data_envio" }, 400);

    const service = createClient(supabaseUrl, serviceKey);
    const [{ data: roleRows }, { data: accessRows }] = await Promise.all([
      service.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
      service.from("user_store_access").select("id").eq("user_id", userId).eq("store_id", store_id).eq("approved", true),
    ]);
    if ((roleRows?.length ?? 0) === 0 && (accessRows?.length ?? 0) === 0) return json({ erro: "sem acesso a esta loja" }, 403);

    const { data: cfg } = await service.from("store_vr_config")
      .select("api_url, api_key, sistema, codigo_loja").eq("store_id", store_id).maybeSingle();
    if (!cfg?.api_url) return json({ erro: "loja sem conexao com o VR cadastrada" });
    if (String(cfg.sistema ?? "VR").toUpperCase() !== "VR") return json({ erro: "o envio para a cotacao so esta disponivel para lojas com VR Master" });
    const loja = Number(cfg.codigo_loja);
    if (!Number.isInteger(loja) || loja <= 0) return json({ erro: "loja sem codigo do VR cadastrado em Conexoes; o envio precisa dele para gravar na loja certa" });

    const { data: linhas, error: erroLista } = await service.from("produtos_gestao_cotacoes")
      .select("id, codigo, descricao, vr_senha, vr_data")
      .eq("store_id", store_id).eq("mes", mes).eq("data_envio", data_envio).order("id").limit(5000);
    if (erroLista) return json({ erro: "nao foi possivel ler a lista de cotacao" }, 500);
    if (!linhas?.length) return json({ erro: "nenhum produto nessa lista" });

    const { enviaveis, semCodigo } = separarItens(linhas as ItemCotacao[]);
    if (!enviaveis.size) return json({ erro: "nenhum produto da lista tem codigo do VR", sem_codigo: semCodigo.map((i) => i.descricao) });

    // Reenvio no mesmo dia reaproveita a senha (o SQL da ponte nao duplica); em outro dia gera nova.
    const hoje = hojeSaoPaulo();
    const anterior = (linhas as { vr_senha: number | null; vr_data: string | null }[]).find((l) => l.vr_senha && l.vr_data === hoje);
    let senha = anterior?.vr_senha ?? novaSenha();

    const codigos = [...enviaveis.keys()];
    const blocos = lotes(codigos);
    const gravados = new Set<number>(codigos);
    let inseridos = 0, jaExistiam = 0;
    const naoEncontrados: number[] = [];

    for (let b = 0; b < blocos.length; b++) {
      for (let tentativa = 0; ; tentativa++) {
        const r = await consultarRelatorioLoja({
          supabaseUrl, serviceKey, storeId: store_id, relatorio: RELATORIO, cfg, timeoutMs: 60000,
          params: { loja, senha, data: hoje, produtos: blocos[b].join(",") },
        });
        if (!r.ok) {
          const falta = /404|nao encontrado|nao existe|disponiveis/i.test(r.erro ?? "");
          return json({
            erro: falta
              ? "a ponte desta loja ainda nao tem a consulta cotacao_coletor_enviar instalada"
              : `o VR da loja nao confirmou a gravacao: ${r.erro ?? "sem resposta"}`,
            parcial: b > 0 ? `os primeiros ${b * 150} produtos ja estao na fila com a senha ${senha}; envie de novo para completar` : undefined,
          });
        }
        const resp = lerResposta(r.dados);
        if (!resp) return json({ erro: "resposta inesperada da ponte; nada foi confirmado" });
        // Senha ja usada nessa loja em outra data: so troca enquanto nada foi gravado com ela.
        if (resp.senha_em_uso > 0) {
          if (b > 0 || anterior || tentativa >= 5) return json({ erro: "nao foi possivel reservar uma senha livre no coletor do VR; tente novamente" });
          senha = novaSenha();
          continue;
        }
        inseridos += resp.inseridos; jaExistiam += resp.ja_existiam;
        for (const c of resp.nao_encontrados) { naoEncontrados.push(c); gravados.delete(c); }
        break;
      }
    }

    const ids = [...gravados].flatMap((c) => (enviaveis.get(c) ?? []).map((i) => i.id));
    let avisoRegistro: string | undefined;
    for (const grupo of lotes(ids, 200)) {
      const { error } = await service.from("produtos_gestao_cotacoes")
        .update({ vr_senha: senha, vr_data: hoje, vr_enviado_em: new Date().toISOString() }).in("id", grupo);
      if (error) avisoRegistro = "os produtos foram gravados no VR, mas o Hub nao conseguiu registrar o envio";
    }

    return json({
      ok: true, senha, data: hoje, loja, enviados: inseridos, ja_existiam: jaExistiam,
      nao_encontrados: naoEncontrados.flatMap((c) => (enviaveis.get(c) ?? []).map((i) => `${i.codigo} ${i.descricao}`)),
      sem_codigo: semCodigo.map((i) => i.descricao), aviso: avisoRegistro,
    });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
