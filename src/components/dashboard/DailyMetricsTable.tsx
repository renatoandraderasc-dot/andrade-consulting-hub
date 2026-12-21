import { fmtMargem } from "@/lib/formatoMargem";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DailyRow {
  date: string;
  iso?: string;
  tipoDia: string;
  metaVendas: number;
  realizadoVendas: number;
  projecaoVendas: number;
  metaLucro: number;
  realizadoLucro: number;
  projecaoLucro: number;
  metaMargemPct: number;
  realizadoMargemPct: number;
  projecaoMargemPct: number;
  metaVolume: number;
  realizadoVolume: number;
  projecaoVolume: number;
}

const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const fmt = (v: number) => num.format(v || 0);
const pct = (v: number) => `${(v || 0).toFixed(2)}%`;
const pctAting = (real: number, meta: number) => (meta > 0 ? (real / meta) * 100 : 0);

// Dia da semana por extenso (Segunda, Terça, ...) a partir da data da linha.
const DIAS_SEMANA = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

const FIM_DE_SEMANA = new Set(["Sábado", "Domingo"]);

const diaSemana = (row: DailyRow) => {
  let d: Date | null = null;
  if (row.iso) {
    d = new Date(`${row.iso}T12:00:00`);
  } else if (row.date) {
    const [dd, mm, yyyy] = row.date.split("/");
    if (dd && mm && yyyy) d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), 12);
  }
  if (!d || isNaN(d.getTime())) return "";
  return DIAS_SEMANA[d.getDay()];
};

const StatusIcon = ({ ok }: { ok: boolean }) =>
  ok ? (
    <CheckCircle2 className="w-3.5 h-3.5 text-success inline" />
  ) : (
    <XCircle className="w-3.5 h-3.5 text-danger inline" />
  );

// Célula de % com hover mostrando os valores absolutos (Meta, Realizado e %)
const PctCell = ({ real, meta, money }: { real: number; meta: number; money?: boolean }) => {
  const p = pctAting(real, meta);
  const f = money ? (v: number) => `R$ ${fmt(v)}` : fmt;
  return (
    <td
      className="px-3 py-2 text-right"
      title={`Meta ${f(meta)} · Realizado ${f(real)} · ${pct(p)}`}
    >
      {pct(p)}
    </td>
  );
};

const DailyMetricsTable = ({ data }: { data: DailyRow[] }) => {
  if (data.length === 0) {
    return (
      <div className="rounded-lg bg-card border border-border p-6 text-center">
        <p className="text-sm text-muted-foreground">Nenhum dado diário cadastrado para este período.</p>
      </div>
    );
  }

  const t = data.reduce(
    (acc, r) => ({
      metaVendas: acc.metaVendas + r.metaVendas,
      realizadoVendas: acc.realizadoVendas + r.realizadoVendas,
      metaLucro: acc.metaLucro + r.metaLucro,
      realizadoLucro: acc.realizadoLucro + r.realizadoLucro,
      metaVolume: acc.metaVolume + r.metaVolume,
      realizadoVolume: acc.realizadoVolume + r.realizadoVolume,
    }),
    {
      metaVendas: 0, realizadoVendas: 0,
      metaLucro: 0, realizadoLucro: 0,
      metaVolume: 0, realizadoVolume: 0,
    },
  );
  // Margin totals derived consistently: total lucro / total vendas
  const metaMargemTotal = t.metaVendas > 0 ? (t.metaLucro / t.metaVendas) * 100 : 0;
  const realMargemTotal = t.realizadoVendas > 0 ? (t.realizadoLucro / t.realizadoVendas) * 100 : 0;

  return (
    <div className="rounded-lg bg-card border border-border overflow-hidden mb-6">
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular">
          <thead>
            <tr className="text-muted-foreground border-b border-border">
              <th colSpan={2} className="px-3 py-2 text-left font-medium uppercase tracking-wider text-[11px]" />
              <th colSpan={3} className="px-3 py-2 text-center font-medium uppercase tracking-wider text-[11px] border-l border-border">Vendas</th>
              <th colSpan={3} className="px-3 py-2 text-center font-medium uppercase tracking-wider text-[11px] border-l border-border">Lucro</th>
              <th colSpan={3} className="px-3 py-2 text-center font-medium uppercase tracking-wider text-[11px] border-l border-border">Margem</th>
              <th colSpan={3} className="px-3 py-2 text-center font-medium uppercase tracking-wider text-[11px] border-l border-border">Volume</th>
            </tr>
            <tr className="text-muted-foreground uppercase tracking-wider text-[10px] border-b border-border">
              <th className="px-3 py-2 text-left font-medium">Data</th>
              <th className="px-3 py-2 text-left font-medium">Tipo</th>
              <th className="px-3 py-2 text-right font-medium border-l border-border">Meta</th>
              <th className="px-3 py-2 text-right font-medium">Realiz.</th>
              <th className="px-3 py-2 text-right font-medium">%</th>
              <th className="px-3 py-2 text-right font-medium border-l border-border">Meta</th>
              <th className="px-3 py-2 text-right font-medium">Realiz.</th>
              <th className="px-3 py-2 text-right font-medium">%</th>
              <th className="px-3 py-2 text-right font-medium border-l border-border">Meta</th>
              <th className="px-3 py-2 text-right font-medium">Realiz.</th>
              <th className="px-3 py-2 text-right font-medium">%</th>
              <th className="px-3 py-2 text-right font-medium border-l border-border">Meta</th>
              <th className="px-3 py-2 text-right font-medium">Realiz.</th>
              <th className="px-3 py-2 text-right font-medium">%</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => {
              const vendasOk = row.realizadoVendas >= row.metaVendas && row.metaVendas > 0;
              const lucroOk = row.realizadoLucro >= row.metaLucro && row.metaLucro > 0;
              const margemOk = row.realizadoMargemPct >= row.metaMargemPct && row.metaMargemPct > 0;
              const volumeOk = row.realizadoVolume >= row.metaVolume && row.metaVolume > 0;
              const dia = diaSemana(row);
              return (
                <tr key={i} className="border-b border-border/60 hover:bg-secondary/40 transition-colors">
                  <td className="px-3 py-2">{row.date}</td>
                  <td
                    className={cn(
                      "px-3 py-2 text-[11px] uppercase tracking-wider",
                      FIM_DE_SEMANA.has(dia) ? "text-primary font-semibold" : "text-muted-foreground",
                    )}
                  >
                    {dia}
                  </td>
                  <td className="px-3 py-2 text-right border-l border-border/60">{fmt(row.metaVendas)}</td>
                  <td className="px-3 py-2 text-right"><StatusIcon ok={vendasOk} /> {fmt(row.realizadoVendas)}</td>
                  <PctCell real={row.realizadoVendas} meta={row.metaVendas} money />
                  <td className="px-3 py-2 text-right border-l border-border/60">{fmt(row.metaLucro)}</td>
                  <td className="px-3 py-2 text-right"><StatusIcon ok={lucroOk} /> {fmt(row.realizadoLucro)}</td>
                  <PctCell real={row.realizadoLucro} meta={row.metaLucro} money />
                  <td className="px-3 py-2 text-right border-l border-border/60">{fmtMargem(row.metaMargemPct)}</td>
                  <td className="px-3 py-2 text-right"><StatusIcon ok={margemOk} /> {fmtMargem(row.realizadoMargemPct)}</td>
                  <PctCell real={row.realizadoMargemPct} meta={row.metaMargemPct} />
                  <td className="px-3 py-2 text-right border-l border-border/60">{fmt(row.metaVolume)}</td>
                  <td className="px-3 py-2 text-right"><StatusIcon ok={volumeOk} /> {fmt(row.realizadoVolume)}</td>
                  <PctCell real={row.realizadoVolume} meta={row.metaVolume} />
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-secondary/60 text-foreground font-semibold border-t border-border">
              <td className="px-3 py-2.5 text-left uppercase tracking-wider text-[11px]">Total</td>
              <td className="px-3 py-2.5" />
              <td className="px-3 py-2.5 text-right border-l border-border">{fmt(t.metaVendas)}</td>
              <td className="px-3 py-2.5 text-right">{fmt(t.realizadoVendas)}</td>
              <td className="px-3 py-2.5 text-right">{pct(pctAting(t.realizadoVendas, t.metaVendas))}</td>
              <td className="px-3 py-2.5 text-right border-l border-border">{fmt(t.metaLucro)}</td>
              <td className="px-3 py-2.5 text-right">{fmt(t.realizadoLucro)}</td>
              <td className="px-3 py-2.5 text-right">{pct(pctAting(t.realizadoLucro, t.metaLucro))}</td>
              <td className="px-3 py-2.5 text-right border-l border-border">{fmtMargem(metaMargemTotal)}</td>
              <td className="px-3 py-2.5 text-right">{fmtMargem(realMargemTotal)}</td>
              <td className="px-3 py-2.5 text-right">{pct(pctAting(realMargemTotal, metaMargemTotal))}</td>
              <td className="px-3 py-2.5 text-right border-l border-border">{fmt(t.metaVolume)}</td>
              <td className="px-3 py-2.5 text-right">{fmt(t.realizadoVolume)}</td>
              <td className="px-3 py-2.5 text-right">{pct(pctAting(t.realizadoVolume, t.metaVolume))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};

export default DailyMetricsTable;
