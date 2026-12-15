import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { chamarRelatorio, avisoRelatorio, pick, num } from "@/lib/vrReport";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChevronRight, ChevronDown, Pencil, X, RefreshCw, Loader2, Download, FileText } from "lucide-react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { salvarWorkbook } from "@/lib/exportBranding";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import type { Lancamento } from "./lancamentosTypes";
import {
  DRE_STRUCTURE_COMERCIAL, DRE_STRUCTURE_FINANCEIRO,
  calcularDRE, TIPOS_LANCAMENTO_V2, SUBCONTAS_V2,
  type DRENode,
} from "./contRedeStructure";

const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const anoAtual = new Date().getFullYear();
const anos = Array.from({ length: anoAtual - 2023 }, (_, i) => String(2024 + i));

const STORAGE_KEY_ANO = "controladoria_ano";

function getStoredAno(): number {
  const stored = sessionStorage.getItem(STORAGE_KEY_ANO);
  return stored ? Number(stored) : anoAtual;
}

interface Props {
  storeId: string;
  onGoClassificacao?: () => void;
}

const fmtCurrency = (v: number) => {
  const neg = v < 0;
  const abs = Math.abs(v);
  const str = abs.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return neg ? `(${str})` : str;
};
const fmtCompacto = (v: number) => {
  if (!v) return "—";
  const neg = v < 0;
  const str = Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  return neg ? `(${str})` : str;
};

const fmtExato = (v: number) => {
  if (!v) return "—";
  const str = Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? `(${str})` : str;
};

// Valor em milhares (R$ mil) com 1 casa: 1.234.567,89 -> 1.234,6
const fmtMil = (v: number) => {
  if (!v) return "—";
  const str = (Math.abs(v) / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return v < 0 ? `(${str})` : str;
};

type BasePct = "faturamento" | "arrecadacao" | "lucro";
const BASES: { key: BasePct; label: string; curto: string; dica: string }[] = [
  { key: "faturamento", label: "Faturamento", curto: "% Fat.", dica: "Percentual sobre o faturamento" },
  { key: "arrecadacao", label: "Arrecadação", curto: "% Arrec.", dica: "Faturamento − CMV" },
  { key: "lucro", label: "Lucro Líquido", curto: "% L. Líq.", dica: "Faturamento − Pagamento de fornecedores" },
];
const baseDoMapa = (mapa: Map<string, number> | undefined, base: BasePct) => {
  const fat = mapa?.get("faturamento") || 0;
  if (base === "arrecadacao") return fat - Math.abs(mapa?.get("cmv") || 0);
  if (base === "lucro") return fat - Math.abs(mapa?.get("pag_fornec") || 0);
  return fat;
};

const fmtDate = (d: string) => {
  try {
    return new Date(d + "T12:00:00").toLocaleDateString("pt-BR");
  } catch {
    return d;
  }
};

type VendaMes = { venda: number; cmv: number } | null;

const extrairVenda = (dados: any[]): VendaMes => {
  const venda = dados.reduce(
    (s, x) => s + num(pick(x, "receita_bruta", "faturamento", "total_vendido", "venda", "vendas", "valor_venda")), 0);
  let cmv = dados.reduce((s, x) => s + Math.abs(num(pick(x, "cmv", "custo", "custo_total"))), 0);
  if (cmv === 0) {
    const lucro = dados.reduce((s, x) => s + num(pick(x, "lucro", "lucro_bruto", "margem_valor")), 0);
    if (lucro !== 0 && venda !== 0) cmv = Math.abs(venda - lucro);
  }
  return venda === 0 && cmv === 0 ? null : { venda, cmv };
};

const RELS_VENDA = ["dre_periodo", "kpis_periodo", "vendas_secao_periodo", "vendas_dep_periodo"];

// Lê faturamento/CMV de um mês. Sem `forcar`, usa apenas o que já está salvo no banco.
async function lerVendaMes(storeId: string, ano: number, mes: number, preferido: string | null, forcar = false) {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(ano, mes, 0).toISOString().slice(0, 10);
  const candidatos = preferido ? [preferido, ...RELS_VENDA.filter((c) => c !== preferido)] : RELS_VENDA;

  if (!forcar) {
    for (const rel of candidatos) {
      const r = await chamarRelatorio(storeId, rel, { inicio, fim }, { apenasSalvos: true });
      const v = !avisoRelatorio(r) ? extrairVenda(r.dados) : null;
      if (v) return { valor: v, rel, aviso: null };
    }
    return { valor: null as VendaMes, rel: preferido, aviso: null };
  }

  let aviso: string | null = null;
  for (const rel of candidatos) {
    const r = await chamarRelatorio(storeId, rel, { inicio, fim }, { forcar: true });
    const av = avisoRelatorio(r);
    if (av) { aviso = av; continue; }
    const v = extrairVenda(r.dados);
    if (v) return { valor: v, rel, aviso: null };
  }
  return { valor: null as VendaMes, rel: preferido, aviso };
}

export const ContRedeTab = ({ storeId }: Props) => {
  const { user } = useAuth();
  const [ano, setAno] = useState(getStoredAno);
  const [modo, setModo] = useState<"comercial" | "financeiro">("comercial");
  const [storeName, setStoreName] = useState("");
  useEffect(() => {
    if (!storeId) { setStoreName(""); return; }
    supabase.from("stores").select("name").eq("id", storeId).maybeSingle()
      .then(({ data }) => setStoreName((data as any)?.name || ""));
  }, [storeId]);

  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [mapaVr, setMapaVr] = useState<Map<number, { tipo: string; subtipo: string }>>(new Map());
  const [loading, setLoading] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [basePct, setBasePct] = useState<BasePct>("faturamento");
  const [emMil, setEmMil] = useState(true);
  const [mostrarPct, setMostrarPct] = useState(true);
  const [rebuscarFechados, setRebuscarFechados] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [detailFilter, setDetailFilter] = useState<{ tipo: string; subtipo?: string } | null>(null);

  // Edit dialog
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingLancamento, setEditingLancamento] = useState<Lancamento | null>(null);
  const [editForm, setEditForm] = useState({
    data: "", tipo: "", subtipo: "", descricao: "", valor: "", observacao: "", status: "ativo",
  });

  useEffect(() => { sessionStorage.setItem(STORAGE_KEY_ANO, String(ano)); }, [ano]);

  // Meses exibidos: o ano todo (no ano corrente, até o mês atual)
  const mesesAno = useMemo(() => {
    const ate = ano === anoAtual ? new Date().getMonth() + 1 : ano < anoAtual ? 12 : 0;
    return Array.from({ length: ate }, (_, i) => i + 1);
  }, [ano]);

  // Filtro de meses: quais colunas aparecem na DRE (dados continuam do ano todo)
  const [mesesOff, setMesesOff] = useState<Set<number>>(new Set());
  useEffect(() => { setMesesOff(new Set()); }, [ano]);
  const mesesVisiveis = useMemo(() => mesesAno.filter(m => !mesesOff.has(m)), [mesesAno, mesesOff]);
  const toggleMes = (m: number) => setMesesOff(prev => {
    const next = new Set(prev);
    if (next.has(m)) { next.delete(m); return next; }
    next.add(m);
    // Não deixa esconder todos os meses
    if (mesesAno.every(x => next.has(x))) return prev;
    return next;
  });

  const fetchData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    const todos: any[] = [];
    const idsVistos = new Set<string>();
    for (let de = 0; ; de += 1000) {
      const { data } = await supabase
        .from("lancamentos")
        .select("*")
        .eq("store_id", storeId)
        .eq("competencia_ano", ano)
        .eq("status", "ativo")
        // Ordem estável por id: sem ela as páginas podem variar entre requisições
        // e somar um lançamento duas vezes (ou pular) no DRE.
        .order("id", { ascending: true })
        .range(de, de + 999);
      for (const l of data || []) {
        if (!idsVistos.has(l.id)) {
          idsVistos.add(l.id);
          todos.push(l);
        }
      }
      if (!data || data.length < 1000) break;
    }
    // De-para por tipo de pagamento (id_tipo): o da loja vence o padrão
    const { data: mapas } = await supabase
      .from("vr_lancamento_map")
      .select("store_id, id_tipo, tipo, subtipo")
      .or(`store_id.eq.${storeId},store_id.is.null`);
    const padrao = new Map<number, { tipo: string; subtipo: string }>();
    const daLoja = new Map<number, { tipo: string; subtipo: string }>();
    for (const m of (mapas as any[]) || []) {
      if (!m.tipo) continue;
      (m.store_id ? daLoja : padrao).set(Number(m.id_tipo), { tipo: m.tipo, subtipo: m.subtipo || "" });
    }
    setMapaVr(new Map([...padrao, ...daLoja]));
    setLancamentos(todos as Lancamento[]);
    setLoading(false);
  }, [storeId, ano]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Faturamento/CMV por mês (ao vivo no sistema da loja)
  const [vendas, setVendas] = useState<Record<number, VendaMes>>({});
  const [vendaErro, setVendaErro] = useState<string | null>(null);
  const [lendoVendas, setLendoVendas] = useState<string | null>(null);

  // Sem `forcar`: lê só o que está salvo no banco (sem consultar a loja).
  // Com `forcar` (botão Atualizar): consulta a loja apenas nos meses filtrados.
  const fetchVendas = useCallback(async (forcar = false, meses?: number[]) => {
    if (!storeId || !mesesAno.length) { setVendas({}); return; }
    const alvo = meses ?? mesesAno;
    const res: Record<number, VendaMes> = forcar ? { ...vendasRef.current } : {};
    let preferido: string | null = null;
    let aviso: string | null = null;
    for (const m of alvo) {
      if (forcar) setLendoVendas(`Lendo vendas de ${MESES_CURTOS[m - 1]}/${ano} no sistema da loja...`);
      const r = await lerVendaMes(storeId, ano, m, preferido, forcar);
      res[m] = r.valor;
      if (r.valor) preferido = r.rel;
      else aviso = r.aviso ?? aviso;
      if (forcar) setVendas({ ...res });
    }
    setVendas({ ...res });
    setLendoVendas(null);
    setVendaErro(Object.values(res).some(Boolean) ? null
      : forcar ? aviso ?? "o sistema da loja não retornou vendas"
      : "nenhuma venda salva ainda — clique em Atualizar");
  }, [storeId, ano, mesesAno]);

  const vendasRef = useRef<Record<number, VendaMes>>({});
  useEffect(() => { vendasRef.current = vendas; }, [vendas]);

  useEffect(() => { fetchVendas(); }, [fetchVendas]);

  // COMPRA DO MÊS = entrada de NF para revenda (histórico do módulo Compras)
  const [comprasNf, setComprasNf] = useState<Record<number, number>>({});
  useEffect(() => {
    if (!storeId) { setComprasNf({}); return; }
    let ativo = true;
    (async () => {
      const { data } = await supabase
        .from("compras_historico")
        .select("mes, compra")
        .eq("store_id", storeId)
        .eq("ano", ano);
      if (!ativo) return;
      const acc: Record<number, number> = {};
      for (const l of (data as any[]) || []) acc[l.mes] = (acc[l.mes] || 0) + Number(l.compra || 0);
      setComprasNf(acc);
    })();
    return () => { ativo = false; };
  }, [storeId, ano]);

  // Botão Atualizar: busca no sistema SOMENTE os meses filtrados.
  // Lançamentos editados ou incluídos manualmente nunca são sobrescritos.
  const atualizar = async () => {
    if (!storeId || !user) { toast.error("Selecione uma loja"); return; }
    if (!mesesVisiveis.length) return;
    // Meses fechados (antes do mês anterior) que já têm vendas e lançamentos
    // salvos não são consultados de novo, a menos que "Rebuscar meses fechados" esteja marcado.
    const hoje = new Date();
    const idx = (a: number, m: number) => a * 12 + (m - 1);
    const limite = idx(hoje.getFullYear(), hoje.getMonth() + 1) - 1;
    const temLanc = (m: number) => lancamentos.some(l => Number(String(l.data).slice(5, 7)) === m);
    const alvo = mesesVisiveis.filter(m =>
      rebuscarFechados || idx(ano, m) >= limite || !vendas[m] || !temLanc(m));
    const pulados = mesesVisiveis.length - alvo.length;
    if (!alvo.length) {
      toast.info("Esses meses já estão salvos. Marque “Rebuscar meses fechados” para buscar de novo.");
      return;
    }
    setAtualizando(true);
    let gravados = 0;
    let preservados = 0;
    const pendentes = new Set<string>();
    const falhas: string[] = [];
    for (const m of alvo) {
      setLendoVendas(`Lendo lançamentos de ${MESES_CURTOS[m - 1]}/${ano} no sistema da loja...`);
      const ini = `${ano}-${String(m).padStart(2, "0")}-01`;
      const fim = new Date(ano, m, 0).toISOString().slice(0, 10);
      const { data, error } = await supabase.functions.invoke("importar-lancamentos-vr", {
        body: { store_id: storeId, user_id: user.id, inicio: ini, fim },
      });
      const payload = data as any;
      if (error || payload?.erro) { falhas.push(MESES_CURTOS[m - 1]); continue; }
      gravados += Number(payload?.gravados ?? 0);
      for (const d of payload?.detalhe ?? []) preservados += Number(d?.preservados_manual ?? 0);
      for (const p of payload?.pendentes ?? []) pendentes.add(String(p?.id_tipo ?? p));
    }
    const nomes = alvo.map(m => MESES_CURTOS[m - 1]).join(", ") +
      (pulados ? ` · ${pulados} mês(es) fechado(s) usados do salvo` : "");
    if (falhas.length) toast.error(`Falha ao ler o sistema da loja em: ${falhas.join(", ")}`);
    toast.success(`${gravados} lançamento(s) atualizados (${nomes})` +
      (preservados ? ` · ${preservados} edição(ões) manual(is) preservada(s)` : "") +
      (pendentes.size ? ` · ${pendentes.size} tipo(s) de pagamento sem classificação` : ""));
    await fetchData();
    await fetchVendas(true, alvo);
    setAtualizando(false);
  };

  const structure = modo === "comercial" ? DRE_STRUCTURE_COMERCIAL : DRE_STRUCTURE_FINANCEIRO;

  // Classificação pelo tipo de pagamento (de-para), salvo edição manual
  const lancamentosClass = useMemo(() => lancamentos.map((l) => {
    const idTipo = (l as any).id_tipo;
    if ((l as any).classificacao_manual || idTipo === null || idTipo === undefined) return l;
    const cls = mapaVr.get(Number(idTipo));
    return cls ? { ...l, tipo: cls.tipo, subtipo: cls.subtipo } : l;
  }), [lancamentos, mapaVr]);

  // Deduplicação: mesmo Beneficiário + mesmo valor conta apenas 1 vez no DRE
  const beneficiarioDe = (l: Lancamento) =>
    (l.descricao || "—").split("·")[0].trim().toUpperCase();

  const duplicadosIds = useMemo(() => {
    const vistos = new Map<string, string>();
    const dups = new Set<string>();
    [...lancamentosClass]
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id.localeCompare(b.id)))
      .forEach(l => {
        const chave = l.origem_ref
          ? `REF|${l.origem}|${l.origem_ref}`
          : `${beneficiarioDe(l)}|${l.data}|${Number(l.valor).toFixed(2)}`;
        if (vistos.has(chave)) dups.add(l.id);
        else vistos.set(chave, l.id);
      });
    return dups;
  }, [lancamentosClass]);

  const lancamentosUnicos = useMemo(
    () => lancamentosClass.filter(l => !duplicadosIds.has(l.id)),
    [lancamentosClass, duplicadosIds],
  );

  const valorDuplicado = useMemo(
    () => lancamentosClass.filter(l => duplicadosIds.has(l.id)).reduce((s, l) => s + Number(l.valor), 0),
    [lancamentosClass, duplicadosIds],
  );

  // DRE de cada mês + total do ano
  const drePorMes = useMemo(() => {
    const porMes = new Map<number, Map<string, number>>();
    for (const m of mesesAno) {
      const overrides: Record<string, number> = {};
      const v = vendas[m];
      if (modo === "comercial" && v) {
        overrides.faturamento = v.venda;
        overrides.venda_bruta = v.venda;
        // Comercial apura o resultado pelo CMV do periodo
        overrides.cmv = v.cmv;
        overrides.cmv_merc = v.cmv;
      }
      // Entrada de NF para revenda (compras do mes) — informativa nas duas visoes
      const nf = comprasNf[m] ?? 0;
      overrides.compra_mes = nf;
      overrides.compra_fornec = nf;
      // No Financeiro o resultado e apurado pelo Pagamento de Fornecedores (nó "cmv"),
      // que vem dos proprios lancamentos de pagamento — sem override.


      const doMes = lancamentosUnicos.filter(l => Number(l.competencia_mes) === m);
      porMes.set(m, calcularDRE(structure, doMes.map(l => ({
        tipo: l.tipo, subtipo: l.subtipo, valor: Number(l.valor),
      })), overrides));
    }
    const total = new Map<string, number>();
    for (const m of mesesVisiveis) {
      const mapa = porMes.get(m);
      if (!mapa) continue;
      for (const [k, v] of mapa) total.set(k, (total.get(k) || 0) + v);
    }
    return { porMes, total };
  }, [lancamentosUnicos, structure, modo, vendas, comprasNf, mesesAno, mesesVisiveis]);

  const faturamentoAno = drePorMes.total.get("faturamento") || 0;

  const toggle = (id: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleRowClick = (node: DRENode) => {
    if (node.isGroup) toggle(node.id);
    if (node.tipo) setDetailFilter({ tipo: node.tipo });
  };

  const handleChildClick = (tipo: string, subtipo: string) => {
    setDetailFilter({ tipo, subtipo });
  };

  const filteredLancamentos = detailFilter
    ? lancamentosClass.filter(l => {
        if (l.tipo !== detailFilter.tipo) return false;
        if (detailFilter.subtipo && l.subtipo !== detailFilter.subtipo) return false;
        return true;
      })
    : [];

  const openEditDialog = (l: Lancamento) => {
    setEditingLancamento(l);
    setEditForm({
      data: l.data,
      tipo: l.tipo,
      subtipo: l.subtipo,
      descricao: l.descricao || "",
      valor: String(l.valor),
      observacao: l.observacao || "",
      status: l.status,
    });
    setEditDialogOpen(true);
  };

  const isVr = (l: Lancamento | null) => (l as any)?.origem === "VR";

  const handleSaveEdit = async () => {
    if (!editingLancamento) return;
    const vr = isVr(editingLancamento);
    const payload: any = {
      tipo: editForm.tipo,
      subtipo: editForm.subtipo,
      descricao: editForm.descricao || null,
      observacao: editForm.observacao || null,
      status: editForm.status,
      classificacao_manual: true,
      updated_at: new Date().toISOString(),
    };
    if (!vr) {
      payload.data = editForm.data;
      payload.valor = Number(editForm.valor);
    }
    const { error } = await supabase
      .from("lancamentos")
      .update(payload)
      .eq("id", editingLancamento.id);

    if (error) { toast.error("Erro ao atualizar"); return; }
    toast.success("Lançamento atualizado");
    setEditDialogOpen(false);
    setEditingLancamento(null);
    fetchData();
  };

  const subcontas = SUBCONTAS_V2[editForm.tipo] || [];

  const isSectionHeader = (name: string) => /^\d/.test(name);

  // ===== Exportação (Excel e PDF) =====
  // Monta as mesmas linhas da tela: conta, valor de cada mês e total do ano.
  const linhasExport = useCallback(() => {
    const linhas: { conta: string; valores: number[]; total: number; nivel: number }[] = [];
    for (const node of structure) {
      linhas.push({
        conta: node.name,
        valores: mesesVisiveis.map(m => drePorMes.porMes.get(m)?.get(node.id) || 0),
        total: drePorMes.total.get(node.id) || 0,
        nivel: 0,
      });
      if (node.isGroup && node.children) {
        for (const child of node.children) {
          linhas.push({
            conta: `   ${child.name}`,
            valores: mesesVisiveis.map(m => drePorMes.porMes.get(m)?.get(child.id) || 0),
            total: drePorMes.total.get(child.id) || 0,
            nivel: 1,
          });
        }
      }
    }
    return linhas;
  }, [structure, mesesVisiveis, drePorMes]);

  const tituloExport = `DRE ${modo === "comercial" ? "Comercial" : "Financeiro"} ${ano}`;

  const exportarExcel = () => {
    const linhas = linhasExport().map(l => {
      const linha: Record<string, string | number> = { Conta: l.conta };
      mesesVisiveis.forEach((m, i) => { linha[MESES_CURTOS[m - 1]] = Math.round(l.valores[i] * 100) / 100; });
      linha["Total"] = Math.round(l.total * 100) / 100;
      return linha;
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "DRE");
    salvarWorkbook(wb, tituloExport, [["Loja", storeName || "—"], ["Ano", String(ano)]]);
  };

  const exportarPdf = () => {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(14);
    doc.text(tituloExport, 40, 40);
    doc.setFontSize(9);
    doc.text(`${storeName || ""} · exportado em ${new Date().toLocaleString("pt-BR")}`, 40, 56);
    const head = [["Conta", ...mesesVisiveis.map(m => MESES_CURTOS[m - 1]), "Total"]];
    const body = linhasExport().map(l => [
      l.conta,
      ...l.valores.map(v => fmtCompacto(v)),
      fmtCompacto(l.total),
    ]);
    autoTable(doc, {
      head, body, startY: 70, styles: { fontSize: 7, cellPadding: 2 },
      headStyles: { fillColor: [23, 37, 84] },
      columnStyles: { 0: { cellWidth: 150, halign: "left" } },
      bodyStyles: { halign: "right" },
      didParseCell: (d: any) => { if (d.column.index === 0) d.cell.styles.halign = "left"; },
    });
    doc.save(`${tituloExport.replace(/\s+/g, "-")}.pdf`);
  };

  // Tela compacta: "R$" mostra reais inteiros (centavos ficam na dica e nas exportações).
  const fmtValor = emMil ? fmtMil : fmtCompacto;
  const nMeses = mesesVisiveis.length;
  const contaPct = nMeses > 8 ? 21 : 26;
  const colunas = `${contaPct}% repeat(${nMeses}, minmax(0,1fr)) minmax(0,1.25fr)`;
  // A fonte acompanha a largura disponível para que todos os meses caibam sem rolagem lateral.
  const larguraEm = emMil ? 4.8 : 6.7;
  const fonte = `clamp(8px, ${(((100 - contaPct) / (nMeses + 1.25)) / larguraEm).toFixed(3)}cqw, 12.5px)`;

  const pctStr = (v: number, base: number) =>
    base !== 0
      ? `${((v / Math.abs(base)) * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
      : "—";

  // Valor em cima e participação embaixo; a base é escolhida no seletor
  // (Faturamento, Arrecadação ou Lucro Líquido) e vale para todas as linhas.
  const celula = (v: number, base: number, total = false) => (
    <div
      title={v ? `${fmtCurrency(v)} · ${pctStr(v, base)}` : undefined}
      className={`min-w-0 overflow-hidden whitespace-nowrap border-l border-border/50 px-[0.35em] py-[0.15em] text-right tabular-nums leading-[1.1] ${total ? "bg-muted/50 font-semibold" : ""} ${v < 0 ? "text-destructive" : ""}`}
    >
      <div>{fmtValor(v)}</div>
      {mostrarPct && (
        <div className="text-[0.8em] font-normal text-muted-foreground">{v ? pctStr(v, base) : "\u00a0"}</div>
      )}
    </div>
  );

  const celulas = (id: string) => (
    <>
      {mesesVisiveis.map(m => {
        const mapaMes = drePorMes.porMes.get(m);
        return <div key={m} className="contents">{celula(mapaMes?.get(id) || 0, baseDoMapa(mapaMes, basePct))}</div>;
      })}
      {celula(drePorMes.total.get(id) || 0, baseDoMapa(drePorMes.total, basePct), true)}
    </>
  );

  const gruposIds = useMemo(() => structure.filter(n => n.isGroup).map(n => n.id), [structure]);
  const tudoAberto = gruposIds.length > 0 && gruposIds.every(id => expanded.has(id));

  const renderNode = (node: DRENode) => {
    const isExpanded = expanded.has(node.id);
    const isActive = !!node.tipo && detailFilter?.tipo === node.tipo && !detailFilter?.subtipo;
    const isSection = (node.isGroup || !!node.calcPctOf) && isSectionHeader(node.name);

    return (
      <div key={node.id}>
        <div
          style={{ gridTemplateColumns: colunas }}
          className={`grid items-stretch border-b border-border/60 transition-colors hover:bg-secondary/10
            ${node.isResult ? "bg-primary/10 font-bold" : isSection ? "bg-muted/30 font-semibold" : ""}
            ${node.isGroup ? "cursor-pointer" : ""}
            ${isActive ? "shadow-[inset_2px_0_0_hsl(var(--primary))]" : ""}
          `}
          onClick={() => node.isGroup ? handleRowClick(node) : null}
        >
          <div className="flex min-w-0 items-center gap-1 px-2 py-[0.15em]" title={node.name}>
            {node.isGroup
              ? (isExpanded ? <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" /> : <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />)
              : <span className="w-3 shrink-0" />}
            <span className="truncate text-[11px] leading-tight">{node.name}</span>
          </div>
          {celulas(node.id)}
        </div>

        {node.isGroup && isExpanded && node.children?.map(child => {
          const isChildActive = !!detailFilter && detailFilter.tipo === child.tipo && detailFilter?.subtipo === child.subtipo;
          return (
            <div
              key={child.id}
              style={{ gridTemplateColumns: colunas }}
              className={`grid items-stretch border-b border-border/30 cursor-pointer text-foreground/80 transition-colors hover:bg-secondary/10
                ${isChildActive ? "bg-primary/5 shadow-[inset_2px_0_0_hsl(var(--primary))]" : ""}
              `}
              onClick={() => child.tipo && child.subtipo && handleChildClick(child.tipo, child.subtipo)}
            >
              <div className="flex min-w-0 items-center py-[0.15em] pl-7 pr-2" title={child.name}><span className="truncate text-[11px] leading-tight">{child.name}</span></div>
              {celulas(child.id)}
            </div>
          );
        })}
      </div>
    );
  };

  const segmento = (ativo: boolean) =>
    `h-7 px-2.5 text-xs font-medium transition-colors first:rounded-l-md last:rounded-r-md ${
      ativo ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"
    }`;

  return (
    <div className="space-y-3">
      {/* Barra de controles */}
      <div className="rounded-lg border border-border bg-card px-3 py-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-foreground mr-1">Cont Rede</h2>
          <Select value={String(ano)} onValueChange={v => setAno(Number(v))}>
            <SelectTrigger className="h-7 w-[78px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {anos.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </SelectContent>
          </Select>

          <div className="inline-flex rounded-md border border-border divide-x divide-border">
            <button className={segmento(modo === "comercial")} onClick={() => setModo("comercial")}>Comercial</button>
            <button className={segmento(modo === "financeiro")} onClick={() => setModo("financeiro")}>Financeiro</button>
          </div>

          <div className="inline-flex rounded-md border border-border divide-x divide-border" title="Base do percentual">
            {BASES.map(b => (
              <button key={b.key} title={b.dica} className={segmento(basePct === b.key)} onClick={() => setBasePct(b.key)}>
                {b.curto}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-md border border-border divide-x divide-border">
            <button className={segmento(emMil)} onClick={() => setEmMil(true)}>R$ mil</button>
            <button className={segmento(!emMil)} onClick={() => setEmMil(false)} title="Valores em reais (centavos na dica e nas exportações)">R$</button>
          </div>

          <label className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={mostrarPct} onChange={e => setMostrarPct(e.target.checked)} />
            Mostrar %
          </label>

          <div className="ml-auto flex items-center gap-1.5">
            <label
              className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer"
              title="Meses fechados já salvos não são consultados de novo, a menos que esta opção esteja marcada"
            >
              <input type="checkbox" checked={rebuscarFechados} onChange={e => setRebuscarFechados(e.target.checked)} />
              Rebuscar fechados
            </label>
            <Button
              size="sm" className="h-7 px-2.5 text-xs" onClick={atualizar} disabled={atualizando || !storeId}
              title="Busca no sistema da loja só os meses selecionados; edições manuais são preservadas"
            >
              {atualizando ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1.5" />}
              {atualizando ? "Atualizando..." : "Atualizar"}
            </Button>
            <Button variant="outline" size="sm" className="h-7 px-2 text-xs gap-1" onClick={exportarExcel}>
              <Download className="h-3.5 w-3.5" /> Excel
            </Button>
            <Button variant="outline" size="sm" className="h-7 px-2 text-xs gap-1" onClick={exportarPdf}>
              <FileText className="h-3.5 w-3.5" /> PDF
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-muted-foreground mr-1">Meses</span>
          {mesesAno.map(m => {
            const ativo = !mesesOff.has(m);
            return (
              <button
                key={m}
                onClick={() => toggleMes(m)}
                aria-pressed={ativo}
                title={ativo ? `Ocultar ${MESES_CURTOS[m - 1]}` : `Mostrar ${MESES_CURTOS[m - 1]}`}
                className={`h-6 rounded border px-1.5 text-[11px] font-medium transition-colors ${
                  ativo
                    ? "bg-primary/10 border-primary/40 text-primary"
                    : "bg-muted/30 border-transparent text-muted-foreground hover:bg-muted/60"
                }`}
              >
                {MESES_CURTOS[m - 1]}
              </button>
            );
          })}
          <button
            onClick={() => setMesesOff(new Set())}
            className="h-6 px-1.5 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
          >
            Todos
          </button>
          <button
            onClick={() => setExpanded(tudoAberto ? new Set() : new Set(gruposIds))}
            className="h-6 px-1.5 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
          >
            {tudoAberto ? "Recolher contas" : "Expandir contas"}
          </button>
          <span className="ml-auto text-[11px] text-muted-foreground">
            {loading
              ? "Carregando dados..."
              : lendoVendas ?? (modo === "comercial" && vendaErro
                ? `Vendas do sistema indisponíveis — ${vendaErro}; usando lançamentos.`
                : "Dados salvos no banco · clique em uma conta para ver os lançamentos")}
          </span>
        </div>
      </div>

      {duplicadosIds.size > 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-1.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{duplicadosIds.size} lançamento(s) duplicado(s)</span>
          {" "}— mesmo beneficiário e valor: só 1 é somado. Total ignorado: {fmtCurrency(valorDuplicado)}.
        </p>
      )}

      {!loading && lancamentos.length === 0 && (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-1.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Nenhum lançamento em {ano}.</span>
          {" "}Clique em Atualizar para buscar os lançamentos no sistema da loja.
        </p>
      )}

      {/* DRE */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="max-h-[78vh] overflow-y-auto overflow-x-auto md:overflow-x-hidden">
          <div className="w-full min-w-[640px]" style={{ containerType: "inline-size" }}>
            <div style={{ fontSize: fonte }}>
              <div
                style={{ gridTemplateColumns: colunas }}
                className="grid items-stretch sticky top-0 z-20 bg-primary text-primary-foreground font-semibold uppercase tracking-wide"
              >
                <div className="px-2 py-1 text-[10px]">
                  {modo === "comercial" ? "DRE Comercial" : "DRE Financeiro"} {ano}
                  <span className="normal-case font-normal opacity-80"> · {emMil ? "R$ mil" : "R$"}</span>
                </div>
                {mesesVisiveis.map(m => (
                  <div key={m} className="border-l border-primary-foreground/20 px-[0.35em] py-1 text-right text-[0.9em]">
                    {MESES_CURTOS[m - 1]}
                  </div>
                ))}
                <div className="border-l border-primary-foreground/20 px-[0.35em] py-1 text-right text-[0.9em]">Total</div>
              </div>
              {structure.map(renderNode)}
            </div>
          </div>
        </div>
      </div>

      {/* Detail Panel */}
      {detailFilter && (
        <Card className="bg-card border-border overflow-hidden">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">
                  Lançamentos: {detailFilter.tipo}
                  {detailFilter.subtipo && ` → ${detailFilter.subtipo}`}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {filteredLancamentos.length} lançamento(s) — clique para editar
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setDetailFilter(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Beneficiário</TableHead>
                  <TableHead>Subtipo</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right w-[60px]">Ação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLancamentos.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                      Nenhum lançamento nesta categoria
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLancamentos.map(l => {
                    const dup = duplicadosIds.has(l.id);
                    return (
                    <TableRow key={l.id} className={`cursor-pointer hover:bg-muted/30 ${dup ? "opacity-60" : ""}`} onClick={() => openEditDialog(l)}>
                      <TableCell className="text-sm font-medium">
                        <span className="inline-flex items-center gap-2">
                          {l.descricao || "—"}
                          {isVr(l) && (
                            <span className="text-[10px] uppercase tracking-wide border border-border text-muted-foreground px-1.5 py-0.5 rounded">
                              VR
                            </span>
                          )}
                          {dup && (
                            <span className="text-[10px] uppercase tracking-wide border border-amber-500/50 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded">
                              Duplicado · não somado
                            </span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs bg-secondary/20 text-secondary-foreground px-2 py-0.5 rounded-full">
                          {l.subtipo}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">{fmtDate(l.data)}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{fmtCurrency(Number(l.valor))}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); openEditDialog(l); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );})
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Editar Lançamento</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Data</Label>
                <Input type="date" value={editForm.data} disabled={isVr(editingLancamento)} onChange={e => setEditForm(p => ({ ...p, data: e.target.value }))} />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={editForm.status} onValueChange={v => setEditForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ativo">Ativo</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                    <SelectItem value="cancelado">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={editForm.tipo} onValueChange={v => setEditForm(p => ({ ...p, tipo: v, subtipo: (SUBCONTAS_V2[v] || [])[0] || "" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS_LANCAMENTO_V2.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Subconta</Label>
              <Select value={editForm.subtipo} onValueChange={v => setEditForm(p => ({ ...p, subtipo: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {subcontas.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Valor (R$)</Label>
              <Input type="number" step="0.01" value={editForm.valor} disabled={isVr(editingLancamento)} onChange={e => setEditForm(p => ({ ...p, valor: e.target.value }))} />
              {isVr(editingLancamento) && (
                <p className="text-xs text-muted-foreground mt-1">
                  Lançamento importado do VR: data e valor são sobrescritos a cada importação e não podem ser editados.
                </p>
              )}
            </div>
            <div>
              <Label>Descrição / Beneficiário</Label>
              <Input value={editForm.descricao} onChange={e => setEditForm(p => ({ ...p, descricao: e.target.value }))} />
            </div>
            <div>
              <Label>Observação</Label>
              <Textarea value={editForm.observacao} onChange={e => setEditForm(p => ({ ...p, observacao: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveEdit}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
