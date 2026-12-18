// Ciclo completo do motor com um VR de mentira: o Hub so coloca produtos na fila da Administracao de
// Preco em Lote; o preco muda quando "alguem da loja" efetiva o lote (funcao efetivar).
import { beforeEach, describe, expect, it } from "vitest";
import { processarTodas, type Consultar } from "../../supabase/functions/_shared/overpricingMotor";

type Linha = Record<string, any>;
const HUB = 40;      // usuario do VR reservado ao Overpricing
const LOJA = 12;     // usuario do VR de quem ja trabalha preco na loja
const erp = new Map<string, { precovenda: number; oferta?: [string, string] }>();
let fila: { produto: string; usuario: number; preco: number }[] = [];
let ponteFora = false;
let envios = 0;

/** Alguem abre a Administracao de Preco em Lote com esse usuario e efetiva: aplica e esvazia a fila dele. */
function efetivar(usuario: number) {
  for (const l of fila.filter((x) => x.usuario === usuario)) erp.get(l.produto)!.precovenda = l.preco;
  fila = fila.filter((x) => x.usuario !== usuario);
}

/** Ponte de mentira: responde as quatro consultas do Overpricing em cima do VR acima. */
const consultar: Consultar = async ({ relatorio, params = {} }) => {
  {
    if (ponteFora) return { ok: false, dados: [], erro: "sem conexao VR (servidor respondeu 502)", semConexao: true };
    const usuario = Number(params.usuario);
    if (relatorio === "overpricing_precos") {
      return { ok: true, dados: String(params.itens).split(",").filter((c) => erp.has(c)).map((c) => ({
        codigo: Number(c), precovenda: erp.get(c)!.precovenda.toFixed(2),
        oferta_inicio: erp.get(c)!.oferta?.[0] ?? null, oferta_termino: erp.get(c)!.oferta?.[1] ?? null,
        na_fila: fila.some((l) => l.produto === c && l.usuario === usuario),
        fila_outros: fila.some((l) => l.produto === c && l.usuario !== usuario),
      })) };
    }
    if (relatorio === "overpricing_lote_retirar") {
      return { ok: true, dados: String(params.itens).split(",").map((t) => {
        const [c, preco] = t.split(":");
        fila = fila.filter((l) => !(l.produto === c && l.usuario === usuario && Math.abs(l.preco - Number(preco)) < 0.005));
        return { codigo: Number(c), gravado: true };
      }) };
    }
    return { ok: true, dados: String(params.itens).split(",").map((t) => {
      const [c, preco, esperado] = t.split(":");
      const p = erp.get(c);
      const gravado = !!p && Math.abs(p.precovenda - Number(esperado)) < 0.005;
      if (gravado) {
        const ja = fila.find((l) => l.produto === c && l.usuario === usuario);
        if (ja) ja.preco = Number(preco); else fila.push({ produto: c, usuario, preco: Number(preco) });
        envios++;
      }
      return { codigo: Number(c), gravado };
    }) };
  }
};

// Banco de mentira com o minimo do construtor de consultas usado pelo motor.
const tabelas: Record<string, Linha[]> = {};
function consulta(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = [];
  let patch: Linha | null = null, inserir: Linha[] | null = null, unico = false, faixa: [number, number] | null = null;
  const linhas = () => (tabelas[tabela] ??= []);
  const q: any = {
    select: () => q, order: () => q, limit: () => q,
    range: (de: number, ate: number) => { faixa = [de, ate]; return q; },
    neq: (c: string, v: unknown) => { filtros.push((l) => l[c] !== v); return q; },
    not: (c: string, _op: string, _v: unknown) => { filtros.push((l) => l[c] != null); return q; },
    update: (p: Linha) => { patch = p; return q; },
    insert: (r: Linha | Linha[]) => { inserir = Array.isArray(r) ? r : [r]; return q; },
    eq: (c: string, v: unknown) => { filtros.push((l) => l[c] === v); return q; },
    in: (c: string, v: unknown[]) => { filtros.push((l) => v.includes(l[c])); return q; },
    or: (expr: string) => { const limite = expr.split("executando_ate.lt.")[1]; filtros.push((l) => l.executando_ate == null || l.executando_ate < limite); return q; },
    maybeSingle: () => { unico = true; return q; },
    then: (ok: (r: { data: any; error: null }) => unknown) => {
      if (inserir) { linhas().push(...inserir); return Promise.resolve(ok({ data: null, error: null })); }
      const achadas = linhas().filter((l) => filtros.every((f) => f(l)));
      if (patch) for (const l of achadas) Object.assign(l, patch);
      // Como a API de verdade: sem faixa, no maximo 1000 linhas por leitura.
      const lidas = patch ? achadas : faixa ? achadas.slice(faixa[0], faixa[1] + 1) : achadas.slice(0, 1000);
      return Promise.resolve(ok({ data: unico ? achadas[0] ?? null : lidas, error: null }));
    },
  };
  return q;
}
const amb = { service: { from: consulta }, supabaseUrl: "x", serviceKey: "y", consultar };
const item = (codigo: string, programado: number) => ({
  id: `i${codigo}`, campanha_id: "c1", store_id: "s1", codigo, preco_original: 0, preco_programado: programado, preco_retorno_definido: null,
  preco_erp_antes: null, preco_retorno_aplicado: null, status: "pendente", tentativas: 0, programado_em: null, retorno_programado_em: null,
});

/** Roda o agendador de hora em hora (minuto 10). `aCadaHora` faz o papel da loja (efetivar o lote, olhar o preco). */
async function rodar(de: string, ate: string, aCadaHora?: (dia: string, hora: number) => void) {
  for (let t = Date.parse(de); t <= Date.parse(ate); t += 3600000) {
    const agora = new Date(t);
    const hoje = agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    aCadaHora?.(hoje, Number(agora.toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).slice(0, 2)));
    await processarTodas(amb, agora);
  }
}
const st = (codigo: string) => tabelas.overpricing_itens.find((i) => i.codigo === codigo)!.status;
const camp = () => tabelas.overpricing_campanhas[0];
const eventos = (tipo: string) => tabelas.overpricing_eventos.filter((e) => e.tipo === tipo).length;

beforeEach(() => {
  erp.clear(); fila = []; ponteFora = false; envios = 0;
  erp.set("10", { precovenda: 6.99 });
  erp.set("20", { precovenda: 39.9 });
  erp.set("30", { precovenda: 19.99, oferta: ["2026-12-22", "2026-12-26"] });
  erp.set("50", { precovenda: 12.99 });
  fila.push({ produto: "50", usuario: LOJA, preco: 11.99 }); // lote que alguem da loja ja estava montando
  tabelas.overpricing_campanhas = [{ id: "c1", store_id: "s1", nome: "Festas", status: "programada", data_inicio: "2026-12-20", data_fim: "2026-12-31", regra_retorno: "original", cancelado_em: null, falhas_seguidas: 0, executando_ate: null }];
  tabelas.overpricing_itens = [item("10", 7.99), item("20", 42.9), item("30", 21.99), item("50", 13.99), item("99", 5.99)];
  tabelas.overpricing_config = [{ store_id: "s1", gravacao_habilitada: true, limite_reajuste_pct: 15, hora_programacao: 6, produtos_protegidos: [], vr_usuario_lote: HUB, vr_usuario_nome: "OVERPRICING" }];
  tabelas.store_vr_config = [{ store_id: "s1", api_url: "https://ponte", api_key: "k", sistema: "VR", codigo_loja: "1" }];
  tabelas.overpricing_eventos = [];
});

describe("motor do Overpricing - ciclo completo pelo lote do VR", () => {
  it("envia o lote no inicio, o preco muda quando a loja efetiva, e o mesmo no retorno", async () => {
    const preco: Record<string, number> = {};
    await rodar("2026-12-18T15:10:00Z", "2027-01-02T15:10:00Z", (dia, hora) => {
      if (dia === "2026-12-20" && hora === 8) efetivar(HUB);   // loja efetiva o lote de inicio as 8h
      if (dia === "2027-01-01" && hora === 9) efetivar(HUB);   // e o lote de retorno as 9h
      if (hora === 7 || hora === 12) preco[`${dia} ${hora}h`] = erp.get("10")!.precovenda;
    });
    expect(preco["2026-12-19 12h"]).toBe(6.99);
    expect(preco["2026-12-20 7h"]).toBe(6.99);    // lote ja esta na fila, mas ninguem efetivou
    expect(preco["2026-12-20 12h"]).toBe(7.99);
    expect(preco["2026-12-31 12h"]).toBe(7.99);
    expect(preco["2027-01-01 7h"]).toBe(7.99);
    expect(preco["2027-01-01 12h"]).toBe(6.99);
    expect(erp.get("20")!.precovenda).toBe(39.9);
    expect(st("10")).toBe("encerrado");
    expect(st("20")).toBe("encerrado");
    expect(st("30")).toBe("conflito");   // em oferta no periodo
    expect(st("50")).toBe("conflito");   // ja estava no lote de outro usuario do VR
    expect(st("99")).toBe("erro");       // nao existe na loja
    expect(fila).toEqual([{ produto: "50", usuario: LOJA, preco: 11.99 }]); // a fila da loja nao foi tocada
    expect(camp().status).toBe("executada_parcialmente");
    expect(envios).toBe(4);              // 2 produtos x (inicio + retorno): rodar de hora em hora nao reenvia
  });

  it("lote parado na fila vira aviso e, se ninguem efetivar ate o fim, e retirado sem mexer em preco", async () => {
    await rodar("2026-12-20T09:10:00Z", "2026-12-20T18:10:00Z");
    expect(st("10")).toBe("programado");
    expect(camp().ultimo_erro).toMatch(/aguardando ha mais de 3h a efetivacao/);
    await rodar("2026-12-20T19:10:00Z", "2027-01-01T15:10:00Z");
    expect(erp.get("10")!.precovenda).toBe(6.99);
    expect(st("10")).toBe("erro");
    expect(fila.filter((l) => l.usuario === HUB)).toEqual([]);
    expect(camp().status).toBe("erro_integracao");
  });

  it("nao manda sobrescrever preco alterado no VR durante a campanha", async () => {
    await rodar("2026-12-20T09:10:00Z", "2026-12-24T15:10:00Z", (dia, hora) => { if (dia === "2026-12-20" && hora === 8) efetivar(HUB); });
    expect(st("10")).toBe("ativo");
    erp.get("10")!.precovenda = 8.49; // alguem reprecificou no VR
    await rodar("2026-12-24T16:10:00Z", "2027-01-02T15:10:00Z", (dia, hora) => { if (dia === "2027-01-01" && hora === 9) efetivar(HUB); });
    expect(erp.get("10")!.precovenda).toBe(8.49);
    expect(st("10")).toBe("conflito");
    expect(st("20")).toBe("encerrado");
  });

  it("ponte fora do ar no inicio: tenta de novo e envia assim que voltar", async () => {
    ponteFora = true;
    await rodar("2026-12-20T09:10:00Z", "2026-12-20T14:10:00Z");
    expect(st("10")).toBe("pendente");
    expect(camp().ultimo_erro).toMatch(/nao respondeu/);
    expect(eventos("falha_integracao")).toBe(2); // 1a e 6a falha: nao enche o historico
    ponteFora = false;
    await rodar("2026-12-20T15:10:00Z", "2026-12-20T15:10:00Z");
    expect(st("10")).toBe("programado");
    expect(camp().ultimo_erro).toBeNull();
  });

  it("envio desligado ou sem usuario do VR: le, mas nao coloca nada na fila", async () => {
    tabelas.overpricing_config[0].gravacao_habilitada = false;
    await rodar("2026-12-20T09:10:00Z", "2026-12-20T12:10:00Z");
    expect(envios).toBe(0);
    expect(camp().ultimo_erro).toMatch(/desabilitado/);
    tabelas.overpricing_config[0].gravacao_habilitada = true;
    tabelas.overpricing_config[0].vr_usuario_lote = null;
    await rodar("2026-12-20T13:10:00Z", "2026-12-20T14:10:00Z");
    expect(envios).toBe(0);
    expect(camp().ultimo_erro).toMatch(/usuario do VR/);
  });

  it("cancelamento: retira o que nao foi efetivado e envia retorno do que ja vale", async () => {
    await rodar("2026-12-20T09:10:00Z", "2026-12-20T10:10:00Z");
    erp.get("10")!.precovenda = 7.99;                       // a loja efetivou so o produto 10
    fila = fila.filter((l) => !(l.usuario === HUB && l.produto === "10"));
    await rodar("2026-12-20T11:10:00Z", "2026-12-20T11:10:00Z");
    expect(st("10")).toBe("ativo");
    expect(st("20")).toBe("programado");
    camp().cancelado_em = "2026-12-20T14:30:00Z";
    await rodar("2026-12-20T15:10:00Z", "2026-12-20T15:10:00Z");
    expect(st("20")).toBe("cancelado");
    expect(st("10")).toBe("retorno_programado");
    expect(fila.filter((l) => l.usuario === HUB)).toEqual([{ produto: "10", usuario: HUB, preco: 6.99 }]);
    efetivar(HUB);
    await rodar("2026-12-20T16:10:00Z", "2026-12-20T16:10:00Z");
    expect(erp.get("10")!.precovenda).toBe(6.99);
    expect(st("10")).toBe("encerrado");
    expect(camp().status).toBe("cancelada");
  });

  it("produto tirado do lote no VR sem efetivar vira conflito, os outros seguem", async () => {
    await rodar("2026-12-20T09:10:00Z", "2026-12-20T10:10:00Z");
    fila = fila.filter((l) => !(l.usuario === HUB && l.produto === "20")); // alguem excluiu a linha na tela do VR
    await rodar("2026-12-20T11:10:00Z", "2026-12-20T13:10:00Z", (dia, hora) => { if (hora === 9) efetivar(HUB); });
    expect(st("20")).toBe("conflito");
    expect(st("10")).toBe("ativo");
    expect(erp.get("20")!.precovenda).toBe(39.9);
  });
});

describe("motor do Overpricing - campanha grande e conflitos que o Hub mesmo causou", () => {
  it("campanha com mais de 1000 produtos e lida, enviada e confirmada inteira", async () => {
    tabelas.overpricing_itens = [];
    for (let k = 1000; k < 2500; k++) { erp.set(String(k), { precovenda: 10 }); tabelas.overpricing_itens.push(item(String(k), 11)); }
    await rodar("2026-12-20T10:10:00Z", "2026-12-20T10:10:00Z");
    expect(tabelas.overpricing_itens.filter((i) => i.status === "programado").length).toBe(1500);
    efetivar(HUB);
    await rodar("2026-12-20T11:10:00Z", "2026-12-20T11:10:00Z");
    expect(tabelas.overpricing_itens.filter((i) => i.status === "ativo").length).toBe(1500);
    expect(camp().status).toBe("ativa");
    // retorno: todos voltam
    await rodar("2027-01-01T10:10:00Z", "2027-01-01T10:10:00Z");
    efetivar(HUB);
    await rodar("2027-01-01T11:10:00Z", "2027-01-01T11:10:00Z");
    expect(tabelas.overpricing_itens.filter((i) => i.status === "encerrado").length).toBe(1500);
    expect([...erp.entries()].filter(([c, p]) => Number(c) >= 1000 && p.precovenda !== 10).length).toBe(0);
  });

  it("conflito com o ERP no preco programado volta a ser acompanhado e retorna no fim", async () => {
    const i10 = tabelas.overpricing_itens.find((i) => i.codigo === "10")!;
    Object.assign(i10, { status: "conflito", preco_erp_antes: 6.99, observacao: "produto retirado do lote no VR sem ser efetivado" });
    erp.get("10")!.precovenda = 7.99; // o lote foi efetivado por outro usuario do VR
    await rodar("2026-12-20T12:10:00Z", "2026-12-20T12:10:00Z");
    expect(st("10")).toBe("ativo");
    expect(eventos("item_readotado")).toBe(1);
    await rodar("2027-01-01T10:10:00Z", "2027-01-01T10:10:00Z");
    efetivar(HUB);
    expect(erp.get("10")!.precovenda).toBe(6.99);
  });

  it("conflito sem envio do Hub nao e readotado: o preco igual ao programado ja era da loja", async () => {
    const i10 = tabelas.overpricing_itens.find((i) => i.codigo === "10")!;
    Object.assign(i10, { status: "conflito", preco_erp_antes: null });
    erp.get("10")!.precovenda = 7.99;
    await rodar("2026-12-20T12:10:00Z", "2026-12-20T12:10:00Z");
    expect(st("10")).toBe("conflito");
  });

  it("preco deixado por campanha cancelada do Hub e assumido, com retorno para o preco de antes dela", async () => {
    tabelas.overpricing_campanhas.push({ id: "c0", store_id: "s1", nome: "Primeira", status: "cancelada", data_inicio: "2026-12-20", data_fim: "2026-12-31", regra_retorno: "original", cancelado_em: "2026-12-20T09:00:00Z", falhas_seguidas: 0, executando_ate: null });
    tabelas.overpricing_itens.push({ ...item("10", 8.49), id: "v10", campanha_id: "c0", status: "programado", preco_erp_antes: 6.99 });
    const i10 = tabelas.overpricing_itens.find((i) => i.id === "i10")!;
    Object.assign(i10, { status: "conflito", preco_erp_antes: null, observacao: "preco atual no ERP (8.49) ja e igual ou maior que o programado" });
    erp.get("10")!.precovenda = 8.49; // ficou no preco da campanha cancelada, acima do programado nesta (7.99)
    await rodar("2026-12-20T12:10:00Z", "2026-12-20T12:10:00Z");
    expect(i10.status).toBe("ativo");
    expect(i10.preco_programado).toBe(8.49);
    expect(i10.preco_erp_antes).toBe(6.99);
    await rodar("2027-01-01T10:10:00Z", "2027-01-01T10:10:00Z");
    efetivar(HUB);
    expect(erp.get("10")!.precovenda).toBe(6.99);
  });

  it("preco acima do programado que nao veio de campanha do Hub continua em conflito", async () => {
    const i10 = tabelas.overpricing_itens.find((i) => i.codigo === "10")!;
    Object.assign(i10, { status: "conflito", preco_erp_antes: null });
    erp.get("10")!.precovenda = 8.49;
    await rodar("2026-12-20T12:10:00Z", "2026-12-20T12:10:00Z");
    expect(st("10")).toBe("conflito");
  });
});
