import { describe, expect, it } from "vitest";
import { bloqueioPassageiro } from "../../supabase/functions/_shared/hubDados";

describe("nova tentativa quando o banco da loja cancela a consulta por disputa", () => {
  it("repete só o cancelamento por disputa entre consultas, não tempo limite nem relatório ausente", () => {
    expect(bloqueioPassageiro('API DIRECTOR 500: {"erro":"Transaction (Process ID 63) was deadlocked on lock resources with another process and has been chosen as the deadlock victim. Rerun the transaction."}')).toBe(true);
    expect(bloqueioPassageiro("Signal timed out.")).toBe(false);
    expect(bloqueioPassageiro("API DIRECTOR 404: relatorio nao encontrado")).toBe(false);
    expect(bloqueioPassageiro(undefined)).toBe(false);
  });
});
