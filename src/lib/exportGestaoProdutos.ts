import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { adicionarAbaMarca, EMPRESA, nomeArquivo } from "./exportBranding";
import { subtotalGestao } from "./gestaoProdutos";

export interface LinhaGestaoExport {
  codigo: string | null;
  ean: string | null;
  produto: string;
  categoria: string;
  tipo: string;
  atualVol: number | null;
  volumesMeses: number[];
  mediaVol: number | null;
  queda: number | null;
  estoque: number | null;
  created_at?: string;
  user_nome?: string | null;
}
export interface OpcoesGestaoExport {
  loja: string;
  mes: string;
  aba: string;
  meses: string[];
  filtros: string;
  linhas: LinhaGestaoExport[];
}
type Celula = string | number | null;

/** Receives all filtered rows, not the current pagination slice. */
export function tabelaGestaoExport(opcoes: OpcoesGestaoExport) {
  const pendentes = opcoes.aba === "pendentes";
  const colunas = ["Código", "Descrição", "EAN", "Categoria", "Situação",
    ...(pendentes ? ["Vol. atual", ...opcoes.meses, "Média 3 meses", "Queda (%)", "Estoque"]
      : [opcoes.aba === "cotacao" ? "Enviado em" : "Ciência em", opcoes.aba === "cotacao" ? "Enviado por" : "Marcado por"]),
  ];
  const linhas: Celula[][] = opcoes.linhas.map((p) => [
    p.codigo ?? "", p.produto, p.ean ?? "", p.categoria, p.tipo === "sem_giro" ? "Sem giro" : "Em queda",
    ...(pendentes ? [p.atualVol, ...opcoes.meses.map((_, i) => p.volumesMeses[i] ?? 0), p.mediaVol, p.queda, p.estoque]
      : [p.created_at ? new Date(p.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "", p.user_nome ?? "Usuário"]),
  ]);
  let total: Celula[] | null = null;
  if (pendentes) {
    const s = subtotalGestao(opcoes.linhas.map((p) => ({ ...p, chave: p.codigo ?? p.produto,
      codigo: p.codigo ?? "", ean: p.ean ?? "", atualVol: p.atualVol ?? 0,
      mediaVol: p.mediaVol ?? 0, queda: p.queda ?? 0, tipo: p.tipo === "sem_giro" ? "sem_giro" as const : "em_queda" as const })));
    total = [`Subtotal · ${opcoes.linhas.length} produtos`, "", "", "", "", s.atualVol,
      ...opcoes.meses.map((_, i) => s.volumesMeses[i] ?? 0), s.mediaVol, s.queda, s.estoque];
  }
  return { colunas, linhas, total };
}

export function excelGestao(opcoes: OpcoesGestaoExport): Blob {
  const { colunas, linhas, total } = tabelaGestaoExport(opcoes);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([colunas, ...linhas, ...(total ? [total] : [])]);
  ws["!cols"] = colunas.map((_, i) => ({ wch: i === 1 ? 48 : i === 2 ? 18 : 20 }));
  XLSX.utils.book_append_sheet(wb, ws, "Produtos");
  adicionarAbaMarca(wb, "Gestão Produtos sem giro e em queda", [
    ["Loja", opcoes.loja], ["Mês", opcoes.mes], ["Aba", opcoes.aba], ["Filtros", opcoes.filtros], ["Produtos", String(linhas.length)],
  ]);
  return new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function pdfGestao(opcoes: OpcoesGestaoExport, logo?: { dataUrl: string; w: number; h: number }): Blob {
  const doc = new jsPDF({ orientation: "landscape", format: "a4" });
  const { colunas, linhas, total } = tabelaGestaoExport(opcoes);
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const texto = (v: Celula) => typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : v ?? "—";
  autoTable(doc, {
    head: [colunas], body: linhas.map((r) => r.map(texto)), foot: total ? [total.map(texto)] : undefined,
    showFoot: "lastPage", theme: "grid", margin: { top: 39, left: 12, right: 12, bottom: 14 },
    styles: { fontSize: 7, cellPadding: 1.5, overflow: "linebreak" }, rowPageBreak: "avoid",
    columnStyles: { 0: { cellWidth: 17 }, 1: { cellWidth: 52 }, 2: { cellWidth: 27 }, 3: { cellWidth: 27 } },
    didDrawPage: () => {
      if (logo) {
        const w = Math.min(35, 10 * logo.w / logo.h);
        doc.addImage(logo.dataUrl, "PNG", 12, 8, w, w * logo.h / logo.w);
      }
      doc.setFontSize(12);
      doc.text("Gestão Produtos sem giro e em queda", logo ? 52 : 12, 13);
      doc.setFontSize(8);
      doc.text(`${opcoes.loja} · ${opcoes.mes.split("-").reverse().join("/")} · ${opcoes.aba === "pendentes" ? "Pendentes" : opcoes.aba === "cientes" ? "Cientes" : "Em cotação"}`, 12, 24);
      doc.text(doc.splitTextToSize(`${opcoes.filtros} · ${linhas.length} produtos`, largura - 24).slice(0, 2), 12, 30);
      doc.text(EMPRESA, 12, altura - 6);
    },
  });
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`${i} / ${paginas}`, largura - 12, altura - 6, { align: "right" });
  }
  return doc.output("blob");
}

/** Invoked synchronously by the export click; no awaited generation loses user activation. */
export function baixarGestao(blob: Blob, opcoes: OpcoesGestaoExport, formato: "xlsx" | "pdf") {
  const filename = nomeArquivo(`Gestão Produtos - ${opcoes.loja} - ${opcoes.mes}`, formato);
  const file = new File([blob], filename, { type: blob.type });
  const download = () => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    void navigator.share({ files: [file], title: filename }).catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) download();
    });
  } else download();
}