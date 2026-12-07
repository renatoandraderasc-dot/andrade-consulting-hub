// ============================================================
// Abertura de compras x vendas por TODOS os departamentos.
//
// Algumas pontes (padrao DIRECTOR) publicam compras_vendas_periodo
// ja agrupado em poucos departamentos (ACOUGUE / PADARIA /
// HORTIFRUTI / OUTROS). Quando detectamos esse agrupamento,
// remontamos a abertura completa no front:
//   - compras por departamento -> estoque_dinamico (valor_comprado)
//   - vendas/custo por departamento -> ranking_produtos (secao)
// Nada e gravado; tudo roda sob acao do usuario.
// ============================================================
import { chamarRelatorio, type RelatorioResultado } from "@/lib/vrReport";
import { lerRelatorioSalvo, diasEntre, agregarDias } from "@/lib/hubDiario";
import { abrirDepartamentoOutros, mercadologicoNivel1 } from "@/lib/mercadologico";

/** Product detail can exceed the bridge timeout for a whole month. Keep
 * complete saved periods, otherwise request one day at a time, never partial totals. */
export async function consultarProdutosCompras(
  storeId: string, inicio: string, fim: string,
  progresso?: (feitos: number, total: number) => void,
): Promise<RelatorioResultado> {
  const params = { inicio, fim, limite: 200000 };
  const consultar = async (relatorio: string): Promise<RelatorioResultado> => {
    const salvo = await lerRelatorioSalvo(storeId, relatorio, params);
    if (salvo) return { dados: salvo.dados, atualizadoEm: salvo.atualizadoEm, doCache: true, erro: null, offline: false, indisponivel: false };
    const dias = diasEntre(inicio, fim);
    const resultados: RelatorioResultado[] = [];
    for (const [indice, dia] of dias.entries()) {
      progresso?.(indice, dias.length);
      const r = await chamarRelatorio(storeId, relatorio, { ...params, inicio: dia, fim: dia });
      if (r.erro || r.offline || r.indisponivel || r.aviso) return { ...r, dados: [] };
      if (r.dados.length >= params.limite) return { ...r, dados: [], erro: `A consulta de ${dia} veio incompleta. Tente novamente com um período menor.` };
      resultados.push(r);
      progresso?.(indice + 1, dias.length);
    }
    return {
      dados: agregarDias(resultados.map(r => r.dados)), erro: null, offline: false, indisponivel: false,
      doCache: resultados.every(r => r.doCache),
      atualizadoEm: resultados.map(r => r.atualizadoEm).filter(Boolean).sort().pop() ?? null,
    };
  };
  const principal = await consultar("compras_vendas_produto");
  if (principal.indisponivel || (!principal.dados.length && !principal.erro && !principal.offline && !principal.aviso)) {
    return consultar("vendas_hierarquia_periodo");
  }
  return principal;
}

export interface LinhaComprasVendas {
  departamento: string;
  venda: number;
  cmv: number;
  compra: number;
  qtde_compra: number;
  volume: number;
}

const dep = (v: unknown) => String(v ?? "").trim().toUpperCase();

/** true quando a ponte devolveu tudo colapsado num balde "OUTROS" */
export function comprasAgrupadas(linhas: any[]): boolean {
  const nomes = new Set(
    linhas.map((l) => mercadologicoNivel1(l)),
  );
  return nomes.has("OUTROS");
}

/**
 * Abre o balde "OUTROS" pelos departamentos reais do ranking de produtos,
 * rateando os valores OFICIAIS de compra/venda/CMV da propria linha OUTROS
 * pelo peso de venda de cada departamento. O total fica identico ao do ERP.
 * Nunca zera compras: se o ranking falhar, devolve null (mantem as linhas base).
 */
export async function detalharComprasVendas(
  storeId: string,
  inicio: string,
  fim: string,
  base: any[] = [],
): Promise<any[] | null> {
  if (!base.length) return null;
  const vendas = await chamarRelatorio(storeId, "ranking_produtos", { inicio, fim, limite: 200000 })
    .catch(() => ({ dados: [] as any[] }));
  const abertas = abrirDepartamentoOutros(base, vendas.dados ?? []);
  return abertas === base ? null : abertas;
}
