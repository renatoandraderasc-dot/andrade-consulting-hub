import type { Cadencia } from "@/lib/jornada";

export interface EdicaoTarefaJornada {
  id: string;
  titulo: string;
  descricao: string;
  rota: string;
  cadencia: Cadencia;
  perfilId: string;
}

export function parametrosEdicaoTarefa(tarefa: EdicaoTarefaJornada, periodo: string) {
  return {
    p_template: tarefa.id,
    p_titulo: tarefa.titulo,
    p_descricao: tarefa.descricao,
    p_rota: tarefa.rota,
    p_cadencia: tarefa.cadencia,
    p_periodo: periodo,
    p_perfil: tarefa.perfilId,
  };
}
