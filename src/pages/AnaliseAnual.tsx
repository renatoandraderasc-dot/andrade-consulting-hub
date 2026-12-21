import { fmtMargem } from "@/lib/formatoMargem";
import {  } from "@/lib/formatoMargem";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { supabase } from "@/integrations/supabase/client";
import { chamarRelatorio, avisoRelatorio, pick, num, lucroDaLinha, maxDiasConsulta } from "@/lib/vrReport";
import { leituraCompleta, selecionarLeituraHub } from "@/lib/hubDiario";
import { mercadologicoNivel1, mercadologicoNivel2 } from "@/lib/mercadologico";
import ClientLayout from "@/components/ClientLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrendingUp, RefreshCw, ChevronsUpDown, FileSpreadsheet, FileText } from "lucide-react";
import { motion } from "framer-motion";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { salvarWorkbook, cabecalhoPdf, nomeArquivo } from "@/lib/exportBranding";
import { CartProgressOverlay } from "@/components/CartProgress";


const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const ANOS = [2022, 2023, 2024, 2025, 2026];

type Turno = "manha" | "tarde" | "";

type Row = {
  ano: number; mes: number; faturamento: number; lucro: number; volume: number;
  departamento: string; secao: string; categoria: string; turno: Turno;
};

/** Extrai o turno (manhã 00:00–12:59:59 / tarde 13:00–23:59:59) de qualquer coluna de hora. */
const extrairTurno = (l: any): Turno => {
  const bruto = String(
    pick(l, "hora", "horario", "hora_venda", "data_hora", "datahora", "emissao") ?? "",
  ).trim();
  if (!bruto) return "";
  let h: number | null = null;
  const comSep = bruto.match(/(\d{1,2}):(\d{2})/);
  if (comSep) h = Number(comSep[1]);
  else if (/^\d{3,4}$/.test(bruto)) h = Number(bruto.slice(0, bruto.length - 2)); // "0650" | "650"
  else if (/^\d{1,2}$/.test(bruto)) h = Number(bruto); // "6" | "13"
  if (h == null || !isFinite(h) || h > 23) return "";
  return h < 13 ? "manha" : "tarde";
};

const nfInt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const fmtNum = (v: number | null) => (v == null || !isFinite(v) ? "" : nfInt.format(Math.round(v)));
const fmtPct = (v: number | null) =>
  v == null || !isFinite(v) ? "" : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const fmtMargemAnual = (v: number | null) => fmtMargem(v, "");

const AnaliseAnual = () => {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const { restrito, permiteDept } = useDepartamentosPermitidos();
  const navigate = useNavigate();
  const [storeName, setStoreName] = useState("");
  const [storeId, setStoreId] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [anoIni, setAnoIni] = useState(ANOS[0]);
  const [anoFim, setAnoFim] = useState(ANOS[ANOS.length - 1]);
  const [mesIni, setMesIni] = useState(1);
  const [mesFim, setMesFim] = useState(12);
  const [deptos, setDeptos] = useState<string[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [turno, setTurno] = useState<"todos" | Turno>("todos");

  useEffect(() => {
    if (!authLoading && !user) { navigate("/login"); return; }
    if (!user) return;
    (async () => {
      const sid = sessionStorage.getItem("selectedStoreId");
      if (sid) {
        const { data } = await supabase.from("stores").select("id, name").eq("id", sid).maybeSingle();
        if (data) { setStoreId(data.id); setStoreName(data.name); return; }
      }
      const { data } = await supabase
        .from("user_store_access").select("stores(id, name)")
        .eq("user_id", user.id).eq("approved", true).limit(1);
      const store = (data?.[0] as any)?.stores;
      if (store) { setStoreId(store.id); setStoreName(store.name); }
    })();
  }, [user, authLoading]);

  // ------------------------------------------------------------------
  // Reconciliacao com o faturamento oficial do ERP.
  // O relatorio por secao ignora itens sem secao cadastrada, ficando abaixo
  // do total do mes (mesmo problema ja tratado no Dashboard de Vendas).
  // Para cada mes buscamos o total oficial (kpis_periodo) e, quando ele e
  // maior, a diferenca e rateada entre as linhas do mes pelo peso da venda.
  // ------------------------------------------------------------------
  const reconciliarTotais = async (sid: string, base: Row[]) => {
    const hoje0 = new Date();
    const meses = Array.from(new Set(base.map(r => `${r.ano}-${r.mes}`)))
      .map(k => ({ ano: Number(k.split("-")[0]), mes: Number(k.split("-")[1]) }))
      .filter(t => t.ano < hoje0.getFullYear() || (t.ano === hoje0.getFullYear() && t.mes <= hoje0.getMonth() + 1))
      .sort((a, b) => a.ano - b.ano || a.mes - b.mes);
    if (!meses.length) return;

    const oficiais = new Map<string, { vendas: number; lucro: number; volume: number }>();
    const lote = 6;
    for (let i = 0; i < meses.length; i += lote) {
      const partes = await Promise.all(
        meses.slice(i, i + lote).map((t) => {
          const mm = String(t.mes).padStart(2, "0");
          const ini = `${t.ano}-${mm}-01`;
          const f = `${t.ano}-${mm}-${new Date(t.ano, t.mes, 0).getDate()}`;
          return chamarRelatorio(sid, "kpis_periodo", { inicio: ini, fim: f })
            .then((r) => ({ t, r }))
            .catch(() => null);
        }),
      );
      for (const parte of partes) {
        if (!parte || parte.r.indisponivel || parte.r.offline || parte.r.erro) continue;
        const l: any = parte.r.dados?.[0];
        if (!l) continue;
        const vendas = num(pick(l, "faturamento", "total_vendido", "vendas", "venda"));
        if (vendas <= 0) continue;
        oficiais.set(`${parte.t.ano}-${parte.t.mes}`, {
          vendas,
          lucro: num(pick(l, "lucro", "lucro_bruto")),
          volume: num(pick(l, "volume", "quantidade", "qtde")),
        });
      }
    }
    if (!oficiais.size) return;

    const ajustadas = base.map(r => ({ ...r }));
    for (const [chave, of] of oficiais) {
      const linhas = ajustadas.filter(r => `${r.ano}-${r.mes}` === chave);
      const somaV = linhas.reduce((s, r) => s + r.faturamento, 0);
      const dif = of.vendas - somaV;
      if (somaV <= 0 || dif <= 0.01) continue;
      const difL = Math.max(of.lucro - linhas.reduce((s, r) => s + r.lucro, 0), 0);
      const difVol = Math.max(of.volume - linhas.reduce((s, r) => s + r.volume, 0), 0);
      for (const r of linhas) {
        const peso = r.faturamento / somaV;
        r.faturamento += dif * peso;
        r.lucro += difL * peso;
        r.volume += difVol * peso;
      }
    }
    setRows(ajustadas);
  };

  // ------------------------------------------------------------------
  // Pontes lentas (max_dias_consulta): dre_periodo UM mes por vez, do mais
  // recente ao mais antigo. Meses fechados ficam guardados para sempre e
  // voltam do historico sem tocar na loja; `forcar` (admin) relê na loja.
  // ------------------------------------------------------------------
  const mapearDre = (dados: any[]): Row[] =>
    dados
      .map((l) => {
        const ref = String(pick(l, "mes", "competencia", "data") ?? "");
        const [a, m] = ref.split("-");
        const dep = mercadologicoNivel1(l) || String(pick(l, "department") ?? "TOTAL").toUpperCase();
        const vendas = num(pick(l, "receita_bruta", "faturamento", "total_vendido", "vendas"));
        return {
          ano: Number(a), mes: Number(m),
          faturamento: vendas,
          lucro: lucroDaLinha(l, vendas, num(pick(l, "lucro_bruto", "lucro"))),
          volume: num(pick(l, "volume", "quantidade", "qtde", "qtd")),
          departamento: dep,
          secao: mercadologicoNivel1(l) || dep,
          categoria: mercadologicoNivel2(l) || dep,
          turno: extrairTurno(l),
        } as Row;
      })
      .filter((x) => x.ano && x.mes);

  const [progressoMes, setProgressoMes] = useState("");
  const [faltando, setFaltando] = useState<{ ano: number; mes: number }[]>([]);
  const [lendoMeses, setLendoMeses] = useState(false);
  const pararRef = useRef(false);

  const mesesAteHoje = () => {
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    const lista: { ano: number; mes: number }[] = [];
    for (let a = ontem.getFullYear(), m = ontem.getMonth() + 1; a > ANOS[0] || (a === ANOS[0] && m >= 1); ) {
      lista.push({ ano: a, mes: m });
      if (--m === 0) { m = 12; a--; }
    }
    return lista;
  };

  const carregarMensal = async (sid: string, alvo: { ano: number; mes: number }[], forcar = false, base: Row[] = []) => {
    pararRef.current = false;
    setLendoMeses(true);
    setLoading(false);
    setErro("");
    let acumulado = base;
    const falhas: { ano: number; mes: number }[] = [];
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    for (let i = 0; i < alvo.length; i++) {
      const t = alvo[i];
      if (pararRef.current) { falhas.push(...alvo.slice(i)); break; }
      setProgressoMes(`Lendo ${MESES[t.mes - 1].toLowerCase()}/${t.ano}… (${i + 1} de ${alvo.length})`);
      const mm = String(t.mes).padStart(2, "0");
      const ultimo = new Date(t.ano, t.mes, 0);
      const fim = ultimo > ontem ? iso(ontem) : iso(ultimo);
      const r = await chamarRelatorio(sid, "dre_periodo", { inicio: `${t.ano}-${mm}-01`, fim }, { forcar: forcar && i < 2 }).catch(() => null);
      if (!r || r.offline || r.erro || r.indisponivel) { falhas.push(t); continue; }
      const linhas = mapearDre(r.dados);
      acumulado = [...acumulado.filter((x) => !(x.ano === t.ano && x.mes === t.mes)), ...linhas];
      setRows(acumulado);
    }
    setFaltando(falhas);
    setProgressoMes("");
    setLendoMeses(false);
    if (!acumulado.length && falhas.length) setErro("Não foi possível ler os meses na loja. Tente novamente em alguns minutos.");
  };

  const carregar = async (sid: string, forcar = false) => {
    if ((await maxDiasConsulta(sid)) > 0) {
      setRows([]);
      // Meses já guardados no Hub aparecem na hora, sem consultar a loja.
      const salvos = new Map<string, Row[]>();
      if (!forcar) {
        const { data } = await supabase
          .from("relatorio_cache").select("params, dados, atualizado_em")
          .eq("store_id", sid).eq("relatorio", "dre_periodo")
          .order("atualizado_em", { ascending: false });
        // Guarda, por mês, o registro com a maior data final (o mais completo).
        const fimPorMes = new Map<string, string>();
        for (const c of (data as any[]) || []) {
          const ini = String(c.params?.inicio ?? "");
          const fimC = String(c.params?.fim ?? "");
          if (!/^\d{4}-\d{2}-01$/.test(ini)) continue;
          if (!leituraCompleta(c.params ?? {}, c.atualizado_em)) continue;
          const leitura = selecionarLeituraHub([c], { inicio: ini, fim: fimC });
          if (!leitura) continue; // never mix a filtered ERP slice into the store total
          const k = ini.slice(0, 7);
          if ((fimPorMes.get(k) ?? "") >= fimC) continue;
          const linhas = mapearDre(leitura.dados);
          if (linhas.length) { salvos.set(k, linhas); fimPorMes.set(k, fimC); }
        }
        // Mês salvo antes de terminar (ex.: 01 a 21/10) fica incompleto:
        // busca de novo até o último dia (ou ontem, no mês corrente).
        const ontemD = new Date(); ontemD.setDate(ontemD.getDate() - 1);
        const isoD = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        for (const [k, fimC] of fimPorMes) {
          const [a, m] = k.split("-").map(Number);
          const ult = new Date(a, m, 0);
          const esperado = ult > ontemD ? isoD(ontemD) : isoD(ult);
          if (fimC < esperado) salvos.delete(k);
        }
      }
      const base = Array.from(salvos.values()).flat();
      setRows(base);
      const faltam = mesesAteHoje().filter((t) => {
        const k = `${t.ano}-${String(t.mes).padStart(2, "0")}`;
        return forcar || !salvos.has(k);
      });
      if (!faltam.length) { setLoading(false); return; }
      await carregarMensal(sid, faltam, forcar, base);
      return;
    }
    setLoading(true);
    setErro("");
    const hoje0 = new Date();
    const fim = `${hoje0.getFullYear()}-${String(hoje0.getMonth() + 1).padStart(2, "0")}-${String(hoje0.getDate()).padStart(2, "0")}`;

    try {
      // 1) DRE mensal (quando o conector publica)
      const r = await chamarRelatorio(sid, "dre_periodo", { inicio: `${ANOS[0]}-01-01`, fim });
      // Se a função do Hub recusar o período por limite de dias, a loja é de
      // ponte lenta: passa direto para a leitura mês a mês.
      if (/periodo longo/i.test(String(r.erro ?? ""))) {
        setRows([]);
        setLoading(false);
        await carregarMensal(sid, mesesAteHoje(), forcar);
        return;
      }
      const aviso = avisoRelatorio(r);
      if (aviso) throw new Error(aviso);
      // Se o DRE não traz quebra por departamento/categoria, usa a base analítica (fallback ao vivo)
      const temQuebra = r.dados.some(
        (l) => pick(l, "departamento", "department", "secao", "nivel1", "categoria", "nivel2") != null,
      );
      if (!temQuebra) throw new Error("dre sem quebra por departamento");
      const mapeado: Row[] = r.dados
        .map((l) => {
          const ref = String(pick(l, "mes", "competencia", "data") ?? "");
          const [a, m] = ref.split("-");
          const dep = mercadologicoNivel1(l) || String(pick(l, "department") ?? "TOTAL").toUpperCase();
          return {
            ano: Number(a),
            mes: Number(m),
            faturamento: num(pick(l, "receita_bruta", "faturamento", "total_vendido", "vendas")),
            lucro: lucroDaLinha(l, num(pick(l, "receita_bruta", "faturamento", "total_vendido", "vendas")), num(pick(l, "lucro_bruto", "lucro"))),
            volume: num(pick(l, "volume", "quantidade", "qtde", "qtd")),

            departamento: dep,
            secao: mercadologicoNivel1(l) || dep,
            categoria: mercadologicoNivel2(l) || dep,
            turno: extrairTurno(l),
          };
        })
        .filter((x) => x.ano && x.mes);
      if (!mapeado.length) throw new Error("sem dados no periodo");
      setRows(mapeado);
    } catch (e: any) {
      // 2) fallback ao vivo: vendas por seção/dia (ano a ano, em paralelo)
      try {
        const anosBusca: number[] = [];
        for (let a = ANOS[0]; a <= hoje0.getFullYear(); a++) anosBusca.push(a);
        // Um ano por vez: pedir todos juntos trava pontes lentas (ex.: SHI).
        const partes: Awaited<ReturnType<typeof chamarRelatorio>>[] = [];
        for (const a of anosBusca.reverse()) {
          const p = await chamarRelatorio(sid, "vendas_secao_periodo", {
            inicio: `${a}-01-01`,
            fim: a === hoje0.getFullYear() ? fim : `${a}-12-31`,
          });
          if (p.offline || p.erro) { partes.push(p); break; }
          // Alguns sistemas (ex.: DIRECTOR) devolvem o total do período sem a
          // data: nesse caso lê mês a mês e carimba cada linha com o mês.
          const semData = p.dados.length > 0 && p.dados.every((l) => !pick(l, "dia", "data"));
          if (!semData) { partes.push(p); continue; }
          const ultMes = a === hoje0.getFullYear() ? hoje0.getMonth() + 1 : 12;
          for (let m = ultMes; m >= 1; m--) {
            const mm = String(m).padStart(2, "0");
            const fimMes = a === hoje0.getFullYear() && m === ultMes
              ? fim : `${a}-${mm}-${new Date(a, m, 0).getDate()}`;
            const pm = await chamarRelatorio(sid, "vendas_secao_periodo", { inicio: `${a}-${mm}-01`, fim: fimMes }).catch(() => null);
            if (!pm || pm.offline || pm.erro) continue;
            partes.push({ ...pm, dados: pm.dados.map((l: any) => ({ ...l, dia: `${a}-${mm}-01` })) });
          }
        }
        const acc = new Map<string, Row>();
        for (const p of partes) {
          for (const l of p.dados) {
            const dia = String(pick(l, "dia", "data") ?? "");
            const ano = Number(dia.slice(0, 4));
            const mes = Number(dia.slice(5, 7));
            if (!ano || !mes) continue;
            const secao = mercadologicoNivel1(l) || "TOTAL";
            const departamento = secao;
            const categoria = mercadologicoNivel2(l) || secao;
            const turno = extrairTurno(l);
            const k = `${ano}-${mes}-${departamento}-${categoria}-${turno}`;
            const cur = acc.get(k) ?? {
              ano, mes, faturamento: 0, lucro: 0, volume: 0,
              departamento, secao, categoria, turno,
            };
            cur.faturamento += num(pick(l, "vendas", "total_vendido", "faturamento", "venda", "valor_venda", "valor", "total"));
            cur.lucro += lucroDaLinha(l, num(pick(l, "vendas", "total_vendido", "faturamento", "venda", "valor_venda", "valor", "total")), num(pick(l, "lucro", "lucro_bruto", "margem_valor")));
            cur.volume += num(pick(l, "volume", "quantidade", "qtde", "qtd"));

            acc.set(k, cur);
          }
        }
        const vivos = Array.from(acc.values());
        if (vivos.length) {
          setRows(vivos);
          // O relatorio por secao perde as vendas de itens sem secao cadastrada.
          // Reconcilia cada mes com o total oficial do ERP (mesma regra do Dashboard).
          reconciliarTotais(sid, vivos);
          return;
        }
        throw new Error("sem dados");
      } catch {
        // 3) fallback: histórico gravado no banco
        const { data } = await supabase
          .from("analise_anual").select("ano, mes, faturamento, lucro, volume").eq("store_id", sid);
        const salvos: Row[] = ((data as any[]) || []).map(r => ({
          ano: r.ano, mes: r.mes,
          faturamento: Number(r.faturamento), lucro: Number(r.lucro), volume: Number(r.volume),
          departamento: "TOTAL", secao: "TOTAL", categoria: "TOTAL", turno: "" as Turno,
        }));
        setRows(salvos);
        if (!salvos.length) setErro(e?.message || "Não foi possível obter os dados da loja.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (storeId) carregar(storeId);
  }, [storeId]);

  useEffect(() => {
    if (mesFim < mesIni) setMesFim(mesIni);
  }, [mesIni, mesFim]);

  // ---- dados por hora (sob demanda, mês a mês) ----
  const [horaRows, setHoraRows] = useState<Row[]>([]);
  const [horaAnos, setHoraAnos] = useState<number[]>([]);
  const [horaLoading, setHoraLoading] = useState(false);
  const [horaOk, setHoraOk] = useState<boolean | null>(null);

  // sonda leve: verifica se a loja publica o relatorio por hora
  useEffect(() => {
    if (!storeId) return;
    let cancel = false;
    (async () => {
      const h = new Date();
      const d1 = new Date(h.getTime() - 2 * 86400000).toISOString().slice(0, 10);
      const d2 = new Date(h.getTime() - 1 * 86400000).toISOString().slice(0, 10);
      try {
        const r = await chamarRelatorio(storeId, "vendas_hora_periodo", { inicio: d1, fim: d2 });
        const disp = !r.indisponivel && !r.offline && !r.erro && r.dados.some((l) => extrairTurno(l));
        if (!cancel) setHoraOk(disp);
      } catch {
        if (!cancel) setHoraOk(false);
      }
    })();
    return () => { cancel = true; };
  }, [storeId]);

  const carregarHoras = async (sid: string, anos: number[]) => {
    setHoraLoading(true);
    const hoje0 = new Date();
    const acc = new Map<string, Row>();
    for (const r of horaRows) acc.set(`${r.ano}-${r.mes}-${r.departamento}-${r.categoria}-${r.turno}`, { ...r });
    const tarefas: { ano: number; mes: number }[] = [];
    for (const a of anos) {
      const ultMes = a === hoje0.getFullYear() ? hoje0.getMonth() + 1 : 12;
      for (let m = 1; m <= ultMes; m++) tarefas.push({ ano: a, mes: m });
    }
    const lote = 3;
    for (let i = 0; i < tarefas.length; i += lote) {
      const partes = await Promise.all(
        tarefas.slice(i, i + lote).map((t) => {
          const ini = `${t.ano}-${String(t.mes).padStart(2, "0")}-01`;
          const ultDia = new Date(t.ano, t.mes, 0).getDate();
          const f = `${t.ano}-${String(t.mes).padStart(2, "0")}-${ultDia}`;
          return chamarRelatorio(sid, "vendas_hora_periodo", { inicio: ini, fim: f }).catch(() => null);
        }),
      );
      for (const p of partes) {
        if (!p || p.indisponivel || p.offline || p.erro) continue;
        for (const l of p.dados) {
          const dia = String(pick(l, "dia", "data") ?? "");
          const ano = Number(dia.slice(0, 4));
          const mes = Number(dia.slice(5, 7));
          if (!ano || !mes) continue;
          const secao = mercadologicoNivel1(l) || "TOTAL";
          const departamento = secao;
          const categoria = mercadologicoNivel2(l) || secao;
          const turnoL = extrairTurno(l);
          const k = `${ano}-${mes}-${departamento}-${categoria}-${turnoL}`;
          const cur = acc.get(k) ?? {
            ano, mes, faturamento: 0, lucro: 0, volume: 0,
            departamento, secao, categoria, turno: turnoL,
          };
          cur.faturamento += num(pick(l, "total_vendido", "faturamento", "venda"));
          cur.lucro += num(pick(l, "lucro", "lucro_bruto"));
          cur.volume += num(pick(l, "volume", "quantidade", "qtde"));
          acc.set(k, cur);
        }
      }
    }
    setHoraRows(Array.from(acc.values()));
    setHoraAnos((prev) => Array.from(new Set([...prev, ...anos])));
    setHoraLoading(false);
  };

  // ---- mercadologico nivel 2 (grupo), sob demanda ----
  // O relatorio de secao devolve categoria = secao (nivel 1). O nivel 2 real
  // vem do cadastro de produtos (coluna grupo) cruzado com o ranking de
  // produtos vendidos, carregado apenas quando o usuario abre o filtro.
  const [catRows, setCatRows] = useState<Row[]>([]);
  const [catAnos, setCatAnos] = useState<number[]>([]);
  const [catLoading, setCatLoading] = useState(false);

  const carregarCategorias = async (sid: string, anos: number[]) => {
    setCatLoading(true);
    try {
      const cad = await chamarRelatorio(sid, "produtos", {});
      const mapa = new Map<string, { n1: string; n2: string }>();
      const chave = (v: unknown) => String(v ?? "").trim().replace(/^0+/, "");
      for (const p of cad.dados) {
        const k = chave(pick(p, "codigo", "cod_produto", "id_produto", "cod"));
        if (!k) continue;
        mapa.set(k, {
          n1: mercadologicoNivel1(p) || "SEM DEPARTAMENTO",
          n2: mercadologicoNivel2(p) || "SEM GRUPO",
        });
      }
      if (!mapa.size) return;

      const hoje0 = new Date();
      const tarefas: { ano: number; mes: number }[] = [];
      for (const a of anos) {
        const ultMes = a === hoje0.getFullYear() ? hoje0.getMonth() + 1 : 12;
        for (let m = 1; m <= ultMes; m++) tarefas.push({ ano: a, mes: m });
      }

      const acc = new Map<string, Row>();
      for (const r of catRows) acc.set(`${r.ano}-${r.mes}-${r.departamento}-${r.categoria}`, { ...r });

      const lote = 3;
      for (let i = 0; i < tarefas.length; i += lote) {
        const partes = await Promise.all(
          tarefas.slice(i, i + lote).map((t) => {
            const ini = `${t.ano}-${String(t.mes).padStart(2, "0")}-01`;
            const ultDia = new Date(t.ano, t.mes, 0).getDate();
            const f = `${t.ano}-${String(t.mes).padStart(2, "0")}-${ultDia}`;
            return chamarRelatorio(sid, "ranking_produtos", { inicio: ini, fim: f, limite: 200000 })
              .then((r) => ({ t, r }))
              .catch(() => null);
          }),
        );
        for (const parte of partes) {
          if (!parte || parte.r.indisponivel || parte.r.offline || parte.r.erro) continue;
          for (const l of parte.r.dados) {
            const c = mapa.get(chave(pick(l, "codigo", "cod", "id_produto", "codigo_produto", "cod_produto")));
            const departamento = (c?.n1 ?? "SEM DEPARTAMENTO").toUpperCase();
            const categoria = (c?.n2 ?? "SEM GRUPO").toUpperCase();
            const k = `${parte.t.ano}-${parte.t.mes}-${departamento}-${categoria}`;
            const cur = acc.get(k) ?? {
              ano: parte.t.ano, mes: parte.t.mes, faturamento: 0, lucro: 0, volume: 0,
              departamento, secao: departamento, categoria, turno: "" as Turno,
            };
            const vendas = num(pick(l, "vendas", "total_vendido", "venda", "valor_venda", "valor", "total"));
            cur.faturamento += vendas;
            cur.lucro += lucroDaLinha(l, vendas, num(pick(l, "lucro", "lucro_bruto")));
            cur.volume += num(pick(l, "volume", "quantidade", "qtde", "qtd"));
            acc.set(k, cur);
          }
        }
      }
      setCatRows(Array.from(acc.values()));
      setCatAnos((prev) => Array.from(new Set([...prev, ...anos])));
    } finally {
      setCatLoading(false);
    }
  };

  // ---- filtros ----
  const baseCat = useMemo(() => {
    const base = catRows.length
      ? [...catRows, ...rows.filter(r => !catAnos.includes(r.ano))]
      : rows;
    // Usuario restrito a departamentos: as demais linhas nem entram na conta
    return restrito ? base.filter(r => permiteDept(r.departamento)) : base;
  }, [catRows, catAnos, rows, restrito]);

  const departamentos = useMemo(
    () =>
      Array.from(new Set(baseCat.map(r => r.departamento).filter(Boolean)))
        .filter(d => permiteDept(d))
        .sort(),
    [baseCat, restrito],
  );
  const categorias = useMemo(
    () =>
      Array.from(
        new Set(
          baseCat
            .filter(r => (deptos.length === 0 ? true : deptos.includes(r.departamento)))
            .map(r => r.categoria)
            .filter(Boolean),
        ),
      ).sort(),
    [baseCat, deptos],
  );
  const anosDisponiveis = useMemo(() => {
    const a = Array.from(new Set(rows.map(r => r.ano))).sort((x, y) => x - y);
    return a.length ? a : ANOS;
  }, [rows]);

  const anosSel = useMemo(
    () => anosDisponiveis.filter(a => a >= anoIni && a <= anoFim),
    [anosDisponiveis, anoIni, anoFim],
  );

  // Mês vigente (e futuros) são sempre excluídos da análise
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const mesAtual = hoje.getMonth() + 1;

  const temTurno = horaOk === true;

  // busca os dados por hora apenas quando o usuario escolhe Manha/Tarde
  useEffect(() => {
    if (turno === "todos" || !storeId || horaOk !== true || horaLoading) return;
    const faltando = anosSel.filter(a => a <= anoAtual && !horaAnos.includes(a));
    if (faltando.length) carregarHoras(storeId, faltando);
  }, [turno, storeId, horaOk, anosSel, horaAnos, horaLoading]);

  const baseRows = turno === "todos" ? baseCat : horaRows;

  const rowsFiltradas = useMemo(
    () =>
      baseRows
        .filter(r => r.ano < anoAtual || (r.ano === anoAtual && r.mes < mesAtual))
        .filter(r => r.mes >= mesIni && r.mes <= mesFim)
        .filter(r => (deptos.length === 0 ? true : deptos.includes(r.departamento)))
        .filter(r => (cats.length === 0 ? true : cats.includes(r.categoria)))
        .filter(r => (turno === "todos" ? true : r.turno === turno))
,
    [baseRows, deptos, cats, turno, anoAtual, mesAtual, mesIni, mesFim],
  );



  const val = (ano: number, mes: number, campo: "faturamento" | "lucro" | "volume") =>
    rowsFiltradas
      .filter(x => x.ano === ano && x.mes === mes)
      .reduce((s, x) => s + Number(x[campo] || 0), 0);

  const blocos = useMemo(() => {
    const build = (campo: "faturamento" | "lucro" | "volume") =>
      anosSel.map(ano => ({ ano, meses: MESES.map((_, i) => val(ano, i + 1, campo)) }));
    return { faturamento: build("faturamento"), lucro: build("lucro"), volume: build("volume") };
  }, [rowsFiltradas, anosSel]);

  // Último mês com dado no ano mais recente selecionado (para acumulados comparáveis)
  const mesCorte = useMemo(() => {
    const ultimo = anosSel[anosSel.length - 1];
    const m = rowsFiltradas.filter(r => r.ano === ultimo && r.faturamento > 0).map(r => r.mes);
    return m.length ? Math.max(...m) : 12;
  }, [rowsFiltradas, anosSel]);

  const soma = (arr: number[]) => arr.reduce((s, v) => s + v, 0);
  const acum = (arr: number[]) => soma(arr.slice(0, mesCorte));

  const varPct = (atual: number, ant: number) => (ant ? ((atual - ant) / ant) * 100 : null);

  const renderBloco = (
    titulo: string,
    matriz: { ano: number; meses: number[] }[],
    tipo: "valor" | "margem",
  ) => {
    const totalDe = (linha: { meses: number[] }) => soma(linha.meses);
    const acumDe = (linha: { meses: number[] }) => acum(linha.meses);
    const l = (ano: number) =>
      matriz.find(m => m.ano === ano) ?? { ano, meses: MESES.map(() => 0) };

    const linhasComp = tipo === "valor"
      ? matriz
          .slice(1)
          .map(m => ({
            label: `YTD ${String(m.ano).slice(2)} x ${String(m.ano - 1).slice(2)}`,
            a: m.ano,
            b: m.ano - 1,
          }))
          .filter(c => matriz.some(m => m.ano === c.b))
      : [];

    return (
      <div className="min-w-[1100px]">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-muted/60 text-muted-foreground">
              <th className="text-left px-2 py-1.5 border border-border w-[150px]">{titulo}</th>
              <th className="text-left px-2 py-1.5 border border-border w-[110px]">ANO</th>
              {MESES.map(m => <th key={m} className="text-right px-2 py-1.5 border border-border">{m}</th>)}
              <th className="text-right px-2 py-1.5 border border-border font-semibold">TOTAL</th>
              <th className="text-right px-2 py-1.5 border border-border font-semibold">TOTAL ACUM.</th>
            </tr>
          </thead>
          <tbody>
            {matriz.map((linha, idx) => (
              <tr key={linha.ano} className="hover:bg-muted/30">
                {idx === 0 && (
                  <td rowSpan={matriz.length + linhasComp.length + 1}
                      className="px-2 py-1.5 border border-border font-semibold align-middle bg-muted/40">
                    {titulo}
                  </td>
                )}
                <td className="px-2 py-1.5 border border-border font-medium">{linha.ano}</td>
                {linha.meses.map((v, i) => (
                  <td key={i} className="px-2 py-1.5 border border-border text-right tabular-nums">
                    {tipo === "margem"
                      ? fmtMargemAnual(v || null)
                      : (v ? fmtNum(v) : "")}
                  </td>
                ))}
                <td className="px-2 py-1.5 border border-border text-right font-semibold tabular-nums">
                  {tipo === "margem"
                    ? fmtMargemAnual(linha.meses.filter(Boolean).length ? soma(linha.meses) / linha.meses.filter(Boolean).length : null)
                    : fmtNum(totalDe(linha))}
                </td>
                <td className="px-2 py-1.5 border border-border text-right font-semibold tabular-nums bg-muted/30">
                  {tipo === "margem"
                    ? fmtMargemAnual(linha.meses.slice(0, mesCorte).filter(Boolean).length
                        ? soma(linha.meses.slice(0, mesCorte)) / linha.meses.slice(0, mesCorte).filter(Boolean).length
                        : null)
                    : fmtNum(acumDe(linha))}
                </td>
              </tr>
            ))}

            {linhasComp.map(({ label, a, b }) => (
              <tr key={label} className="bg-muted/20">
                <td className="px-2 py-1.5 border border-border text-muted-foreground">{label}</td>
                {MESES.map((_, i) => {
                  const v = varPct(l(a).meses[i], l(b).meses[i]);
                  return (
                    <td key={i} className={`px-2 py-1.5 border border-border text-right tabular-nums ${v != null && v < 0 ? "text-destructive" : ""}`}>
                      {l(a).meses[i] && l(b).meses[i] ? fmtPct(v) : ""}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5 border border-border text-right tabular-nums font-medium">
                  {fmtPct(varPct(soma(l(a).meses), soma(l(b).meses)))}
                </td>
                <td className="px-2 py-1.5 border border-border text-right tabular-nums font-medium bg-muted/30">
                  {fmtPct(varPct(acum(l(a).meses), acum(l(b).meses)))}
                </td>
              </tr>
            ))}

            <tr className="bg-muted/20">
              <td className="px-2 py-1.5 border border-border text-muted-foreground">Mês Atual x Anterior</td>
              {MESES.map((_, i) => {
                const ultima = [...matriz].reverse().find(m => m.meses.some(Boolean)) ?? matriz[matriz.length - 1];
                const serie = ultima?.meses ?? MESES.map(() => 0);
                const atual = serie[i];
                const ant = i === 0 ? 0 : serie[i - 1];
                const v = varPct(atual, ant);
                return (
                  <td key={i} className={`px-2 py-1.5 border border-border text-right tabular-nums ${v != null && v < 0 ? "text-destructive" : ""}`}>
                    {atual && ant ? fmtPct(v) : ""}
                  </td>
                );
              })}
              <td className="px-2 py-1.5 border border-border" />
              <td className="px-2 py-1.5 border border-border bg-muted/30" />
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  const margemMatriz = useMemo(() =>
    anosSel.map(ano => ({
      ano,
      meses: MESES.map((_, i) => {
        const f = val(ano, i + 1, "faturamento");
        const lu = val(ano, i + 1, "lucro");
        return f ? (lu / f) * 100 : 0;
      }),
    })), [rowsFiltradas, anosSel]);

  // ---------------- exportações ----------------
  const BLOCOS_EXPORT = () => ([
    { titulo: "FATURAMENTO", matriz: blocos.faturamento, tipo: "valor" as const },
    { titulo: "LUCRO", matriz: blocos.lucro, tipo: "valor" as const },
    { titulo: "MARGEM", matriz: margemMatriz, tipo: "margem" as const },
    { titulo: "VOLUME", matriz: blocos.volume, tipo: "valor" as const },
  ]);

  const linhasBloco = (matriz: { ano: number; meses: number[] }[], tipo: "valor" | "margem") =>
    matriz.map((l) => {
      const preenchidos = l.meses.filter(Boolean).length;
      const preenchidosAcum = l.meses.slice(0, mesCorte).filter(Boolean).length;
      return [
        String(l.ano),
        ...l.meses.map((v) => (tipo === "margem" ? fmtMargemAnual(v || null) : (v ? fmtNum(v) : ""))),
        tipo === "margem"
          ? fmtMargemAnual(preenchidos ? soma(l.meses) / preenchidos : null)
          : fmtNum(soma(l.meses)),
        tipo === "margem"
          ? fmtMargemAnual(preenchidosAcum ? soma(l.meses.slice(0, mesCorte)) / preenchidosAcum : null)
          : fmtNum(acum(l.meses)),
      ];
    });

  const filtrosTexto = [
    `Loja: ${storeName || "-"}`,
    `Período: ${anoIni} (${MESES[mesIni - 1]}) a ${anoFim} (${MESES[mesFim - 1]})`,
    `Departamentos: ${deptos.length ? deptos.join(", ") : "todos"}`,
    `Categorias: ${cats.length ? cats.join(", ") : "todas"}`,
    `Horário: ${turno === "todos" ? "Dia inteiro" : turno === "manha" ? "Manhã" : "Tarde"}`,
  ];

  const exportarExcel = () => {
    const wb = XLSX.utils.book_new();
    for (const b of BLOCOS_EXPORT()) {
      const aoa = [
        [b.titulo],
        ["ANO", ...MESES, "TOTAL", "TOTAL ACUM."],
        ...linhasBloco(b.matriz, b.tipo),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = [{ wch: 10 }, ...MESES.map(() => ({ wch: 12 })), { wch: 14 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(wb, ws, b.titulo);
    }
    salvarWorkbook(
      wb,
      `Análise Anual - ${storeName || "Loja"}`,
      filtrosTexto.map((t) => {
        const [k, ...v] = t.split(": ");
        return [k, v.join(": ")] as [string, string];
      }),
    );
  };

  const exportarPdf = async () => {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    let y = await cabecalhoPdf(
      doc,
      `Análise Anual — ${storeName || "Loja"}`,
      `${anoIni} a ${anoFim}`,
    );
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text(filtrosTexto.slice(2).join("   |   ").slice(0, 220), 12, y);
    doc.setTextColor(0);
    y += 6;

    for (const b of BLOCOS_EXPORT()) {
      autoTable(doc, {
        startY: y,
        head: [[b.titulo, ...MESES, "TOTAL", "ACUM."]],
        body: linhasBloco(b.matriz, b.tipo),
        styles: { fontSize: 7, cellPadding: 1.4 },
        headStyles: { fillColor: [20, 33, 61], textColor: 255, fontSize: 7 },
        columnStyles: { 0: { halign: "left", fontStyle: "bold" } },
        theme: "grid",
        margin: { left: 12, right: 12 },
        didDrawPage: () => {},
      });
      y = (doc as any).lastAutoTable.finalY + 6;
      if (y > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage();
        y = 20;
      }
    }
    doc.save(nomeArquivo(`Análise Anual - ${storeName || "Loja"}`, "pdf"));
  };


  return (
    <ClientLayout storeName={storeName}>
      <div className="w-full px-4 py-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
          <div className="flex items-center gap-3">
            <TrendingUp className="w-7 h-7 text-primary" />
            <div className="flex-1">
              <h1 className="font-display text-2xl font-bold">
                Análise Anual <span className="text-gradient-gold">{storeName}</span>
              </h1>
              <p className="text-muted-foreground font-body text-xs">
                Faturamento, lucro, margem e volume de {anoIni} ({MESES[mesIni - 1]}) a {anoFim} ({MESES[mesFim - 1]}) — dados da loja logada
              </p>
            </div>
            <Button variant="outline" size="sm" disabled={loading || !rows.length} onClick={exportarExcel}>
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Excel
            </Button>
            <Button variant="outline" size="sm" disabled={loading || !rows.length} onClick={exportarPdf}>
              <FileText className="w-4 h-4 mr-2" />
              PDF
            </Button>
            <Button variant="outline" size="sm" disabled={loading || lendoMeses || !storeId} onClick={() => storeId && carregar(storeId, isAdmin)}>

              <RefreshCw className={`w-4 h-4 mr-2 ${loading || lendoMeses ? "animate-spin" : ""}`} />
              Atualizar
            </Button>
          </div>
        </motion.div>

        {loading && (
          <CartProgressOverlay label="Carregando análise anual..." />
        )}

        {(lendoMeses || faltando.length > 0) && (
          <Card className="mb-4 border-primary/40">
            <CardContent className="p-3 flex flex-wrap items-center gap-3 text-sm">
              {lendoMeses ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                  <span>{progressoMes}</span>
                  <span className="text-muted-foreground text-xs">Os meses já lidos aparecem na tabela e ficam guardados.</span>
                  <Button size="sm" variant="outline" className="ml-auto" onClick={() => { pararRef.current = true; }}>Interromper</Button>
                </>
              ) : (
                <>
                  <span>
                    Faltaram {faltando.length} {faltando.length === 1 ? "mês" : "meses"}:{" "}
                    <span className="text-muted-foreground">
                      {faltando.slice(0, 12).map((t) => `${MESES[t.mes - 1].toLowerCase()}/${t.ano}`).join(", ")}{faltando.length > 12 ? "…" : ""}
                    </span>
                  </span>
                  <Button size="sm" className="ml-auto" onClick={() => storeId && carregarMensal(storeId, faltando, false, rows)}>
                    Tentar de novo os que faltaram
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <Card className="mb-6">
          <CardContent className="p-4 flex flex-wrap items-end gap-4">
            <div className="flex items-end gap-2">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">Período de</label>
                <Select value={String(anoIni)} onValueChange={(v) => setAnoIni(Number(v))}>
                  <SelectTrigger className="w-[110px] h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {anosDisponiveis.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">até</label>
                <Select value={String(anoFim)} onValueChange={(v) => setAnoFim(Number(v))}>
                  <SelectTrigger className="w-[110px] h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {anosDisponiveis.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-end gap-2">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">Mês de</label>
                <Select value={String(mesIni)} onValueChange={(v) => setMesIni(Number(v))}>
                  <SelectTrigger className="w-[110px] h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-1">até</label>
                <Select value={String(mesFim)} onValueChange={(v) => setMesFim(Number(v))}>
                  <SelectTrigger className="w-[110px] h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex-1 min-w-[260px]">
              <label className="text-[11px] text-muted-foreground block mb-1">
                Departamentos / Seções {deptos.length ? `(${deptos.length})` : "(todos)"}
              </label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 w-full justify-between font-normal">
                    <span className="truncate">
                      {deptos.length === 0 ? "Todos os departamentos" : deptos.join(", ")}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[280px] p-0">
                  <div className="max-h-[280px] overflow-y-auto p-2 space-y-1">
                    <button
                      className="w-full text-left text-xs px-2 py-1.5 rounded hover:bg-muted"
                      onClick={() => setDeptos([])}
                    >
                      Todos os departamentos
                    </button>
                    {departamentos.length === 0 && (
                      <p className="text-xs text-muted-foreground px-2 py-1.5">Nenhum departamento disponível</p>
                    )}
                    {departamentos.map(d => (
                      <label key={d} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted cursor-pointer">
                        <Checkbox
                          checked={deptos.includes(d)}
                          onCheckedChange={() =>
                            setDeptos(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])
                          }
                        />
                        <span className="text-xs">{d}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex-1 min-w-[260px]">
              <label className="text-[11px] text-muted-foreground block mb-1">
                Categorias {cats.length ? `(${cats.length})` : "(todas)"}
              </label>
              <Popover
                onOpenChange={(aberto) => {
                  if (!aberto || !storeId || catLoading) return;
                  const faltando = anosSel.filter(a => a <= anoAtual && !catAnos.includes(a));
                  if (faltando.length) carregarCategorias(storeId, faltando);
                }}
              >
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 w-full justify-between font-normal">
                    <span className="truncate">
                      {cats.length === 0 ? "Todas as categorias" : cats.join(", ")}
                    </span>
                    <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[280px] p-0">
                  <div className="max-h-[280px] overflow-y-auto p-2 space-y-1">
                    <button
                      className="w-full text-left text-xs px-2 py-1.5 rounded hover:bg-muted"
                      onClick={() => setCats([])}
                    >
                      Todas as categorias
                    </button>
                    {catLoading && (
                      <p className="text-xs text-muted-foreground px-2 py-1.5">Carregando categorias...</p>
                    )}
                    {!catLoading && categorias.length === 0 && (
                      <p className="text-xs text-muted-foreground px-2 py-1.5">Nenhuma categoria disponível</p>
                    )}
                    {categorias.map(c => (
                      <label key={c} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted cursor-pointer">
                        <Checkbox
                          checked={cats.includes(c)}
                          onCheckedChange={() =>
                            setCats(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c])
                          }
                        />
                        <span className="text-xs">{c}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">Horário</label>
              <Select value={turno} onValueChange={(v) => setTurno(v as any)} disabled={!temTurno}>
                <SelectTrigger className="w-[150px] h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Dia inteiro</SelectItem>
                  <SelectItem value="manha">Manhã (00:00–12:59)</SelectItem>
                  <SelectItem value="tarde">Tarde (13:00–23:59)</SelectItem>
                </SelectContent>
              </Select>
              {horaOk === false && (
                <p className="text-[10px] text-muted-foreground mt-1 max-w-[190px]">
                  O relatório desta loja não traz hora da venda.
                </p>
              )}
              {horaLoading && (
                <p className="text-[10px] text-muted-foreground mt-1 max-w-[190px]">
                  Carregando vendas por hora…
                </p>
              )}

            </div>


          </CardContent>
        </Card>


        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando dados da loja...</p>
        ) : rows.length === 0 ? (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">
            {erro || "Sem dados disponíveis para esta loja."}
          </CardContent></Card>

        ) : (
          <div className="space-y-6">
            <Card><CardContent className="p-0 overflow-x-auto">{renderBloco("FATURAMENTO", blocos.faturamento, "valor")}</CardContent></Card>
            <Card><CardContent className="p-0 overflow-x-auto">{renderBloco("LUCRO", blocos.lucro, "valor")}</CardContent></Card>
            <Card><CardContent className="p-0 overflow-x-auto">{renderBloco("MARGEM", margemMatriz, "margem")}</CardContent></Card>
            <Card><CardContent className="p-0 overflow-x-auto">{renderBloco("VOLUME", blocos.volume, "valor")}</CardContent></Card>
          </div>
        )}
      </div>
    </ClientLayout>
  );
};

export default AnaliseAnual;
