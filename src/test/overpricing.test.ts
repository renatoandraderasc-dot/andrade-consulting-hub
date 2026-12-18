import { describe, expect, it } from "vitest";
import { familiasCustoDistante, familiasInconsistentes,
  aplicarClassificacao, aplicarPorCurva, aplicarTerminante, avisoFamilia, avisoItem, calcularPreco, CONFIG_PADRAO, curvaEfetiva, faltandoDasFamilias,
  familiasDoRascunho, igualarFamilias, lerCodigos, lerPlanilha, membrosPorFamilia, numeroBr, ordemCurva, percentuaisDaLoja, proximoFimDeSemana, simular,
  type Classificacao, type ItemRascunho,
} from "@/lib/overpricing";
import { prazoPerdido,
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

describe("familia e subcurva", () => {
  const it0 = (codigo: string, preco: number, extra: Partial<ItemRascunho> = {}): ItemRascunho =>
    ({ codigo, ean: "", descricao: codigo, m1: "", m2: "", m3: "", custo: 1, precoAtual: preco, precoProgramado: preco, precoRetorno: null, ...extra });
  const cl = (codigo: string, idFamilia: string, curva: string, precovenda: number, custo = 1, pedido = true): Classificacao =>
    ({ codigo, pedido, idFamilia, familia: idFamilia ? `FAM ${idFamilia}` : "", curva, precovenda, custo });
  // Familia 7: tres sabores a 1,49 (um deles nao foi escolhido). Familia 8: cadastro com precos diferentes.
  const linhas = [cl("40", "7", "D3", 1.49), cl("41", "7", "C2", 1.49), cl("42", "7", "D4", 1.49, 1, false), cl("10", "8", "D1", 6.99), cl("43", "8", "SV", 9.99, 1, false), cl("20", "", "A1", 39.9)];

  it("ordem das 16 faixas, com sem venda por ultimo", () => {
    expect(ordemCurva("A1")).toBe(0); expect(ordemCurva("d4")).toBe(15); expect(ordemCurva("SV")).toBe(16); expect(ordemCurva("")).toBe(17);
  });
  it("classificacao marca familia e curva e separa a familia com cadastro diferente", () => {
    const itens = aplicarClassificacao([it0("40", 1.49), it0("10", 6.99), it0("20", 39.9)], linhas);
    expect(itens.map((i) => [i.idFamilia, i.curva, !!i.familiaInconsistente])).toEqual([["7", "D3", false], ["8", "D1", true], ["", "A1", false]]);
    expect(faltandoDasFamilias(itens, linhas)).toEqual(["41", "42"]); // so a familia consistente e completada
    expect(membrosPorFamilia(linhas)["7"]).toEqual(["40", "41", "42"]);
  });
  it("familia incompleta ou com precos programados diferentes bloqueia; a de cadastro diferente so avisa a parte", () => {
    const itens = aplicarClassificacao([it0("40", 1.49, { precoProgramado: 1.59 }), it0("41", 1.49, { precoProgramado: 1.69 }), it0("10", 6.99, { precoProgramado: 7.49 })], linhas);
    const fams = new Map(familiasDoRascunho(itens, membrosPorFamilia(linhas)).map((f) => [f.id, f]));
    expect(avisoFamilia(itens[0], fams)).toMatch(/faltam 1 produto/);
    expect(avisoFamilia(itens[2], fams)).toBeNull();
    const completos = [...itens, { ...it0("42", 1.49), idFamilia: "7", familia: "FAM 7", curva: "D4" }];
    const fams2 = new Map(familiasDoRascunho(completos, membrosPorFamilia(linhas)).map((f) => [f.id, f]));
    expect(avisoFamilia(completos[0], fams2)).toMatch(/preços programados diferentes/);
    const iguais = igualarFamilias(completos);
    expect(iguais.filter((i) => i.idFamilia === "7").map((i) => i.precoProgramado)).toEqual([1.69, 1.69, 1.69]);
    expect(iguais.find((i) => i.codigo === "10")!.precoProgramado).toBe(7.49);
    const fams3 = new Map(familiasDoRascunho(iguais, membrosPorFamilia(linhas)).map((f) => [f.id, f]));
    expect(iguais.every((i) => avisoFamilia(i, fams3) === null)).toBe(true);
  });
  it("percentual por subcurva: a familia usa a curva do produto que mais vende e sai com um preco so", () => {
    const itens = aplicarClassificacao([it0("40", 1.49), it0("41", 1.49), it0("42", 1.49), it0("10", 6.99), it0("20", 39.9)], linhas);
    const fams = new Map(familiasDoRascunho(itens).map((f) => [f.id, f]));
    expect(curvaEfetiva(itens[0], fams)).toBe("C2");  // 40 e D3, mas a familia vale C2
    expect(curvaEfetiva(itens[3], fams)).toBe("D1");  // familia de cadastro diferente: curva do proprio produto
    const pct = { ...percentuaisDaLoja({}), C2: 10, D1: 20, D3: 50, D4: 50, A1: 0 };
    const r = aplicarPorCurva(itens, pct, [9, 19, 29, 39, 49, 59, 69, 79, 89, 99]);
    expect(r.filter((i) => i.idFamilia === "7").map((i) => i.precoProgramado)).toEqual([1.69, 1.69, 1.69]); // 1,49 + 10% = 1,639 -> 1,69
    expect(r.find((i) => i.codigo === "10")!.precoProgramado).toBe(8.39);  // 6,99 + 20% = 8,388 -> 8,39
    expect(r.find((i) => i.codigo === "20")!.precoProgramado).toBe(39.9);  // curva A com 0%: preco mantido, mesmo com terminante
  });
  it("custo diferente nao desfaz a familia; custo muito distante so e apontado", () => {
    // Familia 9: mesmo preco, custos de compra diferentes (2,00 / 2,11) e um produto que nao e dela (custo 8,21)
    const l9 = [cl("50", "9", "B1", 2.69, 2.0), cl("51", "9", "C1", 2.69, 2.11), cl("52", "9", "D2", 2.69, 8.21, false)];
    expect(familiasInconsistentes(l9).size).toBe(0);
    const itens = aplicarClassificacao([it0("50", 2.69, { custo: 2.0 }), it0("51", 2.69, { custo: 2.11 })], l9);
    expect(itens.every((i) => !i.familiaInconsistente)).toBe(true);
    expect(faltandoDasFamilias(itens, l9)).toEqual(["52"]);
    const todos = [...itens, { ...it0("52", 2.69, { custo: 8.21 }), idFamilia: "9", familia: "FAM 9", curva: "D2" }];
    const [f] = familiasDoRascunho(todos, membrosPorFamilia(l9));
    expect(f.consistente).toBe(true); expect(f.curva).toBe("B1"); expect(f.faltando).toEqual([]);
    const r = aplicarPorCurva(todos, { ...percentuaisDaLoja({}), B1: 10 }, []);
    expect(r.map((i) => i.precoProgramado)).toEqual([2.96, 2.96, 2.96]);
    const longe = familiasCustoDistante(todos);
    expect(longe.map((x) => [x.id, x.mediana, x.fora.map((i) => i.codigo)])).toEqual([["9", 2.11, ["52"]]]);
    expect(familiasCustoDistante(todos.slice(0, 2))).toEqual([]);
  });
  it("percentuais da loja completam o que falta com o padrao", () => {
    const p = percentuaisDaLoja({ D4: 12.5, B1: -3, X9: 99 } as Record<string, number>);
    expect(Object.keys(p)).toEqual(["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D1", "D2", "D3", "D4", "SV"]);
    expect(p.D4).toBe(12.5); expect(p.B1).toBe(2); expect(p.A1).toBe(0); expect("X9" in p).toBe(false);
  });
});

describe("motor - janelas do modo vespera", () => {
  const v: ConfigMotor = { ...cfg, modo: "vespera", hora_vespera: 20 };
  it("grava da noite da vespera ate a vespera do ultimo dia", () => {
    expect(janelaAplicar(camp, "2026-12-19", 19, v)).toBe(false);
    expect(janelaAplicar(camp, "2026-12-19", 20, v)).toBe(true);
    expect(janelaAplicar(camp, "2026-12-30", 3, v)).toBe(true);
    expect(janelaAplicar(camp, "2026-12-31", 3, v)).toBe(false);  // gravar no ultimo dia so valeria depois do termino
    expect(prazoPerdido(camp, "2026-12-30", v)).toBe(false);
    expect(prazoPerdido(camp, "2026-12-31", v)).toBe(true);
    expect(prazoPerdido(camp, "2026-12-31", cfg)).toBe(false);    // no lote ainda da tempo no ultimo dia
  });
  it("grava o retorno na noite do ultimo dia", () => {
    expect(janelaRetorno(camp, "2026-12-31", 19, v)).toBe(false);
    expect(janelaRetorno(camp, "2026-12-31", 20, v)).toBe(true);
    expect(janelaRetorno(camp, "2027-01-01", 0, v)).toBe(true);
    expect(janelaRetorno({ ...camp, cancelado_em: "x" }, "2026-12-21", 3, v)).toBe(true);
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
