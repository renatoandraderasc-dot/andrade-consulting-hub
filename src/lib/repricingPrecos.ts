// Regras do Re-PRICING: janela de movimentação do cadastro, preço sugerido e
// preço assumido para o dia seguinte (lojas cujo sistema o Hub não altera).

const dia = (v: unknown) => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
};

/** AAAA-MM-DD local, sem conversão de fuso. */
export const hojeLocal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const amanhaDe = (hoje: string) => {
  const [a, m, d] = hoje.split("-").map(Number);
  return hojeLocal(new Date(a, m - 1, d + 1));
};

/** Data limite (AAAA-MM-DD) de uma janela de N meses terminando em `hoje`. */
export const inicioJanela = (hoje: string, meses: number) => {
  const [a, m, d] = hoje.split("-").map(Number);
  return hojeLocal(new Date(a, m - 1 - meses, d));
};

/** O produto vendeu ou foi comprado dentro dos últimos N meses? */
export function movimentouNoPeriodo(ultimaVenda: unknown, ultimaCompra: unknown, meses: number, hoje: string) {
  const limite = inicioJanela(hoje, meses);
  const v = dia(ultimaVenda);
  const c = dia(ultimaCompra);
  return (v !== "" && v >= limite) || (c !== "" && c >= limite);
}

const cent = (v: number) => Math.round(v * 100);
/** Maior preço terminado em 9 centavos que não passa de `v`. */
const final9Abaixo = (v: number) => { const c = cent(v); return (c - (((c % 10) + 1) % 10)) / 100; };
/** Menor preço terminado em 9 centavos que não fica abaixo de `v`. */
const final9Acima = (v: number) => { const c = Math.ceil(v * 100 - 1e-6); return (c + (9 - (c % 10))) / 100; };

export interface Sugestao {
  preco: number;
  /** explicação curta mostrada na tela */
  motivo: string;
}

/**
 * Preço sugerido:
 * - 1 centavo abaixo da pesquisa, terminado em 9;
 * - nunca abaixo do piso: a margem padrão cadastrada ou, sem ela, o custo;
 * - sem pesquisa, o preço da margem padrão (quando existe).
 */
export function sugerirPreco(p: {
  custo: number;
  precoRef: number | null;
  margemMinPct?: number | null;
}): Sugestao | null {
  const custo = p.custo > 0 ? p.custo : 0;
  const margem = p.margemMinPct != null && p.margemMinPct < 100 ? p.margemMinPct : null;
  const piso = custo > 0 ? (margem != null ? custo / (1 - margem / 100) : custo + 0.01) : 0;
  const ref = p.precoRef != null && p.precoRef > 0 ? p.precoRef : null;

  if (ref == null) {
    if (custo > 0 && margem != null) return { preco: final9Acima(piso), motivo: `Sem pesquisa: margem padrão de ${margem}%` };
    return null;
  }
  const alvo = ref - 0.01;
  if (alvo <= 0) return null;
  const abaixo = final9Abaixo(alvo);
  if (abaixo >= piso && abaixo > 0) return { preco: abaixo, motivo: "Logo abaixo da pesquisa" };
  if (alvo >= piso) return { preco: Math.round(alvo * 100) / 100, motivo: "Logo abaixo da pesquisa" };
  return {
    preco: final9Acima(piso),
    motivo: margem != null ? `Pesquisa abaixo da margem padrão de ${margem}%` : "Pesquisa abaixo do custo",
  };
}

export interface PrecoAssumido {
  id_produto: number;
  preco_anterior: number | null;
  preco_aplicado: number;
  vigencia: string | null;
  applied_at: string;
}

/**
 * Lojas sem aplicação direta: o preço alterado passa a valer no dia seguinte.
 * Devolve, por código do produto, o preço mais recente já em vigor.
 */
export function precosEmVigor(registros: PrecoAssumido[], hoje: string) {
  const mapa = new Map<number, PrecoAssumido>();
  for (const r of registros) {
    if (!r.vigencia || r.vigencia > hoje) continue;
    const atual = mapa.get(r.id_produto);
    if (!atual || r.applied_at > atual.applied_at) mapa.set(r.id_produto, r);
  }
  return mapa;
}

/**
 * Aplica o preço assumido só enquanto o sistema da loja ainda mostra o preço
 * antigo; se a loja já mudou o preço lá, vale o do sistema.
 */
export function precoAssumido(precoSistema: number, r: PrecoAssumido | undefined) {
  if (!r) return precoSistema;
  if (r.preco_anterior == null) return precoSistema;
  return Math.abs(precoSistema - Number(r.preco_anterior)) < 0.005 ? Number(r.preco_aplicado) : precoSistema;
}
