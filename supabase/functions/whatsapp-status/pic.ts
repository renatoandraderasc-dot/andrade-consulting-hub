// Status do PIC por departamento para o resumo diário (regras puras, testáveis sem banco).
// Espelha a tela PIC (src/pages/PIC.tsx e src/hooks/useVrRealizado.ts), que não pode ser importada daqui.
import { brl, ler, NOMES, num, pct } from "./resumo.ts";

type Linha = Record<string, unknown>;
export const LOJA = "LOJA";
const PADRAO = ["PADARIA", "AÇOUGUE", "HORTIFRUTI"];
const norm = (s: unknown) => String(s ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

/** Sem mapeamento cadastrado, deduz o departamento pelo texto da seção. */
export function inferirDepartamento(secao: string): string | null {
  const t = norm(secao);
  if (/\bACOUGUE\b|CARNE|AVES|SUINO|BOVIN|FRIGORIFIC/.test(t)) return "AÇOUGUE";
  if (/HORTIFRUTI|HORTI|FLV|FRUTA|VERDURA|LEGUME/.test(t)) return "HORTIFRUTI";
  if (/PADARIA|PANIFIC|CONFEITAR/.test(t)) return "PADARIA";
  return null;
}

/** Chave única do departamento, para casar o nome do sistema da loja com o nome usado nas metas. */
export function canonDept(s: unknown): string {
  const t = norm(s);
  if (!t) return "";
  if (t === LOJA || t === "GERAL" || t === "TOTAL") return LOJA;
  if (t.includes("/")) return t;
  if (/^ACOUGUE|CARNE|AVES/.test(t)) return "ACOUGUE";
  if (/^HORTI|FLV/.test(t)) return "HORTIFRUTI";
  if (/^PADARIA|PANIFIC|CONFEITAR/.test(t)) return "PADARIA";
  if (/^MERCEARIA/.test(t)) return "MERCEARIA";
  if (/^BAZAR/.test(t)) return "BAZAR";
  if (/^PERECIVE/.test(t)) return "PERECIVEIS";
  if (/^BEBIDA/.test(t)) return "BEBIDAS";
  if (/^LIMPEZA/.test(t)) return "LIMPEZA";
  if (/^PERFUMARIA|HIGIENE/.test(t)) return "PERFUMARIA";
  if (/^ELETRO/.test(t)) return "ELETRO";
  if (/^FRIOS|LATICIN/.test(t)) return "FRIOS E LATICINIOS";
  return t;
}

const N1 = ["m1_departamento", "mercadologico1", "mercadologico_1", "merc1", "n1", "nivel1", "departamento", "secao", "desc_secao", "descricao_secao", "sec", "dept", "grupo_1"];
const VENDA = [...NOMES.venda, "faturamento"];
const CUSTO = ["custo_com_imposto", "custo_c_imposto", "custo_com_impostos", "custo_imposto", "cmv_com_imposto", "custo_liquido", "custo_total", "custo_medio", "custo", "cmv"];
const VOLUME = ["volume", "qtde", "quantidade", "qtd"];
/** Data da linha (AAAA-MM-DD) ou "" quando o relatório traz só o total do período. */
export const dataDe = (l: Linha) => { const d = String(ler(l, ["data", "dia"]) ?? "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""; };

export type Dia = { vendas: number; lucro: number; volume: number; mix: number };
export type Realizado = Map<string, Map<string, Dia>>;

/** Realizado por departamento e dia; cada linha soma no departamento e no total da loja. */
export function realizadoPic(vendas: Linha[], mix: Linha[], mapa: Record<string, string>): Realizado {
  const acc: Realizado = new Map();
  const add = (dep: string, data: string, v: Dia) => {
    const dias = acc.get(dep) ?? new Map<string, Dia>();
    const d = dias.get(data) ?? { vendas: 0, lucro: 0, volume: 0, mix: 0 };
    d.vendas += v.vendas; d.lucro += v.lucro; d.volume += v.volume; d.mix += v.mix;
    dias.set(data, d); acc.set(dep, dias);
  };
  const lancar = (l: Linha, v: Dia) => {
    const n1 = norm(ler(l, N1));
    const dep = canonDept(mapa[n1] ?? inferirDepartamento(n1) ?? n1);
    add(LOJA, dataDe(l), v);
    if (dep && dep !== LOJA) add(dep, dataDe(l), v);
  };
  // Com positivação salva, o mix das linhas de venda é ignorado para não contar o mesmo produto todo dia.
  const temPositivacao = mix.length > 0;
  for (const l of vendas) {
    const venda = num(ler(l, VENDA)), custo = num(ler(l, CUSTO));
    lancar(l, { vendas: venda, lucro: custo > 0 ? venda - custo : num(ler(l, NOMES.lucro)), volume: num(ler(l, VOLUME)), mix: temPositivacao ? 0 : num(ler(l, ["mix"])) });
  }
  for (const l of mix) lancar(l, { vendas: 0, lucro: 0, volume: 0, mix: num(ler(l, ["mix"])) });
  return acc;
}

export type MetaDia = { date: string; department: string; meta_vendas?: unknown; meta_lucro?: unknown; meta_volume?: unknown; meta_mix?: unknown };
const KPIS = [
  { id: "faturamento", rotulo: "Faturamento", real: "vendas", meta: "meta_vendas", moeda: true },
  { id: "arrecadacao", rotulo: "Arrecadação", real: "lucro", meta: "meta_lucro", moeda: true },
  { id: "quantidade", rotulo: "Volume", real: "volume", meta: "meta_volume", moeda: false },
  { id: "volume", rotulo: "Mix", real: "mix", meta: "meta_mix", moeda: false },
] as const;
export type KpiPic = { id: string; rotulo: string; moeda: boolean; realizado: number; metaMes: number; metaAcumulada: number };
export type DeptoPic = { nome: string; dia: { realizado: number; meta: number } | null; kpis: KpiPic[] };

/**
 * Metas × realizado de cada departamento visível no PIC, acumulado até o último dia com venda (até `dia`).
 * `visiveis`/`kpis` vêm da configuração da loja no PIC; sem configuração entram a loja, os departamentos
 * padrão e os que têm meta no mês.
 */
export function statusPic(p: { visiveis: string[] | null; kpis: string[] | null; metas: MetaDia[]; metaMix: Record<string, number>; real: Realizado; dia: string; totalLoja?: number }) {
  const metas = new Map<string, MetaDia[]>(), nomes = new Map<string, string>();
  for (const m of p.metas) {
    const c = canonDept(m.department); if (!c) continue;
    metas.set(c, [...(metas.get(c) ?? []), m]);
    if (!nomes.has(c)) nomes.set(c, String(m.department).trim().toUpperCase());
  }
  const comData = [...(p.real.get(LOJA)?.keys() ?? [])].some((d) => d);
  let corte = p.dia;
  if (comData) {
    const vendidos = [...p.real.get(LOJA)!.entries()].filter(([d, v]) => d && d <= p.dia && v.vendas > 0).map(([d]) => d).sort();
    if (vendidos.length) corte = vendidos[vendidos.length - 1];
  }
  let lista: string[];
  if (p.visiveis?.length) {
    const cfg = [...new Set(p.visiveis.map((d) => String(d).trim().toUpperCase()))];
    lista = [...cfg.filter((d) => canonDept(d) === LOJA), ...cfg.filter((d) => canonDept(d) !== LOJA)];
  } else {
    const comMeta = [...nomes.entries()].filter(([c]) => c !== LOJA && !PADRAO.some((d) => canonDept(d) === c)).map(([, n]) => n).sort((a, b) => a.localeCompare(b, "pt-BR"));
    lista = [LOJA, ...PADRAO, ...comMeta];
  }
  const ativos = KPIS.filter((k) => !p.kpis?.length || p.kpis.includes(k.id));
  const diasNoMes = new Date(Date.UTC(Number(p.dia.slice(0, 4)), Number(p.dia.slice(5, 7)), 0)).getUTCDate();
  const deptos: DeptoPic[] = [];
  for (const nome of lista) {
    const c = canonDept(nome), ms = metas.get(c) ?? [], real = p.real.get(c) ?? new Map<string, Dia>();
    const ate = [...real.entries()].filter(([d]) => !d || d <= corte).map(([, v]) => v);
    const kpis: KpiPic[] = [];
    for (const k of ativos) {
      let realizado = ate.reduce((s, v) => s + v[k.real], 0);
      let metaMes = ms.reduce((s, m) => s + num(m[k.meta]), 0);
      let metaAcumulada = ms.filter((m) => m.date <= corte).reduce((s, m) => s + num(m[k.meta]), 0);
      if (k.id === "faturamento" && c === LOJA && num(p.totalLoja) > realizado) realizado = num(p.totalLoja); // total oficial do sistema da loja
      if (k.id === "volume") {
        // Meta de mix é mensal: o acumulado é proporcional aos dias decorridos.
        metaMes = num(p.metaMix[c]) || metaMes;
        const datas = new Set([...ms.map((m) => m.date), ...[...real.keys()].filter((d) => d)]);
        const total = datas.size || diasNoMes;
        const decorridos = datas.size ? [...datas].filter((d) => d <= corte).length : Number(corte.slice(8, 10));
        metaAcumulada = total > 0 ? (metaMes * decorridos) / total : 0;
      }
      if (realizado > 0 || metaMes > 0) kpis.push({ id: k.id, rotulo: k.rotulo, moeda: k.moeda, realizado, metaMes, metaAcumulada });
    }
    const metaDia = num(ms.find((m) => m.date === p.dia)?.meta_vendas), realDia = real.get(p.dia)?.vendas ?? 0;
    // Dia sem venda salva (corte anterior a `dia`) não aparece como zero.
    const dia = comData && corte === p.dia && ativos.some((k) => k.id === "faturamento") && (metaDia > 0 || realDia > 0) ? { realizado: realDia, meta: metaDia } : null;
    if (kpis.length || dia) deptos.push({ nome, dia, kpis });
  }
  return { corte, deptos };
}

const dataCurta = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const inteiro = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const sinal = (f: number) => (f >= 1 ? "✅" : f >= 0.8 ? "⚠️" : "❌");

/** Texto do bloco "Status do PIC": um trecho por departamento. */
export function textoPic(s: ReturnType<typeof statusPic>, dia: string) {
  if (!s.deptos.length) return "🏁 Status do PIC: sem metas ou vendas por departamento salvas no Hub.";
  const valor = (k: KpiPic, v: number) => (k.moeda ? brl(v) : inteiro(v));
  const partes = s.deptos.map((d) => {
    const ls = [`*${d.nome}*`];
    if (d.dia) ls.push(d.dia.meta > 0 ? `Dia ${dataCurta(dia)}: ${brl(d.dia.realizado)} de ${brl(d.dia.meta)} (${pct(d.dia.realizado / d.dia.meta)}) ${d.dia.realizado >= d.dia.meta ? "✅" : "❌"}` : `Dia ${dataCurta(dia)}: ${brl(d.dia.realizado)} (sem meta)`);
    for (const k of d.kpis) {
      ls.push(k.metaMes > 0
        ? `${k.rotulo}: ${valor(k, k.realizado)} de ${valor(k, k.metaMes)} (${pct(k.realizado / k.metaMes)})` + (k.metaAcumulada > 0 ? ` · acumulado ${pct(k.realizado / k.metaAcumulada)} ${sinal(k.realizado / k.metaAcumulada)}` : "")
        : `${k.rotulo}: ${valor(k, k.realizado)} (sem meta)`);
    }
    return ls.join("\n");
  });
  return [`🏁 *Status do PIC — acumulado até ${dataCurta(s.corte)}*`, ...partes].join("\n\n");
}
