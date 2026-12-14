import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { chamarRelatorio, avisoRelatorio, pick, num, lucroDaLinha } from "@/lib/vrReport";
import {
  DiaVenda, MesSerie, serieMensal, ontemSP, ym, dataDoMix, mesesParaMix,
} from "@/lib/metasSugestao";
import { mercadologicoNivel1 } from "@/lib/mercadologico";

export const LOJA = "LOJA";
export const OUTROS = "OUTROS";

const norm = (s: string) =>
  (s || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

// Fallback quando a loja nao tem de-para cadastrado (mesma logica do PIC).
function inferirDepartamento(secao: string, categoria: string): string | null {
  const t = `${norm(categoria)} ${norm(secao)}`;
  if (/\bACOUGUE\b|CARNE|AVES|SUINO|BOVIN|FRIGORIFIC|PEIXAR|PESCAD/.test(t)) return "AÇOUGUE";
  if (/HORTIFRUTI|HORTI|FLV|FRUTA|VERDURA|LEGUME/.test(t)) return "HORTIFRUTI";
  if (/PADARIA|PANIFIC|CONFEITAR/.test(t)) return "PADARIA";
  if (/ROTISSERIA|ROTISSERIE|RESTAURANTE|PRATO/.test(t)) return "ROTISSERIA";
  if (/FRIOS|LATICIN|QUEIJO|IOGURTE/.test(t)) return "FRIOS E LATICÍNIOS";
  if (/BEBIDA|CERVEJ|REFRIGER|VINHO|DESTILAD/.test(t)) return "BEBIDAS";
  if (/LIMPEZA|SANEANTE/.test(t)) return "LIMPEZA";
  if (/PERFUMARIA|HIGIENE|BELEZA/.test(t)) return "PERFUMARIA";
  if (/BAZAR|UTILID|TEXTIL|PAPELARIA/.test(t)) return "BAZAR";
  if (/MERCEARIA|SECOS|ALIMENT/.test(t)) return "MERCEARIA";
  return null;
}


export interface DeptHistorico {
  departamento: string;
  dias: DiaVenda[];        // todos os dias dos dois ranges
  serie: MesSerie[];       // serie mensal (ate 24 meses)
  ytdAtual: number;
  ytdAnterior: number;
}

export interface SugestaoMetasData {
  departamentos: string[];
  porDept: Record<string, DeptHistorico>;
  /** mesma estrutura, porem agregada por categoria (secao mercadologica bruta) */
  categorias: string[];
  porCategoria: Record<string, DeptHistorico>;
  aviso: string | null;
  rangeA: { inicio: string; fim: string };
  rangeB: { inicio: string; fim: string };
}

export async function carregarSugestaoMetas(storeId: string, alvo: { ano: number; mes: number }): Promise<SugestaoMetasData> {
  const ontem = ontemSP();
  const anoCorrente = Number(ontem.slice(0, 4));
  const anoAnterior = anoCorrente - 1;

  const rangeA = { inicio: `${anoAnterior}-01-01`, fim: `${anoAnterior}-12-31` };
  const rangeB = { inicio: `${anoCorrente}-01-01`, fim: ontem };

  const semMix = { dados: [] as any[] };
  const [{ data: mapas }, rA, rB, mA, mB] = await Promise.all([
    supabase.from("vr_secao_departamento").select("secao_vr, department").eq("store_id", storeId),
    chamarRelatorio(storeId, "vendas_secao_periodo", rangeA),
    chamarRelatorio(storeId, "vendas_secao_periodo", rangeB),
    chamarRelatorio(storeId, "mix_positivacao_periodo", rangeA).catch(() => semMix as any),
    chamarRelatorio(storeId, "mix_positivacao_periodo", rangeB).catch(() => semMix as any),
  ]);

  const mapa = new Map<string, string>();
  for (const m of mapas ?? []) mapa.set(norm(m.secao_vr), m.department);

  const aviso = avisoRelatorio(rA) ?? avisoRelatorio(rB);

  // acumula por departamento x data (e, em paralelo, por categoria x data)
  const acc = new Map<string, Map<string, DiaVenda>>();
  const accCat = new Map<string, Map<string, DiaVenda>>();
  const somar = (alvo: Map<string, Map<string, DiaVenda>>, chave: string, d: DiaVenda) => {
    let m = alvo.get(chave);
    if (!m) { m = new Map(); alvo.set(chave, m); }
    const cur = m.get(d.date) ?? { date: d.date, vendas: 0, lucro: 0, volume: 0, mix: 0 };
    cur.vendas += d.vendas;
    cur.lucro += d.lucro;
    cur.volume += d.volume;
    cur.mix = (cur.mix ?? 0) + (d.mix ?? 0);
    m.set(d.date, cur);
  };
  const add = (dep: string, d: DiaVenda) => somar(acc, dep, d);

  // Mix (positivacao) — relatorio opcional. Ha lojas que devolvem uma linha por
  // dia e lojas que devolvem so o consolidado do periodo, sem data.
  const linhasMix: { linha: any; date: string }[] = [];
  const mesesConsolidados = new Set<string>();
  let consolidadoLongo = false;
  const coletarMix = (r: { dados?: any[] } | null, periodo: { inicio: string; fim: string }) => {
    for (const linha of r?.dados ?? []) {
      const comData = String(pick(linha, "data", "dia") ?? "").slice(0, 10);
      const date = dataDoMix(comData, periodo);
      if (!date) { consolidadoLongo = true; continue; }
      if (date !== comData) mesesConsolidados.add(date.slice(0, 7));
      linhasMix.push({ linha, date });
    }
  };
  coletarMix(mA, rangeA);
  coletarMix(mB, rangeB);
  if (consolidadoLongo) {
    // Consolidado do ano nao e o mix de nenhum mes: consulta so os meses que a
    // sugestao usa, um por vez (pontes lentas nao aguentam consultas paralelas).
    for (const periodo of mesesParaMix(alvo, ontem.slice(0, 7))) {
      if (mesesConsolidados.has(periodo.inicio.slice(0, 7))) continue;
      const r = await chamarRelatorio(storeId, "mix_positivacao_periodo", periodo).catch(() => null);
      coletarMix(r, periodo);
    }
  }
  // Sem positivacao, vale o mix das proprias linhas de venda (mesma regra do PIC).
  const temPositivacao = linhasMix.some(({ linha }) => num(pick(linha, "mix", "produtos", "itens")) > 0);

  for (const linha of [...rA.dados, ...rB.dados]) {
    const date = String(pick(linha, "data", "dia") ?? "").slice(0, 10);
    if (!date) continue;
    const vendas = num(pick(linha, "total_vendido", "venda", "vendas"));
    const item: DiaVenda = {
      date,
      vendas,
      lucro: lucroDaLinha(linha, vendas),
      volume: num(pick(linha, "volume", "qtde", "quantidade")),
      mix: temPositivacao ? 0 : num(pick(linha, "mix")),
    };
    const secao = mercadologicoNivel1(linha);
    const categoria = secao || OUTROS;
    const dep = mapa.get(norm(secao)) ?? inferirDepartamento(secao, categoria) ?? (norm(secao) || OUTROS);
    add(LOJA, item);
    if (dep !== LOJA) add(dep, item);
    somar(accCat, categoria.toUpperCase(), item);
  }

  for (const { linha, date } of linhasMix) {
    const item: DiaVenda = {
      date, vendas: 0, lucro: 0, volume: 0,
      mix: num(pick(linha, "mix", "produtos", "itens")),
    };
    if (!item.mix) continue;
    const secao = mercadologicoNivel1(linha);
    const categoria = secao || OUTROS;
    const dep = mapa.get(norm(secao)) ?? inferirDepartamento(secao, categoria) ?? (norm(secao) || OUTROS);
    add(LOJA, item);
    if (dep !== LOJA) add(dep, item);
    somar(accCat, categoria.toUpperCase(), item);
  }

  const construir = (origem: Map<string, Map<string, DiaVenda>>) => {
  const porDept: Record<string, DeptHistorico> = {};
  for (const [dep, m] of origem) {
    const dias = [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
    const serie = serieMensal(dias).slice(-24);
    // YTD: 01/01 ate ontem no ano corrente; mesmo intervalo no ano anterior
    const corteMD = ontem.slice(5);
    let ytdAtual = 0, ytdAnterior = 0;
    for (const d of dias) {
      const ano = Number(d.date.slice(0, 4));
      const md = d.date.slice(5);
      if (md > corteMD) continue;
      if (ano === anoCorrente) ytdAtual += d.vendas;
      else if (ano === anoAnterior) ytdAnterior += d.vendas;
    }
    porDept[dep] = { departamento: dep, dias, serie, ytdAtual, ytdAnterior };
  }
  const nomes = Object.keys(porDept).sort((a, b) => {
    if (a === LOJA) return -1;
    if (b === LOJA) return 1;
    return a.localeCompare(b, "pt-BR");
  });
  return { nomes, porDept };
  };

  const dept = construir(acc);
  const cat = construir(accCat);

  return {
    departamentos: dept.nomes,
    porDept: dept.porDept,
    categorias: cat.nomes,
    porCategoria: cat.porDept,
    aviso, rangeA, rangeB,
  };
}

export function useSugestaoMetas(storeId: string, mesAlvo: { ano: number; mes: number }) {
  return useQuery({
    queryKey: ["sugestao-metas", storeId, ym(mesAlvo.ano, mesAlvo.mes)],
    queryFn: () => carregarSugestaoMetas(storeId, { ano: mesAlvo.ano, mes: mesAlvo.mes }),
    enabled: !!storeId,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
