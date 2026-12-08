// ============================================================
// criar-pedido-vr
// Grava um pedido aprovado da Cotacao de Fornecedores (cotacao_pedidos) como
// Pedido de Compra no VR Master, pelo relatorio pedido_compra_criar da ponte,
// e guarda no Hub o numero do pedido criado.
//
// Body: { pedido_id, entrega: 'AAAA-MM-DD', comprador, usuario, situacao?: 1 (digitado) | 2 (finalizado) }
//
// NAO passa pelo vr-proxy (la uma falha devolve leitura antiga em cache).
// A consulta da ponte usa uma marca (ref) na observacao: repetir a chamada
// devolve o mesmo pedido em vez de criar outro.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { codigoVr, dataValida, hojeSaoPaulo, lerResposta, montarItens, refPedido } from "./pedido.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
// situacaopedido do VR: 0 DIGITANDO, 1 DIGITADO, 2 FINALIZADO.
// Padrao DIGITADO: o comprador confere e finaliza no proprio VR.
const SITUACOES = [1, 2];
const SITUACAO_PADRAO = 1;

interface PedidoHub {
  erp_pedido: string | null;
  convite: { fornecedor: { nome: string; codigo_erp: string | null } | null } | null;
  cotacao: { store_id: string; titulo: string } | null;
  itens: { quantidade: number; preco: number; item: { codigo: string; descricao: string } | null }[] | null;
}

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

    const body = await req.json();
    const pedidoId = String(body?.pedido_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(pedidoId)) return json({ erro: "informe o pedido" }, 400);
    if (!dataValida(body?.entrega) || body.entrega < hojeSaoPaulo()) return json({ erro: "informe uma data de entrega de hoje em diante" }, 400);
    const comprador = codigoVr(body?.comprador);
    const usuario = codigoVr(body?.usuario);
    if (comprador === null || usuario === null) return json({ erro: "informe o codigo do comprador e do usuario no VR" }, 400);
    const situacao = body?.situacao === undefined ? SITUACAO_PADRAO : Number(body.situacao);
    if (!SITUACOES.includes(situacao)) return json({ erro: "situacao invalida" }, 400);

    const service = createClient(supabaseUrl, serviceKey);
    const { data: pedido } = await service.from("cotacao_pedidos")
      .select("id, cotacao_id, erp_pedido, convite:cotacao_convites(fornecedor:cotacao_fornecedores(nome, codigo_erp)), cotacao:cotacoes(store_id, titulo), itens:cotacao_pedido_itens(quantidade, preco, item:cotacao_itens(codigo, descricao))")
      .eq("id", pedidoId).maybeSingle();
    const p = pedido as unknown as PedidoHub | null;
    if (!p?.cotacao?.store_id) return json({ erro: "pedido nao encontrado" }, 404);
    const storeId = p.cotacao.store_id;

    const [{ data: roleRows }, { data: accessRows }] = await Promise.all([
      service.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
      service.from("user_store_access").select("id").eq("user_id", userId).eq("store_id", storeId).eq("approved", true),
    ]);
    if ((roleRows?.length ?? 0) === 0 && (accessRows?.length ?? 0) === 0) return json({ erro: "sem acesso a esta loja" }, 403);
    if (p.erp_pedido) return json({ ok: true, pedido: p.erp_pedido, ja_existia: true });

    const { data: cfg } = await service.from("store_vr_config")
      .select("api_url, api_key, sistema, codigo_loja").eq("store_id", storeId).maybeSingle();
    if (!cfg?.api_url) return json({ erro: "loja sem conexao com o VR cadastrada" });
    if (String(cfg.sistema ?? "VR").toUpperCase() !== "VR") return json({ erro: "a criacao do pedido no sistema so esta disponivel para lojas com VR Master" });
    const loja = codigoVr(cfg.codigo_loja);
    if (loja === null) return json({ erro: "loja sem codigo do VR cadastrado em Conexoes" });

    const nomeFornecedor = String(p.convite?.fornecedor?.nome ?? "fornecedor");
    const fornecedor = codigoVr(p.convite?.fornecedor?.codigo_erp);
    if (fornecedor === null) return json({ erro: `cadastre o codigo do fornecedor no ERP para ${nomeFornecedor} (Cotacao > Fornecedores) antes de criar o pedido` });

    const itens = montarItens((p.itens ?? []).map((i) => ({ codigo: String(i.item?.codigo ?? ""), descricao: String(i.item?.descricao ?? ""), quantidade: Number(i.quantidade), preco: Number(i.preco) })));
    if (itens.recusados.length) return json({ erro: `ha produtos sem codigo do VR neste pedido; nada foi gravado: ${itens.recusados.slice(0, 5).join("; ")}`, recusados: itens.recusados });
    if (!itens.quantidade) return json({ erro: "pedido sem itens" });

    const registrarErro = (texto: string) => service.from("cotacao_pedidos").update({ erp_erro: texto.slice(0, 300) }).eq("id", pedidoId);
    const ref = refPedido(pedidoId);
    const r = await consultarRelatorioLoja({
      supabaseUrl, serviceKey, storeId, relatorio: "pedido_compra_criar", cfg, timeoutMs: 60000,
      params: { loja, fornecedor, comprador, usuario, situacao, entrega: body.entrega, ref, itens: itens.texto },
    });
    if (!r.ok) {
      const falta = /404|nao encontrado|nao existe|disponiveis/i.test(r.erro ?? "");
      const erro = falta ? "a ponte desta loja ainda nao tem a consulta pedido_compra_criar instalada" : `o VR nao confirmou a gravacao: ${r.erro ?? "sem resposta"}`;
      if (!falta) await registrarErro(`${erro}. Tente de novo: o mesmo pedido nao e criado duas vezes.`);
      return json({ erro });
    }
    const resp = lerResposta(r.dados);
    if (!resp) { await registrarErro("resposta inesperada da ponte"); return json({ erro: "resposta inesperada da ponte; nada foi confirmado" }); }
    if (!resp.idPedido) {
      const erro = !resp.fornecedorExiste ? `o fornecedor de codigo ${fornecedor} nao existe no VR desta loja`
        : resp.recusados.length ? `produtos nao encontrados no VR, nada foi gravado: ${resp.recusados.slice(0, 8).join(", ")}`
        : "o VR recusou o pedido (confira a data de entrega)";
      await registrarErro(erro);
      return json({ erro, recusados: resp.recusados });
    }

    const { error: erroRegistro } = await service.from("cotacao_pedidos")
      .update({ erp_pedido: String(resp.idPedido), erp_enviado_em: new Date().toISOString(), erp_erro: null }).eq("id", pedidoId);
    return json({
      ok: true, pedido: String(resp.idPedido), ja_existia: resp.jaExistia, itens: resp.jaExistia ? itens.quantidade : resp.itensGravados, total: resp.total,
      aviso: erroRegistro ? `o pedido ${resp.idPedido} foi criado no VR, mas o Hub nao conseguiu registrar o numero` : undefined,
    });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
