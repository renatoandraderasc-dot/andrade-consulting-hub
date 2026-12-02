// Regras da Sugestao de Encarte que nao dependem da ponte da loja:
// ultima promocao, motivo da sugestao e o que pode ser programado no VR.

export interface UltimaOferta {
  preco: number | null;
  /** AAAA-MM-DD */
  data: string | null;
  origem?: string | null;
}

export interface ConcorrentePreco {
  nome: string;
  preco: number;
  coletado_em?: string | null;
}

const soData = (d: string | null | undefined) => {
  const m = String(d ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

/** Entre as fontes informadas, fica a promocao mais recente; sem data so vale se for a unica. */
export function ultimaPromocao(fontes: (UltimaOferta | null | undefined)[]): UltimaOferta | null {
  const validas = fontes
    .filter((f): f is UltimaOferta => !!f)
    .map((f) => ({ ...f, preco: f.preco && f.preco > 0 ? f.preco : null, data: soData(f.data) }))
    .filter((f) => f.preco != null || f.data != null);
  if (!validas.length) return null;
  validas.sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""));
  return validas[0];
}

/** Dias corridos entre duas datas AAAA-MM-DD, sem conversao de fuso. */
export function diasDesde(data: string | null | undefined, hoje: string): number | null {
  const d = soData(data);
  const h = soData(hoje);
  if (!d || !h) return null;
  const utc = (s: string) => {
    const [a, m, dd] = s.split("-").map(Number);
    return Date.UTC(a, m - 1, dd);
  };
  return Math.round((utc(h) - utc(d)) / 86400000);
}

const ROTULOS: Record<string, string> = {
  giro: "Alto giro de vendas",
  folga_margem: "Folga de margem para desconto",
  competitividade: "Oportunidade contra o concorrente",
  estoque: "Estoque para sustentar ou girar",
};
const PESOS: Record<string, string> = {
  giro: "peso_giro", folga_margem: "peso_margem", competitividade: "peso_concorrente", estoque: "peso_estoque",
};

export interface ItemMotivo {
  codigo?: string | null;
  origem?: string | null;
  motivo?: Record<string, unknown> | null;
  motivo_escolha?: string | null;
  nivel_relaxamento?: number | null;
}

/** Texto curto do porque o produto esta na sugestao. */
export function motivoSugestao(i: ItemMotivo): { principal: string; detalhe: string } | null {
  if (!i.codigo) return null;
  const m = (i.motivo ?? {}) as Record<string, unknown>;
  if (i.origem === "fixo" || m.fixo === true) return { principal: "Fixado em Capa & Verso", detalhe: "" };
  const pesos = (m.pesos ?? {}) as Record<string, unknown>;
  const partes = Object.keys(ROTULOS)
    .filter((k) => typeof m[k] === "number")
    .map((k) => {
      const valor = Number(m[k]);
      const peso = Number(pesos[PESOS[k]]);
      return { k, valor, contrib: isFinite(peso) && peso > 0 ? valor * peso : valor };
    });
  if (!partes.length) {
    return i.origem === "manual" ? { principal: "Escolhido manualmente", detalhe: "" } : null;
  }
  const maior = [...partes].sort((a, b) => b.contrib - a.contrib)[0];
  const pontos = partes.map((p) => `${ROTULOS[p.k].split(" ")[0].toLowerCase()} ${(p.valor * 100).toFixed(0)}%`);
  const extra = (i.nivel_relaxamento ?? 0) > 0 && i.motivo_escolha ? ` · ${i.motivo_escolha}` : "";
  return {
    principal: i.origem === "manual" ? `Escolhido manualmente · ${ROTULOS[maior.k]}` : ROTULOS[maior.k],
    detalhe: pontos.join(" · ") + extra,
  };
}

export interface ItemPromocao {
  codigo: string | null;
  descricao: string | null;
  venda_atual: number | null;
  preco_oferta: number | null;
}

/** So vai para o sistema da loja o item com codigo e oferta menor que o preco atual. */
export function itensParaPromocao<T extends ItemPromocao>(itens: T[]): {
  validos: T[];
  ignorados: { item: T; motivo: string }[];
} {
  const validos: T[] = [];
  const ignorados: { item: T; motivo: string }[] = [];
  const vistos = new Set<string>();
  for (const item of itens) {
    const cod = String(item.codigo ?? "").trim();
    if (!cod) continue; // posicao vazia
    const preco = Number(item.preco_oferta);
    if (!(preco > 0)) { ignorados.push({ item, motivo: "sem preço de oferta" }); continue; }
    if (item.venda_atual != null && item.venda_atual > 0 && preco >= item.venda_atual) {
      ignorados.push({ item, motivo: "oferta não é menor que o preço atual" }); continue;
    }
    if (vistos.has(cod)) { ignorados.push({ item, motivo: "produto repetido" }); continue; }
    vistos.add(cod);
    validos.push(item);
  }
  return { validos, ignorados };
}

/** Datas AAAA-MM-DD. Devolve o problema ou null. */
export function validarVigencia(inicio: string, fim: string, hoje: string): string | null {
  if (!soData(inicio) || !soData(fim)) return "Informe o início e o fim da promoção.";
  if (fim < inicio) return "O fim da promoção não pode ser antes do início.";
  if (fim < hoje) return "O fim da promoção já passou.";
  return null;
}
