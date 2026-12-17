// Destino: src/test/encarteRegras.test.ts (ajustar o caminho do import para
// "../../supabase/functions/sugerir-encarte/regrasEncarte")
import { describe, expect, it } from "vitest";
import {
  bloqueioNaoRepetir, corteGiroCapa, diaDeGerar, motivoRepeticao, passaCorteCapa, periodoDoEncarte,
  proximoPeriodo, regraBloqueia, regraQueBloqueia, type RegraProduto,
} from "../../supabase/functions/sugerir-encarte/regrasEncarte";
import { atendeObrigatoria, familiaMarcaTipo } from "../../supabase/functions/sugerir-encarte/respostaPromo";

const SAL: RegraProduto = { nome: "Sal", acao: "nunca", termos: ["SAL REFINADO", "SAL FINO", "SAL GROSSO", "SAL MOC"] };
const POLVILHO: RegraProduto = { nome: "Biscoito de polvilho", acao: "nunca", termos: ["BISCOITO POLV", "BISCOITO POLVILHO"] };
const FIGADO: RegraProduto = { nome: "Fígado", acao: "so_semana", departamento: "Açougue", termos: ["FIGADO"] };
const SUINO: RegraProduto = { nome: "Suínos", acao: "so_semana", departamento: "ACOUGUE", termos: ["SUINO"], exceto: ["LINGUICA", "PERNIL"] };
const SO_VERSO: RegraProduto = { nome: "Tapioca fora da capa", acao: "nunca", face: "capa", termos: ["TAPIOCA"] };

describe("regras de seleção do encarte", () => {
  it("separa encarte de semana e de fim de semana", () => {
    expect(periodoDoEncarte("2026-12-14", "2026-12-17")).toBe("semana"); // segunda a quinta
    expect(periodoDoEncarte("2026-12-18", "2026-12-20")).toBe("fim_de_semana"); // sexta a domingo
    expect(periodoDoEncarte("2026-12-22", "2026-12-24")).toBe("semana"); // terça a quinta
    expect(periodoDoEncarte("2026-12-19", "")).toBe("fim_de_semana"); // sábado, sem data final
    expect(periodoDoEncarte("", "")).toBe("semana");
  });

  it("nunca coloca sal nem biscoito de polvilho, em qualquer período e face", () => {
    for (const periodo of ["semana", "fim_de_semana"] as const) for (const face of ["capa", "verso"]) {
      expect(regraBloqueia(SAL, { descricao: "SAL REFINADO 1KG VASCONCELOS" }, periodo, face)).toBe(true);
      expect(regraBloqueia(SAL, { descricao: "SAL FINO REFINADO 1KG" }, periodo, face)).toBe(true);
      expect(regraBloqueia(POLVILHO, { descricao: "BISC SEMPRI ARG POLV AZEDO 100GR" }, periodo, face)).toBe(true);
      expect(regraBloqueia(POLVILHO, { descricao: "BISC SEMPRI POLVILHO DOCE 120GR" }, periodo, face)).toBe(true);
    }
    // "SAL" solto dentro de outro produto não derruba
    expect(regraBloqueia(SAL, { descricao: "MANTEIGA RELIQUIA C/ SAL 200G" }, "semana", "capa")).toBe(false);
    expect(regraBloqueia(SAL, { descricao: "AMEND CROKI SEM PELE SALGADO 90G" }, "semana", "capa")).toBe(false);
    expect(regraBloqueia(POLVILHO, { descricao: "BLCHA NESTLE BONO 90G MORANGO" }, "semana", "capa")).toBe(false);
  });

  it("deixa fígado, acém e suínos só para o encarte da semana", () => {
    const figado = { descricao: "BOVINO FIGADO KG FRIGOSUL RECEITA/ENTRADA", secao: "ACOUGUE" };
    expect(regraBloqueia(FIGADO, figado, "fim_de_semana", "capa")).toBe(true);
    expect(regraBloqueia(FIGADO, figado, "semana", "capa")).toBe(false);
    expect(regraBloqueia(SUINO, { descricao: "SUINO COSTELA KG", secao: "Açougue" }, "fim_de_semana", "capa")).toBe(true);
    expect(regraBloqueia(SUINO, { descricao: "SUINO PANCETA KG", secao: "Açougue" }, "semana", "capa")).toBe(false);
    // exceção da regra e departamento diferente não bloqueiam
    expect(regraBloqueia(SUINO, { descricao: "SUINO LING PERDIGAO NA BRASA KG", secao: "Açougue" }, "fim_de_semana", "capa")).toBe(false);
    expect(regraBloqueia(FIGADO, { descricao: "PATE DE FIGADO 100G", secao: "MERCEARIA" }, "fim_de_semana", "capa")).toBe(false);
    // departamento da posição também serve quando a seção do ERP vem com outro nome
    expect(regraBloqueia(FIGADO, { descricao: "BOVINO FIGADO KG", secao: "CARNES", departamento: "Açougue" }, "fim_de_semana", "capa")).toBe(true);
  });

  it("aplica regra só na face indicada e devolve a primeira regra que bloqueia", () => {
    const tapioca = { descricao: "TAPIOCA DA TERRINHA 500G" };
    expect(regraBloqueia(SO_VERSO, tapioca, "fim_de_semana", "capa")).toBe(true);
    expect(regraBloqueia(SO_VERSO, tapioca, "fim_de_semana", "verso")).toBe(false);
    const regras = [SAL, POLVILHO, FIGADO, SUINO, SO_VERSO];
    expect(regraQueBloqueia(regras, tapioca, "semana", "capa")?.nome).toBe("Tapioca fora da capa");
    expect(regraQueBloqueia(regras, { descricao: "ARROZ SAO LUCAS TIPO 1 5KG" }, "fim_de_semana", "capa")).toBeNull();
  });

  it("não repete o fim de semana passado, o encarte da semana nem o que já está montado para depois", () => {
    const itens = [
      { codigo: "856", descricao: "BOVINO COXAO MOLE KG FRIGOSUL", data_inicio: "2026-12-11", data_fim: "2026-12-13" },
      { codigo: "32441", descricao: "LAVA ROUPAS TIXAN CX PO MACIEZ 800G", data_inicio: "2026-12-14", data_fim: "2026-12-17" },
      { codigo: "16460", descricao: "LEITE COND MOCA 395G LT", data_inicio: "2026-12-22", data_fim: "2026-12-24" },
      { codigo: "999", descricao: "PRODUTO ANTIGO", data_inicio: "2026-11-06", data_fim: "2026-11-08" },
    ];
    const o = { inicio: "2026-12-18", fim: "2026-12-20", janelaDias: 14, futuros: true, criterio: "marca_tipo" as const };
    const b = bloqueioNaoRepetir(itens, o);
    expect(motivoRepeticao(b, "856", "BOVINO COXAO MOLE KG FRIGOSUL")).toBe("saiu de 11/12 a 13/12");
    expect(motivoRepeticao(b, "0016460", "LEITE COND MOCA 395G LT")).toBe("está no encarte de 22/12 a 24/12");
    // outra fragrância da mesma marca conta como repetido; outra marca não
    expect(motivoRepeticao(b, "32545", "LAVA ROUPAS TIXAN CX PO PRIMAVERA 800G")).toBe("mesma marca e tipo: saiu de 14/12 a 17/12");
    expect(motivoRepeticao(b, "34303", "SABAO PO BRILHANTE CUIDADO TOTAL CX 800G")).toBeNull();
    // coxão duro é outro corte, não repete o coxão mole
    expect(motivoRepeticao(b, "864", "BOVINO COXAO DURO KG FRIGOSUL")).toBeNull();
    // fora da janela está livre
    expect(motivoRepeticao(b, "999", "PRODUTO ANTIGO")).toBeNull();
    // sem olhar para frente, o item do Natal fica livre; por código, a outra fragrância também
    const semFuturo = bloqueioNaoRepetir(itens, { ...o, futuros: false, criterio: "codigo" });
    expect(motivoRepeticao(semFuturo, "16460", "LEITE COND MOCA 395G LT")).toBeNull();
    expect(motivoRepeticao(semFuturo, "32545", "LAVA ROUPAS TIXAN CX PO PRIMAVERA 800G")).toBeNull();
    expect(motivoRepeticao(semFuturo, "32441", "LAVA ROUPAS TIXAN CX PO MACIEZ 800G")).toBe("saiu de 14/12 a 17/12");
  });

  it("separa cortes de carne pela terceira palavra e mantém marca e tipo nos demais", () => {
    expect(familiaMarcaTipo("BOVINO COXAO MOLE KG FRIGOSUL")).not.toBe(familiaMarcaTipo("BOVINO COXAO DURO KG FRIGOSUL"));
    expect(familiaMarcaTipo("SUINO COSTELA KG")).not.toBe(familiaMarcaTipo("SUINO PANCETA KG"));
    expect(familiaMarcaTipo("LAVA ROUPAS TIXAN CX PO MACIEZ 800G")).toBe(familiaMarcaTipo("LAVA ROUPAS TIXAN CX PO PRIMAVERA 800G"));
  });

  it("calcula o corte de giro da capa", () => {
    const giros = [1000, 800, 600, 400, 200, 100, 50, 20, 10, 0];
    expect(corteGiroCapa(giros, 30)).toBe(600); // 9 com venda, 30% = 3 primeiros
    expect(corteGiroCapa(giros, null)).toBe(0);
    expect(corteGiroCapa(giros, 100)).toBe(0);
    expect(corteGiroCapa([], 30)).toBe(0);
    expect(corteGiroCapa([5], 10)).toBe(5);
    expect(passaCorteCapa(600, 600)).toBe(true);
    expect(passaCorteCapa(599, 600)).toBe(false);
    expect(passaCorteCapa(1, 0)).toBe(true);
  });

  it("acha o próximo período da agenda e o dia de gerar", () => {
    // 17/12/2026 é quinta
    expect(proximoPeriodo("2026-12-17", 5, 0)).toEqual({ inicio: "2026-12-18", fim: "2026-12-20" });
    expect(proximoPeriodo("2026-12-18", 5, 0)).toEqual({ inicio: "2026-12-18", fim: "2026-12-20" });
    expect(proximoPeriodo("2026-12-19", 5, 0)).toEqual({ inicio: "2026-12-25", fim: "2026-12-27" });
    expect(proximoPeriodo("2026-12-17", 1, 4)).toEqual({ inicio: "2026-12-21", fim: "2026-12-24" });
    expect(proximoPeriodo("2026-12-17", 7, 0)).toBeNull();
    expect(diaDeGerar("2026-12-16", "2026-12-18", 2)).toBe(true);
    expect(diaDeGerar("2026-12-15", "2026-12-18", 2)).toBe(false);
    expect(diaDeGerar("2026-12-18", "2026-12-18", 2)).toBe(true);
    expect(diaDeGerar("2026-12-19", "2026-12-18", 2)).toBe(false);
  });

  it("reconhece os itens que não podem faltar mesmo com a descrição abreviada", () => {
    const leite = { termos: ["LEITE COND", "LEITE CONDENSADO"], exceto: ["IOG", "SEQUILHO", "SUSPIRO", "PUDIM"] };
    expect(atendeObrigatoria("LEITE COND MOCA 395G LT", leite)).toBe(true);
    expect(atendeObrigatoria("LEITE CONDENSADO PIRACANJUBA 395G SEMIDESN", leite)).toBe(true);
    expect(atendeObrigatoria("IOG NESTLE CHANDELLE PUDIM C/ LEITE COND 1", leite)).toBe(false);
    expect(atendeObrigatoria("LEITE JUSSARA INTEGRAL 1LT", leite)).toBe(false);
    const molho = { termos: ["MOLHO TOMATE", "MOLHO TRADICIONAL", "MOLHO TRAD", "MOLHO POMAROLA"], exceto: ["PIMENTA", "CHURRASCO", "PIZZA", "BOLONHESA"] };
    expect(atendeObrigatoria("FUGINI MOLHO TOMATE  TRAD SC 300G", molho)).toBe(true);
    expect(atendeObrigatoria("MOLHO PREDILECTA TRADICIONAL 300G", molho)).toBe(true);
    expect(atendeObrigatoria("MOLHO TARANTELLA TRAD SACHE 300G", molho)).toBe(true);
    expect(atendeObrigatoria("MOLHO KININO PIMENTA TRADICIONAL 150ML", molho)).toBe(false);
    expect(atendeObrigatoria("MOLHO TARANTELA PIZZA SACHE 300", molho)).toBe(false);
    const sabao = { termos: ["SABAO PO", "LAVA ROUPAS PO"], exceto: ["LIQUIDO", "LIQ", "BARRA", "PEDRA"] };
    expect(atendeObrigatoria("SABAO PO BRILHANTE CUIDADO TOTAL CX 800G", sabao)).toBe(true);
    expect(atendeObrigatoria("LAVA ROUPAS TIXAN CX PO MACIEZ 800G", sabao)).toBe(true);
    expect(atendeObrigatoria("SABAO TRIEX LAVA ROUPAS LIQUIDO COCO 2LT", sabao)).toBe(false);
  });
});
