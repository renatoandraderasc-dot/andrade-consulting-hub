import { fmtMargem } from "@/lib/formatoMargem";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle, Bot, CalendarClock, Check, ListPlus, Lock, Unlock, Pin, Plus, RefreshCw, Repeat, Save, Sparkles,
  Trash2, Wand2,
} from "lucide-react";
import { origemPromoTexto, promoDoItem, respostaTexto } from "@/lib/encarteHistorico";
import { formatBRL, formatBRDate } from "@/lib/formatters";
import { ConcorrentePreco, diasDesde, estoqueDinamicoDoItem, motivoSugestao } from "@/lib/encartePromocao";
import { hojeLocal } from "@/lib/repricingPrecos";
import {
  FAIXAS_ENCARTE, departamentosDisponiveis, novaLinha, removerLinha,
} from "@/lib/encarteMontagem";
import {
  Alternativa, CalendarioRow, DiagnosticoEncarte, Face, ItemEncarte, ModeloRow,
  faixaClass, faixaLabel, pct,
} from "./types";
import TrocaProdutoDialog from "./TrocaProdutoDialog";
import DiagnosticoPanel from "./DiagnosticoPanel";

interface Store { id: string; name: string }

interface Props {
  stores: Store[];
  storeId: string;
  onStoreChange: (v: string) => void;
  calendarios: (CalendarioRow & { rotulo?: string })[];
  notaCalendario?: string;
  calendarioId: string;
  onCalendarioChange: (v: string) => void;
  modelos: ModeloRow[];
  modeloId: string;
  onModeloChange: (v: string) => void;
  dataInicio: string;
  dataFim: string;
  onDataInicio: (v: string) => void;
  onDataFim: (v: string) => void;
  itens: ItemEncarte[];
  setItens: (f: (prev: ItemEncarte[]) => ItemEncarte[]) => void;
  alternativas: Record<string, Alternativa[]>;
  loading: boolean;
  salvando: boolean;
  aviso: string | null;
  status: string;
  lojaVr: boolean;
  /** admin ou supervisor: único perfil que programa a promoção no sistema da loja */
  isAdmin: boolean;
  /** pode gerar, editar, salvar e aprovar o encarte desta loja (encarte_pode_editar) */
  podeEditar: boolean;
  diagnostico?: DiagnosticoEncarte | null;
  onGerar: (manterTravados: boolean) => void;
  onSalvar: () => void;
  onAprovar: () => void;
  /** loja VR: o sistema recebe a promoção direto do Hub */
  podeProgramar?: boolean;
  programadaEm?: string | null;
  onProgramar?: () => void;
  /** última promoção no sistema da loja, para o produto trocado à mão */
  onBuscarUltimaOferta?: (codigo: string) => Promise<{ preco: number | null; data: string | null } | null>;
  /** coloca na linha o produto digitado pelo código; devolve true quando achou */
  onAdicionarPorCodigo?: (face: Face, posicao: number, codigo: string) => Promise<boolean>;
  /** loja com dois preços promocionais (oferta e clube) */
  usaClube?: boolean;
  /** data em que a agenda gerou este rascunho sozinha */
  geradoAutoEm?: string | null;
  encarteId?: string | null;
  encartesSalvos?: { id: string; nome: string | null; data_inicio: string | null; data_fim: string | null; status: string | null; gerado_automatico: boolean }[];
  onAbrirEncarte?: (id: string) => void;
  /** preenche só estas posições, sem mexer nas outras; `excluir` são produtos que não podem voltar */
  onCompletar?: (alvos: { face: Face; posicao: number }[], excluir?: ItemEncarte[]) => void;
}

const DEPARTAMENTOS_PADRAO = [
  "ACOUGUE", "BAZAR", "BEBIDAS", "CONGELADOS", "FRIOS", "HIGIENE", "HORTIFRUTI",
  "LATICINIOS", "LIMPEZA", "MERCEARIA", "PADARIA",
];

const MontagemTab = (p: Props) => {
  const [troca, setTroca] = useState<{ face: Face; posicao: number } | null>(null);

  const cal = p.calendarios.find((c) => c.id === p.calendarioId);

  const recalc = (item: ItemEncarte, preco: number): ItemEncarte => {
    const pmz = item.pmz ?? item.custo ?? 0;
    return {
      ...item,
      preco_oferta: preco,
      margem_oferta: preco > 0 ? ((preco - pmz) / preco) * 100 : 0,
      origem: "manual",
    };
  };

  const atualizar = (face: Face, posicao: number, patch: Partial<ItemEncarte>) =>
    p.setItens((prev) =>
      prev.map((i) => (i.face === face && i.posicao === posicao ? { ...i, ...patch } : i)),
    );

  const escolher = (face: Face, posicao: number, a: Alternativa) => {
    p.onBuscarUltimaOferta?.(a.codigo).then((u) => {
      if (!u || (u.preco == null && !u.data)) return;
      p.setItens((prev) => prev.map((i) =>
        i.face === face && i.posicao === posicao && i.codigo === a.codigo
          ? { ...i, motivo: { ...(i.motivo ?? {}), ultima_oferta_preco: u.preco, ultima_oferta_fim: u.data, ultima_oferta_origem: "sistema da loja" } }
          : i));
    }).catch(() => undefined);
    p.setItens((prev) =>
      prev.map((i) =>
        i.face === face && i.posicao === posicao
          ? {
              ...i,
              codigo: a.codigo, descricao: a.descricao, ean: a.ean,
              custo: a.custo, pmz: a.pmz, venda_atual: a.preco_venda,
              margem_atual: a.margem_atual, preco_oferta: a.preco_oferta,
              margem_oferta: a.preco_oferta != null && a.preco_oferta > 0 ? ((a.preco_oferta - a.pmz) / a.preco_oferta) * 100 : null,
              preco_clube: a.preco_clube ?? null, margem_clube: a.margem_clube ?? null,
              categoria: a.categoria, score: a.score, estoque: a.estoque,
              volume_30d: a.volume_30d, origem: "manual", ciente: false,
              // produto bloqueado por repetição, colocado por decisão de quem monta: fica registrado
              alerta: a.bloqueado ? `repetido por escolha do usuário: ${a.bloqueado}` : null,
              motivo: {
                ...a.motivo, preco_concorrente: a.preco_concorrente, concorrente: a.concorrente,
                familia: a.familia ?? null, promo: a.promo ?? null, estoque_janela: a.estoque_janela ?? null,
                concorrentes: a.concorrentes ?? [],
                ultima_oferta_preco: a.ultima_oferta_preco ?? null,
                ultima_oferta_fim: a.ultima_oferta_fim ?? null,
                ultima_oferta_origem: a.ultima_oferta_origem ?? null,
                estoque_dinamico: a.estoque_dinamico ?? null,
                entrada_data: a.entrada_data ?? null, entrada_qtd: a.entrada_qtd ?? null,
                venda_desde_entrada: a.venda_desde_entrada ?? null, vendas_ate: a.vendas_ate ?? null,
                ultima_entrada: a.ultima_entrada ?? null, prioridades: a.prioridades ?? [],
              },
              nivel_relaxamento: 0, motivo_escolha: null,
            }
          : i,
      ),
    );
  };

  const hoje = hojeLocal();
  const concorrentesDe = (i: ItemEncarte): ConcorrentePreco[] => {
    const m = (i.motivo ?? {}) as Record<string, unknown>;
    const lista = Array.isArray(m.concorrentes) ? (m.concorrentes as ConcorrentePreco[]) : [];
    if (lista.length) return lista;
    return Number(m.preco_concorrente) > 0
      ? [{ nome: String(m.concorrente ?? "Concorrente"), preco: Number(m.preco_concorrente), coletado_em: (m.coletado_em as string) ?? null }]
      : [];
  };

  const excluir = (face: Face, posicao: number) => p.setItens((prev) => removerLinha(prev, face, posicao));

  const adicionar = (face: Face) => {
    const nova = novaLinha(p.itens, face);
    p.setItens((prev) => [...prev, nova]);
    setTroca({ face, posicao: nova.posicao });
  };

  const departamentos = departamentosDisponiveis(p.itens, DEPARTAMENTOS_PADRAO);

  const alertasPendentes = p.itens.some((i) => i.alerta && !i.ciente);
  const vazias = p.itens.filter((i) => !i.codigo);
  const colunas = 16 + (p.usaClube ? 2 : 0);
  const bloqueadosDe = (i: ItemEncarte) => (p.alternativas[`${i.face}|${i.posicao}`] ?? []).filter((a) => a.bloqueado);
  const qtdDia = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

  const Tabela = ({ face }: { face: Face }) => {
    const linhas = useMemo(
      () => p.itens.filter((i) => i.face === face).sort((a, b) => a.posicao - b.posicao),
      [face, p.itens],
    );

    const preenchidos = linhas.filter((i) => i.codigo).length;
    const invest = linhas.reduce(
      (s, i) => s + Math.max(0, (i.venda_atual ?? 0) - (i.preco_oferta ?? 0)) * (i.volume_30d ?? 0),
      0,
    );
    const pesoTotal = linhas.reduce((s, i) => s + (i.preco_oferta ?? 0) * (i.volume_30d ?? 0), 0);
    const margemPond = pesoTotal
      ? linhas.reduce((s, i) => s + (i.margem_oferta ?? 0) * (i.preco_oferta ?? 0) * (i.volume_30d ?? 0), 0) / pesoTotal
      : linhas.filter((i) => i.margem_oferta != null).reduce((s, i, _, arr) => s + (i.margem_oferta ?? 0) / arr.length, 0);

    return (
      <Card className="p-4 space-y-3">
        <h3 className="text-base font-semibold">{face === "capa" ? "Capa" : "Verso"}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2 w-10">Nº</th>
                <th className="py-2 pr-2">Faixa</th>
                <th className="py-2 pr-2">Departamento / Categoria</th>
                <th className="py-2 pr-2">Cód</th>
                <th className="py-2 pr-2">Produto</th>
                <th className="py-2 pr-2 text-right">Custo</th>
                <th className="py-2 pr-2 text-right">PMZ</th>
                <th className="py-2 pr-2 text-right">Preço base</th>
                <th className="py-2 pr-2 text-right">Margem</th>
                <th className="py-2 pr-2 text-right">Última promoção</th>
                <th className="py-2 pr-2 text-right">Resposta à promoção</th>
                <th className="py-2 pr-2 text-right">Estoque dinâmico</th>
                <th className="py-2 pr-2">Concorrentes</th>
                <th className="py-2 pr-2 text-right">Oferta</th>
                <th className="py-2 pr-2 text-right">Margem oferta</th>
                {p.usaClube && <th className="py-2 pr-2 text-right">Clube</th>}
                {p.usaClube && <th className="py-2 pr-2 text-right">Margem clube</th>}
                <th className="py-2 pr-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {p.loading &&
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={colunas} className="py-1.5">
                      <Skeleton className="h-6 w-full" />
                    </td>
                  </tr>
                ))}
              {!p.loading && linhas.length === 0 && (
                <tr>
                  <td colSpan={colunas} className="py-8 text-center text-muted-foreground">
                    Nenhuma posição carregada. Escolha o encarte e clique em Gerar sugestão.
                  </td>
                </tr>
              )}
              {!p.loading &&
                linhas.map((i, idx) => (
                  <tr
                    key={`${i.face}-${i.posicao}`}
                    className={`border-b border-border/50 ${i.alerta ? "bg-amber-500/10" : ""}`}
                  >
                    <td className="py-1.5 pr-2 text-muted-foreground">{idx + 1}</td>
                    <td className="py-1.5 pr-2">
                      {p.podeEditar ? (
                        <Select
                          value={String(i.tipo_faixa)}
                          onValueChange={(v) => atualizar(i.face, i.posicao, { tipo_faixa: v })}
                        >
                          <SelectTrigger
                            aria-label={`Faixa da posição ${idx + 1}`}
                            className={`h-7 w-[104px] px-2 text-xs ${faixaClass(String(i.tipo_faixa))}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FAIXAS_ENCARTE.map((f) => (
                              <SelectItem key={f} value={f}>{faixaLabel(f)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className={`px-2 py-0.5 rounded border text-xs ${faixaClass(String(i.tipo_faixa))}`}>
                          {faixaLabel(String(i.tipo_faixa))}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2">
                      {p.podeEditar ? (
                        <Select
                          value={i.departamento ?? ""}
                          onValueChange={(v) => atualizar(i.face, i.posicao, { departamento: v })}
                        >
                          <SelectTrigger
                            aria-label={`Departamento da posição ${idx + 1}`}
                            className="h-7 w-[140px] px-2 text-xs"
                          >
                            <SelectValue placeholder="Departamento" />
                          </SelectTrigger>
                          <SelectContent>
                            {departamentos.map((d) => (
                              <SelectItem key={d} value={d}>{d}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (i.departamento ?? "—")}
                      {i.categoria && (
                        <span className="block text-xs text-muted-foreground">{i.categoria}</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 font-mono text-xs">{i.codigo ?? "—"}</td>
                    <td className="py-1.5 pr-2">
                      <div className="flex items-center gap-1.5">
                        {i.alerta && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            </TooltipTrigger>
                            <TooltipContent>{i.alerta}</TooltipContent>
                          </Tooltip>
                        )}
                        {i.origem === "fixo" && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Pin className="w-3.5 h-3.5 text-primary shrink-0" />
                            </TooltipTrigger>
                            <TooltipContent>fixado em Capa &amp; Verso</TooltipContent>
                          </Tooltip>
                        )}
                        {!!i.nivel_relaxamento && i.nivel_relaxamento > 0 && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${
                                  i.nivel_relaxamento >= 5
                                    ? "bg-orange-500/20 text-orange-700 dark:text-orange-400 border-orange-500/30"
                                    : "bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/30"
                                }`}
                              >
                                N{i.nivel_relaxamento}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{i.motivo_escolha ?? "regra relaxada"}</TooltipContent>
                          </Tooltip>
                        )}
                        {i.motivo ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-help">{i.descricao ?? "—"}</span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-sm">
                              <span className="text-xs">
                                Por que este produto: giro{" "}
                                {((Number(i.motivo.giro) || 0) * 100).toFixed(0)}% · folga de margem{" "}
                                {((Number(i.motivo.folga_margem) || 0) * 100).toFixed(0)}% ·
                                competitividade {((Number(i.motivo.competitividade) || 0) * 100).toFixed(0)}% ·
                                estoque {((Number(i.motivo.estoque) || 0) * 100).toFixed(0)}%
                                {i.motivo.preco_concorrente
                                  ? ` · concorrente ${formatBRL(Number(i.motivo.preco_concorrente))}`
                                  : ""}
                              </span>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          (i.descricao ?? "—")
                        )}
                      </div>
                      {!i.codigo && (
                        <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground max-w-xs">
                          {i.motivo_escolha ?? "posição vazia"}
                          {bloqueadosDe(i).length > 0 && p.podeEditar && (
                            <Button
                              size="sm" variant="link" className="h-auto p-0 ml-1 text-[11px]"
                              onClick={() => setTroca({ face: i.face, posicao: i.posicao })}
                            >
                              Ver {bloqueadosDe(i).length} bloqueados
                            </Button>
                          )}
                        </p>
                      )}
                      {(() => {
                        const mot = motivoSugestao(i);
                        return mot ? (
                          <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground max-w-xs">
                            <span className="font-medium text-foreground/80">Motivo: {mot.principal}</span>
                            {mot.detalhe && <span className="block">{mot.detalhe}</span>}
                          </p>
                        ) : null;
                      })()}
                    </td>
                    <td className="py-1.5 pr-2 text-right">{i.custo != null ? formatBRL(i.custo) : "—"}</td>
                    <td className="py-1.5 pr-2 text-right">{i.pmz != null ? formatBRL(i.pmz) : "—"}</td>
                    <td className="py-1.5 pr-2 text-right">{i.venda_atual != null ? formatBRL(i.venda_atual) : "—"}</td>
                    <td className="py-1.5 pr-2 text-right">{fmtMargem(i.margem_atual)}</td>
                    <td className="py-1.5 pr-2 text-right whitespace-nowrap">
                      {(() => {
                        const m = (i.motivo ?? {}) as Record<string, unknown>;
                        const preco = Number(m.ultima_oferta_preco) > 0 ? Number(m.ultima_oferta_preco) : null;
                        const data = typeof m.ultima_oferta_fim === "string" && m.ultima_oferta_fim ? m.ultima_oferta_fim : null;
                        if (!i.codigo || (preco == null && !data)) return <span className="text-muted-foreground">—</span>;
                        const dias = diasDesde(data, hoje);
                        return (
                          <>
                            {preco != null ? formatBRL(preco) : "—"}
                            {data && (
                              <span className="block text-[10px] text-muted-foreground">
                                {formatBRDate(data)}
                                {dias != null && dias >= 0 && ` · há ${dias} dias`}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="py-1.5 pr-2 text-right whitespace-nowrap">
                      {(() => {
                        const pr = i.codigo ? promoDoItem(i.motivo) : null;
                        if (!pr || !pr.vezes) return <span className="text-muted-foreground">—</span>;
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-help">
                                <span className="font-medium">{respostaTexto(pr.indice)}</span>
                                <span className="block text-[10px] text-muted-foreground">
                                  {pr.vezes} {pr.vezes === 1 ? "promoção" : "promoções"}
                                  {pr.qtd_dia_normal != null && pr.qtd_dia_promo != null &&
                                    ` · ${qtdDia(pr.qtd_dia_normal)} → ${qtdDia(pr.qtd_dia_promo)}/dia`}
                                </span>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-md">
                              <span className="block text-xs font-medium">
                                {pr.indice != null
                                  ? `Em promoção vendeu ${respostaTexto(pr.indice)} a venda normal por dia`
                                  : "Sem dias de venda salvos suficientes para comparar"}
                              </span>
                              {pr.eventos.map((e) => (
                                <span key={e.inicio} className="block text-xs">
                                  {formatBRDate(e.inicio)} a {formatBRDate(e.fim)} · {origemPromoTexto(e.origem)}
                                  {e.preco_oferta != null && ` · ${formatBRL(e.preco_oferta)}`}
                                  {e.preco_clube != null && ` / ${formatBRL(e.preco_clube)}`}
                                  {e.qtd_dia_promo != null && ` · ${qtdDia(e.qtd_dia_promo)}/dia`}
                                  {e.indice != null && ` · ${respostaTexto(e.indice)}`}
                                </span>
                              ))}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })()}
                    </td>
                    <td className="py-1.5 pr-2 text-right whitespace-nowrap">
                      {(() => {
                        const m = (i.motivo ?? {}) as Record<string, unknown>;
                        const ed = i.codigo ? estoqueDinamicoDoItem(m) : null;
                        const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
                        if (!ed) {
                          const entrada = typeof m.ultima_entrada === "string" && m.ultima_entrada ? m.ultima_entrada : null;
                          return (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="text-muted-foreground cursor-help">
                                  —
                                  {i.codigo && entrada && (
                                    <span className="block text-[10px]">entrada {formatBRDate(entrada)}</span>
                                  )}
                                </span>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs">
                                Sem a quantidade da última entrada ou sem as vendas salvas desde ela, o estoque
                                dinâmico não é calculado.
                              </TooltipContent>
                            </Tooltip>
                          );
                        }
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-help">
                                <span className={`font-medium ${ed.valor < 0 ? "text-destructive" : ""}`}>{qtd(ed.valor)}</span>
                                <span className="block text-[10px] text-muted-foreground">
                                  {ed.entradaQtd != null && `${qtd(ed.entradaQtd)} − ${qtd(ed.vendido ?? 0)}`}
                                  {ed.entradaData && ` · ${formatBRDate(ed.entradaData)}`}
                                </span>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              Última entrada{ed.entradaData ? ` em ${formatBRDate(ed.entradaData)}` : ""}:{" "}
                              {ed.entradaQtd != null ? qtd(ed.entradaQtd) : "—"} · vendido desde então:{" "}
                              {qtd(ed.vendido ?? 0)}
                              {ed.vendasAte ? ` (vendas salvas até ${formatBRDate(ed.vendasAte)})` : ""}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })()}
                    </td>
                    <td className="py-1.5 pr-2 text-xs">
                      {(() => {
                        const lista = i.codigo ? concorrentesDe(i) : [];
                        if (!lista.length) return <span className="text-muted-foreground">—</span>;
                        const menor = Math.min(...lista.map((c) => c.preco));
                        return lista.map((c) => (
                          <span key={c.nome} className="block whitespace-nowrap">
                            <span className={c.preco === menor ? "font-semibold" : ""}>{formatBRL(c.preco)}</span>
                            <span className="text-muted-foreground"> · {c.nome}</span>
                            {c.coletado_em && (
                              <span className="text-[10px] text-muted-foreground"> ({formatBRDate(c.coletado_em)})</span>
                            )}
                          </span>
                        ));
                      })()}
                    </td>
                    <td className="py-1.5 pr-2 text-right">
                      <Input
                        type="number"
                        step="0.01"
                        className="h-8 w-24 text-right ml-auto"
                        disabled={!i.codigo || !p.podeEditar}
                        value={i.preco_oferta ?? ""}
                        onChange={(e) =>
                          p.setItens((prev) =>
                            prev.map((x) =>
                              x.face === i.face && x.posicao === i.posicao
                                ? recalc(x, Number(e.target.value))
                                : x,
                            ),
                          )
                        }
                      />
                    </td>
                    <td className="py-1.5 pr-2 text-right font-medium">{fmtMargem(i.margem_oferta)}</td>
                    {p.usaClube && (
                      <td className="py-1.5 pr-2 text-right">
                        <Input
                          type="number" step="0.01" className="h-8 w-24 text-right ml-auto"
                          aria-label={`Preço clube da posição ${idx + 1}`}
                          disabled={!i.codigo || !p.podeEditar}
                          value={i.preco_clube ?? ""}
                          onChange={(e) => {
                            const v = e.target.value === "" ? null : Number(e.target.value);
                            const pmz = i.pmz ?? i.custo ?? 0;
                            atualizar(i.face, i.posicao, {
                              preco_clube: v, margem_clube: v != null && v > 0 ? ((v - pmz) / v) * 100 : null, origem: "manual",
                            });
                          }}
                        />
                      </td>
                    )}
                    {p.usaClube && <td className="py-1.5 pr-2 text-right font-medium">{fmtMargem(i.margem_clube)}</td>}
                    <td className="py-1.5 pr-2">
                      <div className="flex items-center gap-1 justify-end">
                        {i.alerta && !i.ciente && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon" variant="ghost" className="h-7 w-7"
                                onClick={() => atualizar(i.face, i.posicao, { ciente: true })}
                              >
                                <Check className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Marcar como ciente</TooltipContent>
                          </Tooltip>
                        )}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon" variant="ghost" className="h-7 w-7"
                              disabled={!p.podeEditar}
                              onClick={() => setTroca({ face: i.face, posicao: i.posicao })}
                            >
                              <Repeat className="w-4 h-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Trocar ou adicionar produto</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon" variant="ghost" className="h-7 w-7"
                              disabled={!p.podeEditar}
                              onClick={() => atualizar(i.face, i.posicao, { travado: !i.travado })}
                            >
                              {i.travado ? <Lock className="w-4 h-4 text-primary" /> : <Unlock className="w-4 h-4" />}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{i.travado ? "Destravar" : "Travar item"}</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon" variant="ghost" className="h-7 w-7"
                              disabled={!p.podeEditar}
                              onClick={() => excluir(i.face, i.posicao)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Excluir produto e linha</TooltipContent>
                        </Tooltip>
                        {p.onCompletar && i.codigo && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                size="icon" variant="ghost" className="h-7 w-7"
                                aria-label={`Remover e sugerir outro na posição ${idx + 1}`}
                                disabled={!p.podeEditar || p.loading || !p.lojaVr || i.origem === "fixo"}
                                onClick={() => p.onCompletar!([{ face: i.face, posicao: i.posicao }], [i])}
                              >
                                <Wand2 className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Remover e sugerir outro</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {p.podeEditar && !p.loading && linhas.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => adicionar(face)}>
            <Plus className="w-4 h-4 mr-2" /> Adicionar produto {face === "capa" ? "na capa" : "no verso"}
          </Button>
        )}
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground border-t border-border pt-2">
          <span>
            Preenchidos: <strong className="text-foreground">{preenchidos}</strong> / {linhas.length} posições
          </span>
          <span>
            Margem média ponderada: <strong className="text-foreground">{fmtMargem(margemPond)}</strong>
          </span>
          <span>
            Investimento estimado: <strong className="text-foreground">{formatBRL(invest)}</strong>
          </span>
        </div>
      </Card>
    );
  };

  const itemTroca = troca
    ? p.itens.find((i) => i.face === troca.face && i.posicao === troca.posicao)
    : null;

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label className="text-xs">Loja</Label>
            <Select value={p.storeId} onValueChange={p.onStoreChange}>
              <SelectTrigger><SelectValue placeholder="Selecione a loja" /></SelectTrigger>
              <SelectContent>
                {p.stores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label className="text-xs">Encarte do mês</Label>
            <Select value={p.calendarioId} onValueChange={p.onCalendarioChange}>
              <SelectTrigger><SelectValue placeholder="Selecione o encarte" /></SelectTrigger>
              <SelectContent>
                {p.calendarios.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.rotulo ?? `${c.nome} · dias ${c.dia_inicio} a ${c.dia_fim} · faixa ${faixaLabel(c.tipo_faixa)}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {p.notaCalendario && <p className="text-xs text-muted-foreground">{p.notaCalendario}</p>}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Início</Label>
            <Input type="date" value={p.dataInicio} onChange={(e) => p.onDataInicio(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Fim</Label>
            <Input type="date" value={p.dataFim} onChange={(e) => p.onDataFim(e.target.value)} />
          </div>
          {!!p.encartesSalvos?.length && p.onAbrirEncarte && (
            <div className="space-y-1.5 md:col-span-3">
              <Label className="text-xs">Abrir encarte salvo</Label>
              <Select value={p.encarteId ?? ""} onValueChange={p.onAbrirEncarte}>
                <SelectTrigger aria-label="Abrir encarte salvo"><SelectValue placeholder="Escolha um encarte já gravado" /></SelectTrigger>
                <SelectContent>
                  {p.encartesSalvos.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.data_inicio ? `${formatBRDate(e.data_inicio)} a ${formatBRDate(e.data_fim ?? e.data_inicio)} · ` : ""}
                      {e.nome ?? "Encarte"} · {e.status === "aprovado" ? "aprovado" : "rascunho"}
                      {e.gerado_automatico ? " · gerado sozinho" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs">Modelo de montagem</Label>
            <Select value={p.modeloId} onValueChange={p.onModeloChange}>
              <SelectTrigger><SelectValue placeholder="Selecione o modelo" /></SelectTrigger>
              <SelectContent>
                {p.modelos.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {cal && (
            <div className="md:col-span-3 flex items-end">
              <p className="text-xs text-muted-foreground">
                {cal.rotulo ?? `${cal.nome} · dias ${cal.dia_inicio} a ${cal.dia_fim} · faixa ${faixaLabel(cal.tipo_faixa)} · AGV ${Number(cal.agv_pct).toFixed(1)}%`}
              </p>
            </div>
          )}
        </div>

        {p.geradoAutoEm && (
          <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm">
            <Bot className="w-4 h-4 text-primary shrink-0" />
            <span>
              Gerado automaticamente em {new Date(p.geradoAutoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} — conferir.
              É só um rascunho: nada foi aprovado nem enviado ao sistema da loja.
            </span>
          </div>
        )}
        {p.aviso && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
            {p.aviso}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  onClick={() => p.onGerar(false)}
                  disabled={!p.podeEditar || !p.storeId || !p.modeloId || p.loading || !p.lojaVr}
                >
                  <Sparkles className="w-4 h-4 mr-2" /> Gerar sugestão
                </Button>
              </span>
            </TooltipTrigger>
            {!p.lojaVr && <TooltipContent>Disponível só para lojas VR</TooltipContent>}
          </Tooltip>
          <Button
            variant="outline"
            onClick={() => p.onGerar(true)}
            disabled={!p.podeEditar || p.loading || !p.lojaVr || p.itens.length === 0}
          >
            <RefreshCw className="w-4 h-4 mr-2" /> Regerar não travados
          </Button>
          {p.onCompletar && (
            <Button
              variant="outline"
              onClick={() => p.onCompletar!(vazias.map((i) => ({ face: i.face, posicao: i.posicao })))}
              disabled={!p.podeEditar || p.loading || !p.lojaVr || vazias.length === 0}
            >
              <ListPlus className="w-4 h-4 mr-2" /> Completar posições vazias{vazias.length ? ` (${vazias.length})` : ""}
            </Button>
          )}
          <Button variant="outline" onClick={p.onSalvar} disabled={!p.podeEditar || p.salvando || !p.itens.length}>
            <Save className="w-4 h-4 mr-2" /> Salvar rascunho
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="default"
                  onClick={p.onAprovar}
                  disabled={!p.podeEditar || p.salvando || !p.itens.length || alertasPendentes || p.status === "aprovado"}
                >
                  <Check className="w-4 h-4 mr-2" />
                  {p.status === "aprovado" ? "Encarte aprovado" : "Aprovar encarte"}
                </Button>
              </span>
            </TooltipTrigger>
            {alertasPendentes && (
              <TooltipContent>Existem itens com alerta não reconhecido</TooltipContent>
            )}
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  variant="outline"
                  onClick={p.onProgramar}
                  disabled={!p.isAdmin || !p.podeProgramar || p.loading || !p.itens.some((i) => i.codigo)}
                >
                  <CalendarClock className="w-4 h-4 mr-2" /> Programar promoção no VR
                </Button>
              </span>
            </TooltipTrigger>
            {!p.podeProgramar && <TooltipContent>Disponível só para lojas com sistema VR</TooltipContent>}
          </Tooltip>
          {p.programadaEm && (
            <span className="self-center text-xs text-muted-foreground">
              Promoção enviada ao VR em {new Date(p.programadaEm).toLocaleString("pt-BR")}
            </span>
          )}
        </div>
      </Card>

      <DiagnosticoPanel diagnostico={p.diagnostico ?? null} />

      {Tabela({ face: "capa" })}
      {Tabela({ face: "verso" })}


      <TrocaProdutoDialog
        open={!!troca}
        onOpenChange={(v) => !v && setTroca(null)}
        titulo={
          itemTroca
            ? `${itemTroca.face === "capa" ? "Capa" : "Verso"} nº ${
                p.itens.filter((x) => x.face === itemTroca.face && x.posicao <= itemTroca.posicao).length
              }${itemTroca.departamento ? ` · ${itemTroca.departamento}` : ""}`
            : ""
        }
        alternativas={troca ? (p.alternativas[`${troca.face}|${troca.posicao}`] ?? []) : []}
        onEscolher={(a) => troca && escolher(troca.face, troca.posicao, a)}
        onBuscarCodigo={
          p.onAdicionarPorCodigo && troca
            ? (codigo) => p.onAdicionarPorCodigo!(troca.face, troca.posicao, codigo)
            : undefined
        }
      />
    </div>
  );
};

export default MontagemTab;
