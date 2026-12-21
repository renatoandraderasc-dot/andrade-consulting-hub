/**
 * Resumo em texto dos números de cada página do Book, enviado à IA, e a conferência de que os
 * textos devolvidos só citam números que estavam nesse resumo. Sem acesso a banco.
 */
import { fmtMargem } from "@/lib/formatoMargem";
import { moeda, pct, pctSinal, somarMeses } from "@/lib/carteira";
import {
  INDICADORES, acumuladoPorDepartamento, categoriasQueMaisVariaram, comparar, deptosDoMes, formatarValor,
  indicadoresDoMes, nomeMes, picPorDepartamento, produtosQueDeixaramDeVender,
  type FontesMes, type MetaPic, type ProdutoMes,
} from "@/lib/book";

export interface PaginaResumo { id: string; titulo: string; linhas: string[] }
export interface EntradaResumo {
  fontes: Record<string, FontesMes>;
  metasPic: MetaPic[];
  mapaSecoes: Record<string, string>;
  produtos?: { atual: ProdutoMes[]; anterior: ProdutoMes[] };
}

const variacaoTexto = (v: number | null) => (v == null ? "sem histórico" : pctSinal(v));

/** Uma entrada por página do book que tem dado no mês; página sem dado fica de fora. */
export function montarResumoBook(d: EntradaResumo, mes: string): PaginaResumo[] {
  const { fontes } = d;
  const mAnt = somarMeses(mes, -1), mAno = somarMeses(mes, -12);
  const a = indicadoresDoMes(fontes[mes]), b = indicadoresDoMes(fontes[mAnt]), c = indicadoresDoMes(fontes[mAno]);
  const out: PaginaResumo[] = [];

  const geral = INDICADORES.filter((i) => a[i.campo] != null)
    .map((i) => `${i.titulo}: ${formatarValor(i.tipo, a[i.campo]!, i.casas)} (contra o mês anterior: ${comparar(i, a[i.campo], b[i.campo]).texto}; contra o mesmo mês do ano anterior: ${comparar(i, a[i.campo], c[i.campo]).texto})`);
  if (geral.length) out.push({ id: "resumo", titulo: `Resumo de ${nomeMes(mes)}`, linhas: geral });

  for (const i of INDICADORES) {
    const atual = a[i.campo];
    if (atual == null) continue;
    const ref = (rotulo: string, m: string, base: number | null) => base == null
      ? `${rotulo} (${nomeMes(m)}): sem histórico`
      : `${rotulo} (${nomeMes(m)}): ${formatarValor(i.tipo, base, i.casas)}; mês atual contra este: ${comparar(i, atual, base).texto}`;
    out.push({
      id: i.id, titulo: i.titulo + (i.subirRuim ? " (quanto menor, melhor)" : ""),
      linhas: [`Mês atual (${nomeMes(mes)}): ${formatarValor(i.tipo, atual, i.casas)}`, ref("Mês anterior", mAnt, b[i.campo]), ref("Mesmo mês do ano anterior", mAno, c[i.campo])],
    });
  }

  const pic = picPorDepartamento(d.metasPic, fontes[mes], d.mapaSecoes);
  if (pic.length) {
    out.push({
      id: "pic", titulo: "PIC por departamento (meta de vendas)",
      linhas: pic.map((l) => `${l.departamento}: ${l.pct == null ? "realizado não sincronizado" : `${pct(l.pct)} da meta, ${moeda(l.realizado!)} realizados`} de ${moeda(l.meta)} de meta`),
    });
  }

  const acumulado = acumuladoPorDepartamento(fontes, mes);
  if (acumulado.length) {
    out.push({
      id: "departamentos", titulo: `Departamentos no acumulado de ${nomeMes(`${mes.slice(0, 4)}-01`)} a ${nomeMes(mes)}`,
      linhas: acumulado.map((l) => `${l.nome}: ${moeda(l.acumulado)} no acumulado (ano contra ano anterior: ${variacaoTexto(l.varAno)}; mês contra mês anterior: ${variacaoTexto(l.varMes)}; mês contra mesmo mês do ano anterior: ${variacaoTexto(l.varMesAno)})`),
    });
  }

  const deptos = [...deptosDoMes(fontes[mes]).values()].sort((x, y) => y.faturamento - x.faturamento);
  const anteriores = deptosDoMes(fontes[mAnt]);
  for (const dep of deptos) {
    const ind = indicadoresDoMes(fontes[mes], dep.chave);
    if (ind.faturamento == null) continue;
    const fat = INDICADORES[0];
    const linhas = [
      `Faturamento no mês: ${moeda(ind.faturamento)} (contra o mês anterior: ${comparar(fat, ind.faturamento, indicadoresDoMes(fontes[mAnt], dep.chave).faturamento).texto}; contra o mesmo mês do ano anterior: ${comparar(fat, ind.faturamento, indicadoresDoMes(fontes[mAno], dep.chave).faturamento).texto})`,
    ];
    if (a.faturamento) linhas.push(`Participação no faturamento da loja: ${pct((ind.faturamento / a.faturamento) * 100)}`);
    if (ind.margemPct != null) linhas.push(`Margem: ${fmtMargem(ind.margemPct)}`);
    if (ind.comprasVendasPct != null && ind.compras != null) linhas.push(`Compras contra vendas: ${pct(ind.comprasVendasPct)} (${moeda(ind.compras)} de compras)`);
    if (anteriores.get(dep.chave)) {
      const cats = categoriasQueMaisVariaram(dep.categorias, anteriores.get(dep.chave)!.categorias, 3);
      const lista = (itens: typeof cats.cresceram) => itens.map((x) => `${x.categoria} (${x.diferenca > 0 ? "+" : "−"}${moeda(Math.abs(x.diferenca))})`).join(", ");
      if (cats.cresceram.length) linhas.push(`Categorias que mais cresceram contra o mês anterior: ${lista(cats.cresceram)}`);
      if (cats.cairam.length) linhas.push(`Categorias que mais caíram contra o mês anterior: ${lista(cats.cairam)}`);
    }
    out.push({ id: `depto:${dep.chave}`, titulo: `Departamento ${dep.nome}`, linhas });
  }

  if (d.produtos?.atual.length && d.produtos.anterior.length) {
    const itens = produtosQueDeixaramDeVender(d.produtos.anterior, d.produtos.atual);
    out.push({
      id: "produtos", titulo: "Produtos que deixaram de vender (zeraram ou caíram mais da metade)",
      linhas: [
        `${itens.length.toLocaleString("pt-BR")} produtos, com ${moeda(itens.reduce((s, i) => s + i.vendaPerdida, 0))} de venda perdida estimada`,
        ...itens.slice(0, 10).map((i) => `${i.descricao || `Código ${i.codigo}`}${i.departamento ? ` (${i.departamento})` : ""}: de ${moeda(i.vendaAnterior)} para ${moeda(i.vendaAtual)}${i.estoque == null ? "" : `, estoque ${i.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`}`),
      ],
    });
  }
  return out;
}

export const resumoEmTexto = (paginas: PaginaResumo[]) =>
  paginas.map((p) => `### [${p.id}] ${p.titulo}\n${p.linhas.map((l) => `- ${l}`).join("\n")}`).join("\n\n");

/** Números escritos em um texto, no formato brasileiro (1.234,5), sem sinal nem unidade. */
export const numerosDe = (texto: string): string[] => texto.match(/\d+(?:\.\d{3})*(?:,\d+)?/g) || [];

/** Números de `texto` que não aparecem, escritos do mesmo jeito, em `resumo`. Vazio = texto aceito. */
export function numerosForaDoResumo(texto: string, resumo: string): string[] {
  const permitidos = new Set(numerosDe(resumo));
  return numerosDe(texto).filter((x) => !permitidos.has(x));
}

export interface RespostaIa { insights: { pagina: string; texto: string }[]; plano_de_acao: string[] }

/** Guarda só o que cita números do resumo e pertence a uma página enviada; conta o que foi descartado. */
export function conferirResposta(r: RespostaIa, paginas: PaginaResumo[]) {
  const resumo = resumoEmTexto(paginas);
  const ids = new Set(paginas.map((p) => p.id));
  const ok = (t: string) => t.trim() !== "" && numerosForaDoResumo(t, resumo).length === 0;
  const insights: Record<string, string> = {};
  let descartados = 0;
  for (const i of r.insights || []) {
    if (ids.has(i.pagina) && !insights[i.pagina] && ok(i.texto)) insights[i.pagina] = i.texto.trim();
    else descartados++;
  }
  const acoes = (r.plano_de_acao || []).map((x) => x.trim()).filter(ok).slice(0, 5);
  descartados += (r.plano_de_acao || []).length - acoes.length;
  return { insights, plano: acoes.map((x, i) => `${i + 1}. ${x}`).join("\n"), acoes: acoes.length, descartados };
}
