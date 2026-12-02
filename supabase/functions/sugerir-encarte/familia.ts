type Produto = {
  codigo: string;
  descricao: string;
  familia?: string;
  secao: string;
  grupo: string;
  subgrupo: string;
};

const normalizar = (v: string) => v.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const especifico = (v: string) => v && !/^(OUTROS?|OUTRAS?|GERAL|DIVERSOS?|SEM CADASTRO|0)$/.test(v);

/** Family is global to the leaflet, never scoped to face or relaxation level. */
export function familiaProduto(p: Produto, categoria = ""): string {
  const familia = normalizar(p.familia ?? "");
  if (especifico(familia)) return `familia:${familia}`;
  // These descriptions identify the families in legacy bridges without family fields.
  const descricao = normalizar(p.descricao);
  if (/\b(?:PAPEL|PAP)\s+HIG(?:IENICO)?\b/.test(descricao)) return "tipo:PAPEL HIGIENICO";
  if (/\bDETERG(?:ENTE)?\b/.test(descricao)) return "tipo:DETERGENTE";
  const secao = normalizar(p.secao);
  for (const [nivel, valor] of [["subgrupo", p.subgrupo], ["categoria", categoria], ["grupo", p.grupo]]) {
    const nome = normalizar(valor);
    if (especifico(nome)) return `${nivel}:${secao}:${nome}`;
  }
  // No reliable family: don't manufacture one from the product code or brand.
  return "";
}

export function podeSelecionarFamilia(familia: string, usadas: ReadonlySet<string>): boolean {
  return !!familia && !usadas.has(familia);
}