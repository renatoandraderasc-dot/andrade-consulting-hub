import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { caminhoLogo, nomeArquivoPdf, validarLogo } from "@/lib/bookIdentidade";

describe("arquivo do PDF do book", () => {
  it("usa book-resultados-<loja>-<aaaa-mm>.pdf sem acentos nem espaços", () => {
    expect(nomeArquivoPdf("Supermercado Oliveira", "2026-10")).toBe("book-resultados-supermercado-oliveira-2026-10.pdf");
    expect(nomeArquivoPdf("Sm Popular - Rede (3 lojas)", "2026-01")).toBe("book-resultados-sm-popular-rede-3-lojas-2026-01.pdf");
    expect(nomeArquivoPdf("União Açougue", "2025-12")).toBe("book-resultados-uniao-acougue-2025-12.pdf");
  });
});

describe("logotipos do book", () => {
  it("guarda o da consultoria e o de cada loja em caminhos fixos", () => {
    expect(caminhoLogo()).toBe("consultoria/logo");
    expect(caminhoLogo("8e14ed12-ce37-4d92-a73d-099438caefda")).toBe("lojas/8e14ed12-ce37-4d92-a73d-099438caefda/logo");
  });
  it("aceita PNG, JPG e WebP de até 2 MB", () => {
    expect(validarLogo({ type: "image/png", size: 100_000 })).toBeNull();
    expect(validarLogo({ type: "image/svg+xml", size: 1000 })).toMatch(/PNG/);
    expect(validarLogo({ type: "image/jpeg", size: 3_000_000 })).toMatch(/2 MB/);
  });
});
