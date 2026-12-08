// Análise da cotação: quem ganhou cada produto e quem ganhou no geral.
// Regra: ganha o item quem deu o menor preço unitário. Preço igual = empate (os dois contam).

export interface EntradaItem { id: string; descricao: string; quantidade: number }
export interface EntradaFornecedor { convite_id: string; nome: string }
export interface EntradaPreco { convite_id: string; item_id: string; preco: number }

export interface ResultadoItem {
  item_id: string;
  precos: Map<string, number>;          // convite_id -> preço unitário
  menor: number | null;
  vencedores: string[];                  // convite_id(s) com o menor preço
  empate: boolean;
  segundo: number | null;                // segundo menor preço distinto
  maior: number | null;
  /** (maior preço − menor preço) × quantidade: quanto custa a mais comprar do mais caro. */
  diferenca: number;
}
export interface ResultadoFornecedor {
  convite_id: string; nome: string;
  itensCotados: number; itensGanhos: number; itensEmpatados: number;
  cotouTudo: boolean;
  totalCotado: number;                   // Σ preço × quantidade dos itens que cotou
  valorGanho: number;                    // Σ preço × quantidade dos itens que ganhou
}
export interface ResultadoGeral {
  itens: number; itensCotados: number; itensSemCotacao: number;
  /** Comprando cada produto de quem deu o menor preço. */
  totalMelhorCombinacao: number;
  /** Quem ganhou mais produtos (desempate: maior valor ganho). Vazio se ninguém cotou. */
  maisItens: ResultadoFornecedor | null;
  /** Menor total entre os que cotaram TODOS os produtos; null se ninguém cotou tudo. */
  menorTotal: ResultadoFornecedor | null;
  /** Quanto se economiza dividindo a compra pelos vencedores em vez de comprar tudo do menorTotal. */
  economiaDividindo: number | null;
}

const arred = (v: number) => Math.round(v * 100) / 100;

export function analisarCotacao(itens: EntradaItem[], fornecedores: EntradaFornecedor[], precos: EntradaPreco[]) {
  const validos = new Set(fornecedores.map((f) => f.convite_id));
  const porItemMapa = new Map<string, Map<string, number>>(itens.map((i) => [i.id, new Map()]));
  for (const p of precos) {
    if (!validos.has(p.convite_id) || !(Number(p.preco) > 0)) continue;
    porItemMapa.get(p.item_id)?.set(p.convite_id, Number(p.preco));
  }

  const porItem: ResultadoItem[] = itens.map((item) => {
    const mapa = porItemMapa.get(item.id)!;
    const valores = [...new Set(mapa.values())].sort((a, b) => a - b);
    const menor = valores[0] ?? null;
    const vencedores = menor === null ? [] : [...mapa].filter(([, v]) => v === menor).map(([c]) => c);
    const maior = valores.length ? valores[valores.length - 1] : null;
    return {
      item_id: item.id, precos: mapa, menor, vencedores, empate: vencedores.length > 1,
      segundo: valores[1] ?? null, maior,
      diferenca: menor !== null && maior !== null ? arred((maior - menor) * item.quantidade) : 0,
    };
  });

  const qtd = new Map(itens.map((i) => [i.id, i.quantidade]));
  const porFornecedor: ResultadoFornecedor[] = fornecedores.map((f) => {
    let itensCotados = 0, itensGanhos = 0, itensEmpatados = 0, totalCotado = 0, valorGanho = 0;
    for (const r of porItem) {
      const preco = r.precos.get(f.convite_id);
      if (preco === undefined) continue;
      const valor = preco * (qtd.get(r.item_id) ?? 1);
      itensCotados++; totalCotado += valor;
      if (r.vencedores.includes(f.convite_id)) { itensGanhos++; valorGanho += valor; if (r.empate) itensEmpatados++; }
    }
    return { convite_id: f.convite_id, nome: f.nome, itensCotados, itensGanhos, itensEmpatados, cotouTudo: itens.length > 0 && itensCotados === itens.length, totalCotado: arred(totalCotado), valorGanho: arred(valorGanho) };
  }).sort((a, b) => b.itensGanhos - a.itensGanhos || b.valorGanho - a.valorGanho || a.nome.localeCompare(b.nome, "pt-BR"));

  const itensCotados = porItem.filter((r) => r.menor !== null).length;
  const totalMelhorCombinacao = arred(porItem.reduce((s, r) => s + (r.menor ?? 0) * (qtd.get(r.item_id) ?? 1), 0));
  const maisItens = porFornecedor.find((f) => f.itensGanhos > 0) ?? null;
  const menorTotal = porFornecedor.filter((f) => f.cotouTudo).sort((a, b) => a.totalCotado - b.totalCotado || a.nome.localeCompare(b.nome, "pt-BR"))[0] ?? null;
  const geral: ResultadoGeral = {
    itens: itens.length, itensCotados, itensSemCotacao: itens.length - itensCotados,
    totalMelhorCombinacao, maisItens, menorTotal,
    economiaDividindo: menorTotal ? arred(menorTotal.totalCotado - totalMelhorCombinacao) : null,
  };
  return { porItem, porFornecedor, geral };
}
