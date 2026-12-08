import { useMemo, useState } from "react";
import { Download, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { analisarCotacao } from "@/lib/cotacao/analise";
import type { Convite, ItemCotacao, Preco } from "@/lib/cotacao/tipos";
import { brl, numero } from "@/lib/cotacao/util";

export default function AnaliseCotacao({ titulo, itens, convites, precos }: { titulo: string; itens: ItemCotacao[]; convites: Convite[]; precos: Preco[] }) {
  const [soDivergentes, setSoDivergentes] = useState(false);
  const fornecedores = useMemo(() => convites.map((c) => ({ convite_id: c.id, nome: c.fornecedor?.nome ?? "Fornecedor" })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [convites]);
  const analise = useMemo(() => analisarCotacao(itens.map((i) => ({ id: i.id, descricao: i.descricao, quantidade: Number(i.quantidade) })), fornecedores, precos.map((p) => ({ ...p, preco: Number(p.preco) }))), [itens, fornecedores, precos]);
  const nome = (id: string) => fornecedores.find((f) => f.convite_id === id)?.nome ?? "—";
  const porItem = new Map(analise.porItem.map((r) => [r.item_id, r]));
  const { geral } = analise;
  const maxGanhos = Math.max(1, ...analise.porFornecedor.map((f) => f.itensGanhos));
  const linhas = itens.filter((i) => !soDivergentes || porItem.get(i.id)?.menor === null);

  async function exportar() {
    const XLSX = await import("xlsx");
    const livro = XLSX.utils.book_new();
    const produto = itens.map((i) => {
      const r = porItem.get(i.id)!;
      const linha: Record<string, string | number | null> = { "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "Quantidade": Number(i.quantidade) };
      for (const f of fornecedores) linha[f.nome] = r.precos.get(f.convite_id) ?? null;
      linha["Vencedor"] = r.vencedores.map(nome).join(" / ") || "Sem cotação";
      linha["Menor preço"] = r.menor; linha["Total no vencedor"] = r.menor === null ? null : Math.round(r.menor * Number(i.quantidade) * 100) / 100;
      return linha;
    });
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(produto), "Por produto");
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(analise.porFornecedor.map((f) => ({ "Fornecedor": f.nome, "Produtos cotados": f.itensCotados, "Produtos ganhos": f.itensGanhos, "Ganhos em empate": f.itensEmpatados, "Cotou tudo": f.cotouTudo ? "Sim" : "Não", "Total cotado": f.totalCotado, "Valor dos ganhos": f.valorGanho }))), "Por fornecedor");
    const pedido = itens.flatMap((i) => {
      const r = porItem.get(i.id)!;
      return r.menor === null ? [] : [{ "Fornecedor": nome(r.vencedores[0]), "Empate com": r.vencedores.slice(1).map(nome).join(" / "), "Código": i.codigo, "EAN": i.ean, "Descrição": i.descricao, "Quantidade": Number(i.quantidade), "Preço": r.menor, "Total": Math.round(r.menor * Number(i.quantidade) * 100) / 100 }];
    }).sort((a, b) => a["Fornecedor"].localeCompare(b["Fornecedor"], "pt-BR") || a["Descrição"].localeCompare(b["Descrição"], "pt-BR"));
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(pedido), "Pedido por vencedor");
    XLSX.writeFile(livro, `analise-cotacao-${titulo.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60)}.xlsx`);
  }

  if (!precos.length) return <Card className="p-10 text-center text-sm text-muted-foreground">Nenhum fornecedor informou preço ainda. A análise aparece assim que o primeiro salvar.</Card>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Ganhou mais produtos</div>
          <div className="mt-1 flex items-center gap-2 text-lg font-bold"><Trophy className="h-4 w-4 text-warning" />{geral.maisItens?.nome ?? "—"}</div>
          {geral.maisItens && <div className="text-xs text-muted-foreground">{geral.maisItens.itensGanhos} de {geral.itens} produtos · {brl(geral.maisItens.valorGanho)}</div>}
        </Card>
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Menor total (cotou todos os produtos)</div>
          <div className="mt-1 text-lg font-bold">{geral.menorTotal?.nome ?? "Ninguém cotou tudo"}</div>
          {geral.menorTotal && <div className="text-xs text-muted-foreground">{brl(geral.menorTotal.totalCotado)} comprando tudo dele</div>}
        </Card>
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Comprando cada produto do vencedor</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{brl(geral.totalMelhorCombinacao)}</div>
          {geral.economiaDividindo !== null && <div className="text-xs text-muted-foreground">{brl(geral.economiaDividindo)} a menos que comprar tudo do menor total</div>}
        </Card>
        <Card className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Produtos com preço</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{geral.itensCotados} de {geral.itens}</div>
          <div className={`text-xs ${geral.itensSemCotacao ? "text-destructive" : "text-muted-foreground"}`}>{geral.itensSemCotacao ? `${geral.itensSemCotacao} sem nenhuma cotação` : "Todos cotados"}</div>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <h3 className="text-sm font-semibold">Resultado por fornecedor</h3>
        <div className="space-y-2">
          {analise.porFornecedor.map((f) => (
            <div key={f.convite_id} className="grid grid-cols-[minmax(110px,220px)_1fr] items-center gap-3 text-xs">
              <div className="truncate font-medium" title={f.nome}>{f.nome}</div>
              <div className="flex items-center gap-2">
                <div className="h-5 rounded-sm bg-primary" style={{ width: `${(f.itensGanhos / maxGanhos) * 70}%`, minWidth: f.itensGanhos ? 4 : 0 }} />
                <span className="whitespace-nowrap tabular-nums font-semibold">{f.itensGanhos} {f.itensGanhos === 1 ? "ganho" : "ganhos"}</span>
                <span className="whitespace-nowrap text-muted-foreground">· cotou {f.itensCotados} de {geral.itens}{f.itensEmpatados ? ` · ${f.itensEmpatados} em empate` : ""} · ganhos {brl(f.valorGanho)}{f.cotouTudo ? ` · total ${brl(f.totalCotado)}` : ""}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
          <h3 className="text-sm font-semibold">Vencedor por produto</h3>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2"><Switch id="so-sem" checked={soDivergentes} onCheckedChange={setSoDivergentes} /><Label htmlFor="so-sem" className="text-xs">Só produtos sem cotação</Label></div>
            <Button size="sm" variant="outline" onClick={() => void exportar()}><Download className="w-4 h-4 mr-2" />Baixar análise (.xlsx)</Button>
          </div>
        </div>
        {!linhas.length ? <div className="p-8 text-center text-sm text-muted-foreground">Nenhum produto neste filtro.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Produto</th>
                  <th className="px-3 py-2 text-right font-medium">Qtd.</th>
                  {fornecedores.map((f) => <th key={f.convite_id} className="px-3 py-2 text-right font-medium whitespace-nowrap">{f.nome}</th>)}
                  <th className="px-3 py-2 text-left font-medium">Vencedor</th>
                  <th className="px-3 py-2 text-right font-medium whitespace-nowrap" title="Diferença entre o menor e o segundo menor preço">Vantagem</th>
                  <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Total no vencedor</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((i) => {
                  const r = porItem.get(i.id)!;
                  return (
                    <tr key={i.id} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2 min-w-[220px]"><div className="font-medium">{i.descricao}</div><div className="text-muted-foreground">{[i.codigo, i.ean].filter(Boolean).join(" · ")}</div></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{numero(Number(i.quantidade))} {i.unidade}</td>
                      {fornecedores.map((f) => {
                        const p = r.precos.get(f.convite_id);
                        const venceu = r.vencedores.includes(f.convite_id);
                        return <td key={f.convite_id} className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${venceu ? "bg-success/10 font-bold text-success" : ""}`}>{p === undefined ? <span className="text-muted-foreground">—</span> : brl(p)}</td>;
                      })}
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.menor === null ? <Badge variant="outline" className="text-destructive border-destructive/30">Sem cotação</Badge>
                          : <>{r.vencedores.map(nome).join(" / ")}{r.empate && <Badge variant="outline" className="ml-2">Empate</Badge>}</>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.menor !== null && r.segundo !== null ? `${brl(r.segundo - r.menor)} (${(((r.segundo - r.menor) / r.segundo) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)` : "—"}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.menor === null ? "—" : brl(r.menor * Number(i.quantidade))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
