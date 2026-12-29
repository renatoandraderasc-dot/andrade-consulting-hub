// Gera o registro F150 da EFD-Contribuições com o crédito presumido de CBS sobre o estoque de abertura.
// Leiaute e regras: Nota Técnica EFD-Contribuições 013/2026 (lida em 29/12/2026):
//   |F150|NAT_BC_CRED|VL_TOT_EST|EST_IMP|VL_BC_EST|VL_BC_MEN_EST|CST_PIS|ALIQ_PIS|VL_CRED_PIS|
//        CST_COFINS|ALIQ_COFINS|VL_CRED_COFINS|DESC_EST|COD_CTA|
//   NAT_BC_CRED = 18; EST_IMP = parcela do estoque sem direito a crédito; VL_BC_EST = total − EST_IMP;
//   VL_BC_MEN_EST = 1/12 da base; crédito = base mensal × alíquota (1,65% e 7,6% para bens nacionais);
//   DESC_EST = código da tabela "Descrição do Estoque de Abertura da CBS".
// A cobrança da CBS foi adiada para 1º/03/2027 (STF, 21/12/2026) e a Receita ainda não disse se a base
// é o estoque de 31/12/2026 ou o de 28/02/2027: a tela gera o registro nas duas datas.
// O registro entra em UMA escrituração de janeiro a junho de 2027. O texto sai pronto para colar no
// bloco F; a transmissão da EFD continua sendo feita com o certificado digital da empresa.
// Limite conhecido: todo o estoque sai como nacional (o Hub não separa importados).
import { ALIQUOTA_CREDITO, PARCELAS, naListaFechada, type ItemInventario, type RegimeCredito } from "@/lib/inventarioAbertura";

export const ALIQ_PIS = 1.65;
export const ALIQ_COFINS = 7.6;
/** CST de crédito vinculado só a receita tributada no mercado interno. */
export const CST_CREDITO = "50";

/** Códigos da tabela "Descrição do Estoque de Abertura da CBS" usados pelo Hub (só bens nacionais). */
export const DESC_EST: Record<string, string> = {
  "1": "Bens nacionais - regime cumulativo",
  "3": "Bens nacionais - regime misto (vedação parcial)",
  "5": "Medicamentos, perfumaria e higiene (monofásico/substituição)",
  "6": "Veículos, autopeças, pneus e câmaras",
  "8": "Cigarros",
};

export interface OpcoesF150 {
  regime: RegimeCredito;
  /** true = os itens "Confirmar" também entram na base do crédito */
  incluirConferir: boolean;
  /** conta contábil (COD_CTA), opcional no registro */
  codCta: string;
}
export interface LinhaF150 {
  descEst: string;
  nome: string;
  itens: number;
  vlTotEst: number;
  estImp: number;
  vlBcEst: number;
  vlBcMenEst: number;
  vlCredPis: number;
  vlCredCofins: number;
}
export interface ResultadoF150 {
  texto: string;
  linhas: LinhaF150[];
  /** valor do inventário (soma dos VL_TOT_EST) */
  valorEstoque: number;
  base: number;
  /** parcela mensal: soma de VL_CRED_PIS e VL_CRED_COFINS */
  parcela: number;
  /** crédito do ano: parcela × 12 */
  credito: number;
  /** crédito dos itens "Confirmar" que ficaram fora (0 quando incluirConferir) */
  creditoFora: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const dec = (n: number, casas = 2) => n.toFixed(casas).replace(".", ",");

/** Código da descrição do estoque para um item que toma crédito. */
export function descEstDoItem(item: ItemInventario, regime: RegimeCredito): string {
  const mono = item.regimeHoje === "MONOFASICO" || item.regimeHoje === "ST";
  const lista = mono ? naListaFechada(item.ncm) : null;
  if (lista === "cigarros") return "8";
  if (lista === "pneus" || lista === "câmaras de ar") return "6";
  if (lista) return "5";
  // Lucro Real sem a lista só chega aqui pelo "Confirmar": monofásico não reconhecido pelo NCM.
  if (regime === "REAL") return "6";
  return "1";
}

export function gerarF150(itens: ItemInventario[], op: OpcoesF150): ResultadoF150 {
  const grupos = new Map<string, { itens: number; total: number; base: number }>();
  let semCredito = 0;
  let creditoFora = 0;
  for (const i of itens) {
    if (!(i.valor > 0)) continue;
    const toma = i.situacao === "ELEGIVEL" || (i.situacao === "CONFERIR" && op.incluirConferir);
    if (!toma || !(i.base > 0)) {
      semCredito += i.valor;
      if (i.situacao === "CONFERIR") creditoFora += i.credito;
      continue;
    }
    const cod = descEstDoItem(i, op.regime);
    const g = grupos.get(cod) ?? grupos.set(cod, { itens: 0, total: 0, base: 0 }).get(cod)!;
    g.itens += 1; g.total += i.valor; g.base += i.base;
  }
  // O estoque sem crédito entra uma vez só, na linha de maior base, para o total fechar com o inventário.
  const ordenados = [...grupos.entries()].sort((a, b) => b[1].base - a[1].base);
  const linhas: LinhaF150[] = ordenados.map(([descEst, g], k) => {
    const vlTotEst = r2(g.total + (k === 0 ? semCredito : 0));
    const vlBcEst = r2(g.base);
    const vlBcMenEst = r2(vlBcEst / PARCELAS);
    return {
      descEst, nome: DESC_EST[descEst] ?? "", itens: g.itens, vlTotEst, estImp: r2(vlTotEst - vlBcEst), vlBcEst, vlBcMenEst,
      vlCredPis: r2(vlBcMenEst * ALIQ_PIS / 100), vlCredCofins: r2(vlBcMenEst * ALIQ_COFINS / 100),
    };
  });
  const cta = op.codCta.trim().replace(/\|/g, " ");
  const texto = linhas.map((l) => [
    "", "F150", "18", dec(l.vlTotEst), dec(l.estImp), dec(l.vlBcEst), dec(l.vlBcMenEst),
    CST_CREDITO, dec(ALIQ_PIS, 4), dec(l.vlCredPis), CST_CREDITO, dec(ALIQ_COFINS, 4), dec(l.vlCredCofins), l.descEst, cta, "",
  ].join("|")).join("\r\n") + (linhas.length ? "\r\n" : "");
  const parcela = r2(linhas.reduce((s, l) => s + l.vlCredPis + l.vlCredCofins, 0));
  return {
    texto, linhas,
    valorEstoque: r2(linhas.reduce((s, l) => s + l.vlTotEst, 0)),
    base: r2(linhas.reduce((s, l) => s + l.vlBcEst, 0)),
    parcela, credito: r2(parcela * PARCELAS),
    creditoFora: r2(creditoFora),
  };
}

/** Aba do Excel com o registro F150 campo a campo. */
export function linhasF150(r: ResultadoF150) {
  return r.linhas.map((l) => ({
    "REG": "F150", "NAT_BC_CRED": "18", "VL_TOT_EST": l.vlTotEst, "EST_IMP": l.estImp, "VL_BC_EST": l.vlBcEst, "VL_BC_MEN_EST": l.vlBcMenEst,
    "CST_PIS": CST_CREDITO, "ALIQ_PIS": ALIQ_PIS, "VL_CRED_PIS": l.vlCredPis, "CST_COFINS": CST_CREDITO, "ALIQ_COFINS": ALIQ_COFINS, "VL_CRED_COFINS": l.vlCredCofins,
    "DESC_EST": l.descEst, "Descrição": l.nome, "Itens": l.itens, "Parcela mensal": r2(l.vlCredPis + l.vlCredCofins),
    [`Crédito em ${PARCELAS} parcelas`]: r2((l.vlCredPis + l.vlCredCofins) * PARCELAS),
    [`Conferência (base × ${String(ALIQUOTA_CREDITO).replace(".", ",")}%)`]: r2(l.vlBcEst * ALIQUOTA_CREDITO / 100),
  }));
}
