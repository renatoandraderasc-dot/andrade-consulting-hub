// Descrição para encarte: a promoção vale para o produto e para todos da mesma
// família, então sabor/fragrância e o que vem depois da gramagem saem do texto.
// Ex.: "REFR FRISCO LARANJA 18G PO              DP18" -> "REFR FRISCO 18G".

const UNIDADES = "KG|GR?|MG|ML|LTS?|L|UND?|MTS?|M|CM|MM";
const MEDIDA = new RegExp(`^\\d+(?:[.,]\\d+)?(?:X\\d+(?:[.,]\\d+)?)?(?:${UNIDADES})$`);
const NUMERO = /^\d+(?:[.,]\d+)?$/;
const UNIDADE = new RegExp(`^(?:${UNIDADES})$`);
const EMBALAGEM = /^(?:DP|CX|FD|PCT|PC|EMB|CT|DY)\d+$/;
const MARCADORES = new Set(["SABOR", "SABORES", "SAB", "FRAG", "FRAGRANCIA", "AROMA"]);
const CONECTORES = new Set(["DE", "DA", "DO", "E", "COM", "C/"]);

const SABORES = new Set([
  // frutas e sabores
  "LARANJA", "UVA", "MORANGO", "LIMAO", "MARACUJA", "ABACAXI", "TANGERINA", "GUARANA", "PESSEGO", "MANGA",
  "GOIABA", "CAJU", "COCO", "MACA", "BANANA", "PERA", "MELANCIA", "FRAMBOESA", "AMORA", "CEREJA", "ACEROLA",
  "GRAVIOLA", "CUPUACU", "ACAI", "KIWI", "MELAO", "MAMAO", "AMEIXA", "LIMONADA", "FRUTAS", "VERMELHAS",
  "SILVESTRES", "TROPICAIS", "CITRICAS", "TUTTI", "FRUTTI", "CHOCOLATE", "BAUNILHA", "MENTA", "HORTELA",
  "CANELA", "CARAMELO", "CAPPUCCINO", "NAPOLITANO", "FLOCOS", "CREME", "LEITE", "DOCE", "MEL",
  "GALINHA", "CARNE", "BACON", "COSTELA", "CALABRESA", "QUEIJO", "CHURRASCO", "PICANHA", "TOMATE",
  // fragrâncias
  "LAVANDA", "JASMIM", "EUCALIPTO", "PINHO", "FLORAL", "FLORES", "FLOR", "ROSAS", "ROSA", "ALGODAO", "ALOE",
  "VERA", "ERVA", "CAMOMILA", "TALCO", "BRISA", "FRESCOR", "NEUTRO", "CLEAR", "CITRUS", "MARINE", "OCEANO",
  "PRIMAVERA", "CAMPESTRE", "HERBAL", "LIRIO", "ORQUIDEA", "CEDRO", "SANDALO", "BAMBU", "VERBENA",
]);

const normalizar = (v: string) => String(v ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Separa o texto antes da gramagem e a gramagem; o que vem depois é descartado. */
function partes(descricao: string): { cabeca: string[]; medida: string } {
  const t = normalizar(descricao).split(" ").filter(Boolean);
  for (let i = 1; i < t.length; i++) {
    if (MEDIDA.test(t[i])) return { cabeca: t.slice(0, i), medida: t[i] };
    if (NUMERO.test(t[i]) && UNIDADE.test(t[i + 1] ?? "")) return { cabeca: t.slice(0, i), medida: t[i] + t[i + 1] };
  }
  while (t.length > 2 && EMBALAGEM.test(t[t.length - 1])) t.pop();
  return { cabeca: t, medida: "" };
}

/**
 * Descrição para encarte de um produto.
 * `irmaos`: descrições dos outros produtos da mesma família; o que muda entre
 * os que começam com as mesmas três palavras (tipo e marca) é tratado como variação.
 */
export function descricaoEncarte(descricao: string, irmaos: string[] = []): string {
  const original = normalizar(descricao);
  const { cabeca, medida } = partes(original);
  if (cabeca.length < 2) return original;

  const mesmaLinha = irmaos
    .map((d) => partes(d).cabeca)
    .filter((c) => c[0] === cabeca[0] && c[1] === cabeca[1] && c[2] === cabeca[2] && c.join(" ") !== cabeca.join(" "));

  const fora = cabeca.map((tok, i) => {
    if (i < 2) return false;
    if (SABORES.has(tok) || MARCADORES.has(tok)) return true;
    return i > 2 && mesmaLinha.length > 0 && !mesmaLinha.every((c) => c.includes(tok));
  });
  // Conector que ficou solto ("FLOR DE LARANJEIRA" -> "DE") sai junto.
  for (let passo = 0; passo < 2; passo++) {
    for (let i = cabeca.length - 1; i >= 2; i--) {
      if (!fora[i] && CONECTORES.has(cabeca[i]) && (i === cabeca.length - 1 || fora[i + 1])) fora[i] = true;
    }
  }
  const final = [...cabeca.filter((_, i) => !fora[i]), medida].filter(Boolean);
  return final.join(" ");
}

export interface ProdutoDescricao { codigo: string; descricao: string; familia?: string | null }

/** Descrição para encarte de cada produto (chave: código), usando a família de cada um. */
export function gerarDescricoesEncarte(itens: ProdutoDescricao[]): Map<string, string> {
  const familias = new Map<string, string[]>();
  for (const p of itens) {
    const f = normalizar(p.familia ?? "");
    if (!f) continue;
    const lista = familias.get(f) ?? [];
    lista.push(p.descricao);
    familias.set(f, lista);
  }
  const saida = new Map<string, string>();
  for (const p of itens) {
    saida.set(String(p.codigo), descricaoEncarte(p.descricao, familias.get(normalizar(p.familia ?? "")) ?? []));
  }
  return saida;
}
