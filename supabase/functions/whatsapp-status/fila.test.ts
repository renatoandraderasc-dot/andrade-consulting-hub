import { assertEquals } from "jsr:@std/assert@1";
import { deveTentar, lojasPendentes } from "./fila.ts";
const agora = Date.parse("2026-12-16T12:30:00Z");
const l = (status: string, tentativas: number, minAtras: number, contato_id = "c") => ({ contato_id, status, tentativas, atualizado_em: new Date(agora - minAtras * 60_000).toISOString() });

Deno.test("quem já recebeu não recebe de novo, a não ser por reenvio pedido", () => {
  assertEquals(deveTentar(l("enviado", 1, 60), "auto", agora), false);
  assertEquals(deveTentar(l("enviado", 1, 60), "pendentes", agora), false);
  assertEquals(deveTentar(l("enviado", 1, 60), "todos", agora), true);
});
Deno.test("o agendador tenta de novo após 25 minutos, no máximo 3 vezes", () => {
  assertEquals(deveTentar(l("nao_enviado", 1, 10), "auto", agora), false);
  assertEquals(deveTentar(l("nao_enviado", 1, 30), "auto", agora), true);
  assertEquals(deveTentar(l("erro", 2, 30), "auto", agora), true);
  assertEquals(deveTentar(l("nao_enviado", 3, 30), "auto", agora), false);
  assertEquals(deveTentar(l("nao_enviado", 3, 1), "pendentes", agora), true);
});
Deno.test("tentativa em andamento não é duplicada; parada no meio do envio só volta por pedido", () => {
  assertEquals(deveTentar(l("consultando", 1, 2), "pendentes", agora), false);
  assertEquals(deveTentar(l("consultando", 1, 15), "auto", agora), false);
  assertEquals(deveTentar(l("consultando", 1, 30), "auto", agora), true);
  assertEquals(deveTentar(l("consultando", 1, 15), "pendentes", agora), true);
  assertEquals(deveTentar(l("enviando", 1, 15), "auto", agora), false);
  assertEquals(deveTentar(l("enviando", 1, 15), "pendentes", agora), true);
});
Deno.test("lojas pendentes: sem registro primeiro, sem as já enviadas", () => {
  const contatos = [{ id: "a", store_id: "L1" }, { id: "b", store_id: "L2" }, { id: "c", store_id: "L3" }, { id: "d", store_id: null }];
  const linhas = [l("enviado", 1, 30, "a"), l("nao_enviado", 1, 30, "b")];
  assertEquals(lojasPendentes(contatos, linhas, "auto", agora), ["L3", "L2"]);
});
