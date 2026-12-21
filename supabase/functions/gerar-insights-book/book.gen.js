// src/lib/carteira.ts
var p2 = (n) => String(n).padStart(2, "0");
function ultimoMesFechado(agora = new Date) {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(agora);
  const ano = Number(partes.find((p) => p.type === "year").value);
  const mes = Number(partes.find((p) => p.type === "month").value);
  return somarMeses(`${ano}-${p2(mes)}`, -1);
}
function somarMeses(mes, delta) {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${p2(total % 12 + 1)}`;
}
var mesValido = (mes) => !!mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
function limitesMes(mes) {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { ano: a, mes: m, inicio: `${mes}-01`, fim: `${mes}-${p2(ultimo)}` };
}
function positivo(v) {
  if (v == null || v === "")
    return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}
function variacao(atual, base) {
  if (atual == null || base == null || base <= 0)
    return null;
  return (atual - base) / base * 100;
}
function pctMeta(realizado, meta) {
  if (realizado == null || meta == null || meta <= 0)
    return null;
  return realizado / meta * 100;
}
function corVariacao(v) {
  if (v == null)
    return "cinza";
  if (v >= 0)
    return "verde";
  return v >= -5 ? "ambar" : "vermelho";
}
function corMeta(pct) {
  if (pct == null)
    return "cinza";
  if (pct >= 100)
    return "verde";
  return pct >= 80 ? "ambar" : "vermelho";
}
var moeda = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
var pct = (v) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
var pctSinal = (v) => `${v > 0 ? "+" : ""}${pct(v)}`;

// src/lib/formatoMargem.ts
var CASAS_MARGEM = 2;
var numero = (v) => v === null || v === undefined || v === "" ? NaN : Number(v);
function decMargem(v, vazio = "—") {
  const n = numero(v);
  return Number.isFinite(n) ? n.toLocaleString("pt-BR", { minimumFractionDigits: CASAS_MARGEM, maximumFractionDigits: CASAS_MARGEM }) : vazio;
}
function fmtMargem(v, vazio = "—") {
  const n = numero(v);
  return Number.isFinite(n) ? `${decMargem(n)}%` : vazio;
}

// src/lib/pick.ts
function pick(o, ...keys) {
  if (!o)
    return;
  for (const k of keys) {
    for (const v of [k, k.toUpperCase(), k.toLowerCase()]) {
      if (o[v] !== undefined && o[v] !== null)
        return o[v];
    }
  }
  const alvo = keys.map((k) => k.toLowerCase());
  for (const key of Object.keys(o)) {
    if (alvo.includes(key.toLowerCase()) && o[key] !== undefined && o[key] !== null)
      return o[key];
  }
  return;
}

// src/lib/mercadologico.ts
var normalizarMercadologico = (valor) => String(valor ?? "").trim().toUpperCase();
var mercadologicoNivel1 = (linha) => normalizarMercadologico(pick(linha, "m1_departamento", "mercadologico1", "mercadologico_1", "merc1", "n1", "nivel1", "departamento", "secao", "desc_secao", "descricao_secao", "sec", "dept", "grupo_1"));
var mercadologicoNivel2 = (linha) => normalizarMercadologico(pick(linha, "m2_grupo", "mercadologico2", "mercadologico_2", "merc2", "n2", "nivel2", "grupo", "categoria", "grupo_2"));
var BALDE_OUTROS = new Set(["OUTROS", "OUTRAS", "DEMAIS"]);

// src/lib/book.ts
var n = (v) => {
  const x = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(x) ? x : 0;
};
var numOuNull = (v) => {
  if (v == null || v === "")
    return null;
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : null;
};
var chaveDepto = (s) => String(s ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
var TOTAIS = new Set(["LOJA", "GERAL", "TOTAL"]);
var VENDA = ["vendas", "venda", "total_vendido", "total_venda", "valor", "faturamento"];
var CUSTO = ["custo", "cmv", "custo_total"];
var VOLUME = ["volume", "qtde", "quantidade", "qtd", "qtde_venda", "qtd_vendida"];
var COMPRA = ["compras", "compra", "total_compra", "total_compras", "valor_compra"];
function deptosDoMes(f) {
  const out = new Map;
  const de = (nome) => {
    const chave = chaveDepto(nome);
    let d = out.get(chave);
    if (!d) {
      d = { chave, nome: nome.trim().toUpperCase(), faturamento: 0, lucro: null, volume: 0, categorias: {} };
      out.set(chave, d);
    }
    return d;
  };
  for (const l of f?.secoes || []) {
    const nome = mercadologicoNivel1(l);
    if (!nome || TOTAIS.has(chaveDepto(nome)))
      continue;
    const d = de(nome);
    const venda = n(pick(l, ...VENDA)), custo = n(pick(l, ...CUSTO));
    const lucro = custo > 0 ? venda - custo : numOuNull(pick(l, "lucro"));
    d.faturamento += venda;
    if (lucro != null)
      d.lucro = (d.lucro ?? 0) + lucro;
    d.volume += n(pick(l, ...VOLUME));
    const cat = mercadologicoNivel2(l);
    if (cat)
      d.categorias[cat] = (d.categorias[cat] || 0) + venda;
  }
  if (out.size === 0) {
    for (const h of f?.historico || []) {
      if (!h.departamento || TOTAIS.has(chaveDepto(h.departamento)))
        continue;
      const d = de(h.departamento);
      d.faturamento += n(h.venda);
      if (n(h.cmv) > 0)
        d.lucro = (d.lucro ?? 0) + n(h.venda) - n(h.cmv);
    }
  }
  for (const [k, d] of out)
    if (d.faturamento <= 0)
      out.delete(k);
  return out;
}
var somaHistorico = (f, campo, depto) => (f?.historico || []).filter((h) => !TOTAIS.has(chaveDepto(h.departamento)) && (!depto || chaveDepto(h.departamento) === depto)).reduce((s, h) => s + n(h[campo]), 0);
var somaComprasVendas = (f, depto) => (f?.comprasVendas || []).filter((l) => !depto || chaveDepto(mercadologicoNivel1(l)) === depto).reduce((s, l) => s + n(pick(l, ...COMPRA)), 0);
var VAZIO = {
  faturamento: null,
  margemPct: null,
  cupons: null,
  ticket: null,
  mix: null,
  volume: null,
  compras: null,
  comprasVendasPct: null,
  rupturaPct: null
};
function indicadoresDoMes(f, depto) {
  if (!f)
    return { ...VAZIO };
  const book = (f.book || []).find((b) => chaveDepto(b.departamento) === (depto || ""));
  let fat, margem = null, cupons, mix, volume, compras, ticketInformado = null;
  if (!depto) {
    const k = Array.isArray(f.kpis) ? f.kpis[0] : f.kpis;
    fat = positivo(pick(k, "faturamento", "vendas", "total_vendido", "venda")) ?? positivo(somaHistorico(f, "venda")) ?? positivo([...deptosDoMes(f).values()].reduce((s, d) => s + d.faturamento, 0));
    const cmv = n(pick(k, "cmv", "custo", "custo_total"));
    const lucro = numOuNull(pick(k, "lucro", "arrecadacao"));
    const informada = numOuNull(pick(k, "margem_pct", "margem"));
    if (fat && cmv > 0)
      margem = (fat - cmv) / fat * 100;
    else if (fat && lucro != null)
      margem = lucro / fat * 100;
    else if (informada != null)
      margem = Math.abs(informada) <= 1 ? informada * 100 : informada;
    cupons = positivo(pick(k, "cupons")) ?? positivo(book?.cupons);
    ticketInformado = positivo(pick(k, "ticket_medio"));
    mix = positivo(pick(k, "mix")) ?? positivo(book?.mix_itens);
    volume = positivo(pick(k, "volume")) ?? positivo(book?.volume);
    compras = positivo(somaHistorico(f, "compra")) ?? positivo(somaComprasVendas(f)) ?? positivo(pick(k, "compras")) ?? positivo(book?.compras);
  } else {
    const d = deptosDoMes(f).get(depto);
    fat = positivo(d?.faturamento) ?? positivo(somaHistorico(f, "venda", depto));
    if (fat && d?.lucro != null)
      margem = d.lucro / fat * 100;
    cupons = positivo(book?.cupons);
    mix = positivo(book?.mix_itens);
    volume = positivo(d?.volume) ?? positivo(book?.volume);
    compras = positivo(somaHistorico(f, "compra", depto)) ?? positivo(somaComprasVendas(f, depto)) ?? positivo(book?.compras);
  }
  return {
    faturamento: fat,
    margemPct: margem,
    cupons,
    ticket: fat && cupons ? fat / cupons : ticketInformado,
    mix,
    volume,
    compras,
    comprasVendasPct: fat && compras ? compras / fat * 100 : null,
    rupturaPct: book?.ruptura_pct ?? null
  };
}
var INDICADORES = [
  { id: "faturamento", titulo: "Faturamento", campo: "faturamento", tipo: "moeda" },
  { id: "mix", titulo: "Mix de itens vendidos", campo: "mix", tipo: "inteiro" },
  { id: "volume", titulo: "Volume", campo: "volume", tipo: "inteiro" },
  { id: "cupons", titulo: "Número de cupons", campo: "cupons", tipo: "inteiro" },
  { id: "ticket", titulo: "Ticket médio", campo: "ticket", tipo: "moeda2" },
  { id: "margem", titulo: "Margem", campo: "margemPct", tipo: "pp", casas: CASAS_MARGEM },
  { id: "compras_vendas", titulo: "Compras sobre vendas", campo: "comprasVendasPct", tipo: "pp", subirRuim: true },
  { id: "ruptura", titulo: "Ruptura", campo: "rupturaPct", tipo: "pp", subirRuim: true }
];
var dec = (v, casas) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
function formatarValor(tipo, v, casas = 1) {
  if (tipo === "moeda")
    return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  if (tipo === "moeda2")
    return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "inteiro")
    return dec(v, 0);
  return `${dec(v, casas)}%`;
}
function comparar(def, atual, base) {
  if (atual == null || base == null)
    return { delta: null, texto: "sem histórico", cor: "cinza" };
  const relativa = base !== 0 ? (atual - base) / Math.abs(base) * 100 : atual === 0 ? 0 : null;
  const cor = relativa == null ? "cinza" : corVariacao(def.subirRuim ? -relativa : relativa);
  if (def.tipo === "pp") {
    const d = atual - base;
    return { delta: d, texto: `${d > 0 ? "+" : ""}${dec(d, def.casas ?? 1)} p.p.`, cor };
  }
  if (relativa == null)
    return { delta: null, texto: "sem histórico", cor: "cinza" };
  return { delta: relativa, texto: `${relativa > 0 ? "+" : ""}${dec(relativa, 1)}%`, cor };
}
var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
var nomeMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
function mesesDoBook(mes) {
  const { ano, mes: m } = limitesMes(mes);
  const p2 = (x) => String(x).padStart(2, "0");
  return [
    ...Array.from({ length: 12 }, (_, i) => `${ano - 1}-${p2(i + 1)}`),
    ...Array.from({ length: m }, (_, i) => `${ano}-${p2(i + 1)}`)
  ];
}
function acumuladoPorDepartamento(fontes, mes) {
  const { ano, mes: m } = limitesMes(mes);
  const p2 = (x) => String(x).padStart(2, "0");
  const cache = new Map;
  const do_ = (k) => {
    if (!cache.has(k))
      cache.set(k, deptosDoMes(fontes[k]));
    return cache.get(k);
  };
  const fat = (k, chave) => positivo(do_(k).get(chave)?.faturamento);
  const nomes = new Map;
  for (let i = 1;i <= m; i++)
    for (const d of do_(`${ano}-${p2(i)}`).values())
      if (!nomes.has(d.chave))
        nomes.set(d.chave, d.nome);
  const out = [];
  for (const [chave, nome] of nomes) {
    let acumulado = 0, comumAno = 0, comumAnt = 0;
    for (let i = 1;i <= m; i++) {
      const a = fat(`${ano}-${p2(i)}`, chave), b = fat(`${ano - 1}-${p2(i)}`, chave);
      if (a != null)
        acumulado += a;
      if (a != null && b != null) {
        comumAno += a;
        comumAnt += b;
      }
    }
    const atual = fat(mes, chave);
    out.push({
      chave,
      nome,
      acumulado,
      varAno: variacao(positivo(comumAno), positivo(comumAnt)),
      varMes: variacao(atual, fat(somarMeses(mes, -1), chave)),
      varMesAno: variacao(atual, fat(somarMeses(mes, -12), chave))
    });
  }
  return out.sort((a, b) => b.acumulado - a.acumulado);
}
function categoriasQueMaisVariaram(atual, anterior, limite = 5) {
  const todas = [...new Set([...Object.keys(atual), ...Object.keys(anterior)])].map((categoria) => ({
    categoria,
    atual: atual[categoria] || 0,
    anterior: anterior[categoria] || 0,
    diferenca: (atual[categoria] || 0) - (anterior[categoria] || 0)
  }));
  return {
    cresceram: todas.filter((c) => c.diferenca > 0).sort((a, b) => b.diferenca - a.diferenca).slice(0, limite),
    cairam: todas.filter((c) => c.diferenca < 0).sort((a, b) => a.diferenca - b.diferenca).slice(0, limite)
  };
}
function produtosQueDeixaramDeVender(anterior, atual) {
  const hoje = new Map(atual.map((p) => [p.codigo, p]));
  const out = [];
  for (const p of anterior) {
    const antes = n(p.valor);
    if (antes <= 0)
      continue;
    const a = hoje.get(p.codigo);
    const agora = Math.max(n(a?.valor), 0);
    if (agora !== 0 && agora >= antes * 0.5)
      continue;
    out.push({
      codigo: p.codigo,
      ean: a?.ean ?? p.ean,
      descricao: a?.descricao ?? p.descricao,
      departamento: a?.departamento ?? p.departamento,
      vendaAnterior: antes,
      vendaAtual: agora,
      estoque: a?.estoque_fim_mes ?? null,
      vendaPerdida: antes - agora
    });
  }
  return out.sort((x, y) => y.vendaPerdida - x.vendaPerdida);
}
function inferirDepartamento(secao) {
  if (/\bACOUGUE\b|CARNE|AVES|SUINO|BOVIN|FRIGORIFIC/.test(secao))
    return "ACOUGUE";
  if (/HORTIFRUTI|HORTI|FLV|FRUTA|VERDURA|LEGUME/.test(secao))
    return "HORTIFRUTI";
  if (/PADARIA|PANIFIC|CONFEITAR/.test(secao))
    return "PADARIA";
  return null;
}
function picPorDepartamento(metas, f, mapaSecoes) {
  const porDepto = new Map;
  for (const m of metas) {
    const chave = chaveDepto(m.department);
    const d = porDepto.get(chave) ?? { nome: String(m.department).trim().toUpperCase(), meta: 0, lancado: 0 };
    d.meta += n(m.meta_vendas);
    d.lancado += n(m.realizado_vendas);
    porDepto.set(chave, d);
  }
  const vendaPorPic = new Map;
  for (const l of f?.secoes || []) {
    const secao = chaveDepto(mercadologicoNivel1(l));
    const dep = chaveDepto(mapaSecoes[secao] ?? inferirDepartamento(secao) ?? secao);
    vendaPorPic.set(dep, (vendaPorPic.get(dep) || 0) + n(pick(l, ...VENDA)));
  }
  const loja = indicadoresDoMes(f).faturamento;
  const out = [];
  for (const [chave, d] of porDepto) {
    if (d.meta <= 0)
      continue;
    const realizado = TOTAIS.has(chave) ? loja ?? positivo(d.lancado) : positivo(vendaPorPic.get(chave)) ?? positivo(d.lancado);
    const pct = pctMeta(realizado, d.meta);
    out.push({ departamento: d.nome, meta: d.meta, realizado, pct, cor: corMeta(pct) });
  }
  return out.sort((a, b) => TOTAIS.has(chaveDepto(a.departamento)) ? -1 : TOTAIS.has(chaveDepto(b.departamento)) ? 1 : b.meta - a.meta);
}

// src/lib/bookLeitura.ts
async function todas(consulta) {
  const out = [];
  for (let de = 0;; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error)
      throw error;
    out.push(...data || []);
    if (!data || data.length < 1000)
      return out;
  }
}
var lista = (dados) => {
  if (Array.isArray(dados))
    return dados;
  const d = dados;
  const interna = d && (d.dados ?? d.rows ?? d.linhas);
  return Array.isArray(interna) ? interna : [];
};
async function lerFontesBook(db, storeId, mes) {
  const meses = mesesDoBook(mes);
  const lim = meses.map(limitesMes);
  const { ano } = limitesMes(mes);
  const atual = limitesMes(mes);
  const [cache, historico, book, metas, mapa] = await Promise.all([
    db.from("relatorio_cache").select("relatorio, fim, linhas, dados, atualizado_em").eq("store_id", storeId).in("relatorio", ["kpis_periodo", "vendas_secao_periodo", "compras_vendas_periodo"]).in("fim", lim.map((l) => l.fim)).filter("params->>inicio", "in", `(${lim.map((l) => l.inicio).join(",")})`).order("atualizado_em", { ascending: false }),
    todas((de, ate) => db.from("compras_historico").select("departamento, ano, mes, venda, cmv, compra").eq("store_id", storeId).in("ano", [ano - 1, ano]).order("id").range(de, ate)),
    todas((de, ate) => db.from("book_kpis_mensais").select("mes, departamento, cupons, mix_itens, volume, ruptura_pct, compras").eq("store_id", storeId).in("mes", meses).order("id").range(de, ate)),
    todas((de, ate) => db.from("store_daily_metrics").select("department, meta_vendas, realizado_vendas").eq("store_id", storeId).gte("date", atual.inicio).lte("date", atual.fim).order("id").range(de, ate)),
    db.from("vr_secao_departamento").select("secao_vr, department").eq("store_id", storeId)
  ]);
  if (cache.error)
    throw cache.error;
  const fontes = {};
  const de = (m) => fontes[m] ||= {};
  const melhor = new Map;
  for (const r of cache.data || []) {
    const k = `${r.relatorio}|${r.fim}`;
    const atualMelhor = melhor.get(k);
    if (!atualMelhor || (r.linhas || 0) > (atualMelhor.linhas || 0))
      melhor.set(k, r);
  }
  for (const r of melhor.values()) {
    const f = de(String(r.fim).slice(0, 7));
    if (r.relatorio === "kpis_periodo")
      f.kpis = r.dados;
    else if (r.relatorio === "vendas_secao_periodo")
      f.secoes = lista(r.dados);
    else
      f.comprasVendas = lista(r.dados);
  }
  for (const h of historico) {
    const m = `${h.ano}-${String(h.mes).padStart(2, "0")}`;
    if (meses.includes(m))
      (de(m).historico ||= []).push(h);
  }
  for (const b of book)
    (de(b.mes).book ||= []).push(b);
  const mapaSecoes = {};
  for (const m of mapa.data || [])
    mapaSecoes[chaveDepto(m.secao_vr)] = m.department;
  return { fontes, metasPic: metas, mapaSecoes };
}
async function lerProdutosBook(db, storeId, mes) {
  const ler = (m) => todas((de, ate) => db.from("book_produtos_mensais").select("codigo, ean, descricao, departamento, valor, quantidade, estoque_fim_mes").eq("store_id", storeId).eq("mes", m).order("id").range(de, ate));
  const [atual, anterior] = await Promise.all([ler(mes), ler(somarMeses(mes, -1))]);
  return { atual, anterior };
}
// src/lib/bookResumo.ts
var variacaoTexto = (v) => v == null ? "sem histórico" : pctSinal(v);
function montarResumoBook(d, mes) {
  const { fontes } = d;
  const mAnt = somarMeses(mes, -1), mAno = somarMeses(mes, -12);
  const a = indicadoresDoMes(fontes[mes]), b = indicadoresDoMes(fontes[mAnt]), c = indicadoresDoMes(fontes[mAno]);
  const out = [];
  const geral = INDICADORES.filter((i) => a[i.campo] != null).map((i) => `${i.titulo}: ${formatarValor(i.tipo, a[i.campo], i.casas)} (contra o mês anterior: ${comparar(i, a[i.campo], b[i.campo]).texto}; contra o mesmo mês do ano anterior: ${comparar(i, a[i.campo], c[i.campo]).texto})`);
  if (geral.length)
    out.push({ id: "resumo", titulo: `Resumo de ${nomeMes(mes)}`, linhas: geral });
  for (const i of INDICADORES) {
    const atual = a[i.campo];
    if (atual == null)
      continue;
    const ref = (rotulo, m, base) => base == null ? `${rotulo} (${nomeMes(m)}): sem histórico` : `${rotulo} (${nomeMes(m)}): ${formatarValor(i.tipo, base, i.casas)}; mês atual contra este: ${comparar(i, atual, base).texto}`;
    out.push({
      id: i.id,
      titulo: i.titulo + (i.subirRuim ? " (quanto menor, melhor)" : ""),
      linhas: [`Mês atual (${nomeMes(mes)}): ${formatarValor(i.tipo, atual, i.casas)}`, ref("Mês anterior", mAnt, b[i.campo]), ref("Mesmo mês do ano anterior", mAno, c[i.campo])]
    });
  }
  const pic = picPorDepartamento(d.metasPic, fontes[mes], d.mapaSecoes);
  if (pic.length) {
    out.push({
      id: "pic",
      titulo: "PIC por departamento (meta de vendas)",
      linhas: pic.map((l) => `${l.departamento}: ${l.pct == null ? "realizado não sincronizado" : `${pct(l.pct)} da meta, ${moeda(l.realizado)} realizados`} de ${moeda(l.meta)} de meta`)
    });
  }
  const acumulado = acumuladoPorDepartamento(fontes, mes);
  if (acumulado.length) {
    out.push({
      id: "departamentos",
      titulo: `Departamentos no acumulado de ${nomeMes(`${mes.slice(0, 4)}-01`)} a ${nomeMes(mes)}`,
      linhas: acumulado.map((l) => `${l.nome}: ${moeda(l.acumulado)} no acumulado (ano contra ano anterior: ${variacaoTexto(l.varAno)}; mês contra mês anterior: ${variacaoTexto(l.varMes)}; mês contra mesmo mês do ano anterior: ${variacaoTexto(l.varMesAno)})`)
    });
  }
  const deptos = [...deptosDoMes(fontes[mes]).values()].sort((x, y) => y.faturamento - x.faturamento);
  const anteriores = deptosDoMes(fontes[mAnt]);
  for (const dep of deptos) {
    const ind = indicadoresDoMes(fontes[mes], dep.chave);
    if (ind.faturamento == null)
      continue;
    const fat = INDICADORES[0];
    const linhas = [
      `Faturamento no mês: ${moeda(ind.faturamento)} (contra o mês anterior: ${comparar(fat, ind.faturamento, indicadoresDoMes(fontes[mAnt], dep.chave).faturamento).texto}; contra o mesmo mês do ano anterior: ${comparar(fat, ind.faturamento, indicadoresDoMes(fontes[mAno], dep.chave).faturamento).texto})`
    ];
    if (a.faturamento)
      linhas.push(`Participação no faturamento da loja: ${pct(ind.faturamento / a.faturamento * 100)}`);
    if (ind.margemPct != null)
      linhas.push(`Margem: ${fmtMargem(ind.margemPct)}`);
    if (ind.comprasVendasPct != null && ind.compras != null)
      linhas.push(`Compras contra vendas: ${pct(ind.comprasVendasPct)} (${moeda(ind.compras)} de compras)`);
    if (anteriores.get(dep.chave)) {
      const cats = categoriasQueMaisVariaram(dep.categorias, anteriores.get(dep.chave).categorias, 3);
      const lista = (itens) => itens.map((x) => `${x.categoria} (${x.diferenca > 0 ? "+" : "−"}${moeda(Math.abs(x.diferenca))})`).join(", ");
      if (cats.cresceram.length)
        linhas.push(`Categorias que mais cresceram contra o mês anterior: ${lista(cats.cresceram)}`);
      if (cats.cairam.length)
        linhas.push(`Categorias que mais caíram contra o mês anterior: ${lista(cats.cairam)}`);
    }
    out.push({ id: `depto:${dep.chave}`, titulo: `Departamento ${dep.nome}`, linhas });
  }
  if (d.produtos?.atual.length && d.produtos.anterior.length) {
    const itens = produtosQueDeixaramDeVender(d.produtos.anterior, d.produtos.atual);
    out.push({
      id: "produtos",
      titulo: "Produtos que deixaram de vender (zeraram ou caíram mais da metade)",
      linhas: [
        `${itens.length.toLocaleString("pt-BR")} produtos, com ${moeda(itens.reduce((s, i) => s + i.vendaPerdida, 0))} de venda perdida estimada`,
        ...itens.slice(0, 10).map((i) => `${i.descricao || `Código ${i.codigo}`}${i.departamento ? ` (${i.departamento})` : ""}: de ${moeda(i.vendaAnterior)} para ${moeda(i.vendaAtual)}${i.estoque == null ? "" : `, estoque ${i.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`}`)
      ]
    });
  }
  return out;
}
var resumoEmTexto = (paginas) => paginas.map((p) => `### [${p.id}] ${p.titulo}
${p.linhas.map((l) => `- ${l}`).join(`
`)}`).join(`

`);
var numerosDe = (texto) => texto.match(/\d+(?:\.\d{3})*(?:,\d+)?/g) || [];
function numerosForaDoResumo(texto, resumo) {
  const permitidos = new Set(numerosDe(resumo));
  return numerosDe(texto).filter((x) => !permitidos.has(x));
}
function conferirResposta(r, paginas) {
  const resumo = resumoEmTexto(paginas);
  const ids = new Set(paginas.map((p) => p.id));
  const ok = (t) => t.trim() !== "" && numerosForaDoResumo(t, resumo).length === 0;
  const insights = {};
  let descartados = 0;
  for (const i of r.insights || []) {
    if (ids.has(i.pagina) && !insights[i.pagina] && ok(i.texto))
      insights[i.pagina] = i.texto.trim();
    else
      descartados++;
  }
  const acoes = (r.plano_de_acao || []).map((x) => x.trim()).filter(ok).slice(0, 5);
  descartados += (r.plano_de_acao || []).length - acoes.length;
  return { insights, plano: acoes.map((x, i) => `${i + 1}. ${x}`).join(`
`), acoes: acoes.length, descartados };
}
export {
  conferirResposta,
  lerFontesBook,
  lerProdutosBook,
  mesValido,
  montarResumoBook,
  nomeMes,
  resumoEmTexto,
  ultimoMesFechado
};
