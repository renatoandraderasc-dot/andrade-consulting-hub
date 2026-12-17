export type Face = "capa" | "verso";
export type Faixa = "vermelho" | "amarelo" | "neutro";

export interface ItemEncarte {
  id?: string;
  encarte_id?: string;
  face: Face;
  posicao: number;
  tipo_faixa: Faixa | string;
  departamento: string | null;
  categoria: string | null;
  codigo: string | null;
  descricao: string | null;
  ean?: string | null;
  custo: number | null;
  pmz: number | null;
  venda_atual: number | null;
  margem_atual: number | null;
  preco_oferta: number | null;
  margem_oferta: number | null;
  /** segundo preço promocional (clube / Connect), só em loja que usa dois preços */
  preco_clube?: number | null;
  margem_clube?: number | null;
  estoque?: number | null;
  giro_90d?: number | null;
  volume_30d?: number | null;
  score?: number | null;
  origem?: string;
  motivo?: Record<string, unknown> | null;
  alerta?: string | null;
  ciente?: boolean;
  travado?: boolean;
  aprovado?: boolean;
  observacao?: string | null;
  ordem?: number;
  nivel_relaxamento?: number | null;
  motivo_escolha?: string | null;
  regra_posicao_id?: string | null;
}

export interface DiagnosticoSlot {
  slot: string;
  face: string;
  posicao: number;
  departamento: string | null;
  faixa: string;
  categoria: string | null;
  candidatos_brutos: number;
  apos_filtro_venda: number;
  apos_filtro_margem: number;
  apos_filtro_historico: number;
  apos_filtro_estoque: number;
  apos_dedupe: number;
  escolhido: string | null;
  nivel_relaxamento: number | null;
  motivo: string;
  status: "ok" | "relaxado" | "pendente" | "fixo";
  /** posição vazia por repetição: quem caberia nela e por que está bloqueado */
  bloqueados?: { codigo: string; descricao: string; giro: number; motivo: string | null }[];
}

export interface DiagnosticoEncarte {
  resumo: {
    slots: number;
    preenchidos: number;
    relaxados: number;
    fixos: number;
    pendentes: number;
    avisos?: string[];
  };
  slots: DiagnosticoSlot[];
}

export interface Alternativa {
  codigo: string;
  descricao: string;
  ean: string | null;
  custo: number;
  pmz: number;
  preco_venda: number;
  margem_atual: number;
  preco_oferta: number | null;
  preco_clube?: number | null;
  margem_clube?: number | null;
  /** motivo de o produto estar bloqueado (repetição); a pessoa pode usar mesmo assim */
  bloqueado?: string | null;
  promo?: Record<string, unknown> | null;
  estoque_janela?: { entradas: number; vendas: number; saldo: number } | null;
  familia?: string;
  score: number;
  motivo: Record<string, number>;
  categoria: string;
  volume_30d: number;
  estoque: number;
  preco_concorrente: number | null;
  concorrente: string | null;
  concorrentes?: { nome: string; preco: number; coletado_em?: string | null }[];
  ultima_oferta_preco?: number | null;
  ultima_oferta_fim?: string | null;
  ultima_oferta_origem?: string | null;
  estoque_dinamico?: number | null;
  entrada_data?: string | null;
  entrada_qtd?: number | null;
  venda_desde_entrada?: number | null;
  vendas_ate?: string | null;
  ultima_entrada?: string | null;
  prioridades?: string[];
}

export interface CalendarioRow {
  id: string;
  nome: string;
  tipo_faixa: string;
  dia_inicio: number;
  dia_fim: number;
  agv_pct: number;
  ordem: number;
  modelo_id: string | null;
}

export interface ModeloRow {
  id: string;
  nome: string;
  padrao: boolean;
}

export interface SlotRow {
  id: string;
  modelo_id: string;
  face: Face;
  posicao: number;
  tipo_faixa: string;
  departamento: string | null;
  categoria: string | null;
}

export interface CategoriaRow {
  id: string;
  nome: string;
  departamento: string | null;
  termos: string[];
  vermelho: boolean;
  amarelo: boolean;
  neutro: boolean;
  ordem: number;
}

export interface RegraRow {
  id: string;
  tipo_faixa: string;
  margem_minima_pct: number;
  desconto_max_pct: number;
  janela_giro_dias: number;
  peso_giro: number;
  peso_margem: number;
  peso_concorrente: number;
  peso_estoque: number;
  peso_promo: number;
}

export const faixaLabel = (f: string) =>
  f === "vermelho" ? "Vermelho" : f === "amarelo" ? "Amarelo" : "Neutro";

export const faixaClass = (f: string) =>
  f === "vermelho"
    ? "bg-destructive/15 text-destructive border-destructive/30"
    : f === "amarelo"
      ? "bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/30"
      : "bg-muted text-muted-foreground border-border";

export const pct = (v: number | null | undefined) =>
  v == null || isNaN(Number(v)) ? "—" : `${Number(v).toFixed(1)}%`;
