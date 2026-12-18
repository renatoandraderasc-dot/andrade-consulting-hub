import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, Search, TrendingUp } from "lucide-react";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { useDepartamentosPermitidos } from "@/hooks/useDepartamentosPermitidos";
import { salvarWorkbook } from "@/lib/exportBranding";
import { CHAVE_IMPORTACAO, proximoFimDeSemana, type PacoteImportacao } from "@/lib/overpricing";
import { saveSelectedStore } from "@/lib/selectedStore";
import {
  DIAS_OPCOES, NIVEIS, PARAMETROS_PADRAO, STATUS_FDS, calcularFds, estaSelecionada, selecionadasParaEnvio, exportarFds, filtrarFds,
  normalizarFds, resumirFds, type FiltrosFds, type Nivel, type ParametrosFds,
} from "@/lib/margens";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AvisoRelatorio, Cartoes, FiltroMulti, POR_PAGINA, Paginacao, brl, dataHoraBr, inteiro, pct, useRelatorioMargem } from "./comum";

const seloStatus = (s: string) =>
  s === "Entra" ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-400"
    : s === "Avaliar" ? "bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-400"
      : "bg-muted text-muted-foreground border-border";

const filtrosIniciais: FiltrosFds = { busca: "", departamentos: [], niveis: [], status: [] };
const numero = (v: string) => { const n = Number(v.replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export default function FimDeSemanaTab({ storeId, nomeLoja, ativa }: { storeId: string; nomeLoja: string; ativa: boolean }) {
  const { permiteDept } = useDepartamentosPermitidos();
  const navigate = useNavigate();
  const [dias, setDias] = useState<number>(90);
  const extras = useMemo(() => ({ dias }), [dias]);
  const rel = useRelatorioMargem(storeId, "margem_fim_de_semana", extras, ativa);

  // Parâmetros só em memória: mudam a tabela na hora, sem nova consulta.
  const [parametros, setParametros] = useState<ParametrosFds>(PARAMETROS_PADRAO);
  const [filtros, setFiltros] = useState(filtrosIniciais);
  const [manuais, setManuais] = useState<Map<string, boolean>>(new Map());
  const [pagina, setPagina] = useState(1);

  useEffect(() => { setFiltros(filtrosIniciais); }, [storeId]);
  useEffect(() => { setManuais(new Map()); }, [rel.dados]);
  useEffect(() => { setPagina(1); }, [filtros, rel.dados]);

  const itens = useMemo(() => (rel.dados ? normalizarFds(rel.dados).filter((i) => permiteDept(i.departamento)) : null), [rel.dados, permiteDept]);
  const linhas = useMemo(() => (itens ?? []).map((i) => calcularFds(i, parametros)), [itens, parametros]);
  const subcurvas = useMemo(() => [...new Set(linhas.map((i) => i.curva).filter((c) => c.length === 2))].sort(), [linhas]);
  const departamentos = useMemo(() => [...new Set(linhas.map((i) => i.departamento))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);
  const filtrados = useMemo(() => filtrarFds(linhas, filtros), [linhas, filtros]);
  // Só conta como selecionado o que está marcado nos departamentos deixados no filtro.
  const selecionadas = useMemo(() => selecionadasParaEnvio(linhas, manuais, filtros.departamentos), [linhas, manuais, filtros.departamentos]);
  const resumo = useMemo(() => resumirFds(selecionadas, dias), [selecionadas, dias]);
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const visiveis = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const marcar = (uid: string, v: boolean) => setManuais((m) => new Map(m).set(uid, v));
  const todosMarcados = filtrados.length > 0 && filtrados.every((l) => estaSelecionada(l, manuais));
  const marcarTodos = (v: boolean) => setManuais((m) => { const n = new Map(m); for (const l of filtrados) n.set(l.uid, v); return n; });
  const setPontos = (nivel: Nivel, v: string) => setParametros((p) => ({ ...p, pontos: { ...p.pontos, [nivel]: numero(v) } }));

  // Leva os selecionados, com o preco de fim de semana calculado aqui, para a Nova Programacao do Overpricing.
  const programaveis = useMemo(() => selecionadas.filter((l) => /^\d{1,9}$/.test(l.codigo) && l.precoAtual !== null && l.precoAtual > 0 && l.precoFds !== null && l.precoFds > l.precoAtual), [selecionadas]);
  const programar = () => {
    if (!programaveis.length) return;
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const pacote: PacoteImportacao = {
      storeId, nome: "Fim de semana", origem: `Margens › Fim de semana (${dias} dias)`, ...proximoFimDeSemana(hoje),
      itens: programaveis.map((l) => ({
        codigo: l.codigo, ean: l.ean, descricao: l.descricao, m1: l.departamento, m2: "", m3: "", custo: l.custo,
        precoAtual: l.precoAtual as number, precoProgramado: l.precoFds as number, precoRetorno: null, emOferta: l.emOferta,
      })),
    };
    sessionStorage.setItem(CHAVE_IMPORTACAO, JSON.stringify(pacote));
    saveSelectedStore(storeId);
    navigate("/precificacao/overpricing");
  };

  const exportar = () => {
    if (!selecionadas.length) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportarFds(selecionadas));
    ws["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 48 }, { wch: 12 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws, "Fim de semana");
    salvarWorkbook(wb, `Preços de fim de semana ${nomeLoja}`, [
      ["Período analisado", `${dias} dias`],
      ["Pontos por nível", NIVEIS.map((n) => `${n}: ${parametros.pontos[n].toLocaleString("pt-BR")}`).join(" · ")],
      ["% máximo vendido em oferta", `${parametros.maxOferta.toLocaleString("pt-BR")}%`],
    ]);
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Período de vendas</Label>
            <Select value={String(dias)} onValueChange={(v) => setDias(Number(v))}>
              <SelectTrigger className="h-9 w-[130px]" aria-label="Período de vendas"><SelectValue /></SelectTrigger>
              <SelectContent>{DIAS_OPCOES.map((d) => <SelectItem key={d} value={String(d)}>{d} dias</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {NIVEIS.map((n) => (
            <div key={n} className="space-y-1">
              <Label htmlFor={`fds-pontos-${n}`} className="text-xs text-muted-foreground">Pontos na margem — nível {n}</Label>
              <Input id={`fds-pontos-${n}`} type="number" step="0.5" className="h-9 w-[150px]" value={parametros.pontos[n]} onChange={(e) => setPontos(n, e.target.value)} />
            </div>
          ))}
          <div className="space-y-1">
            <Label htmlFor="fds-max-oferta" className="text-xs text-muted-foreground">% máximo vendido em oferta</Label>
            <Input id="fds-max-oferta" type="number" step="1" className="h-9 w-[170px]" value={parametros.maxOferta} onChange={(e) => setParametros((p) => ({ ...p, maxOferta: numero(e.target.value) }))} />
          </div>
          <Button onClick={() => rel.atualizar()} disabled={rel.carregando || !storeId}>
            <RefreshCw className={`mr-2 h-4 w-4 ${rel.carregando ? "animate-spin" : ""}`} />
            {rel.carregando ? "Consultando…" : "Atualizar"}
          </Button>
        </div>
        {rel.em && <p className="mt-2 text-xs text-muted-foreground">{rel.salvo ? "Leitura salva em" : "Consultado em"} {dataHoraBr(rel.em)}</p>}
      </Card>

      {rel.aviso && <AvisoRelatorio texto={rel.aviso} />}
      {rel.carregando && !itens && <Skeleton className="h-64 w-full" />}

      {itens && (
        <>
          <Cartoes itens={[
            ["Itens selecionados", resumo.itens.toLocaleString("pt-BR")],
            ["Ganho estimado por fim de semana", brl(resumo.ganho)],
            ["Aumento médio de preço", pct(resumo.aumentoMedio)],
          ]} />

          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="fds-busca" className="text-xs text-muted-foreground">Busca</Label>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input id="fds-busca" className="h-9 w-[260px] pl-8" placeholder="Descrição, código ou código de barras" value={filtros.busca} onChange={(e) => setFiltros((f) => ({ ...f, busca: e.target.value }))} />
                </div>
              </div>
              <FiltroMulti rotulo="Departamento" opcoes={departamentos} valor={filtros.departamentos} aoMudar={(v) => setFiltros((f) => ({ ...f, departamentos: v }))} largura="w-[220px]" />
              <FiltroMulti rotulo="Curva" opcoes={[...NIVEIS, ...subcurvas]} valor={filtros.niveis} aoMudar={(v) => setFiltros((f) => ({ ...f, niveis: v }))} largura="w-[150px]" />
              <FiltroMulti rotulo="Status" opcoes={[...STATUS_FDS]} valor={filtros.status} aoMudar={(v) => setFiltros((f) => ({ ...f, status: v }))} />
            </div>
          </Card>

          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
              <p className="text-sm text-muted-foreground">
                {filtrados.length.toLocaleString("pt-BR")} de {linhas.length.toLocaleString("pt-BR")} itens · {selecionadas.length.toLocaleString("pt-BR")} selecionados
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={exportar} disabled={selecionadas.length === 0}>
                  <Download className="mr-2 h-4 w-4" /> Exportar lista do fim de semana
                </Button>
                <Button size="sm" onClick={programar} disabled={programaveis.length === 0} title="Só vão os selecionados com preço de fim de semana maior que o atual">
                  <TrendingUp className="mr-2 h-4 w-4" /> Programar no Overpricing ({programaveis.length.toLocaleString("pt-BR")})
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left">
                    <th className="px-2 py-2"><Checkbox checked={todosMarcados} onCheckedChange={(v) => marcarTodos(v === true)} aria-label="Selecionar todos os itens filtrados" /></th>
                    {["Código", "Código de barras", "Descrição", "Departamento", "Curva"].map((c) => <th key={c} className="px-2 py-2 font-semibold whitespace-nowrap">{c}</th>)}
                    {["Vendas", "Dias com venda", "% vendido em oferta", "Custo", "Preço atual", "Margem atual", "Margem fim de semana", "Preço fim de semana", "Diferença"].map((c) => <th key={c} className="px-2 py-2 text-right font-semibold whitespace-nowrap">{c}</th>)}
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.length === 0 && (
                    <tr><td colSpan={16} className="p-6 text-center text-sm text-muted-foreground">
                      {linhas.length === 0 ? "O relatório não devolveu itens para este período." : "Nenhum item nos filtros escolhidos."}
                    </td></tr>
                  )}
                  {visiveis.map((l) => (
                    <tr key={l.uid} className="border-b border-border/60 hover:bg-muted/40">
                      <td className="px-2 py-1.5"><Checkbox checked={estaSelecionada(l, manuais)} onCheckedChange={(v) => marcar(l.uid, v === true)} aria-label={`Selecionar ${l.descricao}`} /></td>
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{l.codigo}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-muted-foreground">{l.ean || "—"}</td>
                      <td className="px-2 py-1.5 min-w-[220px] font-medium">{l.descricao}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.departamento}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.curva || "—"}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.vendas)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{inteiro(l.diasComVenda)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(l.pctVendasEmOferta)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.custo)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.precoAtual)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(l.margemVendaAtual)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{pct(l.margemFds)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{brl(l.precoFds)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {brl(l.diferenca)}{l.diferencaPct !== null && <span className="ml-1 text-muted-foreground">({pct(l.diferencaPct)})</span>}
                      </td>
                      <td className="px-2 py-1.5"><Badge variant="outline" className={`whitespace-nowrap ${seloStatus(l.status)}`}>{l.status}</Badge></td>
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
