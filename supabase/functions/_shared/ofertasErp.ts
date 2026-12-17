// Offers registered in the store ERP (bridge report `ofertas_periodo`) saved as promotion events
// of the leaflet history (encarte_promo_evento, origem 'erp'). Used by the daily sync.
import { createClient } from "npm:@supabase/supabase-js@2";
import { consultarRelatorioLoja, type ConfigLoja } from "./consultaLoja.ts";
import { linhasDeOferta } from "./ofertasLinhas.ts";

const somaDia = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function gravarOfertasDoErp(o: {
  supabaseUrl: string; serviceKey: string; storeId: string; cfg: ConfigLoja;
}): Promise<number> {
  const hoje = new Date().toISOString().slice(0, 10);
  const r = await consultarRelatorioLoja({
    supabaseUrl: o.supabaseUrl, serviceKey: o.serviceKey, storeId: o.storeId, relatorio: "ofertas_periodo",
    params: { inicio: somaDia(hoje, -35), fim: somaDia(hoje, 14) }, cfg: o.cfg, timeoutMs: 60000,
  });
  if (!r.ok) return 0;
  const linhas = linhasDeOferta(r.dados, o.storeId);
  const service = createClient(o.supabaseUrl, o.serviceKey);
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await service.from("encarte_promo_evento")
      .upsert(linhas.slice(i, i + 500), { onConflict: "store_id,codigo,data_inicio,origem" });
    if (error) throw new Error(error.message);
  }
  return linhas.length;
}
