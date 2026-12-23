import { supabase } from "@/integrations/supabase/client";
import type { GrupoCarga, PedidoCarga } from "@/lib/storeSync";

// ============================================================
// "Dados do cliente" (Conexões e Dados): what the Hub holds for one
// store, month by month, and the request of a historical load.
// Pure helpers here; the reading comes from the admin-only database
// function admin_dados_loja, which never returns report contents.
// ============================================================

export interface RelatorioMes {
  relatorio: string;
  /** AAAA-MM; null para cadastros sem data */
  mes: string | null;
  dias: number;
  dias_vazios: number;
  periodos: number;
  periodo_inicio: string | null;
  periodo_fim: string | null;
  linhas: number;
  atualizado_em: string | null;
}
export interface DadosCliente {
  relatorios: RelatorioMes[];
  metas: { mes: string; dias_meta: number; dias_realizado: number; departamentos: number }[];
  mensal: { mes: string; faturamento: number | null; meta_faturamento: number | null; atualizado_em: string | null }[];
  compras: { mes: string; departamentos: number; atualizado_em: string | null }[];
  book: { mes: string; departamentos: number; atualizado_em: string | null }[];
  lancamentos: { mes: string; lancamentos: number; atualizado_em: string | null }[];
}

export interface PreviaExclusao { leituras: number; linhas: number; token: string }

/** Delete whole saved readings only; never split an ERP total across dates. */
export function pedidoExclusao(de: string, ate: string, relatorio: string) {
  const mesValido = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  if (!mesValido(de) || !mesValido(ate) || de > ate) throw new Error("Informe um período válido para apagar.");
  const meses = (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5)) - Number(de.slice(5)) + 1;
  if (meses > 12) throw new Error("Apague até 12 meses por vez.");
  if (!relatorio.trim() || relatorio.length > 100) throw new Error("Escolha o relatório a apagar.");
  const [a, m] = ate.split("-").map(Number);
  return { p_relatorio: relatorio, p_inicio: `${de}-01`, p_fim: `${ate}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}` };
}

export async function lerDadosCliente(storeId: string): Promise<DadosCliente> {
  const { data, error } = await supabase.rpc("admin_dados_loja", { p_store: storeId });
  if (error) throw new Error("Não foi possível ler os dados salvos deste cliente.");
  const d = (data ?? {}) as Partial<DadosCliente>;
  return {
    relatorios: d.relatorios ?? [], metas: d.metas ?? [], mensal: d.mensal ?? [],
    compras: d.compras ?? [], book: d.book ?? [], lancamentos: d.lancamentos ?? [],
  };
}

const NOMES: Record<string, { nome: string; uso: string }> = {
  vendas_secao_dia: { nome: "Vendas por departamento (dia a dia)", uso: "Dashboard, PIC e Metas" },
  vendas_secao_periodo: { nome: "Vendas por departamento (período)", uso: "Metas, PIC e Análise Anual" },
  kpis_periodo: { nome: "Indicadores do período", uso: "Dashboard, Book e Controladoria" },
  kpis_pic_periodo: { nome: "Indicadores do PIC", uso: "PIC" },
  cupons_e_ticket: { nome: "Cupons e ticket médio", uso: "Dashboard e Comparativo" },
  mix_positivacao_periodo: { nome: "Mix (positivação)", uso: "Metas e PIC" },
  ranking_produtos: { nome: "Vendas por produto", uso: "Produtos, Encarte e Estoque" },
  vendas_produto_periodo: { nome: "Vendas por produto (período)", uso: "Produtos" },
  vendas_promo_dia: { nome: "Vendas em promoção", uso: "Encarte" },
  compras_vendas_periodo: { nome: "Compras × Vendas", uso: "Compras" },
  compras_vendas_produto: { nome: "Compras × Vendas por produto", uso: "Compras" },
  analise_compras: { nome: "Notas de compra", uso: "Análise de Compras e Estoque Dinâmico" },
  compras_por_fornecedor: { nome: "Compras por fornecedor", uso: "Compras" },
  estoque_dinamico: { nome: "Estoque dinâmico", uso: "Estoque Dinâmico" },
  dre_periodo: { nome: "DRE", uso: "Controladoria e Análise Anual" },
  pagamentos_periodo: { nome: "Pagamentos", uso: "Lançamentos financeiros" },
  contas_a_pagar: { nome: "Contas a pagar", uso: "Agenda Financeira" },
  receber_periodo: { nome: "Contas a receber", uso: "Agenda Financeira" },
  capilaridade_mix: { nome: "Capilaridade do mix", uso: "Mix" },
  produtos: { nome: "Cadastro de produtos", uso: "Catálogo" },
  produtos_precos: { nome: "Preços dos produtos", uso: "Precificação" },
  estoque_atual: { nome: "Estoque atual", uso: "Estoque" },
  produtos_ativos_12m: { nome: "Produtos ativos em 12 meses", uso: "Mix" },
};
/** Ordem em que os relatórios aparecem; os demais seguem em ordem alfabética. */
const ORDEM = Object.keys(NOMES);

export function nomeRelatorio(relatorio: string): { nome: string; uso: string } {
  return NOMES[relatorio] ?? { nome: relatorio.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), uso: "" };
}

export const mesesDoAno = (ano: number) => Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);

/** Dias do mês que já podem estar salvos (até ontem); 0 para mês que ainda não começou. */
export function diasEsperados(mes: string, ontem: string): number {
  const [a, m] = mes.split("-").map(Number);
  if (`${mes}-01` > ontem) return 0;
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return ontem.slice(0, 7) === mes ? Number(ontem.slice(8, 10)) : total;
}

export type Situacao = "completo" | "parcial" | "vazio" | "futuro";
export interface Celula { situacao: Situacao; texto: string; detalhe: string }

const dataBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const lidoEm = (iso: string | null) => (iso ? ` Última leitura em ${new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` : "");

/** O que há salvo de um relatório em um mês: dias lidos um a um contam por dia; senão vale o período salvo. */
export function celulaRelatorio(linha: RelatorioMes | undefined, mes: string, ontem: string): Celula {
  const esperado = diasEsperados(mes, ontem);
  if (esperado === 0) return { situacao: "futuro", texto: "", detalhe: "Mês ainda não começou." };
  if (!linha || (linha.dias === 0 && linha.periodos === 0)) return { situacao: "vazio", texto: "—", detalhe: "Nada salvo neste mês." };
  if (linha.dias > 0) {
    const semMovimento = linha.dias_vazios > 0 ? ` ${linha.dias_vazios} sem movimento (loja fechada ou leitura vazia).` : "";
    return {
      situacao: linha.dias >= esperado ? "completo" : "parcial",
      texto: `${Math.min(linha.dias, esperado)}/${esperado}`,
      detalhe: `${linha.dias} de ${esperado} dias salvos.${semMovimento}${lidoEm(linha.atualizado_em)}`,
    };
  }
  const ultimo = `${mes}-${String(esperado).padStart(2, "0")}`;
  const cobre = !!linha.periodo_inicio && !!linha.periodo_fim && linha.periodo_inicio <= `${mes}-01` && linha.periodo_fim >= ultimo;
  return {
    situacao: cobre ? "completo" : "parcial",
    texto: cobre ? "Mês" : `até ${linha.periodo_fim?.slice(8, 10) ?? "?"}`,
    detalhe: `Período salvo de ${dataBR(linha.periodo_inicio)} a ${dataBR(linha.periodo_fim)}.${lidoEm(linha.atualizado_em)}`,
  };
}

export interface LinhaPainel { relatorio: string; nome: string; uso: string; porMes: Map<string, RelatorioMes> }

/** Relatórios com data, um por linha, na ordem do painel; e os cadastros (sem data) à parte. */
export function montarPainel(relatorios: RelatorioMes[]): { linhas: LinhaPainel[]; cadastros: RelatorioMes[] } {
  const mapa = new Map<string, LinhaPainel>();
  const cadastros: RelatorioMes[] = [];
  for (const r of relatorios) {
    if (!r.mes) { cadastros.push(r); continue; }
    let l = mapa.get(r.relatorio);
    if (!l) { l = { relatorio: r.relatorio, ...nomeRelatorio(r.relatorio), porMes: new Map() }; mapa.set(r.relatorio, l); }
    l.porMes.set(r.mes, r);
  }
  const posicao = (r: string) => { const i = ORDEM.indexOf(r); return i < 0 ? ORDEM.length : i; };
  const linhas = [...mapa.values()].sort((a, b) => posicao(a.relatorio) - posicao(b.relatorio) || a.nome.localeCompare(b.nome, "pt-BR"));
  return { linhas, cadastros };
}

/** Primeiro ano com qualquer dado salvo; sem dados, o ano atual. */
export function primeiroAno(dados: DadosCliente, anoAtual: number): number {
  const meses = [
    ...dados.relatorios.map((r) => r.mes), ...dados.metas.map((r) => r.mes), ...dados.mensal.map((r) => r.mes),
    ...dados.compras.map((r) => r.mes), ...dados.book.map((r) => r.mes), ...dados.lancamentos.map((r) => r.mes),
  ].filter((m): m is string => !!m && /^\d{4}-\d{2}$/.test(m)).sort();
  const primeiro = meses.length ? Number(meses[0].slice(0, 4)) : anoAtual;
  return Math.min(Math.max(primeiro, anoAtual - 5), anoAtual);
}

export const GRUPOS_CARGA: { id: GrupoCarga; nome: string; descricao: string }[] = [
  { id: "vendas", nome: "Vendas por departamento", descricao: "Base das metas, do Dashboard e do PIC" },
  { id: "produtos", nome: "Vendas por produto", descricao: "Produtos, encarte e estoque" },
  { id: "compras", nome: "Compras", descricao: "Compras × Vendas e notas de compra" },
  { id: "mensal", nome: "Fechamento do mês", descricao: "Indicadores do mês inteiro; lojas lentas podem não responder" },
];

/** Lojas que respondem o período sem o dia já recebem as vendas dia a dia; o mês inteiro costuma estourar o tempo nelas. */
export const gruposPadrao = (sistema: string | null | undefined): GrupoCarga[] =>
  String(sistema ?? "").toUpperCase() === "DIRECTOR" ? ["vendas", "produtos", "compras"] : ["vendas", "produtos", "compras", "mensal"];

/** Pedido de carga a partir de dois meses (AAAA-MM); a fila aceita até 12 meses por vez. */
export function pedidoDeCarga(de: string, ate: string, grupos: GrupoCarga[], renovar: boolean, ontem: string): { pedido?: PedidoCarga; erro?: string } {
  if (!/^\d{4}-\d{2}$/.test(de) || !/^\d{4}-\d{2}$/.test(ate)) return { erro: "Informe o mês inicial e o mês final." };
  if (de > ate) return { erro: "O mês inicial não pode ser depois do mês final." };
  if (!grupos.length) return { erro: "Escolha ao menos um tipo de dado." };
  if (`${de}-01` > ontem) return { erro: "Esse período ainda não começou." };
  const meses = (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7)) + 1;
  if (meses > 12) return { erro: "Carregue até 12 meses por vez; depois repita para o período anterior." };
  const [a, m] = ate.split("-").map(Number);
  const ultimo = `${ate}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  return { pedido: { inicio: `${de}-01`, fim: ultimo < ontem ? ultimo : ontem, grupos, ...(renovar ? { renovar: true } : {}) } };
}
