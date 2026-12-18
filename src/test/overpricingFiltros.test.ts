import { describe, expect, it } from "vitest";
import { CONFIG_PADRAO, avisoItem, type ItemRascunho } from "@/lib/overpricing";
import { FILTRO_VAZIO, departamentosDoRascunho, filtrarRascunho, precoPermitido } from "@/lib/overpricingFiltros";

const item = (p: Partial<ItemRascunho>): ItemRascunho => ({
  codigo: "1", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: 5, precoAtual: 10, precoProgramado: 11, precoRetorno: null, ...p,
});
const lista = [
  item({ codigo: "10", descricao: "ESPUMANTE BRUT", ean: "789001", m1: "BEBIDAS", curva: "A1" }),
  item({ codigo: "20", descricao: "PANETONE", m1: "MERCEARIA", curva: "B3", precoProgramado: 20 }),
  item({ codigo: "30", descricao: "Peru congelado", m1: "ACOUGUE", curva: "A2" }),
];
const cfg = { ...CONFIG_PADRAO, limite_reajuste_pct: 15 };
const temAviso = (i: ItemRascunho) => avisoItem(i, cfg, "original");
const codigos = (f: Partial<typeof FILTRO_VAZIO>) => filtrarRascunho(lista, new Map(), { ...FILTRO_VAZIO, ...f }, temAviso).map((i) => i.codigo);

describe("filtros da Nova Programação", () => {
  it("sem filtro mostra todos e lista os departamentos em ordem", () => {
    expect(codigos({})).toEqual(["10", "20", "30"]);
    expect(departamentosDoRascunho(lista)).toEqual(["ACOUGUE", "BEBIDAS", "MERCEARIA"]);
  });
  it("filtra por mercadológico, curva, subcurva e busca", () => {
    expect(codigos({ departamento: "BEBIDAS" })).toEqual(["10"]);
    expect(codigos({ classes: ["A"] })).toEqual(["10", "30"]);
    expect(codigos({ classes: ["A"], subcurva: "A2" })).toEqual(["30"]);
    expect(codigos({ busca: "peru" })).toEqual(["30"]);
    expect(codigos({ busca: "789001" })).toEqual(["10"]);
  });
  it("só com aviso mostra apenas os produtos que travam a campanha", () => {
    expect(codigos({ soComAviso: true })).toEqual(["20"]);
  });
});

describe("preço permitido para arrumar o aviso", () => {
  it("traz o preço acima do limite para o teto do limite", () => {
    expect(precoPermitido(item({ precoProgramado: 20 }), cfg)).toBe(11.5);
  });
  it("sobe o preço que não está acima do atual", () => {
    expect(precoPermitido(item({ precoProgramado: 10 }), cfg)).toBe(10.01);
  });
  it("respeita margem máxima e mínima da loja", () => {
    expect(precoPermitido(item({ precoProgramado: 11.5 }), { ...cfg, margem_maxima_pct: 52 })).toBe(10.41);
    expect(precoPermitido(item({ custo: 9, precoProgramado: 10.5 }), { ...cfg, margem_minima_pct: 20 })).toBe(11.25);
  });
  it("não sugere preço quando já está certo ou quando nada resolve", () => {
    expect(precoPermitido(item({}), cfg)).toBeNull();
    expect(precoPermitido(item({ precoProgramado: 20 }), { ...cfg, produtos_protegidos: ["1"] })).toBeNull();
    expect(precoPermitido(item({ custo: 9.9, precoProgramado: 11 }), { ...cfg, margem_minima_pct: 30 })).toBeNull();
  });
});
