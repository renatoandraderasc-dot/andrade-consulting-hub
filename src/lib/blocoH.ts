// Gera o Bloco H da EFD ICMS/IPI (inventário) a partir do inventário da tela.
// Leiaute conferido no Guia Prático da EFD ICMS/IPI, versão 3.2.4:
//   H001 |IND_MOV|            H005 |DT_INV|VL_INV|MOT_INV|
//   H010 |COD_ITEM|UNID|QTD(3)|VL_UNIT(6)|VL_ITEM(2)|IND_PROP|COD_PART|TXT_COMPL|COD_CTA|VL_ITEM_IR|
//   H990 |QTD_LIN_H|          0190 |UNID|DESCR|
//   0200 |COD_ITEM|DESCR_ITEM|COD_BARRA|COD_ANT_ITEM|UNID_INV|TIPO_ITEM|COD_NCM|EX_IPI|COD_GEN|COD_LST|ALIQ_ICMS|CEST|
// Regras usadas: VL_INV = soma dos VL_ITEM; só entra item com quantidade e valor maiores que zero;
// H020 não é exigido no motivo 01; decimais com vírgula, datas ddmmaaaa, campo vazio = "||".
// O bloco sozinho não é uma EFD: ele entra na escrituração de fevereiro, feita pela contabilidade.
import type { ItemInventario } from "@/lib/inventarioAbertura";

export interface OpcoesBlocoH {
  /** data do inventário, aaaa-mm-dd */
  data: string;
  /** conta contábil do estoque (COD_CTA); obrigatória nos perfis A e B da EFD */
  codCta: string;
  /** inclui os registros 0190 e 0200 dos itens inventariados */
  incluirCadastro: boolean;
  /** tabela de unidades do ERP (id -> linha), para traduzir o código em sigla */
  unidades?: Map<string, Record<string, unknown>>;
}

export interface ResultadoBlocoH {
  texto: string;
  linhas: number;
  itens: number;
  valor: number;
  /** itens da tela que ficaram fora do arquivo, por motivo */
  fora: { negativos: number; semCusto: number; zerados: number };
  /** itens que saíram com UN por falta de unidade reconhecida */
  unidadePadrao: number;
  semNcm: number;
}

/** Texto aceito pela EFD: sem "|", sem caracteres de controle, sem acento, sem espaço nas pontas. */
export function limparTexto(v: unknown, max = 255): string {
  return String(v ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[|\u0000-\u001f]/g, " ")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ").trim().slice(0, max).trim();
}

export const decimal = (n: number, casas: number) => n.toFixed(casas).replace(".", ",");
const dataEfd = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(0, 4)}`;
const linha = (campos: (string | number)[]) => `|${campos.join("|")}|`;

/** Sigla da unidade: a da tabela do ERP, o próprio texto do cadastro, ou UN. */
export function siglaUnidade(bruta: string, unidades?: Map<string, Record<string, unknown>>): { sigla: string; padrao: boolean } {
  const doErp = bruta && unidades ? unidades.get(bruta) : undefined;
  const texto = doErp ? String(doErp.sigla ?? doErp.abreviacao ?? doErp.descricao ?? "") : /[a-z]/i.test(bruta) && !bruta.includes(":") ? bruta : "";
  const sigla = limparTexto(texto).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return sigla ? { sigla, padrao: false } : { sigla: "UN", padrao: true };
}

export function gerarBlocoH(itens: ItemInventario[], op: OpcoesBlocoH): ResultadoBlocoH {
  const fora = { negativos: 0, semCusto: 0, zerados: 0 };
  let unidadePadrao = 0, semNcm = 0, soma = 0;
  const cadastro: string[] = [];
  const h010: string[] = [];
  const unidadesUsadas = new Map<string, string>();
  const vistos = new Set<string>();
  const codCta = limparTexto(op.codCta, 60);

  for (const i of itens) {
    if (i.quantidade < 0) { fora.negativos += 1; continue; }
    if (i.quantidade === 0) { fora.zerados += 1; continue; }
    if (i.custo === null) { fora.semCusto += 1; continue; }
    const codigo = limparTexto(i.codigo, 60);
    // Mesmo código duas vezes (loja = todas) quebraria a chave do H010.
    if (!codigo || vistos.has(codigo)) continue;
    const qtd = Number(i.quantidade.toFixed(3));
    const unit = Number(i.custo.toFixed(6));
    const valor = Math.round(qtd * unit * 100) / 100;
    if (!(qtd > 0) || !(valor > 0)) { fora.zerados += 1; continue; }
    vistos.add(codigo);
    const { sigla, padrao } = siglaUnidade(i.unidade, op.unidades);
    if (padrao) unidadePadrao += 1;
    unidadesUsadas.set(sigla, sigla === "UN" ? "UNIDADE" : sigla === "KG" ? "QUILOGRAMA" : sigla);
    soma += Math.round(valor * 100);
    const ncm = i.ncm.length === 8 ? i.ncm : "";
    if (!ncm) semNcm += 1;
    h010.push(linha(["H010", codigo, sigla, decimal(qtd, 3), decimal(unit, 6), decimal(valor, 2), "0", "", "", codCta, ""]));
    if (op.incluirCadastro) {
      const ean = /^\d{8,14}$/.test(i.ean) ? i.ean : "";
      cadastro.push(linha(["0200", codigo, limparTexto(i.descricao) || codigo, ean, "", sigla, "00", ncm, "", ncm ? ncm.slice(0, 2) : "", "", "", ""]));
    }
  }

  const valorTotal = soma / 100;
  const blocoH = h010.length
    ? [linha(["H001", "0"]), linha(["H005", dataEfd(op.data), decimal(valorTotal, 2), "01"]), ...h010]
    : [linha(["H001", "0"]), linha(["H005", dataEfd(op.data), "0,00", "01"])];
  blocoH.push(linha(["H990", blocoH.length + 1]));
  const u0190 = op.incluirCadastro ? [...unidadesUsadas.entries()].sort().map(([sigla, nome]) => linha(["0190", sigla, nome])) : [];
  const todas = [...u0190, ...cadastro, ...blocoH];
  return { texto: todas.join("\r\n") + "\r\n", linhas: todas.length, itens: h010.length, valor: valorTotal, fora, unidadePadrao, semNcm };
}
