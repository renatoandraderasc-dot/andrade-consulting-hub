import { describe, expect, it } from "vitest";
import { diaDoResumo, montarPainel, podeEnviar, resumoPainel, type ContatoPainel, type EnvioPainel } from "./whatsappStatusPainel";

const agoraMs = Date.parse("2026-12-16T12:30:00Z");
const c = (id: string, extra: Partial<ContatoPainel> = {}): ContatoPainel => ({ id, nome: id.toUpperCase(), telefone: "5511", store_id: "L1", ativo: true, status_itens: ["meta_dia"], ...extra });
const env = (contato_id: string, status: string, minAtras = 30, extra: Partial<EnvioPainel> = {}): EnvioPainel => ({
  id: `e-${contato_id}`, contato_id, store_id: "L1", status, erro: null, mensagem: null, tentativas: 1,
  created_at: new Date(agoraMs - minAtras * 60_000).toISOString(), atualizado_em: new Date(agoraMs - minAtras * 60_000).toISOString(), ...extra,
});
const lojas = [{ id: "L1", name: "Loja Um" }];

describe("acompanhamento do resumo diário", () => {
  it("mostra quem deveria receber e não tem registro como aguardando", () => {
    const p = montarPainel({ contatos: [c("a"), c("b")], lojas, envios: [env("a", "enviado")], agoraMs });
    expect(p.map((l) => [l.contato, l.situacao])).toEqual([["A", "enviado"], ["B", "pendente"]]);
    expect(resumoPainel(p)).toEqual({ total: 2, enviados: 1, naoEnviados: 0, aguardando: 1 });
  });
  it("não enviado traz o motivo registrado", () => {
    const [l] = montarPainel({ contatos: [c("a")], lojas, envios: [env("a", "nao_enviado", 30, { erro: "a loja está sem conexão" })], agoraMs });
    expect(l.situacao).toBe("nao_enviado");
    expect(l.motivo).toBe("a loja está sem conexão");
    expect(podeEnviar(l)).toBe(true);
  });
  it("tentativa recente está em andamento; antiga fica como interrompida", () => {
    const p = montarPainel({ contatos: [c("a"), c("b")], lojas, envios: [env("a", "consultando", 2), env("b", "enviando", 20)], agoraMs });
    expect(p.map((l) => l.situacao)).toEqual(["andamento", "interrompido"]);
    expect(p.map(podeEnviar)).toEqual([false, true]);
  });
  it("contato sem itens marcados ou inativo fica fora, a não ser que tenha registro no dia", () => {
    const p = montarPainel({ contatos: [c("a", { status_itens: [] }), c("b", { ativo: false }), c("d", { ativo: false })], lojas, envios: [env("d", "enviado")], agoraMs });
    expect(p.map((l) => l.contato)).toEqual(["D"]);
    expect(p[0].foraDaLista).toBe(true);
  });
  it("o resumo enviado de manhã é o do dia anterior em Brasília", () => {
    expect(diaDoResumo(Date.parse("2026-12-16T12:00:00Z"))).toBe("2026-12-15");
    expect(diaDoResumo(Date.parse("2026-12-16T01:00:00Z"))).toBe("2026-12-14");
  });
});
