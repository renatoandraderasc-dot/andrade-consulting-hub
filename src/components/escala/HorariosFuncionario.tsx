import { useMemo } from 'react';
import { Pencil, Printer, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { DadosEscala, FuncionarioRow } from '@/lib/escala/carregarContexto';
import { diaSemana, minParaHhmm, NOMES_DIA, numParaData } from '@/lib/escala/escala-motor';
import { faixasDescobertas, horariosDoDia, minParaHora } from '@/lib/escala/horarioDia';
import { celularWhatsapp, diasDoCartao, linkWhatsapp, textoCartao } from '@/lib/escala/cartao';

const ROTULOS: Record<string, string> = { FOLGA: 'Folga', FOLGA_COMP: 'Folga compensatória', FERIAS: 'Férias', ATESTADO: 'Atestado', AFASTADO: 'Afastado', FERIADO: 'Feriado', LOJA_FECHADA: 'Loja fechada', TRABALHO: 'Sem horário definido' };

export function HorariosFuncionario({ funcionario, dados, dias, editavel, loja, mesAno, onImprimir, onEditar, onClose }: {
  funcionario: FuncionarioRow | null; dados: DadosEscala; dias: number[]; editavel: boolean;
  loja: string; mesAno: string; onImprimir: (f: FuncionarioRow) => void;
  onEditar: (data: string) => void; onClose: () => void;
}) {
  const linhas = useMemo(() => {
    if (!funcionario) return [];
    return dias.map((n) => {
      const data = numParaData(n);
      const todos = horariosDoDia(data, dados.alocacoes, dados.turnos, dados.funcionarios);
      const setor = [...todos.values()].filter((h) => h.departamento === funcionario.departamento);
      const alocacao = dados.alocacoes.find((a) => a.funcionario_id === funcionario.id && a.data === data);
      return { n, data, horario: todos.get(funcionario.id), status: alocacao?.status, faltas: faixasDescobertas(setor) };
    });
  }, [funcionario, dados, dias]);
  const diasDescobertos = linhas.filter((l) => l.faltas.length).length;
  const temEscala = linhas.some((l) => l.status);
  // O texto é montado no clique, com a escala que está na tela.
  const linkEnvio = () => funcionario ? linkWhatsapp(funcionario.celular, textoCartao(funcionario.nome, loja, mesAno, diasDoCartao(dados, funcionario.id, dias), (dados.ctx.config?.semana_inicia ?? 1) as 0 | 1)) : '';
  return <Dialog open={!!funcionario} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-3xl">
      <DialogHeader>
        <DialogTitle>Horários de {funcionario?.nome}</DialogTitle>
        <DialogDescription>{funcionario?.departamento} · {diasDescobertos ? `${diasDescobertos} dia(s) com horário sem ninguém no setor` : 'Nenhum horário do setor fica sem funcionário'}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!temEscala} onClick={() => funcionario && onImprimir(funcionario)}><Printer size={14} />Imprimir cartão</Button>
        <Button variant="outline" size="sm" disabled={!temEscala} onClick={() => window.open(linkEnvio(), '_blank', 'noopener,noreferrer')}><Send size={14} />Enviar por WhatsApp</Button>
        <span className="text-xs text-muted-foreground">{celularWhatsapp(funcionario?.celular) ? `Abre a conversa com ${funcionario?.celular}` : 'Sem celular no cadastro: o WhatsApp pede para escolher o contato.'}</span>
      </div>
      <div className="max-h-[55vh] overflow-auto border rounded-md">
        <table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 bg-card text-xs text-muted-foreground"><tr>
            {['Dia', 'Entrada', 'Saída', 'Entrada', 'Saída', 'Horas', 'Setor sem ninguém'].map((t, i) => <th key={i} className="p-2 text-left font-medium">{t}</th>)}
            {editavel && <th className="p-2" />}
          </tr></thead>
          <tbody>{linhas.map(({ n, data, horario: h, status, faltas }) => <tr key={data} className="border-t">
            <td className="p-2 whitespace-nowrap">{data.slice(8)}/{data.slice(5, 7)} <span className="text-muted-foreground">{NOMES_DIA[diaSemana(n)]}</span></td>
            {h ? <>
              <td className="p-2">{minParaHora(h.entrada)}</td>
              <td className="p-2">{h.intervaloInicio === null ? '—' : minParaHora(h.intervaloInicio)}</td>
              <td className="p-2">{h.intervaloFim === null ? '—' : minParaHora(h.intervaloFim)}</td>
              <td className="p-2">{minParaHora(h.saida)}</td>
              <td className="p-2">{minParaHhmm(h.liquido)}</td>
            </> : <td colSpan={5} className="p-2 text-muted-foreground">{status ? ROTULOS[status] || status : 'Sem alocação'}</td>}
            <td className={`p-2 ${faltas.length ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>{faltas.length ? faltas.map((f) => `${minParaHora(f.inicio)}–${minParaHora(f.fim)}`).join(', ') : '—'}</td>
            {editavel && <td className="p-1 text-right"><Button variant="ghost" size="icon" aria-label={`Editar ${data}`} onClick={() => onEditar(data)}><Pencil size={14} /></Button></td>}
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">A segunda e a terceira coluna são a saída e a volta do intervalo. Quando a hora do intervalo não foi informada, ela é revezada automaticamente entre as pessoas do setor.</p>
    </DialogContent>
  </Dialog>;
}
