// Desenha o estudo do crédito de CBS sobre o estoque em PDF: 7 páginas 16:9 (1280 x 720), texto
// vetorial (nítido em qualquer zoom) e fundo sempre branco. Não calcula nada: recebe o estudo pronto
// de inventarioEstudo.ts, que por sua vez usa os números da tela.
import jsPDF from "jspdf";
import logoUrl from "@/assets/andrade-logo.png";
import { DATAS_INVENTARIO, type ItemInventario } from "@/lib/inventarioAbertura";
import { ALIQUOTA_CREDITO, PARCELAS, valorNegativo, type EstudoCredito } from "@/lib/inventarioEstudo";

const W = 1280, H = 720, M = 56, LARGURA = W - 2 * M;
const COR = { texto: "#2f3d45", titulo: "#263238", laranja: "#c95200", barra: "#546e7a", barraMaior: "#e8670a", cartao: "#f3f5f6", linha: "#d5dbde", suave: "#6b7a83" };
// As fontes padrão do PDF (Helvetica, equivalente à Arial) cobrem os acentos do português; o que
// estiver fora desse conjunto é trocado por um equivalente simples para nunca sair um quadrado.
const limpar = (s: unknown) => String(s ?? "")
  .replace(/[\u2013\u2014\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, "...")
  .replace(/[\u00A0\u202F]/g, " ").replace(/[^\x0A\x20-\x7E\u00A1-\u00FF]/g, "");

const brl = (v: number) => limpar(v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (v: number) => v.toLocaleString("pt-BR");
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dataHoraBr = (iso: string | null) => (iso ? limpar(new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })).replace(",", " às") : "data não registrada");

export const nomeArquivoEstudo = (loja: string) => `${loja.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Loja"} - Estudo Credito CBS Estoque.pdf`;

/** Logo da Andrade como imagem embutível no PDF; null quando não der para ler. */
export async function carregarLogoEstudo(): Promise<string | null> {
  try {
    const blob = await (await fetch(logoUrl)).blob();
    return await new Promise<string | null>((ok) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(typeof leitor.result === "string" ? leitor.result : null);
      leitor.onerror = () => ok(null);
      leitor.readAsDataURL(blob);
    });
  } catch { return null; }
}

interface Coluna { t: string; w: number; a?: "left" | "right"; quebra?: boolean }
interface OpTexto { tam?: number; negrito?: boolean; cor?: string; a?: "left" | "right" | "center"; largura?: number; maxLinhas?: number }

export function gerarEstudoPdf(e: EstudoCredito, logo: string | null): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: [W, H], compress: true });
  doc.setProperties({ title: `${e.loja} - Crédito de CBS sobre o estoque`, author: "Andrade Assessoria Comercial" });
  const r = e.resumo;
  const TOTAL_PAGINAS = 7;
  let pagina = 0;

  const fonte = (tam: number, negrito = false, cor = COR.texto) => { doc.setFont("helvetica", negrito ? "bold" : "normal"); doc.setFontSize(tam); doc.setTextColor(cor); };
  const larguraDe = (s: string) => doc.getTextWidth(s);
  /** Corta o texto com reticências para caber em uma linha. Usa a fonte já definida. */
  const caber = (s: string, largura: number) => {
    let t = limpar(s);
    if (larguraDe(t) <= largura) return t;
    while (t.length > 1 && larguraDe(`${t}...`) > largura) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  };
  /** Escreve um texto com quebra de linha a partir do topo `y`; devolve o y logo abaixo dele. */
  const texto = (s: string, x: number, y: number, o: OpTexto = {}) => {
    const tam = o.tam ?? 15;
    fonte(tam, o.negrito, o.cor);
    let linhas: string[] = o.largura ? doc.splitTextToSize(limpar(s), o.largura) : [limpar(s)];
    if (o.maxLinhas && linhas.length > o.maxLinhas) { linhas = linhas.slice(0, o.maxLinhas); linhas[linhas.length - 1] = caber(`${linhas[linhas.length - 1]} ...`, o.largura ?? LARGURA); }
    const alt = tam * 1.3;
    linhas.forEach((l, i) => doc.text(l, x, y + i * alt, { baseline: "top", align: o.a ?? "left" }));
    return y + linhas.length * alt;
  };
  const cartao = (x: number, y: number, w: number, h: number) => { doc.setFillColor(COR.cartao); doc.roundedRect(x, y, w, h, 12, 12, "F"); };
  const linha = (x1: number, y: number, x2: number, cor = COR.linha, esp = 1) => { doc.setDrawColor(cor); doc.setLineWidth(esp); doc.line(x1, y, x2, y); };

  const rodape = () => {
    linha(M, H - 46, W - M);
    fonte(11, false, COR.suave);
    const n = `${pagina} / ${TOTAL_PAGINAS}`;
    doc.text(n, W - M, H - 34, { baseline: "top", align: "right" });
    doc.text(caber(`${e.loja} | Crédito de CBS sobre o estoque | Posição de ${dataBr(e.data)}, consultado em ${dataHoraBr(e.consultadoEm)}`, LARGURA - 80), M, H - 34, { baseline: "top" });
  };
  const novaPagina = () => {
    if (pagina > 0) doc.addPage([W, H], "landscape");
    pagina += 1;
    doc.setFillColor("#ffffff"); doc.rect(0, 0, W, H, "F");
    rodape();
  };
  /** Título (até 2 linhas, reduzindo a letra se preciso), subtítulo e logo; devolve onde o conteúdo começa. */
  const cabecalho = (titulo: string, sub?: string) => {
    novaPagina();
    const lado = 78;
    if (logo) doc.addImage(logo, "PNG", W - M - lado, 26, lado, lado, "logo", "FAST");
    const larg = LARGURA - lado - 28;
    let tam = 30;
    fonte(tam, true);
    while (tam > 20 && doc.splitTextToSize(limpar(titulo), larg).length > 2) { tam -= 1; fonte(tam, true); }
    let y = texto(titulo, M, 40, { tam, negrito: true, cor: COR.titulo, largura: larg, maxLinhas: 2 });
    if (sub) y = texto(sub, M, y + 6, { tam: 15, cor: COR.suave, largura: larg, maxLinhas: 2 });
    return Math.max(y + 24, 128);
  };
  /** Cartão com rótulo, número em destaque e linhas de apoio. */
  const cartaoNumero = (x: number, y: number, w: number, h: number, rotulo: string, valor: string, apoio: string, destaque = false) => {
    cartao(x, y, w, h);
    fonte(14, true, COR.suave); doc.text(caber(rotulo, w - 40), x + 20, y + 16, { baseline: "top" });
    let tam = Math.min(34, h * 0.3);
    fonte(tam, true); while (tam > 16 && larguraDe(limpar(valor)) > w - 40) { tam -= 1; fonte(tam, true); }
    texto(valor, x + 20, y + 40, { tam, negrito: true, cor: destaque ? COR.laranja : COR.titulo });
    texto(apoio, x + 20, y + 44 + tam * 1.3, { tam: 14, largura: w - 40, maxLinhas: Math.max(1, Math.floor((h - 52 - tam * 1.3) / 18.2)) });
  };
  const tabela = (x: number, y: number, cols: Coluna[], linhas: string[][], o: { tam?: number; alt?: number; total?: boolean } = {}) => {
    const tam = o.tam ?? 15, altMin = o.alt ?? 36, pad = 10;
    const largura = cols.reduce((s, c) => s + c.w, 0);
    let cx = x;
    fonte(13, true, COR.barra);
    for (const c of cols) { doc.text(caber(c.t, c.w - 2 * pad), c.a === "right" ? cx + c.w - pad : cx + pad, y + 6, { baseline: "top", align: c.a ?? "left" }); cx += c.w; }
    y += 26; linha(x, y, x + largura, COR.barra, 1.2);
    linhas.forEach((cel, li) => {
      const ultimaTotal = !!o.total && li === linhas.length - 1;
      fonte(tam, ultimaTotal);
      const partes = cols.map((c, i) => (c.quebra ? doc.splitTextToSize(limpar(cel[i] ?? ""), c.w - 2 * pad) as string[] : [caber(cel[i] ?? "", c.w - 2 * pad)]));
      const alt = Math.max(altMin, Math.max(...partes.map((p) => p.length)) * tam * 1.3 + 14);
      cx = x;
      cols.forEach((c, i) => {
        const p = partes[i];
        const y0 = y + (alt - p.length * tam * 1.3) / 2 + tam * 0.12;
        p.forEach((l, k) => doc.text(l, c.a === "right" ? cx + c.w - pad : cx + pad, y0 + k * tam * 1.3, { baseline: "top", align: c.a ?? "left" }));
        cx += c.w;
      });
      y += alt; linha(x, y, x + largura, ultimaTotal ? COR.barra : COR.linha, ultimaTotal ? 1.2 : 0.8);
    });
    return y;
  };
  const semLinhas = (x: number, y: number, w: number, msg: string) => { cartao(x, y, w, 60); texto(msg, x + 20, y + 21, { tam: 14, cor: COR.suave, largura: w - 40, maxLinhas: 1 }); return y + 60; };
  const bloco = (x: number, y: number, w: number, titulo: string, itens: string[], marcador = true) => {
    y = texto(titulo, x, y, { tam: 19, negrito: true, cor: COR.laranja, largura: w }) + 10;
    for (const it of itens) {
      if (marcador) { doc.setFillColor(COR.laranja); doc.circle(x + 5, y + 10, 3, "F"); }
      y = texto(it, x + (marcador ? 18 : 0), y, { tam: 16, largura: w - (marcador ? 18 : 0) }) + 9;
    }
    return y;
  };
  const produto = (i: ItemInventario) => `${i.codigo} · ${i.descricao}`.replace("·", "-");

  // ---------------------------------------------------------------- 1. capa
  novaPagina();
  doc.setFillColor(COR.barraMaior); doc.rect(0, 0, 14, H, "F");
  if (logo) doc.addImage(logo, "PNG", 830, 150, 380, 380, "logo", "FAST");
  texto("ESTUDO DO ESTOQUE DE ABERTURA", M + 14, 170, { tam: 14, negrito: true, cor: COR.laranja });
  let y = texto("Crédito de CBS sobre o estoque", M + 14, 200, { tam: 52, negrito: true, cor: COR.titulo, largura: 720 });
  y = texto(e.loja, M + 14, y + 14, { tam: 30, negrito: true, cor: COR.laranja, largura: 720, maxLinhas: 2 });
  y = texto(`Quanto vale o estoque, quanto dele vira crédito e o que acertar antes do inventário de ${dataBr(e.dataInventario)}`, M + 14, y + 22, { tam: 20, largura: 700 });
  texto(`Posição de ${dataBr(e.data)}, consultada em ${dataHoraBr(e.consultadoEm)}`, M + 14, y + 26, { tam: 15, cor: COR.suave, largura: 700 });

  // ---------------------------------------------------------------- 2. resumo
  const temCredito = r.creditoElegivel > 0;
  y = cabecalho(
    temCredito ? `O estoque deve gerar cerca de ${brl(r.creditoElegivel)} de crédito, ou ${brl(r.parcela)} por mês`
      : r.creditoConferir > 0 ? `Ainda não há crédito confirmado: ${brl(r.creditoConferir)} dependem de confirmação`
        : "Com o regime escolhido, o estoque não gera crédito de CBS",
    `Regime em 2027: ${e.regimeNome}. Valor do item: ${e.criterioValor}. Quantidade: ${e.quantidadeNome}.`,
  );
  {
    const g = 24, w = (LARGURA - 2 * g) / 3, h = 168;
    cartaoNumero(M, y, w, h, "Valor do estoque", brl(r.valorInventario), `${num(e.itensPositivos)} itens com saldo positivo`);
    cartaoNumero(M + w + g, y, w, h, "Parte que gera crédito", e.semCredito ? "-" : brl(r.baseElegivel), e.semCredito ? "Sem crédito no regime escolhido" : `${pct(e.parteCredito)} do valor do estoque`);
    cartaoNumero(M + 2 * (w + g), y, w, h, `Crédito de CBS (${ALIQUOTA_CREDITO.toLocaleString("pt-BR")}%)`, e.semCredito ? "-" : brl(r.creditoElegivel),
      e.semCredito ? "Sem crédito no regime escolhido" : `${PARCELAS} parcelas mensais de ${brl(r.parcela)}${r.creditoConferir > 0 ? `. Outros ${brl(r.creditoConferir)} a confirmar.` : ""}`, true);
    y += h + 36;
    const wc = (LARGURA - 48) / 2;
    bloco(M, y, wc, "O que é esse crédito", [
      "É um crédito sobre as mercadorias que já estavam na loja na virada para o novo imposto. Ele reconhece o PIS e a Cofins embutidos nesse estoque.",
      "Não é dinheiro em caixa: só pode ser usado para abater a própria CBS que a loja tiver a pagar, em parcelas mensais.",
    ], false);
    bloco(M + wc + 48, y, wc, "O que mais importa para a loja", [
      r.negativos > 0 ? `${num(r.negativos)} itens estão com saldo negativo e precisam ser acertados antes do inventário.` : "Nenhum item está com saldo negativo nesta posição.",
      e.maiorDepartamento ? `${e.maiorDepartamento.nome} é o departamento de maior valor: ${brl(e.maiorDepartamento.valor)}, ${pct(e.maiorDepartamento.parte)} do estoque.` : "Não há itens com valor nesta posição.",
    ]);
  }

  // ---------------------------------------------------------------- 3. o que não entra
  y = cabecalho(
    r.valorInventario > 0 ? `${pct(1 - e.parteCredito)} do estoque não entra no crédito` : "Não há estoque com valor nesta posição",
    `Valor do estoque por situação de PIS/Cofins de hoje. Motivos conforme o regime escolhido: ${e.regimeNome}.`,
  );
  {
    const cols: Coluna[] = [{ t: "Situação de PIS/Cofins", w: 250 }, { t: "Itens", w: 90, a: "right" }, { t: "Valor", w: 170, a: "right" }, { t: "Parte", w: 90, a: "right" }, { t: "Motivo", w: LARGURA - 600, quebra: true }];
    const linhas = e.situacoes.map((s) => [s.nome, num(s.itens), brl(s.valor), pct(s.parte), s.motivo]);
    linhas.push(["Total do estoque", num(e.situacoes.reduce((s, x) => s + x.itens, 0)), brl(r.valorInventario), r.valorInventario > 0 ? "100,0%" : "0,0%", ""]);
    y = tabela(M, y, cols, linhas, { alt: 56, total: true });
    texto(`"Imposto pago na indústria" reúne os produtos em que o PIS e a Cofins já foram recolhidos pelo fabricante ou importador (monofásicos e substituição). "Outros" reúne os isentos. Mesmo em uma situação que gera crédito, ficam fora os itens sem custo e a quantidade sem nota de compra.`, M, y + 22, { tam: 14, cor: COR.suave, largura: LARGURA, maxLinhas: 3 });
  }

  // ---------------------------------------------------------------- 4. crédito por tipo
  {
    const grupos = e.grupos.filter((g) => g.chave !== "DEMAIS" || g.credito > 0);
    const totalGrupos = e.grupos.reduce((s, g) => s + g.credito, 0);
    const maior = [...e.grupos].sort((a, b) => b.credito - a.credito)[0];
    const parte = totalGrupos > 0 ? maior.credito / totalGrupos : 0;
    y = cabecalho(
      totalGrupos <= 0 ? "Nenhum item gera crédito com o regime escolhido"
        : maior.chave === "CONFIRMAR" ? `${pct(parte)} do crédito possível ainda precisa ser confirmado`
          : `${maior.nome} ${maior.chave === "CIGARROS" || maior.chave === "DEMAIS" ? "concentram" : "concentra"} ${pct(parte)} do crédito`,
      totalGrupos > 0 ? `Percentual sobre ${brl(totalGrupos)}: crédito confirmado mais o que falta confirmar.` : undefined,
    );
    const wt = 760;
    texto("10 maiores créditos", M, y, { tam: 16, negrito: true, cor: COR.titulo });
    if (e.maioresCreditos.length) {
      tabela(M, y + 26, [{ t: "Produto", w: 370 }, { t: "Estoque", w: 100, a: "right" }, { t: "Valor", w: 145, a: "right" }, { t: "Crédito", w: 145, a: "right" }],
        e.maioresCreditos.map((i) => [`${produto(i)}${i.situacao === "CONFERIR" ? " (a confirmar)" : ""}`, qtd(i.quantidade), brl(i.valor), brl(i.credito)]), { alt: 38 });
    } else semLinhas(M, y + 30, wt, "Nenhum item com crédito nesta posição.");
    const xc = M + wt + 32, wc = LARGURA - wt - 32, g = 14, hc = Math.min(132, (H - 70 - y - g * (grupos.length - 1)) / grupos.length);
    grupos.forEach((gr, i) => cartaoNumero(xc, y + i * (hc + g), wc, hc, `Crédito: ${gr.nome}`, brl(gr.credito),
      `${num(gr.itens)} itens${totalGrupos > 0 ? `, ${pct(gr.credito / totalGrupos)} do total` : ""}`, gr.chave === maior.chave && totalGrupos > 0));
  }

  // ---------------------------------------------------------------- 5. departamentos
  {
    const d = e.maiorDepartamento;
    y = cabecalho(d ? `${d.nome} é o maior departamento, com ${pct(d.parte)} do valor do estoque` : "Não há estoque com valor nesta posição", "Valor do estoque com saldo positivo, por departamento.");
    const wb = 600, rot = 190, val = 190, maxBarra = wb - rot - val - 16;
    const topo = Math.max(...e.departamentos.map((x) => x.valor), 0);
    const passo = Math.min(40, (H - 64 - y) / Math.max(1, e.departamentos.length));
    e.departamentos.forEach((x, i) => {
      const yy = y + i * passo, hb = passo - 12;
      fonte(14); doc.text(caber(x.nome, rot - 10), M + rot - 10, yy + hb / 2 - 7, { baseline: "top", align: "right" });
      doc.setFillColor(i === 0 && x.valor > 0 ? COR.barraMaior : COR.barra);
      const wbar = topo > 0 ? Math.max(2, (x.valor / topo) * maxBarra) : 2;
      doc.roundedRect(M + rot, yy, wbar, hb, 3, 3, "F");
      fonte(14, true); doc.text(`${brl(x.valor)}  ${pct(x.parte)}`, M + rot + wbar + 8, yy + hb / 2 - 7, { baseline: "top" });
    });
    if (!e.departamentos.length) semLinhas(M, y, wb, "Nenhum departamento com valor.");
    const xt = M + wb + 40, wt = LARGURA - wb - 40;
    texto("Contar primeiro", xt, y, { tam: 16, negrito: true, cor: COR.titulo });
    let yt = y + 26;
    if (e.contar.length) yt = tabela(xt, yt, [{ t: "Produto", w: wt - 250, quebra: true }, { t: "Estoque", w: 100, a: "right" }, { t: "Valor", w: 150, a: "right" }], e.contar.map((i) => [produto(i), qtd(i.quantidade), brl(i.valor)]), { alt: 44 });
    else yt = semLinhas(xt, yt + 4, wt, "Nenhum produto escolhido para esta lista.");
    texto("São os itens de maior valor em estoque: um erro de contagem neles pesa mais no valor do inventário e no crédito. Vale começar a contagem por eles.", xt, yt + 18, { tam: 14, cor: COR.suave, largura: wt, maxLinhas: 4 });
  }

  // ---------------------------------------------------------------- 6. negativos
  y = cabecalho(
    r.negativos > 0 ? `${num(r.negativos)} itens negativos para acertar antes do inventário` : "Nenhum item negativo para acertar antes do inventário",
    `Saldo negativo não entra no inventário nem no crédito. Posição de ${dataBr(e.data)}.`,
  );
  {
    const g = 24, w = (LARGURA - 2 * g) / 3, h = 150;
    cartaoNumero(M, y, w, h, "Itens negativos", num(r.negativos), `${brl(e.valorNegativos)} em módulo, pelo custo do cadastro`, r.negativos > 0);
    cartaoNumero(M + w + g, y, w, h, "Com saldo e sem nota de compra", num(r.semNota),
      `${brl(e.semNotaValor)} em estoque sem documento.${e.notaMaisAntiga ? ` Nota mais antiga encontrada: ${dataBr(e.notaMaisAntiga)}.` : ""}`);
    cartaoNumero(M + 2 * (w + g), y, w, h, "Sem custo", num(r.semCusto), "Entram com valor zero no inventário");
    y += h + 28;
    const wt = 700;
    texto("Maiores negativos", M, y, { tam: 16, negrito: true, cor: COR.titulo });
    if (e.negativos.length) tabela(M, y + 26, [{ t: "Produto", w: 390 }, { t: "Saldo", w: 130, a: "right" }, { t: "Valor em módulo", w: 180, a: "right" }], e.negativos.map((i) => [produto(i), qtd(i.quantidade), i.custo === null ? "sem custo" : brl(valorNegativo(i))]), { alt: 34 });
    else semLinhas(M, y + 30, wt, r.negativos > 0 ? "Nenhum produto escolhido para esta lista." : "Nenhum item com saldo negativo.");
    const xb = M + wt + 40, wb = LARGURA - wt - 40;
    const yb = bloco(xb, y, wb, "Como resolver", [
      "Contar esses itens e ajustar o saldo no sistema da loja.",
      "Conferir se cortes, produção e receitas estão sendo baixados do estoque.",
      "Localizar as notas de compra que faltam e dar entrada nelas.",
    ]);
    texto("As causas acima são hipóteses, a confirmar com a loja: os números mostram o saldo, não o motivo dele.", xb, yb + 6, { tam: 14, cor: COR.suave, largura: wb, maxLinhas: 4 });
  }

  // ---------------------------------------------------------------- 7. prazos
  y = cabecalho("O que fazer e até quando", "Passos da loja e da contabilidade até o registro do crédito.");
  {
    const segundo = DATAS_INVENTARIO[1];
    const linhas = [
      [dataBr(e.dataInventario), "Gerar o inventário depois da última venda do dia e guardar o relatório.", "Loja"],
      ["Janeiro de 2027", "Corrigir as pendências (negativos, itens sem custo, notas faltantes) e enviar o inventário à contabilidade.", "Loja"],
      ...(e.dataInventario !== segundo ? [[dataBr(segundo), "Gerar o segundo inventário, também depois da última venda do dia, e guardar o relatório.", "Loja"]] : []),
      ["Até 30/06/2027", "Registrar o crédito na escrituração.", "Contabilidade"],
    ];
    y = tabela(M, y, [{ t: "Quando", w: 200 }, { t: "O que fazer", w: LARGURA - 400, quebra: true }, { t: "Responsável", w: 200 }], linhas, { alt: 46 }) + 34;
    const wc = (LARGURA - 48) / 2;
    bloco(M, y, wc, "A contabilidade precisa confirmar", [
      "Qual data de estoque vale para o crédito.",
      "O critério de custo usado no valor de cada item.",
      "Como tratar a mercadoria bonificada.",
      "Como tratar o estoque inflado (saldo maior que o físico).",
    ]);
    bloco(M + wc + 48, y, wc, "Base deste estudo", [
      `Dados do sistema da loja, posição de ${dataBr(e.data)}, consultados em ${dataHoraBr(e.consultadoEm)}.`,
      "Lei Complementar 214/2025, art. 381.",
      "Valores estimados: mudam com a contagem física e com os acertos de cadastro.",
      "O crédito só vale depois de validado pela contabilidade.",
    ]);
  }
  return doc;
}

/** Baixa o PDF no navegador. Chamar direto do clique, sem esperar nada antes. */
export function baixarEstudoPdf(e: EstudoCredito, logo: string | null) {
  const url = URL.createObjectURL(gerarEstudoPdf(e, logo).output("blob"));
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivoEstudo(e.loja);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
