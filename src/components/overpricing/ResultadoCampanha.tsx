// Resultado de vendas de uma campanha do Overpricing: le na loja a venda por produto e os cupons
// (consultas overpricing_vendas e overpricing_cupons da ponte) na campanha e no mesmo fim de semana
// do mes nos 3 meses anteriores, e mostra graficos, resumo e a lista por produto.
import { useEffect, useState } from "react";
import { BarChart3, Download } from "lucide-react";
import * as XLSX from "xlsx";
import { chamarRelatorio, pick } from "@/lib/vrReport";
import { salvarWorkbook } from "@/lib/exportBranding";
import { fmtMargem } from "@/lib/formatoMargem";
import { MESES_BASE, calcularResultado, periodosComparacao, resumoEmTexto, type PeriodoNomeado, type Resultado, type ResumoPeriodo, type VendaDia } from "@/lib/overpricingResultado";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ItemTela { codigo: string; descricao: string | null; preco_original: number | string; preco_programado: number | string; preco_erp_antes: number | string | null }
interface Props { storeId: string; nome: string; inicio: string; fim: string; itens: ItemTela[] }

const LOTE_CUPONS = 400; // codigos por leitura de cupons (cabe com folga no endereco da consulta)
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number, casas = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const sinal = (v: number) => `${v > 0 ? "+" : ""}${brl(v)}`;
const hojeBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Barras horizontais, uma por periodo, com o valor escrito ao lado da barra. */
function Barras({ titulo, linhas, valor, texto, nota }: { titulo: string; linhas: ResumoPeriodo[]; valor: (r: ResumoPeriodo) => number | null; texto: (v: number) => string; nota?: string }) {
  const max = Math.max(1, ...linhas.map((l) => valor(l) ?? 0));
  return (
    <Card className="space-y-2 p-3">
      <div className="text-sm font-medium">{titulo}</div>
      {linhas.map((l) => {
        const v = valor(l);
        return (
          <div key={l.periodo.inicio} className="grid grid-cols-[minmax(0,12.5rem)_1fr] items-center gap-2 text-xs">
            <div className={`truncate ${l.periodo.campanha ? "font-semibold" : "text-muted-foreground"}`} title={l.periodo.rotulo}>{l.periodo.campanha ? "Campanha · " : ""}{l.periodo.curto}</div>
            <div className="flex items-center gap-2">
              <div className={`h-5 rounded-sm ${l.periodo.campanha ? "bg-primary" : "bg-muted-foreground/40"}`} style={{ width: `${v === null ? 0 : Math.max(1, (v / max) * 78)}%` }} />
              <span className={`whitespace-nowrap ${l.periodo.campanha ? "font-semibold" : ""}`}>{v === null ? "—" : texto(v)}</span>
            </div>
          </div>
        );
      })}
      {nota && <div className="text-xs text-muted-foreground">{nota}</div>}
    </Card>
  );
}

export default function ResultadoCampanha({ storeId, nome, inicio, fim, itens }: Props) {
  const [lendo, setLendo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);
  const [todos, setTodos] = useState(false);
  useEffect(() => { setRes(null); setErro(null); setAviso(null); setTodos(false); }, [storeId, inicio, fim]);

  // So entram os produtos que o Hub de fato enviou ao VR (tem o preco lido antes do envio).
  const aplicados = itens.filter((i) => i.preco_erp_antes !== null && i.preco_erp_antes !== undefined);
  const comecou = inicio <= hojeBrasilia();

  /** `reler` = botao Atualizar: busca tudo de novo na loja, sem usar leitura guardada. */
  const ler = async (reler = false) => {
    setErro(null); setAviso(null);
    const periodos: PeriodoNomeado[] = periodosComparacao({ inicio, fim }, MESES_BASE);
    const codigos = aplicados.map((i) => String(i.codigo));
    const vendas: VendaDia[] = [];
    const cupons: (number | null)[] = [];
    let semCupons = false;
    for (const p of periodos) {
      // A campanha em andamento e relida na loja; periodo ja encerrado pode vir da leitura guardada.
      const forcar = p.fim >= hojeBrasilia();
      setLendo(`Lendo as vendas: ${p.rotulo}…`);
      let r = await chamarRelatorio(storeId, "overpricing_vendas", { inicio: p.inicio, fim: p.fim }, { forcar: forcar || reler });
      // Leitura guardada feita com a versao antiga da consulta (sem a coluna do custo): le de novo na loja.
      if (!forcar && !reler && !r.erro && !r.offline && !r.indisponivel && r.dados.length && r.dados.every((l) => pick(l, "valor_custo_atual") === undefined)) {
        r = await chamarRelatorio(storeId, "overpricing_vendas", { inicio: p.inicio, fim: p.fim }, { forcar: true });
      }
      if (r.indisponivel) { setErro("A ponte desta loja ainda não tem a consulta overpricing_vendas instalada."); setLendo(null); return; }
      if (r.erro || r.offline) { setErro(`Não consegui ler as vendas de ${p.rotulo} na loja: ${r.erro ?? "sem conexão"}.`); setLendo(null); return; }
      for (const l of r.dados) {
        const codigo = String(pick(l, "codigo") ?? "").trim();
        const data = String(pick(l, "data") ?? "").slice(0, 10);
        if (!codigo || !data) continue;
        vendas.push({ codigo, data, quantidade: Number(pick(l, "quantidade")) || 0, valor: Number(pick(l, "valor")) || 0, custo: Number(pick(l, "custo")) || 0, valorCustoAtual: Number(pick(l, "valor_custo_atual")) || 0 });
      }
      // Cupons: lidos em partes e contados sem repetir (um cupom pode ter produtos de partes diferentes).
      if (semCupons) { cupons.push(null); continue; }
      setLendo(`Contando os cupons: ${p.rotulo}…`);
      const vistos = new Set<string>();
      for (let k = 0; k < codigos.length && !semCupons; k += LOTE_CUPONS) {
        const c = await chamarRelatorio(storeId, "overpricing_cupons", { inicio: p.inicio, fim: p.fim, itens: codigos.slice(k, k + LOTE_CUPONS).join(",") }, { forcar: forcar || reler });
        if (c.indisponivel || c.erro || c.offline) { semCupons = true; setAviso(c.indisponivel ? "A ponte desta loja ainda não tem a consulta overpricing_cupons: o resultado saiu sem a quantidade de cupons." : `Não consegui contar os cupons (${c.erro ?? "sem conexão"}): o resultado saiu sem essa parte.`); break; }
        for (const l of c.dados) { const id = String(pick(l, "cupom") ?? "").trim(); if (id) vistos.add(id); }
      }
      cupons.push(semCupons ? null : vistos.size);
    }
    setRes(calcularResultado(
      aplicados.map((i) => ({ codigo: String(i.codigo), descricao: i.descricao, preco_original: Number(i.preco_erp_antes), preco_programado: Number(i.preco_programado) })),
      vendas, periodos, semCupons ? [] : cupons,
    ));
    setLendo(null);
  };

  const exportar = () => {
    if (!res) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(res.periodos.map((p) => ({
      "Período": `${p.periodo.campanha ? "Campanha - " : ""}${p.periodo.rotulo}`, "Volume": p.quantidade, "Faturamento": p.faturamento, "Lucro bruto": p.lucro,
      "Margem %": p.margemPct, "Mix (produtos vendidos)": p.mix, "Cupons": p.cupons,
    }))), "Comparação");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumoEmTexto(res).map((t) => ({ "Resumo": t }))), "Resumo");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(res.produtos.map((l) => {
      const linha: Record<string, string | number | null> = { "Código": l.codigo, "Descrição": l.descricao ?? "", "Preço original": l.precoOriginal, "Preço da campanha": l.precoProgramado, "Ganho de preço": l.ganhoPreco, "Variação da qtd. %": l.variacaoQtdPct };
      res.periodos.forEach((p, k) => { linha[`Qtd. ${p.periodo.rotulo}`] = l.quantidades[k]; linha[`Venda ${p.periodo.rotulo}`] = l.faturamentos[k]; });
      return linha;
    })), "Produtos");
    salvarWorkbook(wb, `Overpricing resultado ${nome}`, [["Comparação", `mesmo período do mês nos ${MESES_BASE} meses anteriores`]]);
  };

  if (!comecou || !aplicados.length) return null;
  const camp = res?.periodos.find((p) => p.periodo.campanha);
  const iCamp = res ? res.periodos.findIndex((p) => p.periodo.campanha) : 0;
  const visiveis = res ? (todos ? res.produtos : res.produtos.filter((l) => l.quantidades.some((q) => q > 0)).slice(0, 30)) : [];
  const dif = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : ""}${num((a / b - 1) * 100, 1)}% contra a média` : "sem comparação");

  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium">Resultado de vendas</div>
          <div className="text-xs text-muted-foreground">{aplicados.length} produtos enviados ao VR · {res ? `${res.periodos[0].periodo.rotulo}, comparado com o mesmo período de cada um dos ${MESES_BASE} meses anteriores` : `comparação com o mesmo período do mês nos ${MESES_BASE} meses anteriores`}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={!!lendo} onClick={() => ler(!!res)}><BarChart3 className="mr-2 h-4 w-4" /> {lendo ? "Lendo…" : res ? "Atualizar" : "Calcular resultado"}</Button>
          {res && <Button variant="outline" size="sm" onClick={exportar}><Download className="mr-2 h-4 w-4" /> Excel</Button>}
        </div>
      </div>
      {lendo && <div className="text-xs text-muted-foreground">{lendo}</div>}
      {erro && <div className="text-sm text-destructive">{erro}</div>}
      {aviso && <div className="text-xs text-amber-600 dark:text-amber-400">{aviso}</div>}
      {res && camp && (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card className="p-3"><div className="text-xs text-muted-foreground">Ganho de preço</div><div className="text-lg font-semibold">{sinal(res.ganhoPreco)}</div><div className="text-xs text-muted-foreground">acima do preço original</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Faturamento</div><div className="text-lg font-semibold">{brl(camp.faturamento)}</div><div className="text-xs text-muted-foreground">{dif(camp.faturamento, res.media.faturamento)}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Volume</div><div className="text-lg font-semibold">{num(camp.quantidade)}</div><div className="text-xs text-muted-foreground">{dif(camp.quantidade, res.media.quantidade)}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Margem</div><div className="text-lg font-semibold">{camp.margemPct === null ? "—" : fmtMargem(camp.margemPct)}</div><div className="text-xs text-muted-foreground">média {res.media.margemPct === null ? "—" : fmtMargem(res.media.margemPct)}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Mix vendido</div><div className="text-lg font-semibold">{num(camp.mix)}</div><div className="text-xs text-muted-foreground">média {num(res.media.mix)} produtos</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Cupons</div><div className="text-lg font-semibold">{camp.cupons === null ? "—" : num(camp.cupons)}</div><div className="text-xs text-muted-foreground">{res.media.cupons === null ? "sem leitura" : `média ${num(res.media.cupons)}`}</div></Card>
          </div>
          <div className="grid gap-2 lg:grid-cols-2">
            <Barras titulo="Faturamento desses produtos" linhas={res.periodos} valor={(r) => r.faturamento} texto={brl} />
            <Barras titulo="Volume vendido (unidades)" linhas={res.periodos} valor={(r) => r.quantidade} texto={(v) => num(v)} />
            <Barras titulo="Margem dos produtos vendidos" linhas={res.periodos} valor={(r) => r.margemPct} texto={(v) => fmtMargem(v)}
              nota={camp.custoAtualPct > 20 ? `Em ${num(camp.custoAtualPct)}% da venda da campanha o cupom ainda não tinha custo gravado; foi usado o custo atual do cadastro.` : undefined} />
            <Barras titulo="Lucro bruto" linhas={res.periodos} valor={(r) => r.lucro} texto={brl} />
            <Barras titulo="Mix vendido (produtos diferentes)" linhas={res.periodos} valor={(r) => r.mix} texto={(v) => num(v)} />
            <Barras titulo="Cupons com esses produtos" linhas={res.periodos} valor={(r) => r.cupons} texto={(v) => num(v)} />
          </div>
          <Card className="space-y-1 p-3">
            <div className="text-sm font-medium">Resumo</div>
            <ul className="list-disc space-y-1 pl-5 text-sm">{resumoEmTexto(res).map((t, k) => <li key={k}>{t}</li>)}</ul>
          </Card>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">Código</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Original</th><th className="p-2 text-right">Campanha</th>
                  <th className="p-2 text-right">Qtd. na campanha</th><th className="p-2 text-right">Qtd. média antes</th><th className="p-2 text-right">Var. qtd.</th>
                  <th className="p-2 text-right">Venda na campanha</th><th className="p-2 text-right">Venda média antes</th><th className="p-2 text-right">Ganho de preço</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.codigo} className="border-t border-border">
                    <td className="p-2">{l.codigo}</td>
                    <td className="max-w-[260px] truncate p-2" title={l.descricao ?? ""}>{l.descricao}</td>
                    <td className="p-2 text-right">{brl(l.precoOriginal)}</td><td className="p-2 text-right">{brl(l.precoProgramado)}</td>
                    <td className="p-2 text-right">{num(l.quantidades[iCamp], l.quantidades[iCamp] % 1 ? 3 : 0)}</td><td className="p-2 text-right">{num(l.qtdMedia, 1)}</td>
                    <td className="p-2 text-right">{l.variacaoQtdPct === null ? "—" : `${num(l.variacaoQtdPct, 1)}%`}</td>
                    <td className="p-2 text-right">{brl(l.faturamentos[iCamp])}</td><td className="p-2 text-right">{brl(l.fatMedio)}</td>
                    <td className="p-2 text-right font-medium">{sinal(l.ganhoPreco)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!todos && res.produtos.length > visiveis.length && <Button variant="ghost" size="sm" onClick={() => setTodos(true)}>Mostrar os {res.produtos.length} produtos</Button>}
        </>
      )}
    </Card>
  );
}
