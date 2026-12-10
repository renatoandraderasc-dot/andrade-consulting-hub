import { useMemo, useState } from 'react';
import { Download, FileDown, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { DadosEscala, FuncionarioRow } from '@/lib/escala/carregarContexto';
import { celularWhatsapp, diasDoCartao, horariosDoMes, linkWhatsapp, textoCartao } from '@/lib/escala/cartao';

/** Lista de funcionários para baixar o cartão de cada um, enviar por WhatsApp ou baixar todos. */
export function CartoesDialog({ open, onClose, dados, dias, funcionarios, loja, mesAno, escopo, onBaixar }: {
  open: boolean; onClose: () => void; dados: DadosEscala; dias: number[]; funcionarios: FuncionarioRow[];
  loja: string; mesAno: string; escopo: string; onBaixar: (lista: FuncionarioRow[]) => void;
}) {
  const [busca, setBusca] = useState('');
  const horarios = useMemo(() => (open ? horariosDoMes(dados, dias) : null), [open, dados, dias]);
  const comEscala = useMemo(() => new Set(dados.alocacoes.map((a) => a.funcionario_id)), [dados]);
  const termo = busca.trim().toLowerCase();
  const lista = funcionarios.filter((f) => !termo || f.nome.toLowerCase().includes(termo) || f.departamento.toLowerCase().includes(termo));
  const baixaveis = lista.filter((f) => comEscala.has(f.id));
  const enviar = (f: FuncionarioRow) => {
    const texto = textoCartao(f.nome, loja, mesAno, diasDoCartao(dados, f.id, dias, horarios || undefined), (dados.ctx.config?.semana_inicia ?? 1) as 0 | 1);
    window.open(linkWhatsapp(f.celular, texto), '_blank', 'noopener,noreferrer');
  };
  return <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>Cartões de escala</DialogTitle>
        <DialogDescription>{mesAno} · {escopo}. Baixe o cartão de um funcionário, envie por WhatsApp ou baixe todos em um único PDF.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Buscar funcionário" placeholder="Buscar funcionário ou departamento" value={busca} onChange={(e) => setBusca(e.target.value)} className="flex-1 min-w-48" />
        <Button disabled={!baixaveis.length} onClick={() => onBaixar(baixaveis)}><FileDown size={16} />Baixar todos em PDF ({baixaveis.length})</Button>
      </div>
      <div className="max-h-[55vh] overflow-auto border rounded-md divide-y">
        {!lista.length && <p className="p-4 text-sm text-muted-foreground">Nenhum funcionário encontrado.</p>}
        {lista.map((f) => {
          const tem = comEscala.has(f.id);
          return <div key={f.id} className="flex flex-wrap items-center gap-2 p-2 pl-3">
            <div className="flex-1 min-w-40">
              <div className="font-medium text-sm">{f.nome}</div>
              <div className="text-xs text-muted-foreground">{f.departamento} · {tem ? (celularWhatsapp(f.celular) ? f.celular : 'sem celular no cadastro') : 'sem escala neste mês'}</div>
            </div>
            <Button variant="outline" size="sm" disabled={!tem} aria-label={`Baixar PDF de ${f.nome}`} onClick={() => onBaixar([f])}><Download size={14} />PDF</Button>
            <Button variant="outline" size="sm" disabled={!tem} aria-label={`Enviar por WhatsApp para ${f.nome}`} onClick={() => enviar(f)}><Send size={14} />WhatsApp</Button>
          </div>;
        })}
      </div>
      <p className="text-xs text-muted-foreground">O WhatsApp abre com a escala escrita, pronta para enviar. Sem celular no cadastro, ele pede para escolher o contato.</p>
    </DialogContent>
  </Dialog>;
}
