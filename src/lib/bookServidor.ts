/** Entrada do pacote usado pela função gerar-insights-book (ver `bun run book:bundle`). */
export { lerFontesBook, lerProdutosBook } from "@/lib/bookLeitura";
export { montarResumoBook, resumoEmTexto, conferirResposta } from "@/lib/bookResumo";
export { nomeMes } from "@/lib/book";
export { mesValido, ultimoMesFechado } from "@/lib/carteira";
