import { describe, expect, it } from "vitest";
import { dadosConexao, dadosLoja, formVazio, numero, validarLoja } from "./lojaCadastro";

const ctx = { outrosNomes: ["Sm Gerolamo"], temConexao: false };
const completa = { ...formVazio(), nome: "Sm Novo", apiUrl: "https://novo.andradeconsultoria.life/", apiKey: "Chave1" };

describe("cadastro de loja", () => {
  it("aceita só o nome, sem conexão", () => {
    expect(validarLoja({ ...formVazio(), nome: "Sm Novo" }, ctx)).toEqual([]);
  });

  it("recusa nome vazio e nome repetido (ignorando maiúsculas e espaços)", () => {
    expect(validarLoja(formVazio(), ctx)).toContain("Informe o nome da loja.");
    expect(validarLoja({ ...formVazio(), nome: "  sm  GEROLAMO " }, ctx)).toContain("Já existe uma loja com este nome.");
  });

  it("exige endereço e chave quando a conexão é informada", () => {
    expect(validarLoja({ ...formVazio(), nome: "Sm Novo", apiUrl: "https://novo.exemplo.com.br" }, ctx))
      .toContain("Informe a chave da conexão.");
    expect(validarLoja({ ...formVazio(), nome: "Sm Novo", apiKey: "x" }, ctx)).toContain("Informe o endereço da conexão.");
    expect(validarLoja({ ...completa, apiUrl: "novo.andradeconsultoria.life" }, ctx)).toHaveLength(1);
    expect(validarLoja(completa, ctx)).toEqual([]);
  });

  it("exige o código da loja no Oracle", () => {
    expect(validarLoja({ ...completa, sistema: "ORACLE" }, ctx)).toContain("No Oracle o código da loja é obrigatório.");
    expect(validarLoja({ ...completa, sistema: "ORACLE", codigoLoja: "1" }, ctx)).toEqual([]);
  });

  it("aceita Alterdata como sistema da loja", () => {
    expect(validarLoja({ ...completa, sistema: "ALTERDATA", codigoLoja: "1" }, ctx)).toEqual([]);
    expect(validarLoja({ ...completa, sistema: "OUTRO" }, ctx)).toContain("Escolha o sistema da loja.");
  });

  it("ao editar, chave em branco mantém a que já está salva", () => {
    const f = { ...completa, apiKey: "" };
    expect(validarLoja(f, { outrosNomes: [], temConexao: true })).toEqual([]);
    expect(dadosConexao(f)).not.toHaveProperty("api_key");
    expect(dadosConexao(completa)).toMatchObject({ api_key: "Chave1", api_url: "https://novo.andradeconsultoria.life" });
  });

  it("lê números em formato brasileiro e usa os padrões quando vazio", () => {
    expect(numero("1.200,5")).toBe(1200.5);
    expect(dadosLoja({ ...formVazio(), nome: " Sm  Novo " })).toEqual({ name: "Sm Novo", area_m2: 500, colaboradores: 25 });
    expect(dadosLoja({ ...formVazio(), nome: "A", area: "1.200", colaboradores: "40" })).toMatchObject({ area_m2: 1200, colaboradores: 40 });
    expect(validarLoja({ ...completa, maxDias: "0" }, ctx)).toHaveLength(1);
  });
});
