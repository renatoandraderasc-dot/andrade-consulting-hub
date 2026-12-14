// Leituras da loja para a Cotação da loja. Tudo é consultado na hora no sistema da
// loja (forcar): nenhuma leitura guardada no Hub entra na tela.
import { chamarRelatorio, avisoRelatorio } from "@/lib/vrReport";
import { ontemIso, diasEntre } from "@/lib/hubDiario";
import { lerTransferencias } from "@/lib/transferencias";
import { mapearEstoque } from "@/lib/estoqueAtual";
import { estoquePorEntrada } from "@/lib/estoqueVendas";
import { montarLinhasCompra, resumirCompras, type LinhaCompra } from "@/lib/cotacao/compraLoja";

export const MAX_DIAS_CONSULTA = 120;

export interface ConsultaLoja {
  linhas: LinhaCompra[];
  inicio: string; fim: string;
  /** Dias do período usados na venda por dia (até ontem). */
  diasVenda: number;
  consultadoEm: string;
  avisos: string[];
}

const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Consulta compras, vendas e estoque no sistema da loja, um dia por vez (pontes lentas
 * caem com consultas longas ou paralelas). Qualquer dia que falhe interrompe a consulta:
 * um resultado parcial pareceria completo.
 */
export async function consultarLojaAoVivo(
  storeId: string, inicio: string, fim: string, passo: (pct: number, status: string) => void = () => {},
): Promise<ConsultaLoja> {
  const d1 = ontemIso();
  if (inicio > d1) throw new Error("Escolha um intervalo que comece até ontem: a venda por dia usa dias fechados.");
  const diasCompra = inicio === fim ? [inicio] : diasEntre(inicio, fim);
  // As vendas vão até ontem mesmo que o intervalo termine antes: o estoque dinâmico precisa delas.
  const diasTodos = inicio === d1 ? [d1] : diasEntre(inicio, d1);
  if (diasTodos.length > MAX_DIAS_CONSULTA) throw new Error(`Escolha um intervalo que comece há no máximo ${MAX_DIAS_CONSULTA} dias; a consulta é feita na loja, um dia por vez.`);
  const total = diasCompra.length + diasTodos.length + 2;
  let feitos = 0;
  const avanca = (status: string) => passo(Math.min(97, Math.round((feitos++ / total) * 100)), status);
  const falha = (r: { indisponivel: boolean; offline: boolean; erro: string | null; aviso?: string }, oque: string) => {
    const m = avisoRelatorio(r) || r.aviso;
    if (m) throw new Error(`${oque}: ${m}`);
  };

  const compras: unknown[] = [];
  for (const dia of diasCompra) {
    avanca(`Entradas de notas (compras) de ${dataBR(dia)}…`);
    const r = await chamarRelatorio(storeId, "analise_compras", { inicio: dia, fim: dia }, { forcar: true });
    falha(r, `Compras de ${dataBR(dia)}`);
    compras.push(...r.dados);
  }

  avanca("Transferências de saída entre lojas…");
  const transf = await lerTransferencias(storeId, inicio, fim, { forcar: true });

  const vendas = new Map<string, unknown[]>();
  for (const dia of diasTodos) {
    avanca(`Vendas por produto de ${dataBR(dia)}…`);
    const r = await chamarRelatorio(storeId, "ranking_produtos", { inicio: dia, fim: dia, limite: 200000 }, { forcar: true });
    falha(r, `Vendas de ${dataBR(dia)}`);
    vendas.set(dia, r.dados);
  }

  avanca("Estoque atual no sistema da loja…");
  const avisos: string[] = [];
  const est = await chamarRelatorio(storeId, "estoque_atual", {}, { forcar: true }).catch(() => null);
  const estoque = est && !avisoRelatorio(est) && !est.aviso ? mapearEstoque(est.dados) : null;
  if (!estoque?.size) avisos.push("O sistema da loja não respondeu à consulta de estoque atual; o estoque do sistema aparece só nos produtos com compra no período.");
  if (!transf.disponivel) avisos.push("Transferências entre lojas ainda não descontadas: o sistema desta loja não tem a consulta de saídas.");

  passo(98, "Calculando estoque dinâmico e sugestões…");
  const resumo = resumirCompras(compras, transf.saidas.map((t) => ({ codigo: t.codigo, qtd: t.qtd, valor: t.valor })));
  const dinamico = await estoquePorEntrada(
    [...resumo.values()].map((c) => ({ codigo: c.codigo, data: c.ultimaCompra, qtd: c.qtdCompra })), d1,
    async (dias) => new Map(dias.filter((d) => vendas.has(d)).map((d) => [d, vendas.get(d) as Record<string, unknown>[]])),
  );
  const noPeriodo = new Map([...vendas].filter(([d]) => d <= fim));
  return {
    linhas: montarLinhasCompra(resumo, noPeriodo, estoque?.size ? estoque : null, dinamico),
    inicio, fim, diasVenda: noPeriodo.size, consultadoEm: new Date().toISOString(), avisos,
  };
}
