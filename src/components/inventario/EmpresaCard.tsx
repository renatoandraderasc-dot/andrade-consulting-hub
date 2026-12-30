import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import type { LojaSimples } from "@/lib/lojasPermitidas";
import { totalEmpresa, type LojaEmpresa } from "@/lib/inventarioFechamento";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  /** as outras lojas que o usuário pode ver (sem a loja aberta) */
  outras: LojaSimples[];
  selecionadas: string[];
  aoMudar: (ids: string[]) => void;
  /** a loja aberta primeiro, depois as selecionadas */
  linhas: LojaEmpresa[];
  carregando: boolean;
  dataBr: string;
  semCredito: boolean;
}

/** Soma o inventário e o crédito das lojas da mesma empresa, com as leituras já salvas no Hub. */
export default function EmpresaCard({ outras, selecionadas, aoMudar, linhas, carregando, dataBr, semCredito }: Props) {
  const total = totalEmpresa(linhas);
  const valor = (v: number) => (semCredito ? "—" : brl(v));
  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">Crédito total da empresa</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Marque as outras lojas da mesma empresa para somar. As outras lojas entram com a leitura de {dataBr} já salva no Hub, pelo estoque do sistema e com o mesmo regime e o mesmo valor do item escolhidos acima. Cada loja escritura o próprio F150; o total serve para a visão da empresa.
      </p>
      <div className="mt-3 flex max-h-32 flex-wrap gap-x-5 gap-y-2 overflow-y-auto">
        {outras.map((l) => (
          <label key={l.id} className="flex items-center gap-2 text-sm">
            <Checkbox checked={selecionadas.includes(l.id)} aria-label={`Somar ${l.name}`}
              onCheckedChange={(v) => aoMudar(v === true ? [...selecionadas, l.id] : selecionadas.filter((id) => id !== l.id))} />
            {l.name}
          </label>
        ))}
      </div>
      {selecionadas.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Loja</th>
                <th className="py-1 pr-3 text-right font-medium">Itens com estoque</th>
                <th className="py-1 pr-3 text-right font-medium">Valor do inventário</th>
                <th className="py-1 pr-3 text-right font-medium">Base que gera crédito</th>
                <th className="py-1 pr-3 text-right font-medium">Crédito de CBS</th>
                <th className="py-1 pr-3 text-right font-medium">Parcela mensal</th>
                <th className="py-1 text-right font-medium">Crédito a confirmar</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.storeId} className="border-b">
                  <td className="py-1 pr-3">
                    {l.nome}
                    {l.resumo && l.semNotas && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">sem a leitura das notas</span>}
                  </td>
                  {l.resumo ? (
                    <>
                      <td className="py-1 pr-3 text-right tabular-nums">{l.resumo.itensValorados.toLocaleString("pt-BR")}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{brl(l.resumo.valorInventario)}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{valor(l.resumo.baseElegivel)}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{valor(l.resumo.creditoElegivel)}</td>
                      <td className="py-1 pr-3 text-right tabular-nums">{valor(l.resumo.parcela)}</td>
                      <td className="py-1 text-right tabular-nums">{valor(l.resumo.creditoConferir)}</td>
                    </>
                  ) : (
                    <td colSpan={6} className="py-1 text-destructive">
                      {carregando ? "Lendo o que está salvo…" : `Sem leitura salva de ${dataBr}: abra esta loja, escolha a mesma data e clique em Atualizar. Fica fora do total.`}
                    </td>
                  )}
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-1 pr-3">Total da empresa{total.comLeitura < total.lojas ? ` (${total.comLeitura} de ${total.lojas} lojas)` : ""}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{total.itens.toLocaleString("pt-BR")}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{brl(total.valorInventario)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{valor(total.baseElegivel)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{valor(total.creditoElegivel)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{valor(total.parcela)}</td>
                <td className="py-1 text-right tabular-nums">{valor(total.creditoConferir)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
