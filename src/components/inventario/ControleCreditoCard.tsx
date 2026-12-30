import { Save } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MESES_APROPRIACAO, montarControle, nomeMes, type ControleCredito } from "@/lib/inventarioFechamento";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const numero = (texto: string): number | null => {
  if (texto.trim() === "") return null;
  const v = Number(texto.replace(",", "."));
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;
};

interface Props {
  controle: ControleCredito;
  aoMudar: (c: ControleCredito) => void;
  aoSalvar: () => void;
  salvando: boolean;
  /** há mudança ainda não salva */
  pendente: boolean;
  info: { origem: "hub" | "navegador" | "novo"; salvoEm: string | null; erro?: string };
  /** crédito do registro F150 montado agora na tela; null quando não há */
  creditoF150: number | null;
  /** data do inventário da leitura aberta */
  dataInventario: string;
  /** a leitura aberta é só uma prévia (não é data de inventário) */
  ehPrevia: boolean;
}

/** Controle mensal do uso das 12 parcelas do crédito de CBS escriturado no F150. */
export default function ControleCreditoCard({ controle, aoMudar, aoSalvar, salvando, pendente, info, creditoF150, dataInventario, ehPrevia }: Props) {
  const r = montarControle(controle);
  const mudarMes = (mes: string, parte: { utilizado?: number | null; obs?: string }) =>
    aoMudar({ ...controle, meses: { ...controle.meses, [mes]: { utilizado: controle.meses[mes]?.utilizado ?? null, obs: controle.meses[mes]?.obs ?? "", ...parte } } });
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">Controle mensal do aproveitamento do crédito</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Depois de escriturado o F150, o crédito é abatido da CBS em 12 parcelas mensais iguais e sucessivas, a partir do mês seguinte ao da escrituração. Informe aqui o valor escriturado e, a cada mês, quanto foi de fato abatido.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Mês da escrituração do F150</Label>
          <Select value={controle.mesApropriacao} onValueChange={(v) => aoMudar({ ...controle, mesApropriacao: v })}>
            <SelectTrigger className="h-9 w-[190px]" aria-label="Mês da escrituração do F150"><SelectValue /></SelectTrigger>
            <SelectContent>{MESES_APROPRIACAO.map((m) => <SelectItem key={m} value={m}>{nomeMes(m)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ctl-credito" className="text-xs text-muted-foreground">Crédito escriturado (R$)</Label>
          <Input id="ctl-credito" type="number" min={0} step="0.01" className="h-9 w-[170px]" value={controle.creditoApropriado || ""}
            onChange={(e) => aoMudar({ ...controle, creditoApropriado: numero(e.target.value) ?? 0 })} />
        </div>
        {creditoF150 !== null && creditoF150 > 0 && (
          <Button variant="outline" className="h-9" onClick={() => aoMudar({ ...controle, creditoApropriado: creditoF150, dataInventario })}>
            Usar o crédito do F150 desta tela ({brl(creditoF150)})
          </Button>
        )}
        <Button className="h-9" onClick={aoSalvar} disabled={salvando || !pendente}>
          <Save className="mr-2 h-4 w-4" /> {salvando ? "Salvando…" : "Salvar controle"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {controle.dataInventario ? `Base: inventário de ${dataBr(controle.dataInventario)}. ` : ""}
        {info.origem === "hub" && info.salvoEm ? `Salvo no Hub em ${new Date(info.salvoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.` : ""}
        {info.origem === "navegador" && <span className="text-amber-600 dark:text-amber-400">Guardado só neste navegador: a tabela do controle ainda não está publicada no Hub{info.erro ? ` (${info.erro})` : ""}.</span>}
        {pendente && <span className="ml-1 font-medium text-foreground">Há alterações não salvas.</span>}
        {ehPrevia && creditoF150 !== null && creditoF150 > 0 && " O crédito desta tela ainda é de prévia; use o valor do inventário oficial."}
      </p>
      {controle.creditoApropriado > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Parcela</th>
                <th className="py-1 pr-3 font-medium">Mês</th>
                <th className="py-1 pr-3 text-right font-medium">Parcela prevista</th>
                <th className="py-1 pr-3 text-right font-medium">Utilizado (R$)</th>
                <th className="py-1 pr-3 text-right font-medium">Diferença</th>
                <th className="py-1 pr-3 text-right font-medium">Saldo a utilizar</th>
                <th className="py-1 font-medium">Observação</th>
              </tr>
            </thead>
            <tbody>
              {r.linhas.map((l, k) => (
                <tr key={l.mes} className="border-b last:border-0">
                  <td className="py-1 pr-3 tabular-nums">{k + 1}/12</td>
                  <td className="py-1 pr-3 whitespace-nowrap">{nomeMes(l.mes)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{brl(l.parcela)}</td>
                  <td className="py-1 pr-3 text-right">
                    <Input type="number" min={0} step="0.01" className="ml-auto h-8 w-[130px] text-right" aria-label={`Utilizado em ${nomeMes(l.mes)}`}
                      value={l.utilizado ?? ""} onChange={(e) => mudarMes(l.mes, { utilizado: numero(e.target.value) })} />
                  </td>
                  <td className={`py-1 pr-3 text-right tabular-nums ${l.diferenca !== null && l.diferenca < -0.005 ? "text-amber-600 dark:text-amber-400" : l.diferenca !== null && l.diferenca > 0.005 ? "text-destructive" : ""}`}>
                    {l.diferenca === null ? "—" : brl(l.diferenca)}
                  </td>
                  <td className="py-1 pr-3 text-right tabular-nums">{brl(l.saldo)}</td>
                  <td className="py-1">
                    <Input className="h-8 min-w-[180px]" aria-label={`Observação de ${nomeMes(l.mes)}`} value={l.obs} onChange={(e) => mudarMes(l.mes, { obs: e.target.value })} />
                  </td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-1 pr-3" colSpan={2}>Total ({r.mesesInformados} de 12 meses informados)</td>
                <td className="py-1 pr-3 text-right tabular-nums">{brl(controle.creditoApropriado)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{brl(r.totalUtilizado)}</td>
                <td className="py-1 pr-3" />
                <td className="py-1 pr-3 text-right tabular-nums">{brl(r.saldo)}</td>
                <td className="py-1" />
              </tr>
            </tbody>
          </table>
          <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
            {r.naoUtilizado > 0.005 && <li className="text-amber-600 dark:text-amber-400">{brl(r.naoUtilizado)} das parcelas já informadas não foram abatidos (CBS do mês menor que a parcela). O tratamento dessa sobra precisa ser confirmado na apuração da CBS.</li>}
            {r.naoUtilizado < -0.005 && <li className="text-destructive">Foi abatido {brl(-r.naoUtilizado)} a mais do que as parcelas dos meses informados: o regulamento prevê parcelas iguais, sem antecipar.</li>}
            <li>O crédito só abate CBS, não é devolvido em dinheiro e mercadoria do estoque de abertura devolvida ao fornecedor exige estorno da parte dela.</li>
          </ul>
        </div>
      )}
    </Card>
  );
}
