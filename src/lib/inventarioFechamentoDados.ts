// Leituras e gravações do fechamento do Inventário de 31/12: inventário salvo das outras lojas da
// empresa (nunca consulta a loja: só o que já está no Hub) e o controle mensal do crédito.
import { supabase } from "@/integrations/supabase/client";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { lerApoio, type ApoioFiscal } from "@/lib/pricingTributario";
import { lerNotas, type NotasPorProduto } from "@/lib/inventarioAbertura";
import { controleVazio, lerControle, type ControleCredito } from "@/lib/inventarioFechamento";

export interface LeituraSalva {
  bruto: unknown[];
  apoio: Partial<ApoioFiscal>;
  /** null = a leitura das notas de compra dessa loja não está salva */
  notas: NotasPorProduto | null;
  lidoEm: string | null;
}

/** Inventário de uma loja como está salvo no Hub para a data; null quando não há leitura salva. */
export async function lerInventarioSalvo(storeId: string, dia: string): Promise<LeituraSalva | null> {
  const modo = { apenasSalvos: true };
  const { data: c } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle();
  const parametros = { loja: (c as { codigo_loja?: string | null } | null)?.codigo_loja || 0, data: dia };
  const r = await chamarRelatorio(storeId, "inventario_abertura", parametros, modo);
  if (avisoRelatorio(r) || !r.dados.length) return null;
  const apoio: Partial<ApoioFiscal> = {};
  const pc = await chamarRelatorio(storeId, "pricing_tributario_piscofins", {}, modo);
  if (!avisoRelatorio(pc) && pc.dados.length) apoio.pisCofins = lerApoio(pc.dados);
  const n = await chamarRelatorio(storeId, "pricing_tributario_ncm", {}, modo);
  if (!avisoRelatorio(n) && n.dados.length) apoio.ncm = lerApoio(n.dados);
  const nt = await chamarRelatorio(storeId, "inventario_notas", parametros, modo);
  return { bruto: r.dados, apoio, notas: avisoRelatorio(nt) ? null : lerNotas(nt.dados, apoio.pisCofins), lidoEm: r.atualizadoEm ?? null };
}

/** Lojas do mesmo grupo cadastrado no Hub (store_group_members), sem a própria loja e sem a loja-grupo. */
export async function lojasDoMesmoGrupo(storeId: string): Promise<string[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any).from("store_group_members").select("group_store_id, member_store_id");
    const linhas = (Array.isArray(data) ? data : []) as { group_store_id: string; member_store_id: string }[];
    const grupos = new Set(linhas.filter((l) => l.member_store_id === storeId).map((l) => l.group_store_id));
    return [...new Set(linhas.filter((l) => grupos.has(l.group_store_id) && l.member_store_id !== storeId).map((l) => l.member_store_id))];
  } catch { return []; }
}

// ---------------------------------------------------------------- controle mensal

const chaveControle = (storeId: string) => `inventario_credito_controle:${storeId}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabelaControle = () => (supabase as any).from("inventario_credito_controle");

export interface ControleLido { controle: ControleCredito; salvoEm: string | null; origem: "hub" | "navegador" | "novo" }

/** Controle da loja: o do Hub; sem ele (ou sem a tabela), o que estiver guardado neste navegador. */
export async function carregarControle(storeId: string): Promise<ControleLido> {
  try {
    const { data, error } = await tabelaControle().select("controle, updated_at").eq("store_id", storeId).maybeSingle();
    if (!error && data?.controle) return { controle: lerControle(data.controle), salvoEm: data.updated_at ?? null, origem: "hub" };
  } catch { /* tabela ainda não publicada */ }
  try {
    const local = JSON.parse(localStorage.getItem(chaveControle(storeId)) ?? "null");
    if (local?.controle) return { controle: lerControle(local.controle), salvoEm: local.salvoEm ?? null, origem: "navegador" };
  } catch { /* navegador sem armazenamento */ }
  return { controle: controleVazio(), salvoEm: null, origem: "novo" };
}

/** Grava no Hub; se a tabela ainda não existir, guarda neste navegador e avisa pelo retorno. */
export async function salvarControle(storeId: string, controle: ControleCredito, userId: string | null | undefined): Promise<{ origem: "hub" | "navegador"; salvoEm: string; erro?: string }> {
  const salvoEm = new Date().toISOString();
  let erro = "";
  try {
    const { error } = await tabelaControle().upsert({ store_id: storeId, controle, updated_at: salvoEm, updated_by: userId ?? null }, { onConflict: "store_id" });
    if (!error) {
      try { localStorage.removeItem(chaveControle(storeId)); } catch { /* sem armazenamento */ }
      return { origem: "hub", salvoEm };
    }
    erro = error.message ?? String(error);
  } catch (e) { erro = e instanceof Error ? e.message : String(e); }
  try { localStorage.setItem(chaveControle(storeId), JSON.stringify({ controle, salvoEm })); } catch { /* sem armazenamento */ }
  return { origem: "navegador", salvoEm, erro };
}
