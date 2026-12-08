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

/** Perfil de uma execução: concluídas ficam no perfil em que foram feitas,
 *  mesmo que o perfil da tarefa seja trocado depois. */
export function perfilDaExecucao(
  exec: { status: string; perfil_id?: string | null },
  perfilDaTarefa: string,
): string {
  return exec.status === "concluida" && exec.perfil_id ? exec.perfil_id : perfilDaTarefa;
}
