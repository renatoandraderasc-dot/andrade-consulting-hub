/** Cadastro de loja: dados da loja e da conexão com o sistema dela. Regras puras, sem acesso a banco. */
export const SISTEMAS = ["VR", "ORACLE", "WEBSAC", "DIRECTOR", "SISCOMP", "ALTERDATA"] as const;

export const MODOS_SYNC = [
  { value: "ao_vivo", label: "Consulta ao sistema na hora" },
  { value: "diario_d1", label: "Dados salvos até ontem (D-1)" },
] as const;

export interface LojaForm {
  nome: string;
  area: string;
  colaboradores: string;
  sistema: string;
  apiUrl: string;
  apiKey: string;
  codigoLoja: string;
  modoSync: string;
  maxDias: string;
  idUsuarioVr: string;
  ativa: boolean;
}

/** Conexão já salva (sem a chave, que nunca volta para a tela). */
export interface ConexaoSalva {
  store_id: string;
  sistema: string | null;
  api_url: string | null;
  codigo_loja: string | null;
  modo_sync: string | null;
  max_dias_consulta: number | null;
  id_usuario_vr: number | null;
  enabled: boolean | null;
}

export const formVazio = (): LojaForm => ({
  nome: "", area: "", colaboradores: "", sistema: "VR", apiUrl: "", apiKey: "",
  codigoLoja: "", modoSync: "ao_vivo", maxDias: "", idUsuarioVr: "", ativa: true,
});

export function formDaLoja(
  loja: { name: string; area_m2: number | null; colaboradores: number | null },
  cfg?: ConexaoSalva | null,
): LojaForm {
  return {
    nome: loja.name,
    area: String(loja.area_m2 ?? 500).replace(".", ","),
    colaboradores: String(loja.colaboradores ?? 25),
    sistema: (cfg?.sistema ?? "VR").toUpperCase(),
    apiUrl: cfg?.api_url ?? "",
    apiKey: "",
    codigoLoja: cfg?.codigo_loja ?? "",
    modoSync: cfg?.modo_sync ?? "ao_vivo",
    maxDias: cfg?.max_dias_consulta != null ? String(cfg.max_dias_consulta) : "",
    idUsuarioVr: cfg?.id_usuario_vr != null ? String(cfg.id_usuario_vr) : "",
    ativa: cfg?.enabled !== false,
  };
}

/** Número digitado em formato brasileiro ("1.200,5") ou simples ("1200.5"). Vazio/ inválido = null. */
export function numero(v: string): number | null {
  const t = String(v ?? "").trim().replace(/\s/g, "");
  if (!t) return null;
  // "1.200" sem vírgula é milhar no formato brasileiro, não 1,2
  const milhar = t.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(t);
  const n = Number(milhar ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
const preenchido = (s: string) => s.trim().length > 0;

/** A conexão é gravada quando já existe ou quando algum dado dela foi informado. */
export function querConexao(f: LojaForm, temConexao: boolean): boolean {
  return temConexao || preenchido(f.apiUrl) || preenchido(f.apiKey) || preenchido(f.codigoLoja)
    || preenchido(f.maxDias) || preenchido(f.idUsuarioVr);
}

export function validarLoja(f: LojaForm, ctx: { outrosNomes: string[]; temConexao: boolean }): string[] {
  const erros: string[] = [];
  if (!preenchido(f.nome)) erros.push("Informe o nome da loja.");
  else if (ctx.outrosNomes.some((n) => norm(n) === norm(f.nome))) erros.push("Já existe uma loja com este nome.");

  if (preenchido(f.area) && !((numero(f.area) ?? 0) > 0)) erros.push("Área de vendas inválida.");
  const colab = numero(f.colaboradores);
  if (preenchido(f.colaboradores) && !(colab != null && colab > 0 && Number.isInteger(colab)))
    erros.push("Número de colaboradores inválido.");

  if (!querConexao(f, ctx.temConexao)) return erros;

  if (!(SISTEMAS as readonly string[]).includes(f.sistema)) erros.push("Escolha o sistema da loja.");
  if (!preenchido(f.apiUrl)) erros.push("Informe o endereço da conexão.");
  else if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(f.apiUrl.trim()) || /SEU[-_]DOMINIO|example\./i.test(f.apiUrl))
    erros.push("O endereço da conexão deve ser um endereço real começando com http:// ou https://.");
  if (!ctx.temConexao && !preenchido(f.apiKey)) erros.push("Informe a chave da conexão.");
  if (f.sistema === "ORACLE" && !preenchido(f.codigoLoja)) erros.push("No Oracle o código da loja é obrigatório.");
  if (!MODOS_SYNC.some((m) => m.value === f.modoSync)) erros.push("Escolha como os dados são consultados.");

  const dias = numero(f.maxDias);
  if (preenchido(f.maxDias) && !(dias != null && Number.isInteger(dias) && dias >= 1 && dias <= 3660))
    erros.push("O limite de dias por consulta deve ser um número inteiro a partir de 1.");
  const usuario = numero(f.idUsuarioVr);
  if (preenchido(f.idUsuarioVr) && !(usuario != null && Number.isInteger(usuario) && usuario > 0))
    erros.push("O usuário do sistema deve ser um número inteiro.");
  return erros;
}

export function dadosLoja(f: LojaForm) {
  const area = numero(f.area);
  const colab = numero(f.colaboradores);
  return {
    name: f.nome.trim().replace(/\s+/g, " "),
    area_m2: area != null && area > 0 ? area : 500,
    colaboradores: colab != null && colab > 0 ? Math.round(colab) : 25,
  };
}

/** Campos da conexão. A chave só entra quando foi digitada, para nunca apagar a que já está salva. */
export function dadosConexao(f: LojaForm) {
  const base = {
    sistema: f.sistema,
    api_url: f.apiUrl.trim().replace(/\/+$/, ""),
    codigo_loja: preenchido(f.codigoLoja) ? f.codigoLoja.trim() : null,
    modo_sync: f.modoSync,
    max_dias_consulta: numero(f.maxDias),
    id_usuario_vr: numero(f.idUsuarioVr),
    enabled: f.ativa,
  };
  return preenchido(f.apiKey) ? { ...base, api_key: f.apiKey.trim() } : base;
}
