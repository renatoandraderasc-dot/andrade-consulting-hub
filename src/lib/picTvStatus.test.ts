import { describe, expect, it } from "vitest";
import { picTvStatus, type PicTvStatusEntrada } from "./picTvStatus";

const base: PicTvStatusEntrada = {
  agora: new Date("2026-12-28T12:56:00Z"), carregando: false, falhou: false,
  doCache: false, leituraEm: new Date("2026-12-28T12:50:00Z"),
};
describe("status do PIC TV/Canal", () => {
  it("mostra a loja conectada e a leitura de hoje sem aviso", () => {
    expect(picTvStatus(base)).toMatchObject({ conexao: "Loja conectada", atualizacao: "Leitura atualizada hoje", avisar: false });
  });
  it("avisa o gestor se a conexão foi desativada mesmo com leitura recente", () => {
    expect(picTvStatus({ ...base, configuracao: { enabled: false, online: true, last_check_at: null } })).toMatchObject({ conexao: "Conexão desativada", avisar: true });
  });
  it("não trata uma leitura salva como prova de conexão", () => {
    expect(picTvStatus({ ...base, doCache: true })).toMatchObject({ conexao: "Conexão não confirmada", avisar: true });
  });
  it("ignora uma verificação antiga de conexão", () => {
    expect(picTvStatus({ ...base, doCache: true, configuracao: { enabled: true, online: true, last_check_at: "2026-12-27T12:56:00Z" } }).conexao).toBe("Conexão não confirmada");
  });
  it("indica desconexão confirmada em verificação recente", () => {
    expect(picTvStatus({ ...base, doCache: true, configuracao: { enabled: true, online: false, last_check_at: "2026-12-28T12:50:00Z" } })).toMatchObject({ conexao: "Loja desconectada", avisar: true });
  });
  it("avisa sobre leitura antiga mesmo com loja conectada", () => {
    expect(picTvStatus({ ...base, leituraEm: new Date("2026-12-27T12:56:00Z") })).toMatchObject({ conexao: "Loja conectada", atualizada: false, avisar: true });
  });
  it("não mostra falha como atualização bem-sucedida", () => {
    expect(picTvStatus({ ...base, falhou: true })).toMatchObject({ conexao: "Sem resposta da loja", atualizada: false, avisar: true });
  });
  it("não avisa enquanto a leitura inicial está carregando", () => {
    expect(picTvStatus({ ...base, carregando: true, leituraEm: null })).toMatchObject({ atualizacao: "Atualizando dados", avisar: false });
  });
  it("usa o dia de São Paulo para decidir atualização", () => {
    expect(picTvStatus({ ...base, agora: new Date("2026-12-29T01:00:00Z") }).atualizada).toBe(true);
  });
});