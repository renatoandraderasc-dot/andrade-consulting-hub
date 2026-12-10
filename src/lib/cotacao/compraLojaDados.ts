// Leituras da loja para a Cotação da loja. Vendas vêm dos dias já salvos no Hub;
// o estoque dinâmico usa a mesma base da Gestão de Produtos (carregarBaseEstoque).
import { chamarRelatorio } from "@/lib/vrReport";
import { lerDiasSalvos, ontemIso } from "@/lib/hubDiario";
import { carregarBaseEstoque } from "@/lib/estoqueBase";
import { chaveCodigo, lerParametros, type ParametrosCompra } from "@/lib/cotacao/sugestao";
import { lerEmbalagem, tendenciaVendas, vendaPorDia } from "@/lib/cotacao/compraLoja";

export interface DadosLoja {
  /** Venda média por dia (28 dias até ontem), por código sem zeros à esquerda. */
  vendaDia: Map<string, number>;
  tendencia: Map<string, number>;
  /** Quantos dos 28 dias estavam salvos; a média usa só esses. */
  diasVenda: number;
  /** Estoque dinâmico só dos produtos em que ele foi calculado (compra − vendas). */
  dinamico: Map<string, number>;
}

export async function carregarDadosLoja(storeId: string): Promise<DadosLoja> {
  const d1 = ontemIso();
  const dias: string[] = [];
  for (let i = 27; i >= 0; i--) { const d = new Date(`${d1}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - i); dias.push(d.toISOString().slice(0, 10)); }
  const lidos = await lerDiasSalvos(storeId, "ranking_produtos", dias);
  const { porCodigo, dias: diasVenda } = vendaPorDia(lidos);
  const base = await carregarBaseEstoque(storeId).catch(() => null);
  const dinamico = new Map<string, number>();
  for (const cod of base?.calculados ?? []) { const v = base?.estoque.get(`c:${cod}`); if (v !== undefined) dinamico.set(cod, v); }
  return { vendaDia: porCodigo, tendencia: tendenciaVendas(lidos), diasVenda, dinamico };
}

export interface ParametrosLidos { parametros: Map<string, ParametrosCompra>; embalagem: Map<string, number>; aviso: string }

/** Parâmetros de compra do ERP (última compra, vendas, estoque), 150 produtos por consulta, uma por vez. */
export async function buscarParametrosCompra(storeId: string, codigos: string[], onProgresso?: (feitos: number, total: number) => void): Promise<ParametrosLidos> {
  const parametros = new Map<string, ParametrosCompra>();
  const embalagem = new Map<string, number>();
  const lista = [...new Set(codigos.map(chaveCodigo).filter(Boolean))];
  for (let i = 0; i < lista.length; i += 150) {
    onProgresso?.(i, lista.length);
    const r = await chamarRelatorio(storeId, "compra_parametros", { produtos: lista.slice(i, i + 150).join(",") }, { forcar: true });
    if (r.indisponivel) return { parametros, embalagem, aviso: "A ponte desta loja ainda não tem a consulta de parâmetros de compra; última compra e venda por semana ficam vazias." };
    if (r.offline || r.erro) return { parametros, embalagem, aviso: `Não foi possível buscar a última compra no sistema da loja${r.erro ? `: ${r.erro}` : " (loja sem conexão)"}.` };
    for (const l of r.dados as Record<string, unknown>[]) {
      const p = lerParametros(l);
      if (!p.codigo) continue;
      parametros.set(p.codigo, p);
      const emb = lerEmbalagem(l);
      if (emb) embalagem.set(p.codigo, emb);
    }
  }
  return { parametros, embalagem, aviso: "" };
}
