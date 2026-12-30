import { useEffect, useRef, useState } from "react";
import { Download, Save, Square } from "lucide-react";
import * as XLSX from "xlsx";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { salvarWorkbook } from "@/lib/exportBranding";
import type { LojaSimples } from "@/lib/lojasPermitidas";
import { linhasPosicao, nomeAba, resumirPosicao, type ItemPosicao, type ResumoPosicao } from "@/lib/inventarioPosicao";
import { carregarPosicaoGuardada, guardarPosicao, lerPosicaoDaLoja, lojasParaPosicao, posicoesGuardadas, type LojaPosicao } from "@/lib/inventarioPosicaoDados";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const dataHoraBr = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const diaAnterior = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

type Situacao = "aguardando" | "lendo" | "guardada" | "ja_guardada" | "so_excel" | "falhou";
interface Linha { situacao: Situacao; resumo?: ResumoPosicao; lidoEm?: string; erro?: string }
const ROTULO: Record<Situacao, string> = {
  aguardando: "Ainda não guardada", lendo: "Lendo o estoque na loja…", guardada: "Guardada no Hub", ja_guardada: "Já estava guardada",
  so_excel: "Lida, mas não guardada no Hub", falhou: "Não foi lida",
};
const COR: Record<Situacao, string> = {
  aguardando: "text-muted-foreground", lendo: "text-sky-600 dark:text-sky-400", guardada: "text-emerald-600 dark:text-emerald-400",
  ja_guardada: "text-emerald-600 dark:text-emerald-400", so_excel: "text-amber-600 dark:text-amber-400", falhou: "text-destructive",
};

interface Props { lojas: LojaSimples[]; userId: string | null | undefined; hoje: string }

/**
 * Lê o estoque de agora de todas as lojas (consulta estoque_atual, que toda ponte já tem) e guarda uma
 * cópia por loja e data. Só consulta as lojas quando o botão é clicado.
 */
export default function PosicaoLojasCard({ lojas, userId, hoje }: Props) {
  const [data, setData] = useState(hoje);
  const [substituir, setSubstituir] = useState(false);
  const [lista, setLista] = useState<LojaPosicao[]>([]);
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [semTabela, setSemTabela] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const parar = useRef(false);
  const carga = useRef(0);
  // Itens lidos nesta sessão, por loja: servem ao Excel mesmo quando o Hub não pôde guardar.
  const memoria = useRef(new Map<string, ItemPosicao[]>());

  const chaveLojas = lojas.map((l) => l.id).join(",");
  useEffect(() => {
    const id = ++carga.current;
    memoria.current = new Map();
    (async () => {
      const ls = await lojasParaPosicao(lojas);
      const g = await posicoesGuardadas(data);
      if (id !== carga.current) return;
      setLista(ls); setSemTabela(g.semTabela);
      setLinhas(Object.fromEntries(ls.map((l) => {
        const s = g.porLoja.get(l.id);
        return [l.id, s ? { situacao: "ja_guardada", resumo: s.resumo, lidoEm: s.lidoEm } : { situacao: "aguardando" }] as [string, Linha];
      })));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chaveLojas resume a lista de lojas
  }, [chaveLojas, data]);

  const marcar = (id: string, l: Linha) => setLinhas((a) => ({ ...a, [id]: l }));

  const executar = async () => {
    if (rodando || !lista.length) return;
    parar.current = false; setRodando(true);
    const g = await posicoesGuardadas(data);
    setSemTabela(g.semTabela);
    for (const loja of lista) {
      if (parar.current) break;
      const salva = g.porLoja.get(loja.id);
      if (salva && !substituir) { marcar(loja.id, { situacao: "ja_guardada", resumo: salva.resumo, lidoEm: salva.lidoEm }); continue; }
      marcar(loja.id, { situacao: "lendo" });
      const r = await lerPosicaoDaLoja(loja);
      if ("erro" in r) {
        // A posição que já estava guardada continua valendo quando a nova leitura falha.
        marcar(loja.id, salva ? { situacao: "ja_guardada", resumo: salva.resumo, lidoEm: salva.lidoEm, erro: `nova leitura falhou: ${r.erro}` } : { situacao: "falhou", erro: r.erro });
        continue;
      }
      memoria.current.set(loja.id, r.itens);
      const resumo = resumirPosicao(r.itens);
      if (g.semTabela) { marcar(loja.id, { situacao: "so_excel", resumo, lidoEm: r.lidoEm }); continue; }
      const s = await guardarPosicao(loja.id, data, r.itens, r.lidoEm, userId, substituir);
      marcar(loja.id, "erro" in s ? { situacao: "so_excel", resumo, lidoEm: r.lidoEm, erro: s.erro } : { situacao: "guardada", resumo, lidoEm: r.lidoEm });
    }
    setRodando(false);
  };

  const comPosicao = lista.filter((l) => ["guardada", "ja_guardada", "so_excel"].includes(linhas[l.id]?.situacao ?? ""));
  const naoGuardadas = lista.filter((l) => linhas[l.id]?.situacao === "so_excel").length;
  const falhas = lista.filter((l) => linhas[l.id]?.situacao === "falhou").length;
  const valorTotal = comPosicao.reduce((s, l) => s + (linhas[l.id]?.resumo?.valor ?? 0), 0);

  const baixar = async () => {
    if (!comPosicao.length || baixando) return;
    setBaixando(true);
    try {
      const wb = XLSX.utils.book_new();
      const usados = new Set<string>(["resumo"]);
      const aba = (nome: string, dados: Record<string, unknown>[], larguras: number[]) => {
        const ws = XLSX.utils.json_to_sheet(dados.length ? dados : [{ "Sem itens": "" }]);
        ws["!cols"] = larguras.map((wch) => ({ wch }));
        XLSX.utils.book_append_sheet(wb, ws, nome);
      };
      const porLoja: [LojaPosicao, ItemPosicao[]][] = [];
      for (const l of comPosicao) porLoja.push([l, memoria.current.get(l.id) ?? await carregarPosicaoGuardada(l.id, data)]);
      aba("Resumo", lista.map((l) => {
        const x = linhas[l.id];
        return {
          "Loja": l.name, "Situação": x ? ROTULO[x.situacao] : "", "Lido em": x?.lidoEm ? dataHoraBr(x.lidoEm) : "",
          "Itens com saldo": x?.resumo?.itens ?? "", "Com saldo negativo": x?.resumo?.negativos ?? "", "Sem custo": x?.resumo?.semCusto ?? "",
          "Valor do estoque": x?.resumo?.valor ?? "", "Observação": x?.erro ?? "",
        };
      }), [36, 30, 18, 16, 18, 12, 18, 60]);
      for (const [l, itens] of porLoja) aba(nomeAba(l.name, usados), linhasPosicao(itens), [12, 16, 48, 26, 12, 14, 14]);
      salvarWorkbook(wb, `Posição de estoque ${dataBr(data)}`, [
        ["Posição de", dataBr(data)],
        ["Lojas com posição", `${comPosicao.length} de ${lista.length}`],
        ["Valor do estoque (saldo positivo com custo)", brl(valorTotal)],
        ["Origem", "Consulta estoque_atual de cada loja, lida no momento em que o botão foi clicado"],
      ]);
    } finally { setBaixando(false); }
  };

  if (!lista.length) return null;
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">Guardar a posição de estoque de todas as lojas</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Lê o estoque de agora de cada loja, em qualquer sistema, e guarda uma cópia que não muda mais. Clique no dia do inventário, depois do fechamento: o que fica guardado é o saldo do momento do clique. Traz quantidade e custo por produto; NCM, PIS/Cofins e notas de compra são lidos depois, pelo Atualizar de cada loja.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="pos-data" className="text-xs text-muted-foreground">Posição de</Label>
          <Input id="pos-data" type="date" className="h-9 w-[150px]" value={data} min={diaAnterior(hoje)} max={hoje} disabled={rodando} onChange={(e) => e.target.value && setData(e.target.value)} />
        </div>
        <label className="flex h-9 items-center gap-2 text-sm">
          <Checkbox checked={substituir} disabled={rodando} onCheckedChange={(v) => setSubstituir(v === true)} aria-label="Substituir a posição já guardada desta data" />
          Substituir a posição já guardada desta data
        </label>
        <Button onClick={executar} disabled={rodando}>
          <Save className="mr-2 h-4 w-4" /> {rodando ? "Lendo as lojas…" : `Guardar a posição de ${lista.length.toLocaleString("pt-BR")} lojas`}
        </Button>
        {rodando && <Button variant="outline" onClick={() => { parar.current = true; }}><Square className="mr-2 h-4 w-4" /> Parar</Button>}
        <Button variant="outline" onClick={baixar} disabled={!comPosicao.length || rodando || baixando}>
          <Download className="mr-2 h-4 w-4" /> {baixando ? "Montando…" : "Baixar posições (.xlsx)"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {comPosicao.length.toLocaleString("pt-BR")} de {lista.length.toLocaleString("pt-BR")} lojas com a posição de {dataBr(data)}; valor somado {brl(valorTotal)} (saldo positivo com custo).
        {falhas > 0 && <span className="ml-1 text-destructive">{falhas.toLocaleString("pt-BR")} não responderam: clique de novo para tentar só as que faltam.</span>}
        {data !== hoje && " A data escolhida é a de ontem, mas a leitura traz o saldo de agora: use só antes de a loja abrir."}
      </p>
      {(semTabela || naoGuardadas > 0) && (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
          {semTabela ? "A tabela das posições ainda não está publicada no Hub: " : `${naoGuardadas.toLocaleString("pt-BR")} lojas foram lidas mas o Hub não conseguiu guardar: `}
          baixe o Excel agora, antes de fechar esta tela, senão a leitura se perde.
        </p>
      )}
      <div className="mt-3 max-h-80 overflow-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-1 pr-3 font-medium">Loja</th>
              <th className="py-1 pr-3 font-medium">Situação</th>
              <th className="py-1 pr-3 font-medium">Lido em</th>
              <th className="py-1 pr-3 text-right font-medium">Itens com saldo</th>
              <th className="py-1 pr-3 text-right font-medium">Negativos</th>
              <th className="py-1 pr-3 text-right font-medium">Sem custo</th>
              <th className="py-1 text-right font-medium">Valor do estoque</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((l) => {
              const x = linhas[l.id] ?? { situacao: "aguardando" as Situacao };
              return (
                <tr key={l.id} className="border-b last:border-0">
                  <td className="py-1 pr-3">{l.name}</td>
                  <td className={`py-1 pr-3 ${COR[x.situacao]}`}>{ROTULO[x.situacao]}{x.erro ? ` (${x.erro})` : ""}</td>
                  <td className="py-1 pr-3 whitespace-nowrap">{x.lidoEm ? dataHoraBr(x.lidoEm) : "—"}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{x.resumo ? x.resumo.itens.toLocaleString("pt-BR") : "—"}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{x.resumo ? x.resumo.negativos.toLocaleString("pt-BR") : "—"}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{x.resumo ? x.resumo.semCusto.toLocaleString("pt-BR") : "—"}</td>
                  <td className="py-1 text-right tabular-nums">{x.resumo ? brl(x.resumo.valor) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
