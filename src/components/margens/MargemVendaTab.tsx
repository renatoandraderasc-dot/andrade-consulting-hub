import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import * as XLSX from "xlsx";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { salvarWorkbook } from "@/lib/exportBranding";
import {
  SITUACOES, exportarMargemVenda, filtrarMargemVenda, normalizarMargemVenda, resumirMargemVenda,
  type FiltrosMargemVenda,
} from "@/lib/margens";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { AvisoRelatorio, Cartoes, FiltroMulti, POR_PAGINA, Paginacao, brl, dataBr, dataHoraBr, pct, useRelatorioMargem } from "./comum";

const seloSituacao = (s: string) =>
  s === "OK" ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-400"
    : s === "EM OFERTA" ? "bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-400"
      : s === "CUSTO ZERADO" || s === "MARGEM NEGATIVA" ? "bg-destructive/15 text-destructive border-destructive/30"
        : "bg-muted text-muted-foreground border-border";

const filtrosIniciais: FiltrosMargemVenda = { busca: "", departamentos: [], situacoes: [] };

export default function MargemVendaTab({ storeId, nomeLoja, ativa }: { storeId: string; nomeLoja: string; ativa: boolean }) {
  const { permiteDept } = useDepartamentosPermitidos();
  const rel = useRelatorioMargem(storeId, "margem_sobre_venda", {}, ativa);
  const [filtros, setFiltros] = useState(filtrosIniciais);
  const [pagina, setPagina] = useState(1);

  useEffect(() => { setFiltros(filtrosIniciais); }, [storeId]);
  useEffect(() => { setPagina(1); }, [filtros, rel.dados]);

  const itens = useMemo(() => (rel.dados ? normalizarMargemVenda(rel.dados).filter((i) => permiteDept(i.departamento)) : null), [rel.dados, permiteDept]);
  const departamentos = useMemo(() => [...new Set((itens ?? []).map((i) => i.departamento))].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);
  const situacoes = useMemo(() => [...new Set([...SITUACOES, ...(itens ?? []).map((i) => i.situacao).filter(Boolean)])], [itens]);
  const filtrados = useMemo(() => filtrarMargemVenda(itens ?? [], filtros), [itens, filtros]);
  const resumo = useMemo(() => resumirMargemVenda(filtrados), [filtrados]);
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const exportar = () => {
    if (!filtrados.length) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportarMargemVenda(filtrados)), "Margem sobre venda");
    salvarWorkbook(wb, `Margem sobre venda ${nomeLoja}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => rel.atualizar()} disabled={rel.carregando || !storeId}>
          <RefreshCw className={`mr-2 h-4 w-4 ${rel.carregando ? "animate-spin" : ""}`} />
          {rel.carregando ? "Consultando…" : "Atualizar"}
        </Button>
        {rel.em && <p className="text-xs text-muted-foreground">{rel.salvo ? "Leitura salva em" : "Consultado em"} {dataHoraBr(rel.em)}</p>}
      </div>

      {rel.aviso && <AvisoRelatorio texto={rel.aviso} />}
      {rel.carregando && !itens && <Skeleton className="h-64 w-full" />}

      {itens && (
        <>
          <Cartoes itens={[
            ["Itens", resumo.itens.toLocaleString("pt-BR")],
            ["Margem sobre venda média (itens OK)", pct(resumo.margemMedia)],
            ["Custo zerado", resumo.custoZerado.toLocaleString("pt-BR")],
            ["Margem negativa", resumo.margemNegativa.toLocaleString("pt-BR")],
          ]} />

          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="mv-busca" className="text-xs text-muted-foreground">Busca</Label>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input id="mv-busca" className="h-9 w-[260px] pl-8" placeholder="Descrição, código ou código de barras" value={filtros.busca} onChange={(e) => setFiltros((f) => ({ ...f, busca: e.target.value }))} />
                </div>
              </div>
              <FiltroMulti rotulo="Departamento" opcoes={departamentos} valor={filtros.departamentos} aoMudar={(v) => setFiltros((f) => ({ ...f, departamentos: v }))} largura="w-[220px]" />
              <FiltroMulti rotulo="Situação" opcoes={situacoes} valor={filtros.situacoes} aoMudar={(v) => setFiltros((f) => ({ ...f, situacoes: v }))} />
            </div>
          </Card>

          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
              <p className="text-sm text-muted-foreground">{filtrados.length.toLocaleString("pt-BR")} de {itens.length.toLocaleString("pt-BR")} itens</p>
              <Button variant="outline" size="sm" onClick={exportar} disabled={filtrados.length === 0}>
                <Download className="mr-2 h-4 w-4" /> Exportar Excel
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left">
                    {["Loja", "Código", "Código de barras", "Descrição", "Departamento"].map((c) => <th key={c} className="px-2 py-2 font-semibold whitespace-nowrap">{c}</th>)}
                    {["Custo", "Preço de venda", "Margem cadastrada", "Markup vigente"].map((c) => <th key={c} className="px-2 py-2 text-right font-semibold whitespace-nowrap">{c}</th>)}
                    <th className="bg-primary/10 px-2 py-2 text-right font-bold whitespace-nowrap text-primary">Margem s/ venda vigente</th>
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Em oferta</th>
                    <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">Preço de oferta</th>
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Última venda</th>
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.length === 0 && (
                    <tr><td colSpan={14} className="p-6 text-center text-sm text-muted-foreground">
                      {itens.length === 0 ? "O relatório não devolveu itens." : "Nenhum item nos filtros escolhidos."}
                    </td></tr>
                  )}
                  {visiveis.map((i) => (
                    <tr key={i.uid} className="border-b border-border/60 hover:bg-muted/40">
                      <td className="px-2 py-1.5 whitespace-nowrap">{i.loja || "—"}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{i.codigo}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-muted-foreground">{i.ean || "—"}</td>
                      <td className="px-2 py-1.5 min-w-[220px] font-medium">{i.descricao}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{i.departamento}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.custo)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.precoVenda)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(i.margemCadastrada)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(i.markupVigente)}</td>
                      <td className="bg-primary/10 px-2 py-1.5 text-right text-sm font-bold tabular-nums text-primary">{pct(i.margemVendaVigente)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{i.emOferta ? "SIM" : "NÃO"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(i.precoOferta)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{dataBr(i.ultimaVenda)}</td>
                      <td className="px-2 py-1.5"><Badge variant="outline" className={`whitespace-nowrap ${seloSituacao(i.situacao)}`}>{i.situacao || "—"}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Paginacao pagina={pagina} total={totalPaginas} aoMudar={setPagina} />
          </Card>
        </>
      )}
    </div>
  );
}
