import { ALIAS_EAN, chamarRelatorio, pick } from "@/lib/vrReport";
import { carregarBaseCatalogo, normalizarCodigo } from "@/lib/catalogoProdutos";
import { lerDiasSalvos, ontemIso } from "@/lib/hubDiario";
import { dataInicioVendas, estoquePorEntrada, type EntradaProduto } from "@/lib/estoqueVendas";
import { lerVendasDesdePrimeiraEntrada } from "@/lib/estoqueDinamicoInventario";
import { num } from "@/lib/vrReport";

export interface BaseEstoque {
  estoque: Map<string, number>; ean: Map<string, string>;
  /** Códigos cujo estoque foi calculado (compra − vendas); os demais vieram do cadastro. */
  calculados: Set<string>;
}

/** Dias que podem ser buscados na loja quando ainda não estão salvos no Hub. */
const MAX_DIAS_NA_LOJA = 5;

async function lerDiasDeVenda(storeId: string, dias: string[]): Promise<Map<string, unknown[]>> {
  const salvos: Map<string, unknown[]> = await lerDiasSalvos(storeId, "ranking_produtos", dias);
  const faltam = dias.filter(d => !salvos.has(d));
  if (faltam.length > MAX_DIAS_NA_LOJA) return salvos;
  // Uma consulta por vez: pontes lentas caem com consultas paralelas.
  for (const dia of faltam) {
    const r = await chamarRelatorio(storeId, "ranking_produtos", { inicio: dia, fim: dia, limite: 200000 }).catch(() => null);
    if (!r || r.erro || r.offline || r.indisponivel || r.aviso || r.dados.length >= 200000) continue;
    salvos.set(dia, r.dados);
  }
  return salvos;
}

/**
 * Estoque por produto para as listas de produtos sem giro / em queda:
 * compras dos últimos 90 dias − vendas desde a primeira entrada do período até ontem (D-1).
 * Com a consulta vendas_desde_entrada na ponte, a loja já devolve essa soma numa chamada só.
 * Sem entrada no período ou sem vendas completas, usa o estoque do cadastro da loja.
 * Chaves: `c:<código sem zeros à esquerda>` e `e:<EAN>`.
 */
export async function carregarBaseEstoque(storeId: string): Promise<BaseEstoque> {
  const estoque = new Map<string, number>();
  const ean = new Map<string, string>();
  const calculados = new Set<string>();
  const d1 = ontemIso();
  const d = new Date(`${d1}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 89);
  const inicio = d.toISOString().slice(0, 10);

  const r = await chamarRelatorio(storeId, "estoque_dinamico", { inicio, fim: d1 }).catch(() => null);
  const entradas: EntradaProduto[] = [];
  const eanDoCodigo = new Map<string, string>();
  for (const linha of r?.dados ?? []) {
    const cod = normalizarCodigo(pick(linha, "codigo", "cod_produto", "id_produto"));
    const cb = String(pick(linha, ...ALIAS_EAN) ?? "").trim();
    if (cod && cb) { ean.set(cod, cb); eanDoCodigo.set(cod, cb); }
    if (!cod) continue;
    entradas.push({
      codigo: cod,
      data: dataInicioVendas(linha),
      qtd: pick(linha, "qtd_compra", "qtd_comprada", "quantidade_compra", "qtd_ultima_entrada"),
    });
  }
  // Consulta única da loja: primeira entrada do período e vendas desde ela. Sem ela, dia a dia.
  const primeira = entradas.length ? await lerVendasDesdePrimeiraEntrada(storeId, inicio, d1).catch(() => null) : null;
  const calculado = new Map<string, number>();
  const semConsulta: EntradaProduto[] = [];
  for (const e of entradas) {
    const p = primeira?.get(e.codigo);
    if (p && e.qtd !== undefined && e.qtd !== null && String(e.qtd).trim() !== "") calculado.set(e.codigo, num(e.qtd) - p.venda);
    else semConsulta.push(e);
  }
  if (!primeira) {
    for (const [cod, valor] of await estoquePorEntrada(semConsulta, d1, dias => lerDiasDeVenda(storeId, dias)).catch(() => new Map<string, number>())) calculado.set(cod, valor);
  }
  for (const [cod, valor] of calculado) {
    estoque.set(`c:${cod}`, valor);
    calculados.add(cod);
    const cb = eanDoCodigo.get(cod);
    if (cb) estoque.set(`e:${cb}`, valor);
  }

  for (const p of await carregarBaseCatalogo(storeId).catch(() => [])) {
    const cod = normalizarCodigo(p.codigo), cb = String(p.ean ?? "").trim();
    if (cod && cb && !ean.has(cod)) ean.set(cod, cb);
    if (p.estoque !== null && p.estoque !== undefined) {
      if (cod && !estoque.has(`c:${cod}`)) estoque.set(`c:${cod}`, p.estoque);
      if (cb && !estoque.has(`e:${cb}`)) estoque.set(`e:${cb}`, p.estoque);
    }
  }
  return { estoque, ean, calculados };
}
