// Pricing Tributário: enquadramento por NCM.
// Fontes: LC 214/2025 (texto consolidado com a LC 227/2026), Anexos I, VII, VIII e XV, lidos item a
// item em 21/12/2026; Imposto Seletivo pela MP 1.399/2026. O regime de hoje (PIS/Cofins) segue as
// Leis 10.147/2000, 13.097/2015, 10.925/2004 e 12.839/2013 e serve só de apoio: quando o cadastro
// fiscal do ERP informa o CST de PIS/Cofins, é ele que vale.
// Regra de leitura: vence a regra de prefixo mais longo que casa com o NCM do produto.

export type Tratamento2027 = "ZERO" | "RED60" | "PADRAO";
export type RegimeHoje = "MONOFASICO" | "ST" | "ZERO" | "ISENTO" | "TRIBUTADO";

export interface Regra2027 {
  /** prefixo do NCM, só dígitos */
  p: string;
  t: Tratamento2027;
  /** de onde vem o enquadramento */
  base: string;
  /**
   * O anexo dá o benefício só a parte dos produtos deste NCM (depende da descrição: sem açúcar,
   * fórmula infantil, pão francês...). O cálculo usa a alíquota padrão até alguém conferir.
   */
  cond?: string;
}

const zero = (base: string, ...ps: string[]): Regra2027[] => ps.map((p) => ({ p, t: "ZERO" as const, base }));
const red = (base: string, ...ps: string[]): Regra2027[] => ps.map((p) => ({ p, t: "RED60" as const, base }));
const cheia = (base: string, ...ps: string[]): Regra2027[] => ps.map((p) => ({ p, t: "PADRAO" as const, base }));
const condicional = (t: Tratamento2027, base: string, cond: string, ...ps: string[]): Regra2027[] => ps.map((p) => ({ p, t, base, cond }));

const AI = "Anexo I (cesta básica)";
const AXV = "Anexo XV (hortifrúti e ovos)";
const AVII = "Anexo VII (alimentos, redução de 60%)";
const AVIII = "Anexo VIII (higiene e limpeza, redução de 60%)";

export const REGRAS_2027: Regra2027[] = [
  // ---------- Anexo I: cesta básica nacional, alíquota zero ----------
  ...zero(AI, "100620", "100630", "10064000"),
  ...zero(AI, "04011010", "04011090", "04012010", "04012090", "04014010", "04015010"),
  ...zero(AI, "04021010", "04021090", "04022110", "04022120", "04022910", "04022920"),
  ...zero(AI, "19011010", "19011090"),
  ...zero(AI, "04051000", "15171000"),
  ...zero(AI, "07133319", "07133329", "07133399", "07133590"),
  ...zero(AI, "0901", "21011"),
  ...zero(AI, "15132120", "11062000", "19030000", "11022000", "11031300", "11041900", "11042300", "11010010"),
  ...zero(AI, "17011400", "17019900", "19021"),
  ...zero(AI, "19012010", "19012090", "11041200", "11042200", "11029000"),
  ...zero(AI, "0201", "0202", "02061000", "02062", "02102000"),
  ...zero(AI, "0203", "02063000", "02064", "020910", "02101"),
  ...zero(AI, "0204", "02109920", "02068000", "02069000"),
  ...zero(AI, "0207", "02099000", "0210991"),
  ...cheia("Exceção do Anexo I (foie gras)", "02074300", "02075300"),
  ...zero(AI, "0302", "0303", "0304"),
  ...cheia("Exceção do Anexo I (salmões, atuns, bacalhaus e outros)",
    "03021", "03023", "03025100", "03025200", "03025300", "03029", "03031", "03034", "03036300", "03036400", "03036500", "03039",
    "03044", "03045", "03047", "03048", "03049"),
  ...zero(AI, "04061010", "04061090", "04062000", "04069010", "04069020", "04069030"),
  ...zero(AI, "25010020", "25010090", "0903"),
  ...condicional("ZERO", AI, "só o pão francês", "19059090"),
  ...condicional("ZERO", AI, "só carne caprina", "02109990"),
  ...condicional("ZERO", AI, "só fórmulas infantis e dietoterápicas", "21069090"),
  ...condicional("ZERO", AI, "só farinha com baixo teor de proteína", "19019090"),

  // ---------- Anexo XV: hortícolas, frutas e ovos, alíquota zero ----------
  ...zero(AXV, "04072"),
  ...zero(AXV, "0701", "0702", "0703", "0704", "0705", "0706", "0707", "0708", "0709", "0710", "0714"),
  ...red("Anexo VII (cogumelos e trufas, fora do Anexo XV)", "07095", "07108000"),
  ...zero(AXV, "0803", "0804", "0805", "0806", "0807", "0808", "0809", "0810", "0811", "08011"),
  ...zero(AXV, "0601", "0602", "0603", "060420", "060490"),

  // ---------- Anexo VII: alimentos com redução de 60% ----------
  ...red(AVII, "03061", "03063", "03073100", "03073200", "03074200", "030743", "03075100", "03075200", "03079100", "03079200"),
  ...cheia("Exceção do Anexo VII (lagostas e lagostim)", "030611", "03061500", "03063100", "03063400", "03063910"),
  ...red(AVII, "04032000", "04039000", "04090000"),
  ...condicional("RED60", AVII, "só bebidas e compostos lácteos; energéticos e demais bebidas pagam alíquota cheia", "22029900"),
  ...red(AVII, "110100", "1102", "1105", "1106", "1208", "11031100", "11031900", "11041", "11042", "11081200"),
  ...red(AVII, "150790", "1508", "1511", "1512", "1513", "1514", "1515"),
  ...red(AVII, "19022000", "19023000", "19059010", "20029000"),
  ...condicional("RED60", AVII, "só sucos naturais sem açúcar e sem conservantes", "2009"),
  ...condicional("RED60", AVII, "só polpas sem açúcar e sem conservantes", "2008"),
  ...condicional("RED60", AVII, "só hortícolas apenas cozidos, sem sal nem outros ingredientes", "2004", "2005", "20021000"),
  // capítulos 7 e 8 (o que não está nos Anexos I e XV), 10 e 12
  ...red(AVII, "07", "08", "10", "12"),
  ...cheia("Fora do Anexo VII", "0711", "0812", "08140000"),
  ...condicional("RED60", AVII, "só frutas de casca rija regionais", "0802"),

  // ---------- Anexo VIII: higiene pessoal e limpeza com redução de 60% ----------
  ...red(AVIII, "34011190", "33061000", "96032100", "48181000", "38089419", "34011900", "96190000"),
];

/** Imposto Seletivo (cobrado uma vez do fabricante ou importador; chega no custo de compra). */
export const SELETIVO: { p: string; nome: string }[] = [
  { p: "22021000", nome: "bebidas açucaradas" },
  { p: "2203", nome: "cervejas" },
  { p: "2204", nome: "vinhos" }, { p: "2205", nome: "vermutes" }, { p: "2206", nome: "fermentadas" }, { p: "2208", nome: "destilados" },
  { p: "2402", nome: "cigarros" }, { p: "2403", nome: "fumo" },
];

/** PIS/Cofins de hoje pelo NCM. Só apoio: o CST do cadastro fiscal do ERP prevalece. */
const HOJE: { p: string; r: RegimeHoje; cond?: string }[] = [
  // bebidas frias (Lei 13.097/2015)
  { p: "2201", r: "MONOFASICO" }, { p: "2202", r: "MONOFASICO" }, { p: "2203", r: "MONOFASICO" },
  { p: "22029900", r: "MONOFASICO", cond: "bebidas lácteas deste NCM não são monofásicas" },
  // perfumaria e higiene pessoal (Lei 10.147/2000)
  { p: "3303", r: "MONOFASICO" }, { p: "3304", r: "MONOFASICO" }, { p: "3305", r: "MONOFASICO" }, { p: "3307", r: "MONOFASICO" },
  { p: "34011190", r: "MONOFASICO" }, { p: "34012010", r: "MONOFASICO" }, { p: "96032100", r: "MONOFASICO" },
  // medicamentos, pneus e câmaras
  { p: "3003", r: "MONOFASICO" }, { p: "3004", r: "MONOFASICO" }, { p: "4011", r: "MONOFASICO" }, { p: "4013", r: "MONOFASICO" },
  // cigarros: PIS/Cofins recolhidos pelo fabricante por substituição
  { p: "2402", r: "ST" },
  // alíquota zero de PIS/Cofins (cesta básica das Leis 10.925/2004 e 12.839/2013)
  ...["0201", "0202", "0203", "0204", "0206", "0207", "0302", "0303", "0304", "0401", "0402", "0405", "0406", "0407", "07", "08",
    "0901", "21011", "1006", "1101", "110220", "110313", "110620", "1507", "151710", "170114", "170199", "19021", "19059090",
    "3306", "48181000"].map((p) => ({ p, r: "ZERO" as RegimeHoje })),
];

export function digitosNcm(v: unknown): string {
  return String(v ?? "").replace(/\D/g, "");
}

function maisLonga<T extends { p: string }>(regras: T[], ncm: string): T | null {
  let melhor: T | null = null;
  for (const r of regras) {
    if (ncm.startsWith(r.p) && (!melhor || r.p.length > melhor.p.length)) melhor = r;
  }
  return melhor;
}

export interface Enquadramento2027 {
  /** tratamento usado no cálculo */
  tratamento: Tratamento2027;
  /** benefício que o NCM pode ter, quando depende da descrição do produto */
  possivel: Tratamento2027 | null;
  base: string;
  conferir: string | null;
  seletivo: string | null;
}

export function enquadrar2027(ncmBruto: unknown): Enquadramento2027 {
  const ncm = digitosNcm(ncmBruto);
  const sel = ncm ? maisLonga(SELETIVO, ncm) : null;
  const r = ncm.length >= 4 ? maisLonga(REGRAS_2027, ncm) : null;
  if (!r) {
    return { tratamento: "PADRAO", possivel: null, base: ncm.length >= 4 ? "Alíquota padrão" : "Sem NCM: alíquota padrão", conferir: ncm.length >= 4 ? null : "produto sem NCM no cadastro", seletivo: sel?.nome ?? null };
  }
  if (r.cond) return { tratamento: "PADRAO", possivel: r.t, base: r.base, conferir: r.cond, seletivo: sel?.nome ?? null };
  return { tratamento: r.t, possivel: null, base: r.base, conferir: null, seletivo: sel?.nome ?? null };
}

export function regimeHojePorNcm(ncmBruto: unknown): { regime: RegimeHoje; conferir: string | null } | null {
  const ncm = digitosNcm(ncmBruto);
  if (ncm.length < 4) return null;
  const r = maisLonga(HOJE, ncm);
  return r ? { regime: r.r, conferir: r.cond ?? null } : null;
}
