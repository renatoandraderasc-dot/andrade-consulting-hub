import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { classificarFalha, avisoRelatorio } from "@/lib/vrReport";

describe("falha devolvida pela loja", () => {
  const lenta = 'API VR 500: {"erro":"canceling statement due to statement timeout","dica":"Verifique o SQL em consultas/oportunidade_festas.sql"}';

  it("consulta cancelada por demora não é falta de conexão", () => {
    expect(classificarFalha(lenta)).toBe("lenta");
    expect(avisoRelatorio({ indisponivel: false, offline: false, erro: lenta })).toMatch(/demorou demais/);
  });

  it("túnel fora do ar continua sendo falta de conexão", () => {
    expect(classificarFalha("tunnel instavel: connection refused")).toBe("offline");
  });

  it("relatório inexistente continua indisponível", () => {
    expect(classificarFalha('API VR 404: {"erro":"Relatorio \\"x\\" nao existe."}')).toBe("indisponivel");
  });
});
