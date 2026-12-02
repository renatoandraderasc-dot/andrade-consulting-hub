/** Monta o PDF do Book: cada folha já pronta na tela vira uma página A4 paisagem inteira. */
import { getFontEmbedCSS, toJpeg } from "html-to-image";

/** Tamanho de uma folha na tela, na proporção do A4 paisagem (297 × 210 mm). */
export const FOLHA = { largura: 1400, altura: 990 };

export async function gerarPdf(folhas: HTMLElement[], progresso: (feitas: number) => void): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  await document.fonts.ready;
  // as fontes são lidas uma vez só e reaproveitadas em todas as folhas
  const fontEmbedCSS = folhas.length ? await getFontEmbedCSS(folhas[0]).catch(() => undefined) : undefined;
  for (let i = 0; i < folhas.length; i++) {
    const imagem = await toJpeg(folhas[i], {
      width: FOLHA.largura, height: FOLHA.altura, pixelRatio: 2, quality: 0.85, backgroundColor: "#ffffff", fontEmbedCSS,
    });
    if (i > 0) pdf.addPage("a4", "landscape");
    pdf.addImage(imagem, "JPEG", 0, 0, 297, 210, undefined, "FAST");
    progresso(i + 1);
  }
  return pdf.output("blob");
}

/** Precisa ser chamado direto do clique: depois de uma espera longa o navegador bloqueia o download. */
export function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
