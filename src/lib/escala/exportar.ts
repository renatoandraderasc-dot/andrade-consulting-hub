import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { validarComRegras } from './regrasFuncionario';
import { diasDoMes, numParaData, minParaHhmm } from './escala-motor';
import type { DadosEscala } from './carregarContexto';
import { carregarLogo } from '@/lib/exportBranding';
import { diasDoCartao, horariosDoMes, quatroHoras, ROTULO_STATUS, semanasDoCartao } from './cartao';
import type { FuncionarioRow } from './carregarContexto';
export const SIGLAS: Record<string, string> = { FOLGA: 'F', FOLGA_COMP: 'FC', FERIAS: 'FÉR', ATESTADO: 'AT', AFASTADO: 'AF', FERIADO: 'FE', LOJA_FECHADA: 'LF' };
export function linhasExportacao(dados: DadosEscala) {
  const dias = diasDoMes(dados.ctx.ano, dados.ctx.mes).map(numParaData);
  const valid = validarComRegras(dados.ctx);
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
type Rgb = [number, number, number];
/** Rótulos curtos do mural para os dias sem trabalho, escritos por extenso. */
const ROTULO_MURAL: Record<string, string> = { FOLGA: 'FOLGA', FOLGA_COMP: 'FOLGA\nCOMP.', FERIAS: 'FÉRIAS', ATESTADO: 'ATEST.', AFASTADO: 'AFAST.', FERIADO: 'FERIADO', LOJA_FECHADA: 'LOJA\nFECHADA', TRABALHO: 'SEM\nHORA' };
const DIAS_SEMANA = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
// Fixed print tokens keep the paper legible regardless of the screen theme.
function paleta() {
  const color = (token: string): Rgb => {
    const probe = document.createElement('span');
    probe.style.color = `hsl(var(--${token}))`;
    document.body.appendChild(probe);
    const channels = getComputedStyle(probe).color.match(/[\d.]+/g) || [];
    probe.remove();
    return [Number(channels[0]), Number(channels[1]), Number(channels[2])];
  };
  const muted = color('escala-print-muted');
  return {
    paper: color('escala-print-paper'), ink: color('escala-print-ink'), brand: color('escala-print-brand'),
    accent: color('escala-print-accent'), muted, line: color('escala-print-line'),
    stripe: color('escala-print-stripe'), weekend: color('escala-print-weekend'),
    status: {
      FOLGA: color('success'), FOLGA_COMP: color('escala-comp-ink'), FERIAS: color('escala-ferias'),
      ATESTADO: color('escala-atestado'), AFASTADO: color('escala-afastado'), FERIADO: color('warning'), LOJA_FECHADA: muted, TRABALHO: muted,
    } as Record<string, Rgb>,
  };
}
function statusPeriodo(dados: DadosEscala) {
  const publicada = dados.periodo?.status === 'publicada';
  const dataPublicacao = dados.periodo?.publicado_em
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(dados.periodo.publicado_em)) : null;
  return `${publicada ? 'PUBLICADA' : 'RASCUNHO'}  |  Versão ${dados.periodo?.versao || 1}${publicada && dataPublicacao ? `  |  ${dataPublicacao}` : ''}`;
}
function rodape(pdf: jsPDF, muted: Rgb, largura: number, y: number) {
  const total = pdf.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    pdf.setPage(page); pdf.setTextColor(...muted); pdf.setFontSize(7); pdf.setFont('helvetica', 'normal');
    pdf.text('Andrade [REDACTED]ia • Escala de funcionários', 12, y);
    pdf.text(`${page} / ${total}`, largura - 12, y, { align: 'right' });
  }
}
/** Mural do mês: em cada dia, entrada, saída para o almoço, volta e saída de cada pessoa. */
export async function imprimirMural(dados: DadosEscala, loja: string, mes: string) {
  if (!dados.alocacoes.length || !dados.funcionarios.length) return;
  const numeros = diasDoMes(dados.ctx.ano, dados.ctx.mes);
  const dias = numeros.map(numParaData);
  const valid = validarComRegras(dados.ctx);
  const horarios = horariosDoMes(dados, numeros);
  const pdf = new jsPDF({ orientation: 'landscape', format: 'a4' });
  const { paper, ink, brand, accent, muted, line, stripe, weekend, status: statusColors } = paleta();
  const logo = await carregarLogo().catch(() => null);
  const status = statusPeriodo(dados);
  const semana = dias.map(d => new Date(`${d}T12:00:00-03:00`).getUTCDay());
  const larguraDia = (273 - 38 - 31) / dias.length;
  const departamentos = [...new Set(dados.funcionarios.map(f => f.departamento))];
  departamentos.forEach((dep, index) => {
    if (index) pdf.addPage();
    const pessoas = dados.funcionarios.filter(f => f.departamento === dep);
    const linhas = pessoas.map(f => {
      const r = valid.resumo.find(x => x.funcionario_id === f.id);
      const celulas = diasDoCartao(dados, f.id, numeros, horarios).map(d => d.horario
        ? { texto: quatroHoras(d.horario).join('\n'), status: '' }
        : d.status ? { texto: ROTULO_MURAL[d.status] || d.status, status: d.status } : { texto: '—', status: '' });
      return { celulas, linha: [f.nome, ...celulas.map(c => c.texto), minParaHhmm(r?.minutos_trabalhados || 0), String(r?.folgas || 0), String(r?.domingos_folga || 0), minParaHhmm(r?.minutos_acima_limite || 0)] };
    });
    autoTable(pdf, {
      startY: 49, margin: { top: 49, bottom: 24, left: 12, right: 12 },
      head: [['Funcionário', ...dias.map((d,i) => `${d.slice(8)}\n${DIAS_SEMANA[semana[i]]}`), 'Horas', 'Folg', 'Dom', 'HE']],
      body: linhas.map(l => l.linha),
      theme: 'grid', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 4.8, cellPadding: { top: 1, bottom: 1, left: 0.2, right: 0.2 }, halign: 'center', valign: 'middle', textColor: ink, lineColor: line, lineWidth: .15, fillColor: paper, overflow: 'visible' },
      headStyles: { fillColor: brand, textColor: paper, fontStyle: 'bold', fontSize: 6, cellPadding: { top: 1.5, bottom: 1.5, left: 0.2, right: 0.2 } },
      alternateRowStyles: { fillColor: stripe },
      columnStyles: {
        0: { cellWidth: 38, halign: 'left', cellPadding: 1.5, fontSize: 7.5, overflow: 'linebreak' },
        ...Object.fromEntries(dias.map((_, i) => [i + 1, { cellWidth: larguraDia }])),
        [dias.length + 1]: { cellWidth: 10, fontSize: 6 }, [dias.length + 2]: { cellWidth: 6, fontSize: 6 }, [dias.length + 3]: { cellWidth: 6, fontSize: 6 }, [dias.length + 4]: { cellWidth: 9, fontSize: 6 },
      },
      didParseCell: cell => {
        const dayIndex = cell.column.index - 1;
        if (dayIndex >= 0 && dayIndex < dias.length) {
          if (cell.section === 'head' && [0,6].includes(semana[dayIndex])) cell.cell.styles.fillColor = accent;
          if (cell.section === 'body') {
            if ([0,6].includes(semana[dayIndex])) cell.cell.styles.fillColor = weekend;
            const info = linhas[cell.row.index]?.celulas[dayIndex];
            const signal = info?.status ? statusColors[info.status] : undefined;
            if (signal && info) {
              cell.cell.styles.textColor = signal;
              cell.cell.styles.fontStyle = 'bold';
              cell.cell.styles.fillColor = signal.map((c,i) => Math.round(c * .12 + paper[i] * .88)) as Rgb;
              // O rótulo por extenso encolhe até caber na coluna do dia.
              pdf.setFont('helvetica', 'bold'); pdf.setFontSize(4.6);
              const maior = Math.max(...info.texto.split('\n').map(t => pdf.getTextWidth(t)));
              cell.cell.styles.fontSize = Math.min(4.6, 4.6 * (larguraDia - 0.7) / maior);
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
        pdf.setDrawColor(...line); pdf.line(12, 188, 285, 188);
        pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(...brand);
        pdf.text('COMO LER', 12, 192);
        pdf.setFont('helvetica', 'normal'); pdf.setTextColor(...muted);
        pdf.text('Em cada dia, de cima para baixo: entrada, saída para o almoço, volta do almoço e saída.', 30, 192);
        pdf.text('Horas: total do mês  |  Folg: folgas  |  Dom: domingos de folga  |  HE: horas acima do limite', 12, 196);
      },
    });
  });
  rodape(pdf, muted, 297, 202);
  pdf.save(`Escala-mural-${dados.ctx.ano}-${dados.ctx.mes}.pdf`);
}
/** Cartão de escala: uma folha por funcionário, com os quatro horários de cada dia. */
export async function imprimirCartoes(dados: DadosEscala, loja: string, mes: string, funcionarios: FuncionarioRow[]) {
  if (!funcionarios.length) return;
  const numeros = diasDoMes(dados.ctx.ano, dados.ctx.mes);
  const horarios = horariosDoMes(dados, numeros);
  const valid = validarComRegras(dados.ctx);
  const semanaInicia = (dados.ctx.config?.semana_inicia ?? 1) as 0 | 1;
  const pdf = new jsPDF({ orientation: 'portrait', format: 'a4' });
  const { paper, ink, brand, accent, muted, line, stripe, weekend, status: statusColors } = paleta();
  const logo = await carregarLogo().catch(() => null);
  const status = statusPeriodo(dados);
  funcionarios.forEach((f, index) => {
    if (index) pdf.addPage();
    const linhas = diasDoCartao(dados, f.id, numeros, horarios);
    const resumo = valid.resumo.find(r => r.funcionario_id === f.id);
    pdf.setFillColor(...accent); pdf.rect(12, 8, 186, 1.2, 'F');
    if (logo) {
      const scale = Math.min(44 / logo.w, 17 / logo.h);
      pdf.addImage(logo.dataUrl, 'PNG', 12, 12, logo.w * scale, logo.h * scale);
    }
    pdf.setTextColor(...brand); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
    pdf.text('CARTÃO DE ESCALA', 198, 18, { align: 'right' });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...muted);
    pdf.text(`${mes} / ${dados.ctx.ano}  •  ${loja}`, 198, 24, { align: 'right' });
    pdf.setFontSize(7); pdf.text(status, 198, 29, { align: 'right' });
    pdf.setDrawColor(...line); pdf.line(12, 33, 198, 33);
    pdf.setTextColor(...ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
    pdf.text(pdf.splitTextToSize(f.nome, 186)[0], 12, 41);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...muted);
    pdf.text([f.departamento, f.cargo, f.matricula ? `Matrícula ${f.matricula}` : ''].filter(Boolean).join('  •  '), 12, 47);
    autoTable(pdf, {
      startY: 52, margin: { left: 12, right: 12 },
      head: [['Dia', 'Entrada', 'Saída almoço', 'Volta almoço', 'Saída', 'Horas']],
      body: linhas.map(l => {
        const dia = `${l.data.slice(8)}/${l.data.slice(5, 7)}  ${l.diaSemana}`;
        if (!l.horario) return [dia, { content: l.status ? (ROTULO_STATUS[l.status] || l.status).toUpperCase() : 'Sem escala', colSpan: 5 }];
        const h = quatroHoras(l.horario);
        return [dia, h[0], h.length === 4 ? h[1] : '—', h.length === 4 ? h[2] : '—', h[h.length - 1], minParaHhmm(l.horario.liquido)];
      }),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.25, halign: 'center', valign: 'middle', textColor: ink, lineColor: line, lineWidth: .15, fillColor: paper },
      headStyles: { fillColor: brand, textColor: paper, fontStyle: 'bold', fontSize: 8.5 },
      alternateRowStyles: { fillColor: stripe },
      columnStyles: { 0: { halign: 'left', cellWidth: 30, fontStyle: 'bold' } },
      didParseCell: cell => {
        if (cell.section !== 'body') return;
        const l = linhas[cell.row.index];
        if ([0, 6].includes(new Date(`${l.data}T12:00:00-03:00`).getUTCDay())) cell.cell.styles.fillColor = weekend;
        const signal = !l.horario && l.status ? statusColors[l.status] : undefined;
        if (signal && cell.column.index > 0) {
          cell.cell.styles.textColor = signal; cell.cell.styles.fontStyle = 'bold';
          cell.cell.styles.fillColor = signal.map((c, i) => Math.round(c * .12 + paper[i] * .88)) as Rgb;
        }
      },
    });
    const y = ((pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY || 250) + 7;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(...ink);
    pdf.text(`Horas no mês: ${minParaHhmm(resumo?.minutos_trabalhados || 0)}   •   Folgas: ${resumo?.folgas || 0}   •   Domingos de folga: ${resumo?.domingos_folga || 0}`, 12, y);
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(...muted);
    pdf.text(pdf.splitTextToSize(`Horas por semana: ${semanasDoCartao(linhas, semanaInicia).map(s => `${s.semana.rotulo} ${minParaHhmm(s.minutos)}`).join('   |   ')}`, 186), 12, y + 5);
  });
  rodape(pdf, muted, 210, 290);
  const unico = funcionarios.length === 1 ? `-${funcionarios[0].nome.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-')}` : '';
  pdf.save(`Cartao-escala${unico}-${dados.ctx.ano}-${dados.ctx.mes}.pdf`);
}
