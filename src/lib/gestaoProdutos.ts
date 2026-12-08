import type { LinhaHierarquia } from "@/hooks/useHierarquiaVendas";

export interface ProdutoGestao {
  chave: string;
  codigo: string;
  ean: string;
  produto: string;
  categoria: string;
  atualVol: number;
  volumesMeses: number[];
  mediaVol: number;
  queda: number;
  tipo: "sem_giro" | "em_queda";
}

// Same comparison as PIC, kept isolated so checklist state never affects PIC.
export function analisarProdutosGestao(atual: LinhaHierarquia[], anteriores: LinhaHierarquia[][]): ProdutoGestao[] {
  const somar = (linhas: LinhaHierarquia[]) => {
    const mapa = new Map<string, { linha: LinhaHierarquia; volume: number }>();
    for (const linha of linhas) {
      const chave = `${linha.codigo || linha.produto}`;
      const existente = mapa.get(chave);
      if (existente) existente.volume += linha.volume;
      else mapa.set(chave, { linha, volume: linha.volume });
    }
    return mapa;
  };
  const corrente = somar(atual);
  const bases = anteriores.map(somar);
  const chaves = new Set(bases.flatMap((base) => [...base.keys()]));
  const itens: ProdutoGestao[] = [];
  for (const chave of chaves) {
    const historicos = bases.map((b) => b.get(chave)).filter((h): h is { linha: LinhaHierarquia; volume: number } => !!h && h.volume > 0);
    if (!historicos.length) continue;
    const mediaVol = historicos.reduce((s, h) => s + h.volume, 0) / historicos.length;
    const itemAtual = corrente.get(chave);
    const ref = itemAtual?.linha ?? historicos[0].linha;
    const atualVol = itemAtual?.volume ?? 0;
    const queda = ((mediaVol - atualVol) / mediaVol) * 100;
    if (atualVol > 0 && queda < 10) continue;
    const volumesMeses = bases.map((base) => base.get(chave)?.volume ?? 0);
    itens.push({ chave, codigo: ref.codigo || "", ean: ref.ean || "", produto: ref.produto, categoria: ref.n1 || "SEM DEPARTAMENTO", atualVol, volumesMeses, mediaVol, queda, tipo: atualVol <= 0 ? "sem_giro" : "em_queda" });
  }
  return itens.sort((a, b) => a.categoria.localeCompare(b.categoria, "pt-BR") || b.queda - a.queda || b.mediaVol - a.mediaVol);
}

export function contarCategoriasGestao(itens: { categoria: string }[]) {
  const contagem = new Map<string, number>();
  for (const item of itens) contagem.set(item.categoria, (contagem.get(item.categoria) ?? 0) + 1);
  return Array.from(contagem, ([categoria, quantidade]) => ({ categoria, quantidade }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria, "pt-BR"));
}

export function filtrarProdutosGestao<T extends { categoria: string; tipo: string; produto: string; codigo: string | null; ean: string | null }>(itens: T[], categoria: string, tipo: string, busca: string): T[] {
  const normalizar = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = normalizar(busca.trim());
  return itens.filter((item) =>
    (categoria === "todas" || item.categoria === categoria) &&
    (tipo === "todos" || item.tipo === tipo) &&
    (!termo || normalizar([item.produto, item.codigo, item.ean].join(" ")).includes(termo)),
  );
}

export function subtotalGestao(itens: Array<ProdutoGestao & { estoque?: number | null }>) {
  const atualVol = itens.reduce((total, item) => total + item.atualVol, 0);
  const mediaVol = itens.reduce((total, item) => total + item.mediaVol, 0);
  const estoques = itens.map((item) => item.estoque).filter((valor): valor is number => typeof valor === "number" && Number.isFinite(valor));
  return {
    quantidade: itens.length,
    atualVol,
    volumesMeses: [0, 1, 2].map((indice) => itens.reduce((total, item) => total + (item.volumesMeses[indice] ?? 0), 0)),
    mediaVol,
    queda: mediaVol > 0 ? ((mediaVol - atualVol) / mediaVol) * 100 : 0,
    estoque: estoques.length ? estoques.reduce((total, valor) => total + valor, 0) : null,
  };
}

export function pendenciasGestao<T extends { chave: string }>(itens: T[], cientes: { store_id: string; mes: string; produto_chave: string }[], storeId: string, mes: string): T[] {
  const marcados = new Set(cientes.filter((c) => c.store_id === storeId && c.mes === mes).map((c) => c.produto_chave));
  return itens.filter((p) => !marcados.has(p.chave));
}

export function periodosGestao(ano: number, mes: number, hoje = new Date()) {
  const pad = (v: number) => String(v).padStart(2, "0");
  const dias = (a: number, m: number) => new Date(a, m, 0).getDate();
  const diaLimite = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes ? Math.max(1, hoje.getDate() - 1) : dias(ano, mes);
  return Array.from({ length: 4 }, (_, i) => {
    const d = new Date(ano, mes - 1 - i, 1);
    const a = d.getFullYear(), m = d.getMonth() + 1;
    return { inicio: `${a}-${pad(m)}-01`, fim: `${a}-${pad(m)}-${pad(Math.min(diaLimite, dias(a, m)))}` };
  });
}