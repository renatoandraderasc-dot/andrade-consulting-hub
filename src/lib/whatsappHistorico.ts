/** Monta o Histórico das mensagens do WhatsApp: para quem foi (cliente e contatos) e o que foi enviado. */
export interface ContatoHist { id: string; nome: string; telefone: string; store_id: string | null }
export interface CampanhaHist { id: string; titulo: string; mensagem: string | null; imagens: string[] | null; contato_ids: string[] | null; status: string; created_at: string }
export interface EnvioHist { campanha_id: string; contato_id: string | null; telefone: string; status: string; imagens: string[] | null }
export interface StatusHist { id: string; tipo: string; contato_id: string | null; status: string; erro: string | null; mensagem: string | null; created_at: string }

export interface ItemHistorico {
  id: string;
  origem: "manual" | "automatico";
  campanhaId: string | null;
  titulo: string;
  data: string;
  status: string;
  clientes: string[];
  contatos: string[];
  texto: string;
  imagens: number;
  prints: string[];
  enviados: number;
  falhas: number;
  pendentes: number;
  erro: string | null;
}

const TIPOS: Record<string, string> = { diario: "Resumo diário", nota: "Aviso de entrada de nota" };

/** Print salvo como prints/<campanha>/<loja>-<relatorio>-<n>.<ext>: devolve a loja e a tela. */
export function lerPrint(path: string): { lojaId: string; relatorioId: string } | null {
  const m = /^prints\/[^/]+\/([0-9a-f-]{36})-(.+)-\d+\.\w+$/i.exec(path || "");
  return m ? { lojaId: m[1], relatorioId: m[2] } : null;
}

const unicos = (v: (string | null | undefined)[]) => Array.from(new Set(v.filter(Boolean) as string[]));

export function montarHistorico(e: {
  campanhas: CampanhaHist[]; envios: EnvioHist[]; status: StatusHist[];
  contatos: ContatoHist[]; lojas: { id: string; name: string }[]; relatorios: { id: string; nome: string }[];
}): ItemHistorico[] {
  const contato = new Map(e.contatos.map((c) => [c.id, c]));
  const loja = new Map(e.lojas.map((l) => [l.id, l.name]));
  const tela = new Map(e.relatorios.map((r) => [r.id, r.nome]));
  const porCampanha = new Map<string, EnvioHist[]>();
  for (const env of e.envios) porCampanha.set(env.campanha_id, [...(porCampanha.get(env.campanha_id) || []), env]);

  const manuais = e.campanhas.map((k): ItemHistorico => {
    const envs = porCampanha.get(k.id) || [];
    const prints = envs.flatMap((x) => x.imagens || []).map(lerPrint).filter(Boolean) as { lojaId: string; relatorioId: string }[];
    // Teste vai para o número digitado, não para os contatos marcados.
    const ids = k.status === "teste" ? [] : envs.length ? envs.map((x) => x.contato_id) : k.contato_ids || [];
    const nomes = envs.length && k.status !== "teste"
      ? envs.map((x) => (x.contato_id && contato.get(x.contato_id)?.nome) || x.telefone)
      : ids.map((id) => (id && contato.get(id)?.nome) || null);
    return {
      id: `c:${k.id}`, origem: "manual", campanhaId: k.id, titulo: k.titulo, data: k.created_at, status: k.status,
      clientes: unicos([...prints.map((p) => loja.get(p.lojaId)), ...ids.map((id) => id && loja.get(contato.get(id)?.store_id || ""))]),
      contatos: k.status === "teste" ? ["Número de teste"] : unicos(nomes),
      texto: (k.mensagem || "").trim(),
      imagens: (k.imagens || []).length,
      prints: unicos(prints.map((p) => tela.get(p.relatorioId) || p.relatorioId)),
      enviados: envs.filter((x) => x.status === "enviado").length,
      falhas: envs.filter((x) => x.status === "erro").length,
      pendentes: envs.filter((x) => x.status === "pendente").length,
      erro: null,
    };
  });

  const automaticos = e.status.map((s): ItemHistorico => {
    const c = s.contato_id ? contato.get(s.contato_id) : undefined;
    const texto = (s.mensagem || "").trim();
    // Contato sem loja: o cabeçalho do resumo traz o cliente ("Resumo de 07/12/2026 — Loja").
    const noTexto = /—\s*(.+)$/.exec(texto.split("\n")[0] || "")?.[1]?.replace(/\*/g, "").trim();
    return {
      id: `s:${s.id}`, origem: "automatico", campanhaId: null, titulo: TIPOS[s.tipo] || s.tipo, data: s.created_at, status: s.status,
      clientes: unicos([loja.get(c?.store_id || "") || noTexto]),
      contatos: unicos([c?.nome]),
      texto, imagens: 0, prints: [],
      enviados: s.status === "enviado" ? 1 : 0, falhas: s.status === "erro" ? 1 : 0, pendentes: 0,
      erro: s.erro,
    };
  });

  return [...manuais, ...automaticos].sort((a, b) => b.data.localeCompare(a.data));
}

/** Uma linha dizendo o que foi enviado: texto, imagens e telas. */
export function resumoEnviado(i: ItemHistorico): string {
  const partes: string[] = [];
  if (i.texto) partes.push(i.texto.replace(/\s+/g, " "));
  if (i.imagens) partes.push(`${i.imagens} ${i.imagens === 1 ? "imagem" : "imagens"}`);
  if (i.prints.length) partes.push(`Prints: ${i.prints.join(", ")}`);
  return partes.join(" · ") || "Sem conteúdo registrado";
}
