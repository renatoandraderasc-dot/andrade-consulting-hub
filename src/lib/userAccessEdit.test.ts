import { describe, it, expect } from "vitest";
import { selectedModules, moduleAccessChanges, picUserSelection, setPicValues } from "./userAccessEdit";
import { readAllPages } from "../../supabase/functions/admin-users/access";

describe("Preservação das telas autorizadas", () => {
  it("ocultar valores no PIC altera somente a restrição de percentuais do usuário", () => {
    const rows = [{ module: "pic", allowed: true }, { module: "dashboard", allowed: true }];
    const selected = setPicValues(picUserSelection(rows, ["pic", "dashboard", "pic_percentual"]), false);
    expect(moduleAccessChanges(rows, selected, ["pic", "dashboard", "pic_percentual"])).toEqual([{ module: "pic_percentual", allowed: true }]);
  });
  it("mostrar valores remove somente a restrição de percentuais", () => {
    const rows = [{ module: "pic", allowed: true }, { module: "pic_percentual", allowed: true }, { module: "dashboard", allowed: false }];
    const selected = setPicValues(picUserSelection(rows, ["pic", "dashboard", "pic_percentual"]), true);
    expect(moduleAccessChanges(rows, selected, ["pic", "dashboard", "pic_percentual"])).toEqual([{ module: "pic_percentual", allowed: false }]);
  });
  it("usuário sem restrição salva não recebe perfil percentual ao abrir o formulário", () => {
    expect(picUserSelection([], ["pic", "dashboard", "pic_percentual"])).toEqual(["pic", "dashboard"]);
    expect(moduleAccessChanges([], picUserSelection([], ["pic", "dashboard", "pic_percentual"]), ["pic", "dashboard", "pic_percentual"])).toEqual([]);
  });
  const catalog = ["dashboard", "escala", "pic"];
  const rows = [{ module: "escala", allowed: true }, { module: "pic", allowed: false }, { module: "legacy", allowed: true }];

  it("abrir e salvar sem mudar acessos não envia alterações", () => {
    expect(moduleAccessChanges(rows, selectedModules(rows, catalog), catalog)).toEqual([]);
  });
  it("não desmarca telas quando o usuário não tem restrições salvas", () => {
    expect(selectedModules([], catalog)).toEqual(catalog);
    expect(moduleAccessChanges([], catalog, catalog)).toEqual([]);
  });
  it("alterar uma tela preserva as outras autorizações", () => {
    expect(moduleAccessChanges(rows, ["escala", "pic", "legacy"], catalog)).toEqual([{ module: "pic", allowed: true }]);
  });
  it("restringir usuário sem restrições grava seleção explícita", () => {
    expect(moduleAccessChanges([], ["escala"], catalog)).toEqual([
      { module: "dashboard", allowed: false }, { module: "escala", allowed: true }, { module: "pic", allowed: false },
    ]);
  });
  it("carrega permissões além do limite de mil registros", async () => {
    const all = Array.from({ length: 1021 }, (_, i) => ({ module: `tela-${i}`, allowed: true }));
    const loaded = await readAllPages(async (from, to) => ({ data: all.slice(from, to + 1), error: null }));
    expect(loaded).toHaveLength(1021);
    expect(loaded[1020]).toEqual({ module: "tela-1020", allowed: true });
  });
  it("falha de leitura não é interpretada como lista vazia", async () => {
    await expect(readAllPages(async () => ({ data: null, error: { message: "indisponível" } }))).rejects.toThrow("indisponível");
  });
});