import { describe, expect, it } from "vitest";
import { aplicarTerminante, avisoItem, calcularPreco, CONFIG_PADRAO, lerCodigos, lerPlanilha, numeroBr, proximoFimDeSemana, simular, type ItemRascunho } from "@/lib/overpricing";
import {
  decidir, janelaAplicar, janelaRetorno, lerGravados, lerPrecos, montarGravacao, periodosCruzam, recusaItem, somarDias, statusCampanha,
  type CampanhaMotor, type ConfigMotor, type ItemMotor, type PrecoErp,
} from "../../supabase/functions/_shared/overpricingRegras";

const camp: CampanhaMotor = { data_inicio: "2026-12-20", data_fim: "2026-12-31", regra_retorno: "original", cancelado_em: null };
const cfg: ConfigMotor = { limite_reajuste_pct: 15, hora_programacao: 12, produtos_protegidos: ["77"] };
const item = (p: Partial<ItemMotor> = {}): ItemMotor => ({
  id: "i1", codigo: "10", preco_programado: 7.99, preco_retorno_definido: null, preco_erp_antes: null, preco_retorno_aplicado: null,
  status: "pendente", tentativas: 0, programado_em: null, retorno_programado_em: null, ...p,
});
const erp = (p: Partial<PrecoErp> = {}): PrecoErp => ({ precovenda: 6.99, ofertaInicio: null, ofertaTermino: null, naFila: false, filaOutros: false, ...p });

describe("simulacao", () => {
  it("reproduz o exemplo do documento (papel aluminio)", () => {
    const s = simular({ precoAtual: 6.99, precoProgramado: 7.99, custo: 4.5 });
    expect(s.aumentoReais).toBe(1);
    expect(s.aumentoPct.toFixed(2)).toBe("14.31");
    expect(s.margemOriginal!.toFixed(2)).toBe("35.62");
    expect(s.margemProgramada!.toFixed(2)).toBe("43.68");
  });
  it("terminante sobe para o proximo final aceito", () => {
    expect(aplicarTerminante(7.34, [99])).toBe(7.99);
    expect(aplicarTerminante(7.34, [49, 69, 79, 99])).toBe(7.49);
    expect(aplicarTerminante(7.995, [49, 99])).toBe(8.49);
    expect(aplicarTerminante(7.99, [99])).toBe(7.99);
    expect(aplicarTerminante(7.34, [])).toBe(7.34);
  });
  it("calcula por percentual, valor, margem e manual", () => {
    expect(calcularPreco("percentual", 10, { precoAtual: 10, custo: 6 })).toBe(11);
    expect(calcularPreco("valor_fixo", 1, { precoAtual: 6.99, custo: 4.5 })).toBe(7.99);
    expect(calcularPreco("margem", 40, { precoAtual: 6.99, custo: 4.5 })).toBe(7.5);
    expect(calcularPreco("margem", 40, { precoAtual: 6.99, custo: null })).toBeNull();
    expect(calcularPreco("percentual", 10, { precoAtual: 6.99, custo: 4.5 }, [99])).toBe(7.99);
  });
  it("le planilha e codigos colados", () => {
    expect(lerPlanilha([{ "Código": "10", "Preço programado": "7,99" }, { "Código": "abc" }, { "Código": 20.0, "Preço programado": 12.5 }]))
      .toEqual([{ codigo: "10", preco: 7.99, retorno: null }, { codigo: "20", preco: 12.5, retorno: null }]);
    expect(lerCodigos("10, 20;30\n10 x")).toEqual(["10", "20", "30"]);
    expect(numeroBr("R$ 1.234,50")).toBe(1234.5);
  });
  it("proximo fim de semana: no sabado e hoje, no domingo e o da semana seguinte", () => {
    expect(proximoFimDeSemana("2026-12-17")).toEqual({ inicio: "2026-12-19", fim: "2026-12-20" }); // quinta
    expect(proximoFimDeSemana("2026-12-19")).toEqual({ inicio: "2026-12-19", fim: "2026-12-20" }); // sabado
    expect(proximoFimDeSemana("2026-12-20")).toEqual({ inicio: "2026-12-26", fim: "2026-12-27" }); // domingo
    expect(proximoFimDeSemana("2026-12-28")).toEqual({ inicio: "2027-01-02", fim: "2027-01-03" }); // vira o ano
  });
  it("aviso da tela e recusa do servidor concordam", () => {
    const casos: ItemRascunho[] = [
      { codigo: "10", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: 4.5, precoAtual: 6.99, precoProgramado: 7.99, precoRetorno: null },
      { codigo: "10", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: 4.5, precoAtual: 6.99, precoProgramado: 8.99, precoRetorno: null },
      { codigo: "10", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: 4.5, precoAtual: 6.99, precoProgramado: 6.99, precoRetorno: null },
      { codigo: "77", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: 4.5, precoAtual: 6.99, precoProgramado: 7.49, precoRetorno: null },
      { codigo: "x1", ean: "", descricao: "", m1: "", m2: "", m3: "", custo: null, precoAtual: 6.99, precoProgramado: 7.49, precoRetorno: null },
    ];
    const c = { ...CONFIG_PADRAO, margem_maxima_pct: 60, margem_minima_pct: 10, produtos_protegidos: ["77"] };
    for (const i of casos) {
      const servidor = recusaItem({ codigo: i.codigo, custo: i.custo, preco_original: i.precoAtual, preco_programado: i.precoProgramado }, c, "original");
      expect(avisoItem(i, c, "original") === null).toBe(servidor === null);
    }
    expect(avisoItem(casos[0], c, "definido")).toMatch(/retorno/);
  });
});

describe("motor - janelas", () => {
  it("envia o lote no dia de inicio, depois da hora combinada", () => {
    expect(janelaAplicar(camp, "2026-12-19", 20, cfg)).toBe(false);
    expect(janelaAplicar(camp, "2026-12-20", 11, cfg)).toBe(false);
    expect(janelaAplicar(camp, "2026-12-20", 12, cfg)).toBe(true);
    expect(janelaAplicar(camp, "2026-12-31", 3, cfg)).toBe(true);
    expect(janelaAplicar(camp, "2027-01-01", 15, cfg)).toBe(false);
  });
  it("envia o retorno no dia seguinte ao termino, depois da hora combinada", () => {
    expect(janelaRetorno(camp, "2026-12-31", 23, cfg)).toBe(false);
    expect(janelaRetorno(camp, "2027-01-01", 11, cfg)).toBe(false);
    expect(janelaRetorno(camp, "2027-01-01", 12, cfg)).toBe(true);
    expect(janelaRetorno(camp, "2027-01-02", 0, cfg)).toBe(true);
  });
  it("soma dias atravessando o ano", () => expect(somarDias("2026-12-31", 1)).toBe("2027-01-01"));
});

describe("motor - decisao por item", () => {
  const st = (a: ReturnType<typeof decidir>) => (a.tipo === "status" ? a.status : a.tipo);
  it("antes do inicio nao faz nada", () => expect(decidir(item(), camp, cfg, erp(), "2026-12-19", 15).tipo).toBe("nada"));
  it("no inicio envia ao lote esperando o preco de venda lido", () => {
    expect(decidir(item(), camp, cfg, erp(), "2026-12-20", 13)).toEqual({ tipo: "gravar", preco: 7.99, esperado: 6.99, etapa: "aplicar", antes: 6.99 });
  });
  it("oferta no periodo, protegido, lote de outro usuario, preco ja maior e limite viram conflito", () => {
    expect(st(decidir(item(), camp, cfg, erp({ ofertaInicio: "2026-12-22", ofertaTermino: "2026-12-24" }), "2026-12-20", 13))).toBe("conflito");
    expect(decidir(item(), camp, cfg, erp({ ofertaInicio: "2026-12-10", ofertaTermino: "2026-12-19" }), "2026-12-20", 13).tipo).toBe("gravar");
    expect(st(decidir(item({ codigo: "77" }), camp, cfg, erp(), "2026-12-20", 13))).toBe("conflito");
    expect(st(decidir(item(), camp, cfg, erp({ filaOutros: true }), "2026-12-20", 13))).toBe("conflito");
    expect(st(decidir(item(), camp, cfg, erp({ precovenda: 8.49 }), "2026-12-20", 13))).toBe("conflito");
    expect(st(decidir(item(), camp, cfg, erp({ precovenda: 5.99 }), "2026-12-20", 13))).toBe("conflito");
    expect(st(decidir(item(), camp, cfg, undefined, "2026-12-20", 13))).toBe("erro");
  });
  it("lote enviado: espera a efetivacao e reconhece quando o preco muda", () => {
    const prog = item({ status: "programado", preco_erp_antes: 6.99, programado_em: "2026-12-20T15:00:00Z" });
    expect(decidir(prog, camp, cfg, erp({ naFila: true }), "2026-12-21", 9).tipo).toBe("nada");
    expect(decidir(prog, camp, cfg, erp({ precovenda: 7.99 }), "2026-12-20", 16)).toMatchObject({ status: "ativo" });
  });
  it("produto tirado do lote no VR sem efetivar vira conflito so na segunda leitura", () => {
    const prog = item({ status: "programado", preco_erp_antes: 6.99 });
    expect(decidir(prog, camp, cfg, erp({ naFila: false }), "2026-12-21", 9).tipo).toBe("tentativa");
    expect(decidir({ ...prog, tentativas: 1 }, camp, cfg, erp({ naFila: false }), "2026-12-21", 10)).toMatchObject({ status: "conflito" });
    expect(decidir({ ...prog, tentativas: 1 }, camp, cfg, erp({ naFila: true }), "2026-12-21", 10)).toMatchObject({ tipo: "tentativa", zerar: true });
  });
  it("lote nunca efetivado e retirado da fila quando a campanha vence", () => {
    const prog = item({ status: "programado", preco_erp_antes: 6.99 });
    expect(decidir(prog, camp, cfg, erp({ naFila: true }), "2027-01-01", 13)).toMatchObject({ tipo: "retirar", preco: 7.99, status: "erro" });
  });
  it("durante a vigencia detecta alteracao fora da campanha", () => {
    const ativo = item({ status: "ativo", preco_erp_antes: 6.99 });
    expect(decidir(ativo, camp, cfg, erp({ precovenda: 7.99 }), "2026-12-25", 9).tipo).toBe("nada");
    expect(decidir(ativo, camp, cfg, erp({ precovenda: 7.59 }), "2026-12-25", 9)).toMatchObject({ status: "divergente" });
  });
  it("depois do termino envia o lote de retorno conforme a regra", () => {
    const ativo = item({ status: "ativo", preco_erp_antes: 6.99, preco_retorno_definido: 7.29 });
    expect(decidir(ativo, camp, cfg, erp({ precovenda: 7.99 }), "2026-12-31", 20).tipo).toBe("nada");
    expect(decidir(ativo, camp, cfg, erp({ precovenda: 7.99 }), "2027-01-01", 12)).toEqual({ tipo: "gravar", preco: 6.99, esperado: 7.99, etapa: "retorno" });
    expect(decidir(ativo, { ...camp, regra_retorno: "definido" }, cfg, erp({ precovenda: 7.99 }), "2027-01-01", 12)).toMatchObject({ preco: 7.29 });
  });
  it("nunca manda sobrescrever preco alterado fora da campanha", () => {
    const div = item({ status: "divergente", preco_erp_antes: 6.99 });
    expect(decidir(div, camp, cfg, erp({ precovenda: 7.59 }), "2027-01-01", 13)).toMatchObject({ tipo: "status", status: "conflito" });
    expect(decidir(div, { ...camp, regra_retorno: "atual" }, cfg, erp({ precovenda: 7.59 }), "2027-01-01", 13)).toMatchObject({ tipo: "status", status: "encerrado" });
    expect(decidir(div, camp, cfg, erp({ precovenda: 7.99 }), "2026-12-26", 13)).toMatchObject({ status: "ativo" });
  });
  it("retorno: espera a efetivacao; se tirarem do lote, acusa erro no retorno", () => {
    const ret = item({ status: "retorno_programado", preco_erp_antes: 6.99, preco_retorno_aplicado: 6.99 });
    expect(decidir(ret, camp, cfg, erp({ precovenda: 7.99, naFila: true }), "2027-01-02", 9).tipo).toBe("nada");
    expect(decidir(ret, camp, cfg, erp({ precovenda: 6.99 }), "2027-01-01", 14)).toMatchObject({ status: "encerrado" });
    expect(decidir({ ...ret, tentativas: 1 }, camp, cfg, erp({ precovenda: 7.99, naFila: false }), "2027-01-02", 9)).toMatchObject({ status: "erro_retorno" });
  });
  it("cancelamento retira da fila o que nao foi efetivado e envia retorno do que ja vale", () => {
    const cancelada = { ...camp, cancelado_em: "2026-12-21T18:00:00Z" };
    expect(decidir(item(), cancelada, cfg, erp(), "2026-12-19", 15)).toMatchObject({ status: "cancelado" });
    const prog = item({ status: "programado", preco_erp_antes: 6.99 });
    expect(decidir(prog, cancelada, cfg, erp({ naFila: true }), "2026-12-21", 15)).toMatchObject({ tipo: "retirar", preco: 7.99, status: "cancelado" });
    expect(decidir(prog, cancelada, cfg, erp({ precovenda: 7.99 }), "2026-12-21", 15)).toEqual({ tipo: "gravar", preco: 6.99, esperado: 7.99, etapa: "retorno" });
    const ativo = item({ status: "ativo", preco_erp_antes: 6.99 });
    expect(decidir(ativo, cancelada, cfg, erp({ precovenda: 7.99 }), "2026-12-24", 7)).toEqual({ tipo: "gravar", preco: 6.99, esperado: 7.99, etapa: "retorno" });
  });
});

describe("motor - campanha e ponte", () => {
  it("status da campanha segue os itens", () => {
    const s = (...st: ItemMotor["status"][]) => st.map((status) => ({ status }));
    expect(statusCampanha("programada", s("pendente", "pendente"), camp)).toBe("programada");
    expect(statusCampanha("programada", s("programado", "pendente"), camp)).toBe("em_execucao");
    expect(statusCampanha("em_execucao", s("ativo", "conflito"), camp)).toBe("ativa");
    expect(statusCampanha("ativa", s("retorno_programado", "encerrado"), camp)).toBe("encerrando");
    expect(statusCampanha("encerrando", s("encerrado", "encerrado"), camp)).toBe("encerrada");
    expect(statusCampanha("encerrando", s("encerrado", "conflito"), camp)).toBe("executada_parcialmente");
    expect(statusCampanha("programada", s("erro", "conflito"), camp)).toBe("erro_integracao");
    expect(statusCampanha("encerrando", s("encerrado", "erro_retorno"), camp)).toBe("erro_retorno");
    expect(statusCampanha("encerrando", s("cancelado", "encerrado"), { ...camp, cancelado_em: "x" })).toBe("cancelada");
  });
  it("monta e le o formato da ponte", () => {
    expect(montarGravacao([{ codigo: "10", preco: 7.99, esperado: 6.99 }, { codigo: "20", preco: 12.5, esperado: 11 }])).toBe("10:7.99:6.99,20:12.50:11.00");
    expect([...lerGravados([{ codigo: 10, gravado: true }, { codigo: "20", gravado: false }, { codigo: 30, gravado: "t" }])]).toEqual(["10", "30"]);
    const m = lerPrecos([{ codigo: 10, precovenda: "6.99", oferta_inicio: "2026-12-22T00:00:00.000Z", oferta_termino: "2026-12-24", na_fila: true, fila_outros: "f" }, { codigo: 20, precovenda: null }]);
    expect(m.get("10")).toEqual({ precovenda: 6.99, ofertaInicio: "2026-12-22", ofertaTermino: "2026-12-24", naFila: true, filaOutros: false });
    expect(m.has("20")).toBe(false);
  });
  it("campanhas vizinhas se chocam por causa do dia do retorno", () => {
    expect(periodosCruzam(camp, { data_inicio: "2027-01-01", data_fim: "2027-01-03" })).toBe(true);
    expect(periodosCruzam(camp, { data_inicio: "2027-01-02", data_fim: "2027-01-05" })).toBe(false);
  });
});
