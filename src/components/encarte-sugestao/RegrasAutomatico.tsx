import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { formatBRL, formatBRDate } from "@/lib/formatters";
import { lerImportacaoPromocoes, listaTermos } from "@/lib/encarteHistorico";
import { atendeObrigatoria } from "../../../supabase/functions/sugerir-encarte/respostaPromo";

interface Props {
  storeId: string;
  /** pode editar o encarte desta loja (regras da loja, agenda e importação) */
  podeEditar: boolean;
  /** administrador geral: único que edita as regras que valem para todas as lojas */
  isGlobalAdmin: boolean;
}

const ACOES = { nunca: "Nunca entra", so_semana: "Só na semana", so_fim_de_semana: "Só no fim de semana" } as const;
const FACES = { todo: "Encarte todo", capa: "Só na capa", verso: "Só no verso" } as const;
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

type Tipo = "produto" | "obrigatoria";
interface Regra {
  id?: string; store_id: string | null; nome: string; departamento: string | null;
  termos: string[]; exceto: string[]; ativo: boolean;
  acao?: string; face?: string | null; quantidade?: number;
}
const TABELA = { produto: "encarte_regra_produto", obrigatoria: "encarte_categoria_obrigatoria" } as const;

/** Produtos mais vendidos na última leitura de vendas salva da loja, para conferir o que a regra pega. */
function useMaisVendidos(storeId: string, ligado: boolean) {
  return useQuery({
    queryKey: ["encarte-regra-previa", storeId],
    enabled: !!storeId && ligado,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("relatorio_cache").select("dados")
        .eq("store_id", storeId).eq("relatorio", "ranking_produtos").gt("linhas", 0)
        .order("fim", { ascending: false }).order("linhas", { ascending: false }).limit(1);
      if (error) throw error;
      const linhas = ((data?.[0]?.dados ?? []) as Record<string, unknown>[]);
      const n = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };
      return linhas.map((l) => {
        const g = (...ks: string[]) => { for (const k of ks) for (const c of [k, k.toUpperCase()]) if (l[c] != null && l[c] !== "") return l[c]; return null; };
        return {
          codigo: String(g("codigo", "cod", "id_produto", "cod_produto") ?? ""),
          descricao: String(g("descricao", "produto", "nome") ?? ""),
          venda: n(g("vendas", "total_vendido", "valor_venda", "faturamento")),
        };
      }).filter((p) => p.descricao).sort((a, b) => b.venda - a.venda);
    },
  });
}

/** Regras por texto: produtos que nunca entram / só em certos dias, ou categorias que não podem faltar. */
export const RegrasTextoCard = ({ storeId, podeEditar, isGlobalAdmin, tipo }: Props & { tipo: Tipo }) => {
  const qc = useQueryClient();
  const tabela = TABELA[tipo];
  const chave = ["encarte-regras-texto", tipo, storeId];
  const vazia: Regra = {
    store_id: tipo === "obrigatoria" ? null : storeId, nome: "", departamento: tipo === "obrigatoria" ? "MERCEARIA" : null,
    termos: [], exceto: [], ativo: true, acao: "nunca", face: null, quantidade: 1,
  };
  const [edicao, setEdicao] = useState<Regra | null>(null);
  const [termosTxt, setTermosTxt] = useState("");
  const [excetoTxt, setExcetoTxt] = useState("");
  const podeLoja = tipo === "obrigatoria" ? isGlobalAdmin : podeEditar;
  const podeRegra = (r: { store_id: string | null }) => (r.store_id ? podeLoja : isGlobalAdmin);

  const lista = useQuery({
    queryKey: chave,
    enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase.from(tabela).select("*")
        .or(`store_id.is.null,store_id.eq.${storeId}`).order("nome");
      if (error) throw error;
      return (data ?? []) as unknown as Regra[];
    },
  });
  const vendidos = useMaisVendidos(storeId, !!edicao);
  const previa = useMemo(() => {
    const termos = listaTermos(termosTxt);
    if (!termos.length) return [];
    const regra = { termos, exceto: listaTermos(excetoTxt) };
    return (vendidos.data ?? []).filter((p) => atendeObrigatoria(p.descricao, regra)).slice(0, 10);
  }, [termosTxt, excetoTxt, vendidos.data]);

  const abrir = (r: Regra) => { setEdicao(r); setTermosTxt(r.termos.join(", ")); setExcetoTxt((r.exceto ?? []).join(", ")); };
  const atualizar = () => qc.invalidateQueries({ queryKey: chave });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!edicao) return;
      const termos = listaTermos(termosTxt);
      if (!edicao.nome.trim()) throw new Error("Dê um nome à regra.");
      if (!termos.length) throw new Error("Informe ao menos um termo.");
      const linha: Record<string, unknown> = {
        store_id: edicao.store_id, nome: edicao.nome.trim(), departamento: edicao.departamento?.trim() || null,
        termos, exceto: listaTermos(excetoTxt), ativo: edicao.ativo, updated_at: new Date().toISOString(),
      };
      if (tipo === "produto") { linha.acao = edicao.acao ?? "nunca"; linha.face = edicao.face || null; }
      else {
        if (!linha.departamento) throw new Error("Informe o departamento.");
        linha.quantidade = Math.max(1, Number(edicao.quantidade) || 1);
      }
      const q = edicao.id
        ? supabase.from(tabela).update(linha as never).eq("id", edicao.id)
        : supabase.from(tabela).insert(linha as never);
      const { error } = await q;
      if (error) throw new Error(error.code === "23505" ? "Já existe uma regra com esse nome." : error.message);
    },
    onSuccess: () => { toast.success("Regra salva. Vale a partir da próxima sugestão."); setEdicao(null); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const alternar = useMutation({
    mutationFn: async (r: Regra) => {
      const { error } = await supabase.from(tabela).update({ ativo: !r.ativo } as never).eq("id", r.id!);
      if (error) throw error;
    },
    onSuccess: atualizar, onError: (e: Error) => toast.error(e.message),
  });
  const remover = useMutation({
    mutationFn: async (r: Regra) => {
      const { error } = await supabase.from(tabela).delete().eq("id", r.id!);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Regra removida."); atualizar(); }, onError: (e: Error) => toast.error(e.message),
  });

  const titulo = tipo === "produto" ? "Regras de produto" : "Categorias obrigatórias";
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-semibold">{titulo}</h3>
          <p className="text-xs text-muted-foreground">
            {tipo === "produto"
              ? "Produtos que nunca entram no encarte ou que só entram na semana ou no fim de semana. Nunca são afrouxadas."
              : "Itens que não podem faltar. A regra só é cobrada quando o encarte tem posição do departamento dela."}
          </p>
        </div>
        {(podeLoja || isGlobalAdmin) && (
          <Button size="sm" variant="outline" onClick={() => abrir({ ...vazia, store_id: podeLoja && tipo === "produto" ? storeId : isGlobalAdmin ? null : storeId })}>
            <Plus className="w-4 h-4 mr-2" /> Nova regra
          </Button>
        )}
      </div>

      {lista.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {lista.isError && <p className="text-sm text-destructive">Não foi possível carregar as regras.</p>}
      {lista.isSuccess && !lista.data.length && <p className="text-sm text-muted-foreground">Nenhuma regra cadastrada.</p>}
      {!!lista.data?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2">Nome</th>
                {tipo === "produto" && <th className="py-2 pr-2">Ação</th>}
                {tipo === "produto" && <th className="py-2 pr-2">Onde vale</th>}
                <th className="py-2 pr-2">Departamento</th>
                <th className="py-2 pr-2">Termos</th>
                <th className="py-2 pr-2">Exceções</th>
                {tipo === "obrigatoria" && <th className="py-2 pr-2 text-right">Quantidade</th>}
                <th className="py-2 pr-2">Vale para</th>
                <th className="py-2 pr-2">Ativa</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {lista.data.map((r) => (
                <tr key={r.id} className={`border-b border-border/50 ${r.ativo ? "" : "text-muted-foreground"}`}>
                  <td className="py-1.5 pr-2 font-medium">{r.nome}</td>
                  {tipo === "produto" && <td className="py-1.5 pr-2">{ACOES[(r.acao ?? "nunca") as keyof typeof ACOES]}</td>}
                  {tipo === "produto" && <td className="py-1.5 pr-2">{FACES[(r.face ?? "todo") as keyof typeof FACES]}</td>}
                  <td className="py-1.5 pr-2">{r.departamento ?? "Qualquer"}</td>
                  <td className="py-1.5 pr-2 text-xs max-w-xs">{r.termos.join(", ")}</td>
                  <td className="py-1.5 pr-2 text-xs max-w-xs">{(r.exceto ?? []).join(", ") || "—"}</td>
                  {tipo === "obrigatoria" && <td className="py-1.5 pr-2 text-right">{r.quantidade ?? 1}</td>}
                  <td className="py-1.5 pr-2 text-xs">{r.store_id ? "Esta loja" : "Todas as lojas"}</td>
                  <td className="py-1.5 pr-2">
                    <Switch
                      checked={r.ativo} disabled={!podeRegra(r) || alternar.isPending}
                      aria-label={`Regra ${r.nome} ativa`} onCheckedChange={() => alternar.mutate(r)}
                    />
                  </td>
                  <td className="py-1.5 whitespace-nowrap text-right">
                    {podeRegra(r) && (
                      <>
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Editar ${r.nome}`} onClick={() => abrir(r)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remover ${r.nome}`}
                          onClick={() => { if (window.confirm(`Remover a regra "${r.nome}"?`)) remover.mutate(r); }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edicao && (
        <div className="rounded-md border border-border p-3 space-y-3">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor={`regra-${tipo}-nome`}>Nome</Label>
              <Input id={`regra-${tipo}-nome`} value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} />
            </div>
            {tipo === "produto" && (
              <div className="space-y-1">
                <Label>Ação</Label>
                <Select value={edicao.acao ?? "nunca"} onValueChange={(v) => setEdicao({ ...edicao, acao: v })}>
                  <SelectTrigger aria-label="Ação da regra"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(ACOES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {tipo === "produto" && (
              <div className="space-y-1">
                <Label>Onde vale</Label>
                <Select value={edicao.face ?? "todo"} onValueChange={(v) => setEdicao({ ...edicao, face: v === "todo" ? null : v })}>
                  <SelectTrigger aria-label="Onde a regra vale"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(FACES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor={`regra-${tipo}-dep`}>Departamento</Label>
              <Input
                id={`regra-${tipo}-dep`} value={edicao.departamento ?? ""}
                placeholder={tipo === "produto" ? "Vazio = qualquer" : "Ex.: MERCEARIA"}
                onChange={(e) => setEdicao({ ...edicao, departamento: e.target.value })}
              />
            </div>
            {tipo === "obrigatoria" && (
              <div className="space-y-1">
                <Label htmlFor="regra-obrig-qtd">Quantidade no encarte</Label>
                <Input
                  id="regra-obrig-qtd" type="number" min="1" value={edicao.quantidade ?? 1}
                  onChange={(e) => setEdicao({ ...edicao, quantidade: Number(e.target.value) })}
                />
              </div>
            )}
            {isGlobalAdmin && (
              <div className="space-y-1">
                <Label>Vale para</Label>
                <Select
                  value={edicao.store_id ? "loja" : "todas"} disabled={!!edicao.id}
                  onValueChange={(v) => setEdicao({ ...edicao, store_id: v === "loja" ? storeId : null })}
                >
                  <SelectTrigger aria-label="Lojas em que a regra vale"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="loja">Esta loja</SelectItem>
                    <SelectItem value="todas">Todas as lojas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={`regra-${tipo}-termos`}>Termos (separados por vírgula)</Label>
              <Textarea
                id={`regra-${tipo}-termos`} rows={2} value={termosTxt} placeholder="Ex.: SAL REFINADO, SAL GROSSO"
                onChange={(e) => setTermosTxt(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Cada termo é uma alternativa; todas as palavras dele precisam estar na descrição do produto.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`regra-${tipo}-exceto`}>Exceções (palavras que tiram o produto da regra)</Label>
              <Textarea id={`regra-${tipo}-exceto`} rows={2} value={excetoTxt} placeholder="Ex.: LINGUICA" onChange={(e) => setExcetoTxt(e.target.value)} />
            </div>
          </div>
          <div className="text-xs">
            <p className="font-medium">Produtos mais vendidos da loja que a regra pega</p>
            {vendidos.isLoading && <p className="text-muted-foreground">Carregando as vendas salvas…</p>}
            {vendidos.isError && <p className="text-destructive">Não foi possível ler as vendas salvas da loja.</p>}
            {vendidos.isSuccess && !vendidos.data.length && <p className="text-muted-foreground">A loja ainda não tem vendas por produto salvas para conferir.</p>}
            {vendidos.isSuccess && !!vendidos.data.length && !previa.length && (
              <p className="text-muted-foreground">{listaTermos(termosTxt).length ? "Nenhum produto vendido casa com esses termos." : "Digite os termos para conferir."}</p>
            )}
            {!!previa.length && (
              <ul className="mt-1 grid gap-x-4 md:grid-cols-2">
                {previa.map((p) => (
                  <li key={p.codigo + p.descricao} className="flex justify-between gap-2 border-b border-border/40 py-0.5">
                    <span className="truncate">{p.codigo} · {p.descricao}</span>
                    <span className="text-muted-foreground whitespace-nowrap">{formatBRL(p.venda)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="ghost" onClick={() => setEdicao(null)}>Cancelar</Button>
            <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending || !podeRegra(edicao)}>Salvar regra</Button>
          </div>
        </div>
      )}
    </Card>
  );
};

interface Agenda {
  id: string; nome: string; modelo_id: string; calendario_id: string | null;
  dia_semana_inicio: number; dia_semana_fim: number; ativo: boolean;
  ultima_geracao: string | null; ultimo_erro: string | null;
}

/** Linhas da agenda: qual modelo vira rascunho sozinho e em que dias da semana ele vale. */
export const AgendaCard = ({ storeId, podeEditar }: Props) => {
  const qc = useQueryClient();
  const chave = ["encarte-agenda", storeId];
  const [nova, setNova] = useState({ nome: "", modelo_id: "", calendario_id: "", inicio: "5", fim: "0" });

  const dados = useQuery({
    queryKey: chave,
    enabled: !!storeId,
    queryFn: async () => {
      const [agenda, modelos, calendarios, cfg] = await Promise.all([
        supabase.from("encarte_agenda_loja").select("*").eq("store_id", storeId).order("dia_semana_inicio"),
        supabase.from("encarte_modelo").select("id, nome").order("nome"),
        supabase.from("encarte_calendario").select("id, nome").order("ordem"),
        supabase.from("encarte_config_loja").select("gerar_automatico").eq("store_id", storeId).maybeSingle(),
      ]);
      if (agenda.error) throw agenda.error;
      return {
        ligada: cfg.data?.gerar_automatico === true,
        agenda: (agenda.data ?? []) as unknown as Agenda[],
        modelos: modelos.data ?? [], calendarios: calendarios.data ?? [],
      };
    },
  });
  const atualizar = () => qc.invalidateQueries({ queryKey: chave });
  const incluir = useMutation({
    mutationFn: async () => {
      if (!nova.nome.trim() || !nova.modelo_id) throw new Error("Informe o nome e o modelo.");
      const { error } = await supabase.from("encarte_agenda_loja").insert({
        store_id: storeId, nome: nova.nome.trim(), modelo_id: nova.modelo_id,
        calendario_id: nova.calendario_id || null,
        dia_semana_inicio: Number(nova.inicio), dia_semana_fim: Number(nova.fim),
      } as never);
      if (error) throw new Error(error.code === "23505" ? "Já existe uma linha com esse nome." : error.message);
    },
    onSuccess: () => { toast.success("Linha da agenda criada."); setNova({ ...nova, nome: "" }); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const alternar = useMutation({
    mutationFn: async (a: Agenda) => {
      const { error } = await supabase.from("encarte_agenda_loja").update({ ativo: !a.ativo } as never).eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: atualizar, onError: (e: Error) => toast.error(e.message),
  });
  const remover = useMutation({
    mutationFn: async (a: Agenda) => {
      const { error } = await supabase.from("encarte_agenda_loja").delete().eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: atualizar, onError: (e: Error) => toast.error(e.message),
  });
  const nomeDe = (lista: { id: string; nome: string }[], id: string | null) => lista.find((x) => x.id === id)?.nome ?? "—";

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="text-base font-semibold">Agenda automática</h3>
        <p className="text-xs text-muted-foreground">
          Cada linha é um encarte que se repete toda semana. Com a geração automática ligada nas regras da loja, o
          rascunho aparece sozinho alguns dias antes, entre 09h e 13h, depois de as vendas de ontem estarem salvas.
          A agenda só deixa o rascunho pronto: aprovar e programar a promoção continuam com você.
        </p>
      </div>
      {dados.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {dados.isError && <p className="text-sm text-destructive">Não foi possível carregar a agenda.</p>}
      {dados.isSuccess && !dados.data.ligada && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          A geração automática está desligada nesta loja: as linhas abaixo ficam guardadas, mas nada é gerado.
          Quem liga é o administrador ou supervisor, em "Gerar o rascunho sozinho pela agenda", nas regras da loja acima.
        </p>
      )}
      {dados.isSuccess && !dados.data.agenda.length && (
        <p className="text-sm text-muted-foreground">Nenhuma linha na agenda. Sem linhas, nada é gerado sozinho.</p>
      )}
      {!!dados.data?.agenda.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2">Nome</th><th className="py-2 pr-2">Modelo</th><th className="py-2 pr-2">Calendário</th>
                <th className="py-2 pr-2">Dias</th><th className="py-2 pr-2">Ativa</th>
                <th className="py-2 pr-2">Última geração</th><th className="py-2 pr-2">Situação</th><th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {dados.data.agenda.map((a) => (
                <tr key={a.id} className="border-b border-border/50">
                  <td className="py-1.5 pr-2 font-medium">{a.nome}</td>
                  <td className="py-1.5 pr-2">{nomeDe(dados.data.modelos, a.modelo_id)}</td>
                  <td className="py-1.5 pr-2">{nomeDe(dados.data.calendarios, a.calendario_id)}</td>
                  <td className="py-1.5 pr-2">{DIAS[a.dia_semana_inicio]} a {DIAS[a.dia_semana_fim].toLowerCase()}</td>
                  <td className="py-1.5 pr-2">
                    <Switch checked={a.ativo} disabled={!podeEditar} aria-label={`Agenda ${a.nome} ativa`} onCheckedChange={() => alternar.mutate(a)} />
                  </td>
                  <td className="py-1.5 pr-2">{a.ultima_geracao ? formatBRDate(a.ultima_geracao) : "—"}</td>
                  <td className={`py-1.5 pr-2 text-xs ${a.ultimo_erro ? "text-destructive" : "text-muted-foreground"}`}>{a.ultimo_erro ?? "sem erro"}</td>
                  <td className="py-1.5 text-right">
                    {podeEditar && (
                      <Button
                        size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remover ${a.nome}`}
                        onClick={() => { if (window.confirm(`Remover "${a.nome}" da agenda?`)) remover.mutate(a); }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {podeEditar && dados.isSuccess && (
        <div className="grid gap-3 md:grid-cols-6 items-end">
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="agenda-nome">Nome</Label>
            <Input id="agenda-nome" value={nova.nome} placeholder="Ex.: Fim de semana" onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Modelo</Label>
            <Select value={nova.modelo_id} onValueChange={(v) => setNova({ ...nova, modelo_id: v })}>
              <SelectTrigger aria-label="Modelo da agenda"><SelectValue placeholder="Modelo" /></SelectTrigger>
              <SelectContent>{dados.data.modelos.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Calendário (faixa)</Label>
            <Select value={nova.calendario_id || "nenhum"} onValueChange={(v) => setNova({ ...nova, calendario_id: v === "nenhum" ? "" : v })}>
              <SelectTrigger aria-label="Calendário da agenda"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="nenhum">Sem calendário</SelectItem>
                {dados.data.calendarios.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Começa na</Label>
            <Select value={nova.inicio} onValueChange={(v) => setNova({ ...nova, inicio: v })}>
              <SelectTrigger aria-label="Dia de início"><SelectValue /></SelectTrigger>
              <SelectContent>{DIAS.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Termina na</Label>
            <Select value={nova.fim} onValueChange={(v) => setNova({ ...nova, fim: v })}>
              <SelectTrigger aria-label="Dia de fim"><SelectValue /></SelectTrigger>
              <SelectContent>{DIAS.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button size="sm" className="md:col-span-6 md:justify-self-start" onClick={() => incluir.mutate()} disabled={incluir.isPending}>
            <Plus className="w-4 h-4 mr-2" /> Adicionar à agenda
          </Button>
        </div>
      )}
    </Card>
  );
};

/** Promoções antigas (planilha): entram no histórico como "importado". */
export const ImportarPromocoesCard = ({ storeId, podeEditar }: Props) => {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const lido = useMemo(() => lerImportacaoPromocoes(texto), [texto]);
  const total = useQuery({
    queryKey: ["encarte-promo-importadas", storeId],
    enabled: !!storeId,
    queryFn: async () => {
      const { count, error } = await supabase.from("encarte_promo_evento")
        .select("id", { count: "exact", head: true }).eq("store_id", storeId);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const importar = useMutation({
    mutationFn: async () => {
      const linhas = lido.linhas.map((l) => ({ ...l, store_id: storeId, origem: "importado" }));
      for (let i = 0; i < linhas.length; i += 500) {
        const { error } = await supabase.from("encarte_promo_evento")
          .upsert(linhas.slice(i, i + 500) as never, { onConflict: "store_id,codigo,data_inicio,origem" });
        if (error) throw error;
      }
      return linhas.length;
    },
    onSuccess: (n) => {
      toast.success(`${n} promoções importadas.`);
      setTexto("");
      qc.invalidateQueries({ queryKey: ["encarte-promo-importadas", storeId] });
    },
    onError: (e: Error) => toast.error(`Não foi possível importar: ${e.message}`),
  });

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="text-base font-semibold">Importar promoções antigas</h3>
        <p className="text-xs text-muted-foreground">
          Cole do Excel ou de um CSV, uma promoção por linha: código; data de início; data de fim; preço de oferta;
          preço clube; nome do encarte. Elas entram no histórico (último preço, resposta de venda e não repetir).
          {total.isSuccess && ` Esta loja tem ${total.data.toLocaleString("pt-BR")} promoções guardadas.`}
        </p>
      </div>
      <Textarea
        aria-label="Promoções para importar" rows={5} disabled={!podeEditar} value={texto}
        placeholder={"854;16/10/2026;18/10/2026;61,99;57,99;Fim de Semana Econômico"}
        onChange={(e) => setTexto(e.target.value)}
      />
      {!!texto.trim() && (
        <div className="text-xs space-y-1">
          <p>{lido.linhas.length} promoções prontas para importar{lido.erros.length ? ` · ${lido.erros.length} linhas recusadas` : ""}.</p>
          {lido.erros.slice(0, 8).map((e) => <p key={e} className="text-destructive">{e}</p>)}
          {lido.erros.length > 8 && <p className="text-destructive">… e mais {lido.erros.length - 8}.</p>}
        </div>
      )}
      {podeEditar && (
        <Button size="sm" onClick={() => importar.mutate()} disabled={!lido.linhas.length || importar.isPending}>
          <Upload className="w-4 h-4 mr-2" /> {importar.isPending ? "Importando…" : `Importar ${lido.linhas.length || ""} promoções`}
        </Button>
      )}
    </Card>
  );
};
