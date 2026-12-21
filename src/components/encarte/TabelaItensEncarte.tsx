import { fmtMargem } from "@/lib/formatoMargem";
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ArrowUpDown, GripVertical, History, Search, Trash2 } from "lucide-react";
import { formatBRL, formatBRDate } from "@/lib/formatters";
import { pct } from "@/components/encarte-sugestao/types";
import {
  LinhaManual, PosicaoManual, corMargem, margemEncarte, pmzDe,
} from "@/components/encarte-sugestao/manualTypes";

interface Props {
  itens: LinhaManual[];
  onChange: (uid: string, patch: Partial<LinhaManual>) => void;
  onRemove: (uid: string) => void;
  onReordenar?: (fromUid: string, toUid: string) => void;
  cargaTributariaPct: number;
  modo?: "manual" | "sugestao";
}

type Ordem = { campo: keyof LinhaManual | "margem_encarte"; asc: boolean };

const fmtTexto = (v: number | null) => (v != null ? String(v).replace(".", ",") : "");

/** Converte "19,99", "19.99" ou "1.234,56" em número. Ponto só é milhar quando há vírgula. */
const parsePreco = (t: string): number | null => {
  const s = t.trim();
  if (s === "") return null;
  const limpo = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(limpo);
  return isNaN(n) ? NaN : n;
};

type PrecoProps = Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  valor: number | null;
  onCommit: (v: number | null) => void;
};

/** Campo de preço que aceita vírgula (19,99): guarda o texto digitado e converte ao sair do campo. */
const PrecoEncarteInput = forwardRef<HTMLInputElement, PrecoProps>(
  ({ valor, onCommit, onFocus, onBlur, onKeyDown, ...rest }, ref) => {
    const [texto, setTexto] = useState(fmtTexto(valor));
    const [focado, setFocado] = useState(false);

    // sincroniza com o valor externo quando o campo não está em edição
    useEffect(() => {
      if (!focado) setTexto(fmtTexto(valor));
    }, [valor, focado]);

    const commit = () => {
      setFocado(false);
      const n = parsePreco(texto);
      if (n === null) { onCommit(null); setTexto(""); return; }
      if (isNaN(n)) { setTexto(fmtTexto(valor)); return; }
      onCommit(n);
      setTexto(fmtTexto(n));
    };

    return (
      <Input
        {...rest}
        ref={ref}
        className="h-8 w-24 text-right"
        inputMode="decimal"
        value={texto}
        onFocus={(e) => { setFocado(true); onFocus?.(e); }}
        onChange={(e) => {
          const v = e.target.value;
          if (/^[0-9.,]*$/.test(v)) setTexto(v);
        }}
        onBlur={(e) => { commit(); onBlur?.(e); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          onKeyDown?.(e);
        }}
      />
    );
  },
);
PrecoEncarteInput.displayName = "PrecoEncarteInput";

const TabelaItensEncarte = ({ itens, onChange, onRemove, onReordenar, cargaTributariaPct }: Props) => {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>({ campo: "ordem", asc: true });
  const dragUidRef = useRef<string | null>(null);

  const ordenar = (campo: Ordem["campo"]) =>
    setOrdem((o) => ({ campo, asc: o.campo === campo ? !o.asc : true }));

  // arrastar só faz sentido quando a lista está na ordem natural, sem busca ativa
  const podeArrastar = !!onReordenar && !busca.trim() && ordem.campo === "ordem" && ordem.asc && itens.length > 1;

  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const filtradas = termo
      ? itens.filter(
          (i) =>
            i.descricao.toLowerCase().includes(termo) ||
            i.codigo.toLowerCase().includes(termo) ||
            i.ean.toLowerCase().includes(termo),
        )
      : itens;
    const valor = (i: LinhaManual) =>
      ordem.campo === "margem_encarte"
        ? margemEncarte(i.preco_encarte, i.custo) ?? -999
        : (i[ordem.campo] as number | string);
    return [...filtradas].sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      const cmp = typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), "pt-BR");
      return ordem.asc ? cmp : -cmp;
    });
  }, [itens, busca, ordem]);

  const totais = useMemo(() => {
    const validos = itens.filter((i) => i.encontrado);
    const capa = validos.filter((i) => i.posicao === "capa").length;
    const peso = validos.reduce((s, i) => s + (i.preco_encarte ?? 0), 0);
    const margem = peso
      ? validos.reduce((s, i) => s + (margemEncarte(i.preco_encarte, i.custo) ?? 0) * (i.preco_encarte ?? 0), 0) / peso
      : 0;
    return { total: validos.length, capa, verso: validos.length - capa, margem };
  }, [itens]);

  const Th = ({ campo, children, right }: { campo: Ordem["campo"]; children: React.ReactNode; right?: boolean }) => (
    <th className={`px-1 py-2 leading-tight ${right ? "text-right" : "text-left"}`}>
      <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => ordenar(campo)}>
        {children}
        <ArrowUpDown className="w-3 h-3 opacity-50" />
      </button>
    </th>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            className="pl-8 h-9"
            placeholder="Buscar por descrição, código ou EAN"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        {itens.length > 1 && (
          <span className={`text-xs ${podeArrastar ? "text-muted-foreground" : "text-muted-foreground/60"}`}>
            {podeArrastar
              ? "Arraste o ⋮⋮ de uma linha para trocar a posição"
              : "Limpe a busca e ordene por Ordem (crescente) para reordenar arrastando"}
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full min-w-[1500px] table-fixed text-[11px]">
          <colgroup>
            <col className="w-[24px]" />
            <col className="w-[60px]" />
            <col className="w-[92px]" />
            <col className="w-[190px]" />
            <col className="w-[82px]" />
            <col className="w-[76px]" />
            <col className="w-[72px]" />
            <col className="w-[68px]" />
            <col className="w-[96px]" />
                        <col className="w-[64px]" />
            <col className="w-[64px]" />
            <col className="w-[88px]" />
            <col className="w-[76px]" />
            <col className="w-[88px]" />
            <col className="w-[76px]" />
            <col className="w-[160px]" />
            <col className="w-[76px]" />
            <col className="w-[44px]" />
          </colgroup>
          <thead>
            <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
              <th className="px-0 py-2" aria-label="Reordenar" />
              <Th campo="codigo">Código</Th>
              <Th campo="ean">EAN</Th>
              <Th campo="descricao">Descrição</Th>
              <Th campo="secao">Seção</Th>
              <Th campo="custo" right>Último custo</Th>
              <Th campo="preco_venda" right>Preço atual</Th>
              <Th campo="margem_pct" right>Margem atual</Th>
                <th className="px-1 py-2 text-right leading-tight">Última promoção</th>
              <Th campo="qtd_4sem" right>Total 4 sem</Th>
              <Th campo="media_semanal_qtd" right>Média/sem</Th>
                <th className="px-1 py-2 text-right leading-tight">Preço do encarte</th>
              <Th campo="margem_encarte" right>Margem no encarte</Th>
                <th className="px-1 py-2 text-right leading-tight">Preço clube</th>
                <th className="px-1 py-2 text-right leading-tight">Margem no clube</th>
                <th className="px-1 py-2 text-left">Observação</th>
                <th className="px-1 py-2">Posição</th>
                <th className="px-1 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr>
                <td colSpan={18} className="py-10 text-center text-muted-foreground">
                  Nenhum item na lista. Cole os códigos e clique em Buscar dados.
                </td>
              </tr>
            )}
            {linhas.map((i) => {
              const m = margemEncarte(i.preco_encarte, i.custo);
              const mc = margemEncarte(i.preco_clube ?? null, i.custo);
              return (
                <tr
                  key={i.uid}
                  draggable={podeArrastar}
                  onDragStart={(e) => {
                    dragUidRef.current = i.uid;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", i.uid);
                  }}
                  onDragEnter={() => {
                    if (podeArrastar && dragUidRef.current && dragUidRef.current !== i.uid) {
                      onReordenar?.(dragUidRef.current, i.uid);
                    }
                  }}
                  onDragOver={(e) => { if (podeArrastar) e.preventDefault(); }}
                  onDragEnd={() => { dragUidRef.current = null; }}
                  onDrop={(e) => { e.preventDefault(); dragUidRef.current = null; }}
                  className={`border-b border-border/50 ${i.encontrado ? "" : "bg-destructive/10"} ${podeArrastar ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  <td className="py-1.5 pr-0 text-center select-none">
                    {podeArrastar && (
                      <GripVertical className="w-3.5 h-3.5 mx-auto text-muted-foreground/70" />
                    )}
                  </td>
                  {!i.encontrado ? (
                    <>
                      <td className="py-1.5 pr-2 font-mono text-xs">{i.codigo_digitado}</td>
                      <td colSpan={15} className="py-1.5 pr-2 text-destructive text-xs">
                        código não localizado
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-1.5 pr-2 font-mono text-xs">{i.codigo}</td>
                      <td className="py-1.5 pr-2 font-mono text-xs">{i.ean || "—"}</td>
                      <td className="px-1 py-1.5">
                        <div className="flex items-center gap-1.5">
                          {i.ja_saiu_recente && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <History className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              </TooltipTrigger>
                              <TooltipContent>Já saiu em encarte recentemente</TooltipContent>
                            </Tooltip>
                          )}
                          <Input
                            className="h-8 px-2 text-xs"
                            value={i.descricao_encarte}
                            onChange={(e) => onChange(i.uid, { descricao_encarte: e.target.value })}
                          />
                        </div>
                        {i.em_oferta_hoje && (
                          <Badge variant="secondary" className="mt-1 text-[10px]">Em oferta hoje</Badge>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-xs text-muted-foreground">{i.secao || "—"}</td>
                      <td className="py-1.5 pr-2 text-right">{formatBRL(i.custo)}</td>
                      <td className="py-1.5 pr-2 text-right">{formatBRL(i.preco_venda)}</td>
                      <td className="py-1.5 pr-2 text-right">{fmtMargem(i.margem_pct)}</td>
                      <td className="py-1.5 pr-2 text-right">
                        {i.preco_ultima_oferta != null ? formatBRL(i.preco_ultima_oferta) : "—"}
                        {i.data_fim_ultima_oferta && (
                          <span className="block text-[10px] text-muted-foreground">
                            {formatBRDate(i.data_fim_ultima_oferta)}
                            {i.dias_desde_ultima_oferta != null && ` · há ${i.dias_desde_ultima_oferta} dias`}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right">{i.qtd_4sem.toLocaleString("pt-BR")}</td>
                      <td className="py-1.5 pr-2 text-right">
                        {i.media_semanal_qtd.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                      </td>
                      <td className="py-1.5 pr-2 text-right">
                        <Tooltip>
                         <TooltipTrigger asChild>
                            <PrecoEncarteInput
                              valor={i.preco_encarte}
                              onCommit={(v) => onChange(i.uid, { preco_encarte: v })}
                            />
                          </TooltipTrigger>
                          <TooltipContent>
                            PMZ: {formatBRL(pmzDe(i.custo, cargaTributariaPct))}
                          </TooltipContent>
                        </Tooltip>
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-medium ${corMargem(m)}`}>{fmtMargem(m)}</td>
                      <td className="py-1.5 pr-2 text-right">
                        <PrecoEncarteInput
                          valor={i.preco_clube ?? null}
                          onCommit={(v) => onChange(i.uid, { preco_clube: v })}
                        />
                      </td>
                      <td className={`py-1.5 pr-2 text-right font-medium ${corMargem(mc)}`}>{fmtMargem(mc)}</td>
                      <td className="px-1 py-1.5">
                        <Input
                          className="h-8 px-2 text-xs"
                          placeholder="Observação"
                          value={i.observacao ?? ""}
                          onChange={(e) => onChange(i.uid, { observacao: e.target.value })}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <Select
                          value={i.posicao}
                          onValueChange={(v) => onChange(i.uid, { posicao: v as PosicaoManual })}
                        >
                           <SelectTrigger className="h-8 w-full px-2 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="capa">Capa</SelectItem>
                            <SelectItem value="verso">Verso</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                    </>
                  )}
                  <td className="py-1.5 pr-2 text-right">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onRemove(i.uid)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="sticky bottom-0 flex flex-wrap gap-4 border-t border-border bg-card/95 px-1 py-2 text-sm">
        <span><strong>{totais.total}</strong> itens</span>
        <span>Capa: <strong>{totais.capa}</strong></span>
        <span>Verso: <strong>{totais.verso}</strong></span>
        <span className={corMargem(totais.margem)}>
          Margem média ponderada: <strong>{fmtMargem(totais.margem)}</strong>
        </span>
      </div>
    </div>
  );
};

export default TabelaItensEncarte;
