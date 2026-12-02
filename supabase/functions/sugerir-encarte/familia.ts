type Produto = {
  codigo: string;
  descricao: string;
  familia?: string;
  secao: string;
  grupo: string;
  subgrupo: string;
};

export type EscopoFamilia = "encarte" | "face" | "desligado";

const normalizar = (v: string) => v.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const especifico = (v: string) => v && !/^(OUTROS?|OUTRAS?|GERAL|DIVERSOS?|SEM CADASTRO|0)$/.test(v);

// ERP descriptions abbreviate the product type; without this the same type yields two families.
const ABREVIACOES: Record<string, string> = {
  CERV: "CERVEJA", REFRI: "REFRIGERANTE", REFRIG: "REFRIGERANTE", DETERG: "DETERGENTE", DET: "DETERGENTE",
  DESINF: "DESINFETANTE", AMAC: "AMACIANTE", BISC: "BISCOITO", MAC: "MACARRAO", SAB: "SABAO",
  SABON: "SABONETE", ACUC: "ACUCAR", HIG: "HIGIENICO", PAP: "PAPEL", SHAMP: "SHAMPOO", COND: "CONDICIONADOR",
  MARG: "MARGARINA", IOG: "IOGURTE", LING: "LINGUICA", SANIT: "SANITARIA", FAR: "FARINHA", ACHOC: "ACHOCOLATADO",
};

/** Description with the usual ERP abbreviations written out (upper case, no accents). */
export function expandirDescricao(descricao: string): string {
  return normalizar(descricao).split(" ").map((t) => ABREVIACOES[t] ?? t).join(" ");
}

/** Family means product type (detergent, toilet paper), whatever the brand or variant. */
export function familiaProduto(p: Produto, categoria = ""): string {
  const familia = normalizar(p.familia ?? "");
  if (especifico(familia)) return `familia:${familia}`;
  // These descriptions identify the families in legacy bridges without family fields.
  const descricao = expandirDescricao(p.descricao);
  if (/\bPAPEL HIGIENICO\b/.test(descricao)) return "tipo:PAPEL HIGIENICO";
  if (/\bDETERGENTE\b/.test(descricao)) return "tipo:DETERGENTE";
  const secao = normalizar(p.secao);
  for (const [nivel, valor] of [["subgrupo", p.subgrupo], ["categoria", categoria], ["grupo", p.grupo]]) {
    const nome = normalizar(valor);
    if (especifico(nome)) return `${nivel}:${secao}:${nome}`;
  }
  // Bridges that send only the section: the first word of the description is the type,
  // so an unclassified product stays eligible instead of blocking its slot.
  const primeira = descricao.split(" ").find((t) => /^[A-Z]{3,}$/.test(t));
  return primeira ? `desc:${secao}:${primeira}` : "";
}

/** Key stored in the used-families set, according to where the store forbids repeats. */
export function chaveFamilia(familia: string, face: string, escopo: EscopoFamilia): string {
  return escopo === "face" ? `${face}|${familia}` : familia;
}

export function podeSelecionarFamilia(familia: string, usadas: ReadonlySet<string>): boolean {
  return !!familia && !usadas.has(familia);
}

export function familiaLivre(
  familia: string, face: string, escopo: EscopoFamilia, usadas: ReadonlySet<string>,
): boolean {
  if (escopo === "desligado") return true;
  return podeSelecionarFamilia(chaveFamilia(familia, face, escopo), usadas);
}
