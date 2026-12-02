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

interface Props {
  storeId: string;
  isAdmin: boolean;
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
};

const CAMPOS = Object.keys(PADRAO).join(", ");

const ETAPAS = [
  "Só entram produtos com preço de venda e que não estejam na lista de produtos bloqueados ou excluídos em Capa & Verso.",
  "Produtos fixados em Capa & Verso ocupam primeiro as posições deles.",
  "Cada posição do modelo procura produtos do departamento (e da categoria, quando definida) com venda no período.",
  "Ficam de fora os que estão abaixo da margem mínima, os que saíram em encarte dentro da janela de não repetir e os sem estoque.",
  "Um produto nunca aparece duas vezes, e produtos da mesma família seguem a regra escolhida abaixo.",
  "Entre os que sobraram, passam na frente os que estiveram em promoção recentemente e os com estoque dinâmico alto (quem tem os dois vem primeiro).",
  "Depois vale a maior pontuação: giro, folga de margem, preço do concorrente e estoque, com os pesos da faixa.",
  "Estoque dinâmico é a quantidade da última entrada menos o que vendeu desde essa entrada.",
  "O preço de oferta parte do desconto do calendário, mira 1% abaixo do concorrente e respeita o piso de margem e o desconto máximo da faixa.",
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

const RegrasTab = ({ storeId, isAdmin }: Props) => {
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
      </Card>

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
            A regra de família e a de não repetir o produto nunca são afrouxadas aqui.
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
