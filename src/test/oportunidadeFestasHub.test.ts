import { describe, expect, it } from "vitest";
import {
  fatiasDoPeriodo, inicioVendaRecente, montarOportunidadeFestas, precoComFinal, termoEstrategico,
} from "../../supabase/functions/vr-proxy/festas";

const periodo = { loja: 1, inicioBase: "2025-11-08", fimBase: "2025-11-19", inicioFestivo: "2025-12-20", fimFestivo: "2025-12-31" };
const prod = (id: number, descricao: string, secao = "MERCEARIA", preco = 10, custo = 6) =>
  ({ codigo: id, codigo_barras: `789${id}`, descricao, secao, grupo: "G", subgrupo: "S", preco_venda: String(preco), custo: String(custo) });
const venda = (id: number, volume: number, vendas = volume * 10, cmv = volume * 6) => ({ id_produto: id, volume, vendas, cmv });

describe("Oportunidade de Festas montada no Hub", () => {
  it("reconhece a lista estrategica no inicio da descricao ou de uma palavra", () => {
    expect(termoEstrategico("ASSADEIRA ALUMINIO")).toBe("ASSADEIRA");
    expect(termoEstrategico("KIT ASSADEIRA")).toBeNull();
    expect(termoEstrategico("ROLO PAPEL ALUMINIO 30CM")).toBe("PAPEL ALUM");
    expect(termoEstrategico("XPAPEL ALUMINIO")).toBeNull();
    expect(termoEstrategico("NOZES SEM CASCA")).toBe("NOZES");
    expect(termoEstrategico("ARROZ TIPO 1")).toBeNull();
  });

  it("escolhe o final de preco mais proximo do alvo e acima do preco atual", () => {
    expect(precoComFinal(12.35, 11.99)).toBe(12.49);
    expect(precoComFinal(4.62, 4.49)).toBe(4.69);
    expect(precoComFinal(10.3, 10)).toBe(10.49);
    expect(precoComFinal(5.14, 4.99)).toBe(5.49);
  });

  it("classifica pelos mesmos criterios da consulta da loja", () => {
    const linhas = montarOportunidadeFestas({
      ...periodo,
      produtos: [
        prod(1, "ASSADEIRA ALUMINIO"),            // estrategico + cresceu
        prod(2, "GUARDANAPO FOLHA SIMPLES"),      // estrategico, so estoque
        prod(3, "CREME DE LEITE 200G"),           // cresceu 100%, fora da lista
        prod(4, "ARROZ TIPO 1 5KG"),              // commodity: fica de fora
        prod(5, "LINGUICA TOSCANA", "ACOUGUE"),   // departamento excluido
        prod(6, "BISCOITO RECHEADO"),             // cresceu so 20%
        prod(7, "GUARDANAPO SEM GIRO"),           // estrategico sem venda e sem estoque
        prod(8, "CREME SEM PRECO", "MERCEARIA", 0),
      ],
      estoque: [{ id_produto: 2, estoque: "12.000" }],
      vendasBase: [venda(1, 2), venda(3, 100), venda(4, 100), venda(5, 100), venda(6, 100)],
      vendasFestas: [venda(1, 55), venda(3, 200), venda(4, 400), venda(5, 400), venda(6, 120)],
      apoio: null,
    });
    const por = Object.fromEntries(linhas.map((l) => [l.id_produto, l]));
    expect(linhas.map((l) => l.id_produto)).toEqual([1, 2, 3]);
    expect(por[1].classificacao_produto).toBe("ESTRATEGICO + HISTORICO");
    expect(por[1].prioridade_analise).toBe("ALTA");
    expect(por[1].status_historico).toBe("BASE PEQUENA");
    expect(por[2].classificacao_produto).toBe("LISTA ESTRATEGICA");
    expect(por[2].prioridade_analise).toBe("MEDIA");
    expect(por[2].estoque_atual).toBe(12);
    expect(por[3].classificacao_produto).toBe("OPORTUNIDADE HISTORICA");
    expect(por[3].crescimento_volume).toBe(100);
    expect(por[3].preco_5).toBe(10.49);
    expect(por[3].aumento_real_5).toBe(4.9);
    expect(por[3].margem_projetada_5).toBe(42.8);
    expect(por[3].ganho_bruto_5).toBe(98);
    expect(por[3].id_familia).toBeNull();
    expect(por[3].em_oferta_hoje).toBe(false);
  });

  it("com o relatorio de apoio traz a familia inteira, a oferta e tira os fora de linha", () => {
    const linhas = montarOportunidadeFestas({
      ...periodo,
      produtos: [prod(3, "CREME DE LEITE 200G"), prod(9, "CREME DE LEITE LIGHT 200G", "MERCEARIA", 11), prod(10, "ASSADEIRA ANTIGA")],
      estoque: [{ id_produto: 10, estoque: 5 }],
      vendasBase: [venda(3, 100)],
      vendasFestas: [venda(3, 200)],
      apoio: [
        { id_produto: 3, id_familia: 77, familia: "CREME DE LEITE", quantidade_base_oferta: "60", preco_oferta: "8.99", oferta_ate: "2026-12-24T03:00:00.000Z" },
        { id_produto: 9, id_familia: 77, familia: "CREME DE LEITE", quantidade_base_oferta: "0" },
        { id_produto: 10, descontinuado: true },
      ],
    });
    expect(linhas.map((l) => l.id_produto)).toEqual([3, 9]);
    expect(linhas[0].status_historico).toBe("BASE EM OFERTA");
    expect(linhas[0].em_oferta_hoje).toBe(true);
    expect(linhas[0].preco_oferta).toBe(8.99);
    expect(linhas[0].oferta_ate).toBe("2026-12-24");
    expect(linhas[1].classificacao_produto).toBe("FAMILIA DE ITEM SELECIONADO");
    expect(linhas[1].prioridade_analise).toBe("ANALISAR");
    expect(linhas[1].itens_familia).toBe(2);
    expect(linhas[1].precos_distintos_familia).toBe(2);
  });

  it("tira da lista o produto sem venda nos ultimos 6 meses, mesmo com estoque ou venda nas festas", () => {
    const entrada = {
      ...periodo,
      produtos: [
        prod(1, "ASSADEIRA ALUMINIO"),         // estrategico, cresceu e vendeu ha pouco
        prod(2, "GUARDANAPO FOLHA SIMPLES"),   // estrategico com estoque, parado
        prod(3, "CREME DE LEITE 200G"),        // cresceu nas festas passadas, parado
        prod(9, "CREME DE LEITE LIGHT 200G"),  // parado, mesma familia do 11
        prod(11, "CREME DE LEITE ZERO 200G"),  // cresceu e vendeu ha pouco
      ],
      estoque: [{ id_produto: 2, estoque: 12 }],
      vendasBase: [venda(1, 2), venda(3, 100), venda(11, 100)],
      vendasFestas: [venda(1, 55), venda(3, 200), venda(11, 200)],
      apoio: [{ id_produto: 9, id_familia: 77, familia: "CREME DE LEITE" }, { id_produto: 11, id_familia: 77, familia: "CREME DE LEITE" }],
    };
    const filtrado = montarOportunidadeFestas({ ...entrada, vendasRecentes: [venda(1, 4), venda(11, 30), venda(2, 0)] });
    expect(filtrado.map((l) => l.id_produto)).toEqual([1, 11, 9]);
    const por = Object.fromEntries(filtrado.map((l) => [l.id_produto, l]));
    expect(por[1].quantidade_6m).toBe(4);
    expect(por[9].classificacao_produto).toBe("FAMILIA DE ITEM SELECIONADO");
    expect(por[9].quantidade_6m).toBe(0);
    // sem a leitura de venda recente nada e filtrado
    const semFiltro = montarOportunidadeFestas(entrada);
    expect(semFiltro.map((l) => l.id_produto).sort()).toEqual([1, 11, 2, 3, 9].sort());
    expect(semFiltro[0].quantidade_6m).toBeNull();
  });

  it("a janela de venda recente tem 183 dias contando o ultimo", () => {
    expect(inicioVendaRecente("2026-12-17")).toBe("2026-06-18");
    expect(fatiasDoPeriodo("2026-06-18", "2026-12-17", 92)).toHaveLength(2);
  });

  it("divide periodos longos em fatias seguidas, sem repetir nem pular dia", () => {
    expect(fatiasDoPeriodo("2026-01-01", "2026-03-05")).toEqual([
      { inicio: "2026-01-01", fim: "2026-01-31" },
      { inicio: "2026-02-01", fim: "2026-03-03" },
      { inicio: "2026-03-04", fim: "2026-03-05" },
    ]);
    expect(fatiasDoPeriodo("2026-12-20", "2026-12-20")).toEqual([{ inicio: "2026-12-20", fim: "2026-12-20" }]);
  });
});
