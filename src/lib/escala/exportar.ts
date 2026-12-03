import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { diasDoMes, numParaData, minParaHhmm, validarEscala } from './escala-motor';
import type { DadosEscala } from './carregarContexto';
import { carregarLogo } from '@/lib/exportBranding';
export const SIGLAS: Record<string, string> = { FOLGA: 'F', FOLGA_COMP: 'FC', FERIAS: 'FÉR', ATESTADO: 'AT', AFASTADO: 'AF', FERIADO: 'FE', LOJA_FECHADA: 'LF' };
export function linhasExportacao(dados: DadosEscala) {
  const dias = diasDoMes(dados.ctx.ano, dados.ctx.mes).map(numParaData);
  const valid = validarEscala(dados.ctx);
  const linhas = dados.funcionarios.map(f => {
    const r = valid.resumo.find(x => x.funcionario_id === f.id);
    const row: Record<string, string | number> = { Departamento: f.departamento, Funcionário: f.nome };
    for (const d of dias) {
      const a = dados.alocacoes.find(x => x.funcionario_id === f.id && x.data === d);
      row[d.slice(8)] = a ? a.status === 'TRABALHO' ? dados.turnos.find(t => t.id === a.turno_id)?.codigo || `${a.inicio || ''}–${a.fim || ''}` : SIGLAS[a.status] : '—';
    }
    row.Horas = minParaHhmm(r?.minutos_trabalhados || 0); row.Folgas = r?.folgas || 0; row.Domingos = r?.domingos_folga || 0; row.HE = minParaHhmm(r?.minutos_acima_limite || 0);
    return row;
  });
  return { linhas, valid, dias };
}
export function exportarExcel(dados: DadosEscala) {
  const { linhas, valid } = linhasExportacao(dados);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Escala');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(valid.violacoes.map(v => ({ Nível: v.nivel, Regra: v.regra, Funcionário: dados.funcionarios.find(f => f.id === v.funcionario_id)?.nome || '', Data: v.data || '', Mensagem: v.mensagem, 'Base legal': v.base_legal || '' }))), 'Pendências');
  XLSX.writeFile(wb, `Escala-${dados.ctx.ano}-${dados.ctx.mes}.xlsx`);
}
export async function imprimirMural(dados: DadosEscala, loja: string, mes: string) {
  const { linhas, dias } = linhasExportacao(dados);
  if (!linhas.length) return;
  const pdf = new jsPDF({ orientation: 'landscape', format: 'a4' });
  // Fixed print tokens keep the paper legible regardless of the screen theme.
  const color = (token: string): [number, number, number] => {
    const probe = document.createElement('span');
    probe.style.color = `hsl(var(--${token}))`;
    document.body.appendChild(probe);
    const channels = getComputedStyle(probe).color.match(/[\d.]+/g) || [];
    probe.remove();
    return [Number(channels[0]), Number(channels[1]), Number(channels[2])];
  };
  const paper = color('escala-print-paper'), ink = color('escala-print-ink');
  const brand = color('escala-print-brand'), accent = color('escala-print-accent');
  const muted = color('escala-print-muted'), line = color('escala-print-line');
  const stripe = color('escala-print-stripe'), weekend = color('escala-print-weekend');
  const statusColors: Record<string, [number, number, number]> = {
    F: color('success'), FC: color('escala-comp-ink'), 'FÉR': color('escala-ferias'),
    AT: color('escala-atestado'), AF: color('escala-afastado'), FE: color('warning'), LF: muted,
  };
  const logo = await carregarLogo().catch(() => null);
  const publicada = dados.periodo?.status === 'publicada';
  const dataPublicacao = dados.periodo?.publicado_em
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(dados.periodo.publicado_em)) : null;
  const status = `${publicada ? 'PUBLICADA' : 'RASCUNHO'}  |  Versão ${dados.periodo?.versao || 1}${publicada && dataPublicacao ? `  |  ${dataPublicacao}` : ''}`;
  const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  const semana = dias.map(d => new Date(`${d}T12:00:00-03:00`).getUTCDay());
  const turnos = dados.turnos.filter(t => dados.alocacoes.some(a => a.turno_id === t.id));
  const legendaTurnos = turnos.map(t => `${t.codigo}: ${t.inicio.slice(0,5)}–${t.fim.slice(0,5)}${t.intervalo_min ? ` (${t.intervalo_min} min intervalo)` : ''}`).join('   |   ');
  pdf.setFontSize(7);
  const rodapeTurnos = pdf.splitTextToSize(legendaTurnos, 273) as string[];
  const departamentos = [...new Set(dados.funcionarios.map(f => f.departamento))];
  departamentos.forEach((dep, index) => {
    if (index) pdf.addPage();
    const pessoas = linhas.filter(r => r.Departamento === dep);
    autoTable(pdf, {
      startY: 49, margin: { top: 49, bottom: 32 + rodapeTurnos.length * 3, left: 12, right: 12 },
      head: [['Funcionário', ...dias.map((d,i) => `${d.slice(8)}\n${diasSemana[semana[i]]}`), 'Horas', 'F', 'Dom', 'HE']],
      body: pessoas.map(r => [String(r.Funcionário), ...dias.map(d => String(r[d.slice(8)])), String(r.Horas), String(r.Folgas), String(r.Domingos), String(r.HE)]),
      theme: 'grid', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 6.5, cellPadding: { top: 2.5, bottom: 2.5, left: 0.6, right: 0.6 }, halign: 'center', valign: 'middle', textColor: ink, lineColor: line, lineWidth: .15, fillColor: paper },
      headStyles: { fillColor: brand, textColor: paper, fontStyle: 'bold', fontSize: 6 },
      alternateRowStyles: { fillColor: stripe },
      columnStyles: { 0: { cellWidth: 43, halign: 'left', cellPadding: 2, fontSize: 8 }, [dias.length + 1]: { cellWidth: 11 }, [dias.length + 2]: { cellWidth: 7 }, [dias.length + 3]: { cellWidth: 8 }, [dias.length + 4]: { cellWidth: 10 } },
      didParseCell: cell => {
        const dayIndex = cell.column.index - 1;
        if (dayIndex >= 0 && dayIndex < dias.length) {
          if (cell.section === 'head' && [0,6].includes(semana[dayIndex])) cell.cell.styles.fillColor = accent;
          if (cell.section === 'body') {
            if ([0,6].includes(semana[dayIndex])) cell.cell.styles.fillColor = weekend;
            const signal = statusColors[String(cell.cell.raw)];
            if (signal) {
              cell.cell.styles.textColor = signal;
              cell.cell.styles.fontStyle = 'bold';
              cell.cell.styles.fillColor = signal.map((c,i) => Math.round(c * .12 + paper[i] * .88)) as [number,number,number];
            }
          }
        }
      },
      willDrawPage: () => {
        pdf.setFillColor(...accent); pdf.rect(12, 8, 273, 1.2, 'F');
        if (logo) {
          const scale = Math.min(48 / logo.w, 19 / logo.h);
          pdf.addImage(logo.dataUrl, 'PNG', 12, 13, logo.w * scale, logo.h * scale);
        }
        pdf.setTextColor(...brand); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
        pdf.text('ESCALA DO MÊS', 68, 21);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...muted);
        pdf.text(`${mes} / ${dados.ctx.ano}`, 68, 28);
        pdf.setFontSize(7); pdf.text(status, 285, 28, { align: 'right' });
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(...ink);
        pdf.text(pdf.splitTextToSize(loja, 115), 285, 17, { align: 'right' });
        pdf.setDrawColor(...line); pdf.line(12, 35, 285, 35);
        pdf.setFontSize(11); pdf.text(pdf.splitTextToSize(dep, 220)[0], 12, 43);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(...muted);
        pdf.text(`${pessoas.length} colaboradores`, 285, 43, { align: 'right' });
      },
      didDrawPage: () => {
        const y = 182 - rodapeTurnos.length * 3;
        pdf.setDrawColor(...line); pdf.line(12, y - 4, 285, y - 4);
        pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(...brand);
        pdf.text('LEGENDA', 12, y);
        pdf.setFont('helvetica', 'normal'); pdf.setTextColor(...muted);
        pdf.text('F: Folga  |  FC: Folga compensatória  |  FÉR: Férias  |  AT: Atestado  |  AF: Afastado  |  FE: Feriado  |  LF: Loja fechada', 12, y + 5);
        pdf.text('Horas: total mensal  |  Dom: domingos de folga  |  HE: horas acima do limite', 12, y + 9);
        if (rodapeTurnos.length) pdf.text(rodapeTurnos, 12, y + 14);
      },
    });
  });
  const total = pdf.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    pdf.setPage(page); pdf.setTextColor(...muted); pdf.setFontSize(7);
    pdf.text('Andrade Consultoria • Escala de funcionários', 12, 201);
    pdf.text(`${page} / ${total}`, 285, 201, { align: 'right' });
  }
  pdf.save(`Escala-mural-${dados.ctx.ano}-${dados.ctx.mes}.pdf`);
}