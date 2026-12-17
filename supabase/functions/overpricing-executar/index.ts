// ============================================================
// overpricing-executar
// Execucao agendada do Overpricing (de hora em hora). Nao depende de ninguem conectado ao Hub:
// envia o lote ao VR no dia de inicio, confere se foi efetivado, acompanha os precos durante a
// vigencia e envia o lote de retorno no dia seguinte ao termino.
// Aceita somente a chave de servico ou o segredo do agendador.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { consultarRelatorioLoja } from "../_shared/consultaLoja.ts";
import { processarTodas } from "../_shared/overpricingMotor.ts";

Deno.serve(async (req) => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (req.headers.get("Authorization") !== `Bearer ${serviceKey}` && authenticateCronRequest(req)) return json({ erro: "nao autorizado" }, 401);
    const amb = { service: createClient(supabaseUrl, serviceKey), supabaseUrl, serviceKey, consultar: consultarRelatorioLoja };
    const tarefa = processarTodas(amb)
      .then((r) => console.log(`[overpricing-executar] ${JSON.stringify(r)}`))
      .catch((e) => console.error(`[overpricing-executar] falhou: ${e instanceof Error ? e.message : e}`));
    // deno-lint-ignore no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime?.waitUntil) { runtime.waitUntil(tarefa); return json({ ok: true, execucao: "iniciada" }); }
    await tarefa;
    return json({ ok: true, execucao: "concluida" });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});
