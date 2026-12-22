// Resultado de vendas de uma campanha do Overpricing: le na loja a venda por produto (consulta
// overpricing_vendas da ponte) na campanha e nos mesmos dias das 4 semanas anteriores, e compara.
import { useEffect, useState } from "react";
import { BarChart3, Download } from "lucide-react";
import * as XLSX from "xlsx";
import { chamarRelatorio, pick } from "@/lib/vrReport";
import { salvarWorkbook } from "@/lib/exportBranding";
import { fmtMargem } from "@/lib/formatoMargem";
import { SEMANAS_BASE, calcularResultado, periodosBase, type Periodo, type Resultado, type VendaDia } from "@/lib/overpricingResultado";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ItemTela { codigo: string; descricao: string | null; preco_original: number | string; preco_programado: number | string; preco_erp_antes: number | string | null }
interface Props { storeId: string; nome: string; inicio: string; fim: string; itens: ItemTela[] }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number, casas = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const sinal = (v: number) => `${v > 0 ? "+" : ""}${brl(v)}`;
const hojeBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export default function ResultadoCampanha({ storeId, nome, inicio, fim, itens }: Props) {
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [res, setRes] = useState<{ r: Resultado; base: Periodo[] } | null>(null);
  const [todos, setTodos] = useState(false);
  useEffect(() => { setRes(null); setErro(null); setTodos(false); }, [storeId, inicio, fim]);

  // So entram os produtos que o Hub de fato enviou ao VR (tem o preco lido antes do envio).
  const aplicados = itens.filter((i) => i.preco_erp_antes !== null && i.preco_erp_antes !== undefined);
  const comecou = inicio <= hojeBrasilia();

  const ler = async () => {
    setLendo(true); setErro(null);
    const campanha: Periodo = { inicio, fim };
    const base = periodosBase(campanha, SEMANAS_BASE);
    const vendas: VendaDia[] = [];
    for (const p of [campanha, ...base]) {
      // A campanha em andamento e relida na loja; periodo ja encerrado pode vir da leitura guardada.
      const r = await chamarRelatorio(storeId, "overpricing_vendas", { inicio: p.inicio, fim: p.fim }, { forcar: p.fim >= hojeBrasilia() });
      if (r.indisponivel) { setErro("A ponte desta loja ainda não tem a consulta overpricing_vendas instalada."); setLendo(false); return; }
      if (r.erro || r.offline) { setErro(`Não consegui ler as vendas de ${dataBr(p.inicio)} a ${dataBr(p.fim)} na loja: ${r.erro ?? "sem conexão"}.`); setLendo(false); return; }
      for (const l of r.dados) {
        const codigo = String(pick(l, "codigo") ?? "").trim();
        const data = String(pick(l, "data") ?? "").slice(0, 10);
        if (!codigo || !data) continue;
        vendas.push({ codigo, data, quantidade: Number(pick(l, "quantidade")) || 0, valor: Number(pick(l, "valor")) || 0, custo: Number(pick(l, "custo")) || 0 });
      }
    }
    setRes({
      r: calcularResultado(aplicados.map((i) => ({ codigo: String(i.codigo), descricao: i.descricao, preco_original: Number(i.preco_erp_antes), preco_programado: Number(i.preco_programado) })), vendas, campanha, base),
      base,
    });
    setLendo(false);
  };

  const exportar = () => {
    if (!res) return;
    const linhas = res.r.linhas.map((l) => ({
      "Código": l.codigo, "Descrição": l.descricao ?? "", "Preço original": l.precoOriginal, "Preço da campanha": l.precoProgramado,
      "Qtd. na campanha": l.qtdCampanha, "Qtd. média antes": l.qtdBase, "Variação da qtd. %": l.variacaoQtdPct,
      "Venda na campanha": l.valorCampanha, "Venda média antes": l.valorBase, "Ganho de preço": l.ganhoPreco, "Efeito do volume": l.efeitoVolume,
      "Lucro na campanha": l.lucroCampanha, "Lucro médio antes": l.lucroBase,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Resultado");
    salvarWorkbook(wb, `Overpricing resultado ${nome}`, [["Vigência", `${dataBr(inicio)} a ${dataBr(fim)}`], ["Comparação", `mesmos dias das ${SEMANAS_BASE} semanas anteriores`]]);
  };

  if (!comecou || !aplicados.length) return null;
  const t = res?.r.total;
  const margem = (lucro: number, venda: number) => (venda > 0 ? fmtMargem((lucro / venda) * 100) : "—");
  const visiveis = res ? (todos ? res.r.linhas : res.r.linhas.filter((l) => l.qtdCampanha > 0 || l.qtdBase > 0).slice(0, 30)) : [];

  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium">Resultado de vendas</div>
          <div className="text-xs text-muted-foreground">
            {aplicados.length} produtos enviados ao VR · {dataBr(inicio)} a {dataBr(fim)} comparado com os mesmos dias das {SEMANAS_BASE} semanas anteriores
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={lendo} onClick={ler}><BarChart3 className="mr-2 h-4 w-4" /> {lendo ? "Lendo as vendas…" : res ? "Atualizar" : "Calcular resultado"}</Button>
          {res && <Button variant="outline" size="sm" onClick={exportar}><Download className="mr-2 h-4 w-4" /> Excel</Button>}
        </div>
      </div>
      {erro && <div className="text-sm text-destructive">{erro}</div>}
      {res && t && (
        <>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-3"><div className="text-xs text-muted-foreground">Ganho de preço</div><div className="text-lg font-semibold">{sinal(t.ganhoPreco)}</div><div className="text-xs text-muted-foreground">o que entrou acima do preço original no que foi vendido</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Venda desses produtos</div><div className="text-lg font-semibold">{brl(t.valorCampanha)}</div><div className="text-xs text-muted-foreground">média antes {brl(t.valorBase)} ({sinal(t.valorCampanha - t.valorBase)})</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Quantidade vendida</div><div className="text-lg font-semibold">{num(t.qtdCampanha)}</div><div className="text-xs text-muted-foreground">média antes {num(t.qtdBase)}{t.qtdBase > 0 ? ` (${num((t.qtdCampanha / t.qtdBase - 1) * 100, 1)}%)` : ""}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Lucro bruto</div><div className="text-lg font-semibold">{brl(t.lucroCampanha)}</div><div className="text-xs text-muted-foreground">margem {margem(t.lucroCampanha, t.valorCampanha)} · antes {brl(t.lucroBase)} ({margem(t.lucroBase, t.valorBase)})</div></Card>
          </div>
          <div className="text-xs text-muted-foreground">
            {t.comVenda} de {t.produtos} produtos venderam na campanha. Média feita com {res.r.periodosComVenda} de {SEMANAS_BASE} períodos anteriores ({res.base.map((p) => `${dataBr(p.inicio)}–${dataBr(p.fim)}`).join(", ")}).
            {" "}A comparação é com semanas comuns: datas como Natal e Réveillon mudam a venda por si só, então o ganho de preço é o número mais firme.
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">Código</th><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Original</th><th className="p-2 text-right">Campanha</th>
                  <th className="p-2 text-right">Qtd.</th><th className="p-2 text-right">Qtd. antes</th><th className="p-2 text-right">Var. qtd.</th>
                  <th className="p-2 text-right">Venda</th><th className="p-2 text-right">Venda antes</th><th className="p-2 text-right">Ganho de preço</th><th className="p-2 text-right">Efeito do volume</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.codigo} className="border-t border-border">
                    <td className="p-2">{l.codigo}</td>
                    <td className="max-w-[260px] truncate p-2" title={l.descricao ?? ""}>{l.descricao}</td>
                    <td className="p-2 text-right">{brl(l.precoOriginal)}</td><td className="p-2 text-right">{brl(l.precoProgramado)}</td>
                    <td className="p-2 text-right">{num(l.qtdCampanha, l.qtdCampanha % 1 ? 3 : 0)}</td><td className="p-2 text-right">{num(l.qtdBase, 1)}</td>
                    <td className="p-2 text-right">{l.variacaoQtdPct === null ? "—" : `${num(l.variacaoQtdPct, 1)}%`}</td>
                    <td className="p-2 text-right">{brl(l.valorCampanha)}</td><td className="p-2 text-right">{brl(l.valorBase)}</td>
                    <td className="p-2 text-right font-medium">{sinal(l.ganhoPreco)}</td><td className="p-2 text-right">{sinal(l.efeitoVolume)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!todos && res.r.linhas.length > visiveis.length && <Button variant="ghost" size="sm" onClick={() => setTodos(true)}>Mostrar os {res.r.linhas.length} produtos</Button>}
        </>
      )}
    </Card>
  );
}
