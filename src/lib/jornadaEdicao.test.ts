import { describe, expect, it } from "vitest";
import { parametrosEdicaoTarefa } from "./jornadaEdicao";

describe("edição do perfil da tarefa", () => {
  it("envia o perfil escolhido sem perder os demais dados da tarefa", () => {
    const parametros = parametrosEdicaoTarefa({
      id: "tarefa-123",
      titulo: "Conferir validade",
      descricao: "Revisar os produtos da seção",
      rota: "/gestao-produtos",
      cadencia: "semanal",
      perfilId: "perfil-operacao",
    }, "2026-W50");

    expect(parametros).toEqual({
      p_template: "tarefa-123",
      p_titulo: "Conferir validade",
      p_descricao: "Revisar os produtos da seção",
      p_rota: "/gestao-produtos",
      p_cadencia: "semanal",
      p_periodo: "2026-W50",
      p_perfil: "perfil-operacao",
    });
  });
});
