// Estoque dinâmico para o Inventário de 31/12: compra do período menos as vendas desde a última
// entrada de cada produto, até ontem (D-1).
// A conta precisa das vendas de TODOS os dias desde a entrada. As telas que carregam sozinhas só
// usam os dias já salvos no Hub (e desistem quando faltam muitos); aqui a pessoa escolheu a opção,
// então os dias que faltam são buscados na loja, um por vez, e ficam salvos para a próxima vez.
import { chamarRelatorio, pick } from "@/lib/vrReport";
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
}

const diaIso = (v: unknown) => { const s = String(v ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
const somarDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const LIMITE = 200000;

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

