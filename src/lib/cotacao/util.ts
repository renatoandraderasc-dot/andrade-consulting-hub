import type { ItemNovo } from "./tipos";

export const brl = (v: number | null | undefined, casas = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: Math.max(casas, 4) });
export const numero = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export const dataBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
export const dataHoraBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
export const hojeSaoPaulo = (agora = new Date()) => agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Senha do fornecedor: 6 dígitos, gerada pelo Hub. */
export function gerarSenha(aleatorio: () => number = () => {
  const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 2 ** 32;
}): string {
  return String(Math.floor(aleatorio() * 1_000_000)).padStart(6, "0");
}

/** "12,50", "R$ 1.234,56", "12.5" → número; vazio ou inválido → null. Nunca negativo ou zero. */
export function lerPreco(texto: string | number | null | undefined): number | null {
  if (typeof texto === "number") return Number.isFinite(texto) && texto > 0 ? texto : null;
  let s = String(texto ?? "").replace(/[R$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 10000) / 10000;
  return n > 0 && n < 1e9 ? n : null;
}

/**
 * Lista colada do Excel ou digitada, uma linha por produto. Colunas separadas por TAB ou ";":
 *   descrição | descrição ; quantidade | código ; descrição | código ; descrição ; quantidade
 *   código ; EAN ; descrição ; quantidade
 */
export function lerListaColada(texto: string): ItemNovo[] {
  const itens: ItemNovo[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    const col = linha.split(/\t|;/).map((c) => c.trim());
    while (col.length && !col[col.length - 1]) col.pop();
    if (!col.length || !col.some(Boolean)) continue;
    let quantidade = 1;
    if (col.length > 1) {
      const q = lerPreco(col[col.length - 1]);
      const pareceCodigo = col.length === 2 && /^\d{1,14}$/.test(col[0]) && !/^\d/.test(col[1]);
      if (q !== null && !pareceCodigo) { quantidade = q; col.pop(); }
    }
    let codigo = "", ean = "", descricao = "";
    if (col.length === 1) descricao = col[0];
    else if (col.length === 2) [codigo, descricao] = col;
    else [codigo, ean, descricao] = [col[0], col[1], col.slice(2).join(" ")];
    if (/^(c[oó]d(igo)?|descri[cç][aã]o|produto)$/i.test(descricao) || /^(c[oó]d(igo)?)$/i.test(codigo)) continue; // cabeçalho
    if (!descricao) continue;
    itens.push({ codigo, ean, descricao, categoria: "", quantidade, unidade: "UN" });
  }
  return itens;
}

/** Junta listas sem repetir o mesmo produto (mesmo código ou, sem código, mesma descrição). */
export function juntarItens(atuais: ItemNovo[], novos: ItemNovo[]): ItemNovo[] {
  const chave = (i: ItemNovo) => (i.codigo ? `c:${i.codigo}` : `d:${i.descricao.toLowerCase()}`);
  const vistos = new Set(atuais.map(chave));
  const saida = [...atuais];
  for (const n of novos) if (!vistos.has(chave(n))) { vistos.add(chave(n)); saida.push(n); }
  return saida;
}

export const linkFornecedor = (origem: string, token: string) => `${origem.replace(/\/+$/, "")}/cotar/${token}`;

export function mensagemFornecedor(o: { fornecedor: string; loja: string; titulo: string; link: string; senha: string; prazo: string | null }) {
  return [
    `Olá, ${o.fornecedor}! O ${o.loja} abriu a cotação "${o.titulo}".`,
    `Informe seus preços neste link: ${o.link}`,
    `Sua senha: ${o.senha}`,
    o.prazo ? `Prazo para responder: ${dataBR(o.prazo)}.` : "",
  ].filter(Boolean).join("\n");
}

/** wa.me com DDI 55 quando o telefone tem DDD + número; sem telefone abre o WhatsApp para escolher o contato. */
export function linkWhatsApp(telefone: string, mensagem: string) {
  let d = telefone.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return `https://wa.me/${d.length >= 12 ? d : ""}?text=${encodeURIComponent(mensagem)}`;
}

/** Texto do pedido aprovado para mandar ao fornecedor (WhatsApp ou e-mail). */
export function mensagemPedido(o: { fornecedor: string; loja: string; titulo: string; itens: { descricao: string; quantidade: number; unidade: string; preco: number }[] }) {
  const total = o.itens.reduce((s, i) => s + i.quantidade * i.preco, 0);
  return [
    `Pedido de compra — ${o.loja}`,
    `Fornecedor: ${o.fornecedor}`,
    `Cotação: ${o.titulo}`,
    "",
    ...o.itens.map((i) => `${numero(i.quantidade)} ${i.unidade} — ${i.descricao} — ${brl(i.preco)} = ${brl(i.quantidade * i.preco)}`),
    "",
    `Total: ${brl(total)}`,
  ].join("\n");
}
