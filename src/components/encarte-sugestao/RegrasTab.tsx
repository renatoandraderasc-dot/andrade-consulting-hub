import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Save } from "lucide-react";
import { RegraRow, faixaLabel } from "./types";
import ProdutosBloqueados from "./ProdutosBloqueados";
import { AgendaCard, ImportarPromocoesCard, RegrasTextoCard } from "./RegrasAutomatico";

interface Props {
  storeId: string;
  isAdmin: boolean;
  /** pode editar o encarte desta loja: regras de produto, agenda e importação */
  podeEditar: boolean;
  isGlobalAdmin: boolean;
}

interface RegrasLoja {
  familia_escopo: string;
  familia_sem_opcao: string;
  janela_nao_repetir_semanas: number;
  margem_minima_pct: number;
  venda_minima_periodo: number;
  carga_tributaria_pct: number;
  variacao_max_pct: number;
  prioridade_promocao_dias: number;
  estoque_dinamico_alto_dias: number;
  promo_janela_dias: number;
  estoque_dinamico_modo: string;
  estoque_dinamico_janela_dias: number;
  preco_modo: string;
  familia_criterio: string;
  usa_preco_clube: boolean;
  nao_repetir_rigido: boolean;
  nao_repetir_criterio: string;
  nao_repetir_futuros: boolean;
  capa_giro_top_pct: number | null;
  gerar_automatico: boolean;
  gerar_dias_antes: number;
  fecha_domingo: boolean;
}

const PADRAO: RegrasLoja = {
  familia_escopo: "encarte",
  familia_sem_opcao: "pendente",
  janela_nao_repetir_semanas: 3,
  margem_minima_pct: 0,
  venda_minima_periodo: 0,
  carga_tributaria_pct: 0,
  variacao_max_pct: 40,
  prioridade_promocao_dias: 60,
  estoque_dinamico_alto_dias: 30,
  promo_janela_dias: 180,
  estoque_dinamico_modo: "prioridade",
  estoque_dinamico_janela_dias: 28,
  preco_modo: "calculado",
  familia_criterio: "tipo",
  usa_preco_clube: false,
  nao_repetir_rigido: false,
  nao_repetir_criterio: "codigo",
  nao_repetir_futuros: false,
  capa_giro_top_pct: null,
  gerar_automatico: false,
  gerar_dias_antes: 2,
  fecha_domingo: false,
};

const CAMPOS = Object.keys(PADRAO).join(", ");

const ETAPAS = [
  "Só entram produtos com preço de venda e que não estejam na lista de produtos bloqueados ou excluídos em Capa & Verso.",
  "Produtos fixados em Capa & Verso ocupam primeiro as posições deles.",
  "Cada posição do modelo procura produtos do departamento (e da categoria, quando definida) com venda no período.",
  "Ficam de fora os barrados por regra de produto, os que estão abaixo da margem mínima, os que saíram em encarte dentro da janela de não repetir e os sem estoque.",
  "Um produto nunca aparece duas vezes, e produtos da mesma família seguem a regra escolhida abaixo.",
  "Entre os que sobraram, passam na frente os que estiveram em promoção recentemente e os com estoque dinâmico alto (quem tem os dois vem primeiro).",
  "Depois vale a maior pontuação: giro, folga de margem, preço do concorrente, estoque e resposta de venda às promoções anteriores, com os pesos da faixa.",
  "Estoque dinâmico é a quantidade da última entrada menos o que vendeu desde essa entrada.",
  "O preço de oferta parte do desconto do calendário, mira 1% abaixo do concorrente e respeita o piso de margem e o desconto máximo da faixa; na loja com \"último preço praticado\", repete o último preço de promoção do produto.",
  "Por fim, cada categoria obrigatória que faltou troca a posição sugerida de menor pontuação do departamento dela.",
];

const FLEXIBILIZACAO = [
  "Janela de não repetir reduzida pela metade",
  "Ignora a janela de não repetir",
  "Margem mínima reduzida em 3 pontos",
  "Ignora o estoque",
  "Sobe da categoria para o grupo do produto",
  "Qualquer categoria do mesmo departamento e faixa",
  "Qualquer produto do departamento com venda no período",
];

const RegrasTab = ({ storeId, isAdmin, podeEditar, isGlobalAdmin }: Props) => {
  const qc = useQueryClient();
  const [form, setForm] = useState<RegrasLoja>(PADRAO);

  const cfg = useQuery({
    queryKey: ["encarte-regras-loja", storeId],
    enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("encarte_config_loja").select(CAMPOS).eq("store_id", storeId).maybeSingle();
      if (error) throw error;
      return (data as unknown as RegrasLoja | null) ?? null;
    },
  });

  const faixas = useQuery({
    queryKey: ["encarte-regras-faixa"],
    queryFn: async () => {
      const { data, error } = await supabase.from("encarte_regra_faixa").select("*").order("tipo_faixa");
      if (error) throw error;
      return (data as RegraRow[]) ?? [];
    },
  });

  useEffect(() => {
    if (cfg.isSuccess) setForm({ ...PADRAO, ...(cfg.data ?? {}) });
  }, [cfg.isSuccess, cfg.data]);

  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("encarte_config_loja")
        .upsert({ store_id: storeId, ...form }, { onConflict: "store_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Regras salvas. Gere uma nova sugestão para aplicar.");
      qc.invalidateQueries({ queryKey: ["encarte-regras-loja", storeId] });
      qc.invalidateQueries({ queryKey: ["encarte-usa-clube", storeId] });
      qc.invalidateQueries({ queryKey: ["encarte-campanhas-loja", storeId] });
      qc.invalidateQueries({ queryKey: ["encarte-agenda", storeId] });
    },
    onError: (e: Error) => toast.error(`Não foi possível salvar: ${e.message}`),
  });

  const numero = (k: keyof RegrasLoja, rotulo: string, ajuda: string, step = "1") => (
    <div className="space-y-1">
      <Label htmlFor={`regra-${k}`}>{rotulo}</Label>
      <Input
        id={`regra-${k}`} type="number" step={step} min="0" disabled={!isAdmin}
        value={String(form[k] ?? "")}
        onChange={(e) => setForm((p) => ({ ...p, [k]: Number(e.target.value) }))}
      />
      <p className="text-xs text-muted-foreground">{ajuda}</p>
    </div>
  );

  const escolha = (k: keyof RegrasLoja, rotulo: string, opcoes: [string, string][], ajuda: string) => (
    <div className="space-y-1">
      <Label>{rotulo}</Label>
      <Select value={String(form[k])} disabled={!isAdmin} onValueChange={(v) => setForm((p) => ({ ...p, [k]: v }))}>
        <SelectTrigger aria-label={rotulo}><SelectValue /></SelectTrigger>
        <SelectContent>{opcoes.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{ajuda}</p>
    </div>
  );
  const simNao = (k: keyof RegrasLoja, rotulo: string, ajuda: string) => (
    <div className="space-y-1">
      <Label>{rotulo}</Label>
      <Select value={form[k] ? "sim" : "nao"} disabled={!isAdmin} onValueChange={(v) => setForm((p) => ({ ...p, [k]: v === "sim" }))}>
        <SelectTrigger aria-label={rotulo}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="nao">Não</SelectItem><SelectItem value="sim">Sim</SelectItem></SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">{ajuda}</p>
    </div>
  );

  if (!storeId) {
    return <Card className="p-6 text-sm text-muted-foreground">Selecione uma loja na aba Montagem para ver as regras.</Card>;
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <h3 className="text-base font-semibold">Como a sugestão escolhe os produtos</h3>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm">
          {ETAPAS.map((t) => <li key={t}>{t}</li>)}
        </ol>
      </Card>

      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-base font-semibold">Regras desta loja</h3>
            <p className="text-xs text-muted-foreground">
              {isAdmin ? "Valem a partir da próxima sugestão gerada." : "Somente administradores podem alterar."}
            </p>
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending || cfg.isLoading}>
              <Save className="w-4 h-4 mr-2" /> Salvar regras
            </Button>
          )}
        </div>

        {cfg.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {cfg.isError && <p className="text-sm text-destructive">Não foi possível carregar as regras da loja.</p>}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            <Label>Produtos da mesma família</Label>
            <Select
              value={form.familia_escopo} disabled={!isAdmin}
              onValueChange={(v) => setForm((p) => ({ ...p, familia_escopo: v }))}
            >
              <SelectTrigger aria-label="Produtos da mesma família"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="encarte">Não repetir no encarte inteiro</SelectItem>
                <SelectItem value="face">Não repetir na mesma face (capa ou verso)</SelectItem>
                <SelectItem value="desligado">Permitir repetir</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Família é o tipo do produto (detergente, papel higiênico, cerveja), de qualquer marca.
            </p>
          </div>

          <div className="space-y-1">
            <Label>Quando não houver outra família</Label>
            <Select
              value={form.familia_sem_opcao} disabled={!isAdmin || form.familia_escopo === "desligado"}
              onValueChange={(v) => setForm((p) => ({ ...p, familia_sem_opcao: v }))}
            >
              <SelectTrigger aria-label="Quando não houver outra família"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pendente">Deixar a posição vazia (pendente)</SelectItem>
                <SelectItem value="repetir">Completar repetindo a família, com aviso</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Acontece quando o modelo tem mais posições de um departamento do que tipos de produto vendidos nele.
            </p>
          </div>

          {numero("janela_nao_repetir_semanas", "Não repetir o mesmo produto por (semanas)",
            "Produto que saiu em encarte nesse prazo fica de fora.")}
          {numero("margem_minima_pct", "Margem mínima para entrar (%)",
            "Margem atual do produto sobre o preço margem zero. 0 = sem corte.", "0.1")}
          {numero("venda_minima_periodo", "Venda mínima no período (R$)",
            "Produto que vendeu menos que isso não entra. 0 = qualquer venda.", "0.01")}
          {numero("carga_tributaria_pct", "Carga tributária (%)",
            "Usada no cálculo do preço margem zero (PMZ).", "0.1")}
          {numero("variacao_max_pct", "Variação máxima de preço (%)",
            "Acima disso a oferta recebe um alerta para conferência.", "0.1")}
          {numero("prioridade_promocao_dias", "Priorizar quem esteve em promoção nos últimos (dias)",
            "Produto que entrou em promoção nesse prazo passa na frente. 0 = não priorizar.")}
          {numero("estoque_dinamico_alto_dias", "Estoque dinâmico alto a partir de (dias de venda)",
            "A sobra da última entrada cobre mais que esse número de dias de venda. 0 = não priorizar.")}
        </div>

        <h4 className="text-sm font-semibold pt-2 border-t border-border">Histórico e preço</h4>
        <div className="grid gap-4 md:grid-cols-2">
          {numero("promo_janela_dias", "Histórico de promoções considerado (dias)",
            "Promoções desse prazo contam para a resposta de venda e para o último preço.")}
          {escolha("preco_modo", "Preço de oferta", [["calculado", "Calculado (margem e concorrente)"], ["ultimo_praticado", "Último preço praticado"]],
            "Último praticado repete o último preço de promoção do produto; sem histórico, um degrau abaixo da venda.")}
          {simNao("fecha_domingo", "Loja fecha aos domingos",
            "O encarte que terminaria no domingo termina no sábado, na Montagem e no Calendário Promocional.")}
          {simNao("usa_preco_clube", "Loja usa dois preços (oferta e clube)",
            "Mostra o preço clube e a margem do clube na Montagem e no export.")}
          {escolha("familia_criterio", "Família dentro do encarte", [["tipo", "Por tipo de produto"], ["marca_tipo", "Por marca e tipo"]],
            "Por marca e tipo, o mesmo tipo pode repetir se a marca for outra.")}
          {escolha("estoque_dinamico_modo", "Estoque dinâmico", [["prioridade", "Só prioriza"], ["filtro", "Só entra com saldo positivo"]],
            "No modo filtro, só entra produto com entradas menos vendas acima de zero na janela. Sem dias salvos suficientes, o item entra com o aviso \"estoque dinâmico não conferido\".")}
          {numero("estoque_dinamico_janela_dias", "Janela do estoque dinâmico (dias)", "4 semanas = 28 dias. Vale no modo filtro.")}
        </div>

        <h4 className="text-sm font-semibold pt-2 border-t border-border">Não repetir</h4>
        <div className="grid gap-4 md:grid-cols-2">
          {simNao("nao_repetir_rigido", "Nunca relaxar a janela de não repetir",
            "Sem outro produto, a posição fica vazia e a Montagem mostra quem está bloqueado e por quê.")}
          {escolha("nao_repetir_criterio", "O que conta como repetido", [["codigo", "O mesmo produto"], ["marca_tipo", "A mesma marca e tipo"]],
            "Por marca e tipo, outra fragrância ou sabor da mesma marca também conta como repetido.")}
          {simNao("nao_repetir_futuros", "Considerar encartes já montados para depois",
            "Também não repete o que já está em um encarte com data posterior.")}
        </div>

        <h4 className="text-sm font-semibold pt-2 border-t border-border">Capa e geração automática</h4>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="regra-capa-giro">Capa: só produtos entre os % de maior venda do departamento</Label>
            <Input
              id="regra-capa-giro" type="number" min="1" max="100" disabled={!isAdmin} placeholder="Vazio = sem corte"
              value={form.capa_giro_top_pct ?? ""}
              onChange={(e) => setForm((p) => ({ ...p, capa_giro_top_pct: e.target.value === "" ? null : Math.min(100, Math.max(1, Number(e.target.value))) }))}
            />
            <p className="text-xs text-muted-foreground">Ex.: 30 = só os 30% que mais vendem. Sem item de giro alto, a posição é preenchida com aviso.</p>
          </div>
          {simNao("gerar_automatico", "Gerar o rascunho sozinho pela agenda", "Usa as linhas da Agenda automática abaixo. Só gera rascunho; nunca aprova.")}
          {numero("gerar_dias_antes", "Gerar quantos dias antes do início", "De 0 a 14 dias.")}
        </div>
      </Card>

      <RegrasTextoCard storeId={storeId} podeEditar={podeEditar} isGlobalAdmin={isGlobalAdmin} tipo="produto" />
      <RegrasTextoCard storeId={storeId} podeEditar={podeEditar} isGlobalAdmin={isGlobalAdmin} tipo="obrigatoria" />
      <AgendaCard storeId={storeId} podeEditar={podeEditar} isGlobalAdmin={isGlobalAdmin} />
      <ImportarPromocoesCard storeId={storeId} podeEditar={podeEditar} isGlobalAdmin={isGlobalAdmin} />

      <ProdutosBloqueados storeId={storeId} isAdmin={isAdmin} />

      <Card className="p-4 space-y-3">
        <div>
          <h3 className="text-base font-semibold">Regras por faixa</h3>
          <p className="text-xs text-muted-foreground">
            Valem para todas as lojas. Para alterar, use a aba Modelo e calendário.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted-foreground border-b border-border">
                <th className="py-2 pr-2">Faixa</th>
                <th className="py-2 pr-2 text-right">Piso de margem</th>
                <th className="py-2 pr-2 text-right">Desconto máx.</th>
                <th className="py-2 pr-2 text-right">Janela de giro</th>
                <th className="py-2 pr-2 text-right">Peso giro</th>
                <th className="py-2 pr-2 text-right">Peso margem</th>
                <th className="py-2 pr-2 text-right">Peso concorrente</th>
                <th className="py-2 pr-2 text-right">Peso estoque</th>
                <th className="py-2 pr-2 text-right">Peso resposta à promoção</th>
              </tr>
            </thead>
            <tbody>
              {(faixas.data ?? []).map((r) => {
                const pct = (v: number) => `${(Number(v) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
                const dec = (v: number) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
                return (
                  <tr key={r.id} className="border-b border-border/50">
                    <td className="py-1.5 pr-2">{faixaLabel(r.tipo_faixa)}</td>
                    <td className="py-1.5 pr-2 text-right">{dec(r.margem_minima_pct)}</td>
                    <td className="py-1.5 pr-2 text-right">{dec(r.desconto_max_pct)}</td>
                    <td className="py-1.5 pr-2 text-right">{r.janela_giro_dias} dias</td>
                    <td className="py-1.5 pr-2 text-right">{pct(r.peso_giro)}</td>
                    <td className="py-1.5 pr-2 text-right">{pct(r.peso_margem)}</td>
                    <td className="py-1.5 pr-2 text-right">{pct(r.peso_concorrente)}</td>
                    <td className="py-1.5 pr-2 text-right">{pct(r.peso_estoque)}</td>
                    <td className="py-1.5 pr-2 text-right">{pct(r.peso_promo ?? 0.15)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div>
          <h3 className="text-base font-semibold">Quando falta produto para uma posição</h3>
          <p className="text-xs text-muted-foreground">
            A sugestão afrouxa os critérios nesta ordem, um por vez, e mostra no Diagnóstico qual foi usado.
            A regra de família, as regras de produto e o estoque dinâmico no modo filtro nunca são afrouxados.
            Na loja com "nunca relaxar", os dois primeiros passos não existem.
          </p>
        </div>
        <ol className="list-decimal pl-5 space-y-1 text-sm">
          {FLEXIBILIZACAO.map((t) => <li key={t}>{t}</li>)}
        </ol>
      </Card>
    </div>
  );
};

export default RegrasTab;
