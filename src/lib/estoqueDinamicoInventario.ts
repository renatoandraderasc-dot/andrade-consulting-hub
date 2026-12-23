// Estoque dinâmico para o Inventário de 31/12: compra do período menos as vendas desde a última
// entrada de cada produto, até ontem (D-1).
// A conta precisa das vendas de TODOS os dias desde a entrada. A loja soma essas vendas numa
// consulta só (vendas_desde_entrada). Enquanto a ponte não tiver essa consulta, vale o caminho
// antigo: os dias que faltam no Hub são buscados na loja, um por vez, e ficam salvos.
// A regra é a mesma nos dois caminhos: compra e última entrada vêm da consulta estoque_dinamico.
import { supabase } from "@/integrations/supabase/client";
import { chamarRelatorio, num, pick } from "@/lib/vrReport";
import { lerDiasSalvos, ontemIso } from "@/lib/hubDiario";
import { estoquePorEntrada, type EntradaProduto } from "@/lib/estoqueVendas";

export interface ResultadoDinamico {
  /** estoque dinâmico por código (sem zeros à esquerda), só dos produtos calculados */
  estoque: Map<string, number>;
  /** produtos com entrada no período */
  comEntrada: number;
  /** dias de venda que a loja não devolveu; produtos com entrada até esses dias ficam sem cálculo */
  diasSemLeitura: string[];
  /** período de compras considerado */
  inicio: string;
  fim: string;
  /** true quando as vendas vieram somadas da loja numa consulta só */
  consultaUnica?: boolean;
  /** produtos cuja data de entrada a consulta única não devolveu; ficam com o estoque do sistema */
  semVendaLida?: number;
}

const diaIso = (v: unknown) => { const s = String(v ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
const somarDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const LIMITE = 200000;
const semZeros = (v: unknown) => { const s = String(v ?? "").trim(); return s.replace(/^0+/, "") || s; };
/** Abaixo disso a consulta única não bate com as entradas da loja e não é usada. */
const MINIMO_ENCONTRADO = 0.9;

/**
 * Vendas desde a entrada somadas pela loja, numa consulta só: uma linha por produto e data de
 * entrada. Devolve null quando a ponte ainda não tem a consulta, quando ela falha ou quando as
 * datas não batem com as entradas (aí vale o caminho dia a dia).
 */
async function estoquePelaConsultaUnica(
  storeId: string, entradas: EntradaProduto[], inicio: string, fim: string,
): Promise<{ estoque: Map<string, number>; semVendaLida: number } | null> {
  const { data: cfg } = await supabase.from("store_vr_config").select("codigo_loja").eq("store_id", storeId).maybeSingle();
  const loja = (cfg as { codigo_loja?: string | null } | null)?.codigo_loja || 0;
  const r = await chamarRelatorio(storeId, "vendas_desde_entrada", { loja, inicio, fim }).catch(() => null);
  if (!r || r.erro || r.offline || r.indisponivel || r.aviso || !r.dados.length) return null;
  const vendido = new Map<string, number>();
  for (const l of r.dados) {
    const cod = semZeros(pick(l, "codigo", "id_produto", "codproduto"));
    const data = diaIso(pick(l, "data_entrada", "data", "ultima_compra"));
    if (cod && data) vendido.set(`${cod}|${data}`, num(pick(l, "qtd_venda", "quantidade", "volume")));
  }
  const estoque = new Map<string, number>();
  let validas = 0;
  for (const e of entradas) {
    if (e.qtd === undefined || e.qtd === null || String(e.qtd).trim() === "") continue;
    validas += 1;
    const cod = semZeros(e.codigo);
    const venda = vendido.get(`${cod}|${e.data}`);
    if (venda !== undefined) estoque.set(cod, num(e.qtd) - venda);
  }
  if (!validas || estoque.size < validas * MINIMO_ENCONTRADO) return null;
  return { estoque, semVendaLida: validas - estoque.size };
}

/** Períodos de compra oferecidos na tela, em dias até ontem. */
export const PERIODOS_DINAMICO = [30, 60, 90, 180, 365] as const;
export const PERIODO_DINAMICO_PADRAO = 90;
export const periodoValido = (v: unknown): number => (PERIODOS_DINAMICO as readonly number[]).includes(Number(v)) ? Number(v) : PERIODO_DINAMICO_PADRAO;

export async function carregarEstoqueDinamicoInventario(
  storeId: string,
  opcoes: { aoProgredir?: (feitos: number, total: number) => void; continua?: () => boolean; d1?: string; dias?: number } = {},
): Promise<ResultadoDinamico> {
  const continua = opcoes.continua ?? (() => true);
  const fim = opcoes.d1 ?? ontemIso();
  const periodo = periodoValido(opcoes.dias);
  const inicio = somarDias(fim, -(periodo - 1));
  const r = await chamarRelatorio(storeId, "estoque_dinamico", { inicio, fim });
  if (r.erro || r.offline || r.indisponivel) throw new Error(r.erro || "A loja não respondeu à consulta de estoque dinâmico.");

  const entradas: EntradaProduto[] = [];
  let primeira = fim;
  for (const linha of r.dados) {
    const codigo = String(pick(linha, "codigo", "cod_produto", "id_produto") ?? "").trim();
    const data = diaIso(pick(linha, "ultima_compra", "data_ultima_compra", "dt_ultima_compra", "ultima_entrada"));
    if (!codigo || !data) continue;
    entradas.push({ codigo, data, qtd: pick(linha, "qtd_compra", "qtd_comprada", "quantidade_compra", "qtd_ultima_entrada") });
    if (data < primeira) primeira = data;
  }
  const vazio = { estoque: new Map<string, number>(), comEntrada: entradas.length, diasSemLeitura: [], inicio, fim };
  if (!entradas.length) return vazio;

  const unica = await estoquePelaConsultaUnica(storeId, entradas, inicio, fim);
  if (!continua()) return vazio;
  if (unica) return { estoque: unica.estoque, comEntrada: entradas.length, diasSemLeitura: [], inicio, fim, consultaUnica: true, semVendaLida: unica.semVendaLida };

  const dias: string[] = [];
  for (let d = primeira < inicio ? inicio : primeira; d <= fim && dias.length < periodo; d = somarDias(d, 1)) dias.push(d);
  const salvos = new Map<string, unknown[]>(await lerDiasSalvos(storeId, "ranking_produtos", dias));
  // Dia salvo sem nenhuma venda pode ser leitura que falhou: confere de novo na loja.
  const buscar = dias.filter((d) => !salvos.has(d) || (salvos.get(d)?.length ?? 0) === 0);
  let feitos = 0;
  opcoes.aoProgredir?.(0, buscar.length);
  for (const dia of buscar) {
    if (!continua()) return vazio;
    // Uma consulta por vez: pontes lentas caem com consultas paralelas.
    const v = await chamarRelatorio(storeId, "ranking_produtos", { inicio: dia, fim: dia, limite: LIMITE }, { forcar: true }).catch(() => null);
    if (v && !v.erro && !v.offline && !v.indisponivel && !v.aviso && v.dados.length < LIMITE) salvos.set(dia, v.dados);
    else salvos.delete(dia);
    opcoes.aoProgredir?.(++feitos, buscar.length);
  }
  const estoque = await estoquePorEntrada(entradas, fim, async (pedidos) => new Map(pedidos.filter((d) => salvos.has(d)).map((d) => [d, salvos.get(d)!])));
  return { estoque, comEntrada: entradas.length, diasSemLeitura: dias.filter((d) => !salvos.has(d)), inicio, fim };
}

