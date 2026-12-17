// Leaflet schedule: generates the DRAFT of each recurring leaflet a few days before it starts.
// It never approves a leaflet and never schedules a promotion in the ERP.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hojeBrasilia, ontemBrasilia } from "../_shared/cacheRelatorio.ts";
import { pendentesDaAgenda } from "./agendaPendentes.ts";

type Row = Record<string, unknown>;

export async function rodarAgenda(o: {
  service: SupabaseClient; supabaseUrl: string; serviceKey: string; limiteMs?: number;
}): Promise<Row> {
  const { service } = o;
  const comeco = Date.now();
  const hoje = hojeBrasilia(), ontem = ontemBrasilia();
  const { data: lojas } = await service.from("encarte_config_loja")
    .select("store_id, gerar_dias_antes").eq("gerar_automatico", true);
  const dias = new Map((lojas ?? []).map((l: Row) => [String(l.store_id), Number(l.gerar_dias_antes ?? 2)]));
  if (!dias.size) return { ok: true, hoje, gerados: 0, pendentes: 0 };
  const { data: linhas } = await service.from("encarte_agenda_loja").select("*")
    .eq("ativo", true).in("store_id", [...dias.keys()]);
  const pendentes = pendentesDaAgenda((linhas ?? []) as Row[], dias, hoje);

  const marcar = (id: unknown, campos: Row) =>
    service.from("encarte_agenda_loja").update({ ...campos, updated_at: new Date().toISOString() }).eq("id", id);
  const ontemSalvo = new Map<string, boolean>();
  let gerados = 0, aguardando = 0, falhas = 0, adiados = 0;
  for (const p of pendentes) {
    const a = p.agenda, loja = String(a.store_id);
    const { data: existe } = await service.from("encarte_gerado").select("id")
      .eq("store_id", loja).eq("modelo_id", a.modelo_id).eq("data_inicio", p.inicio).eq("data_fim", p.fim)
      .neq("status", "cancelado").limit(1);
    if (existe?.length) continue;
    // Each generation can take over a minute; what does not fit waits for the next hourly run.
    if (Date.now() - comeco > (o.limiteMs ?? 100000)) { adiados++; continue; }
    if (!ontemSalvo.has(loja)) {
      const { data: dia } = await service.from("relatorio_cache").select("id")
        .eq("store_id", loja).eq("relatorio", "ranking_produtos").eq("fim", ontem).gt("linhas", 0).limit(1);
      ontemSalvo.set(loja, !!dia?.length);
    }
    if (!ontemSalvo.get(loja)) {
      aguardando++;
      await marcar(a.id, { ultimo_erro: "aguardando a sincronização de ontem" });
      continue;
    }
    try {
      const resp = await fetch(`${o.supabaseUrl}/functions/v1/sugerir-encarte`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${o.serviceKey}`, apikey: o.serviceKey },
        body: JSON.stringify({
          store_id: loja, modelo_id: a.modelo_id, calendario_id: a.calendario_id ?? null,
          data_inicio: p.inicio, data_fim: p.fim, agenda_id: a.id,
        }),
        signal: AbortSignal.timeout(145000),
      });
      const corpo = await resp.json().catch(() => null) as Row | null;
      if (!resp.ok || corpo?.erro || !corpo?.encarte_id) {
        throw new Error(String(corpo?.erro === "relatorio_ausente" ? "a loja não tem o relatório do encarte na ponte" : corpo?.erro ?? `resposta ${resp.status}`));
      }
      gerados++;
      await marcar(a.id, { ultima_geracao: hoje, ultimo_erro: null });
    } catch (e) {
      falhas++;
      await marcar(a.id, { ultimo_erro: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  return { ok: true, hoje, pendentes: pendentes.length, gerados, aguardando, falhas, adiados };
}
