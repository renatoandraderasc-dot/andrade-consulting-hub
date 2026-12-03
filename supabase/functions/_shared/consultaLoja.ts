// ============================================================
// consultaLoja — roteamento por sistema (VR x WEBSAC x ORACLE)
//
// Dado um store_id, um nome de relatorio e os parametros:
//  - le `sistema` em store_vr_config
//  - sistema = 'WEBSAC' -> invoca a edge function websac-proxy
//    com { store_id, relatorio, params }
//  - sistema = 'VR' | 'ORACLE' (ou nulo) -> monta
//    {api_url}/relatorios/{relatorio} com os parametros + chave
//    (GET) e o header ngrok-skip-browser-warning. O JSON de retorno
//    do ORACLE e identico ao do VR, entao nada mais muda.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export interface ConfigLoja {
  api_url: string;
  api_key: string;
  sistema?: string | null;
  codigo_loja?: string | number | null;
}

export interface ResultadoConsulta {
  ok: boolean;
  dados: Record<string, unknown>[];
  erro?: string;
  /** true quando o tunel/servidor da loja esta fora do ar (HTML/ngrok) */
  semConexao?: boolean;
  /** true quando a loja nao possui conexao cadastrada */
  semConfig?: boolean;
}

export async function carregarConfigLoja(
  supabaseUrl: string,
  serviceKey: string,
  storeId: string,
): Promise<ConfigLoja | null> {
  const service = createClient(supabaseUrl, serviceKey);
  const { data } = await service
    .from("store_vr_config")
    .select("api_url, api_key, sistema, codigo_loja")
    .eq("store_id", storeId)
    .single();
  return (data as ConfigLoja) ?? null;
}

export async function consultarRelatorioLoja(opts: {
  supabaseUrl: string;
  serviceKey: string;
  storeId: string;
  relatorio: string;
  params?: Record<string, unknown>;
  /** evita reler store_vr_config quando o chamador ja tem a config */
  cfg?: ConfigLoja | null;
  timeoutMs?: number;
}): Promise<ResultadoConsulta> {
  const { supabaseUrl, serviceKey, storeId, relatorio, params, timeoutMs = 25000 } = opts;

  const cfg = opts.cfg !== undefined
    ? opts.cfg
    : await carregarConfigLoja(supabaseUrl, serviceKey, storeId);

  if (!cfg) {
    return { ok: false, dados: [], semConfig: true, erro: "loja sem conexao cadastrada" };
  }
  const sistema = (cfg.sistema ?? "VR").toUpperCase();

  // ---------- WebSac ----------
  if (sistema === "WEBSAC") {
    try {
      const resp = await fetch(`${supabaseUrl}/functions/v1/websac-proxy`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
        body: JSON.stringify({ store_id: storeId, relatorio, params: params ?? {} }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = await resp.json().catch(() => null) as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | null;
      const erro = !Array.isArray(body) ? (body?.erro as string | undefined) : undefined;
      if (!resp.ok || erro) {
        return { ok: false, dados: [], erro: `WebSac: ${erro ?? resp.status}` };
      }
      const dados = Array.isArray(body)
        ? body
        : ((body?.dados as Record<string, unknown>[]) ?? []);
      return { ok: true, dados };
    } catch (e) {
      return { ok: false, dados: [], erro: e instanceof Error ? e.message : String(e) };
    }
  }

  // ---------- DIRECTOR (SQL Server via ponte HTTP) ----------
  // GET {api_url}/relatorio/{nome}?loja=&inicio=&fim=&chave=
  if (sistema === "DIRECTOR") {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined && v !== null) q.set(k, String(v));
    }
    if (!q.get("loja")?.trim() && cfg.codigo_loja != null) q.set("loja", String(cfg.codigo_loja)); // empty = not sent
    q.set("chave", cfg.api_key);
    // Nomes equivalentes na ponte DIRECTOR (algumas pontes publicam nomes diferentes)
    const ALIAS_DIRECTOR: Record<string, string[]> = {
      vendas_secao_periodo: ["vendas_secao_periodo", "vendas_departamento_dia", "vendas_secao_dia"],
      vendas_departamento_periodo: ["vendas_departamento_periodo", "vendas_secao_periodo", "vendas_departamento_dia", "vendas_secao_dia"],
      vendas_departamento_dia: ["vendas_departamento_dia", "vendas_secao_dia"],
      vendas_hierarquia_periodo: ["vendas_produto_periodo"],
      compras_vendas_produto: ["compras_vendas_produto", "compras_produto_periodo", "compras_vendas_por_produto", "vendas_produto_periodo"],
    };
    const candidatos = ALIAS_DIRECTOR[relatorio] ?? [relatorio];
    const base = cfg.api_url.replace(/\/+$/, "");
    let ultimoErro = "";
    for (const nome of candidatos) {
      const url = `${base}/relatorio/${nome}?${q.toString()}`;
      try {
        const resp = await fetch(url, {
          headers: {
            "ngrok-skip-browser-warning": "true",
            "User-Agent": "AndradeHub/1.0",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        const texto = await resp.text();
        const pareceHtml = /^\s*<(!doctype|html)/i.test(texto) || /ngrok/i.test(texto.slice(0, 500));
        if (!resp.ok) {
          if (pareceHtml) {
            return { ok: false, dados: [], semConexao: true, erro: `sem conexao DIRECTOR (servidor respondeu ${resp.status})` };
          }
          ultimoErro = `API DIRECTOR ${resp.status}: ${texto.slice(0, 300)}`;
          if (/relatorio nao encontrado/i.test(texto) || resp.status === 404) continue;
          return { ok: false, dados: [], erro: ultimoErro };
        }
        try {
          const dados = JSON.parse(texto);
          if (dados && !Array.isArray(dados) && dados.erro) {
            ultimoErro = String(dados.erro);
            if (/relatorio nao encontrado/i.test(ultimoErro)) continue;
            return { ok: false, dados: [], erro: ultimoErro };
          }
          return { ok: true, dados: Array.isArray(dados) ? dados : (dados?.dados ?? []) };
        } catch {
          return {
            ok: false, dados: [], semConexao: pareceHtml,
            erro: pareceHtml ? "sem conexao DIRECTOR (resposta invalida do tunel)" : "resposta DIRECTOR nao e JSON",
          };
        }
      } catch (e) {
        ultimoErro = e instanceof Error ? e.message : String(e);
      }
    }
    return { ok: false, dados: [], erro: ultimoErro || "relatorio nao encontrado na ponte DIRECTOR" };
  }


  // ---------- VR / ORACLE (mesmo contrato HTTP) ----------
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v !== undefined && v !== null) qs.set(k, String(v));
  }
  // ORACLE exige o codigo da loja em todos os relatorios (bind :loja).
  // Nos demais conectores (VR) o parametro e enviado quando a loja tem codigo
  // cadastrado — conectores que nao filtram por loja simplesmente o ignoram.
  if (!qs.get("loja")?.trim() && cfg.codigo_loja != null) { // empty = not sent
    qs.set("loja", String(cfg.codigo_loja));
  }

  qs.set("chave", cfg.api_key);

  const base = (n: string) => n.toLowerCase().replace(/^[\s\d]*[-_.]?\s*/, "").trim();

  // Sinonimos conhecidos por relatorio (nomes usados por pontes diferentes).
  const SINONIMOS: Record<string, string[]> = {
    compras_vendas_periodo: ["compras_x_vendas", "compras_vendas", "compras_periodo", "compras_por_secao"],
    compras_por_fornecedor: ["compras_fornecedor", "fornecedores_compras"],
    estoque_dinamico: ["estoque_atual", "estoque", "estoque_produtos"],
  };

  async function chamar(nome: string): Promise<ResultadoConsulta> {
    const raiz = `${opts.cfg?.api_url?.replace(/\/+$/, "") ?? cfg?.api_url.replace(/\/+$/, "")}/relatorios/${nome}`;
    const url = `${raiz}?${qs.toString()}`;
    // URLs muito longas (listas de codigos/itens) estouram o limite da ponte
    // (431/414). Nesses casos enviamos os parametros no corpo via POST.
    const usarPost = url.length > 1800;
    const corpo: Record<string, string> = {};
    for (const [k, v] of qs.entries()) corpo[k] = v;
    try {
      let resp = usarPost
        ? await fetch(raiz, {
            method: "POST",
            headers: { "ngrok-skip-browser-warning": "true", "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
            signal: AbortSignal.timeout(timeoutMs),
          })
        : await fetch(url, {
            headers: { "ngrok-skip-browser-warning": "true" },
            signal: AbortSignal.timeout(timeoutMs),
          });
      // Ponte reclamou do tamanho da URL: tenta novamente via POST.
      if (!usarPost && (resp.status === 431 || resp.status === 414)) {
        resp = await fetch(raiz, {
          method: "POST",
          headers: { "ngrok-skip-browser-warning": "true", "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(timeoutMs),
        });
      }
      // Ponte sem suporte a POST (Express responde 404/405 em HTML):
      // tenta o mesmo relatorio via GET.
      if (usarPost && (resp.status === 404 || resp.status === 405 || resp.status === 501)) {
        resp = await fetch(url, {
          headers: { "ngrok-skip-browser-warning": "true" },
          signal: AbortSignal.timeout(timeoutMs),
        });
      }
      if (resp.status === 431 || resp.status === 414) {
        return { ok: false, dados: [], erro: "consulta grande demais para a ponte da loja (reduza o lote)" };
      }
      const texto = await resp.text();
      const pareceHtml = /^\s*<(!doctype|html)/i.test(texto) || /ngrok/i.test(texto.slice(0, 500));
      if (!resp.ok) {
        if (pareceHtml) {
          return {
            ok: false, dados: [], semConexao: true,
            erro: `sem conexao VR (servidor respondeu ${resp.status})`,
          };
        }
        return { ok: false, dados: [], erro: `API VR ${resp.status}: ${texto.slice(0, 300)}` };
      }
      try {
        const dados = JSON.parse(texto);
        if (dados && !Array.isArray(dados) && dados.erro) {
          return { ok: false, dados: [], erro: String(dados.erro) };
        }
        return { ok: true, dados: Array.isArray(dados) ? dados : (dados?.dados ?? []) };
      } catch {
        if (pareceHtml) {
          return { ok: false, dados: [], semConexao: true, erro: "sem conexao VR (resposta invalida do tunel)" };
        }
        return { ok: false, dados: [], erro: "resposta VR nao e JSON" };
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      const queda = /tls handshake|handshake eof|connection reset|connect\)|broken pipe|unexpected eof/i.test(m);
      return queda
        ? { ok: false, dados: [], semConexao: true, erro: `tunnel instavel: sem conexao VR (${m.slice(0, 120)})` }
        : { ok: false, dados: [], erro: m };
    }
  }

  // Tunel (Tailscale/ngrok) costuma cair por segundos: tenta de novo apos 2s e 5s.
  async function chamarComRetry(nome: string): Promise<ResultadoConsulta> {
    let r = await chamar(nome);
    for (const espera of [2000, 5000]) {
      if (r.ok || !/tunnel instavel/.test(r.erro ?? "")) break;
      await new Promise((ok) => setTimeout(ok, espera));
      r = await chamar(nome);
    }
    return r;
  }

  // 1a tentativa: nome pedido
  const primeira = await chamarComRetry(relatorio);
  const faltando = (msg?: string) =>
    !!msg && /404|relatorio nao encontrado|nao encontrado|nao existe|nao cadastrado/i.test(msg);
  if (primeira.ok || primeira.semConexao || !faltando(primeira.erro)) return primeira;

  // 2a: nomes com prefixo numerico e sinonimos conhecidos
  const alvo = base(relatorio);
  const tentativas = new Set<string>();
  for (const p of ["01", "02", "03", "04"]) tentativas.add(`${p}-${alvo}`);
  for (const s of SINONIMOS[alvo] ?? []) tentativas.add(s);

  // Se a ponte listou os relatorios disponiveis no erro, usamos essa lista.
  const lista = primeira.erro?.match(/"disponiveis"\s*:\s*\[([^\]]*)/);
  if (lista) {
    const nomes = lista[1].split(",").map((s) => s.replace(/[\\"\s]/g, "")).filter(Boolean);
    const candidatos = nomes.filter((n) => base(n) === alvo || (SINONIMOS[alvo] ?? []).includes(base(n)));
    for (const n of candidatos) tentativas.add(n);
  }

  let ultimo = primeira;
  for (const nome of tentativas) {
    if (nome === relatorio) continue;
    const r = await chamar(nome);
    if (r.ok) return r;
    if (r.semConexao) return r;
    if (!faltando(r.erro)) ultimo = r;
  }
  return ultimo;
}

