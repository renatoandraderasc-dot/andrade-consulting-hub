/** Logotipos do Book: um da consultoria (lido por qualquer usuário aprovado) e, opcionalmente, um por loja. */
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "book-identidade";
export const LOGO_TIPOS = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** Caminho fixo do arquivo: as regras de acesso do banco dependem dele. */
export const caminhoLogo = (storeId?: string | null) => (storeId ? `lojas/${storeId}/logo` : "consultoria/logo");

const paraDataUrl = (blob: Blob) =>
  new Promise<string>((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => erro(r.error);
    r.readAsDataURL(blob);
  });

/** Logotipo como data URL, ou null quando não foi enviado (ou o usuário não pode ler). */
export async function baixarLogo(storeId?: string | null): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).download(caminhoLogo(storeId));
  if (error || !data) return null;
  return paraDataUrl(data);
}

/** Motivo para recusar o arquivo, ou null quando ele serve. */
export function validarLogo(arquivo: { type: string; size: number }): string | null {
  if (!LOGO_TIPOS.includes(arquivo.type)) return "Use uma imagem PNG, JPG ou WebP.";
  if (arquivo.size > LOGO_MAX_BYTES) return "A imagem precisa ter até 2 MB.";
  return null;
}

export async function enviarLogo(storeId: string | null, arquivo: File) {
  const problema = validarLogo(arquivo);
  if (problema) throw new Error(problema);
  const { error } = await supabase.storage.from(BUCKET)
    .upload(caminhoLogo(storeId), arquivo, { upsert: true, contentType: arquivo.type, cacheControl: "60" });
  if (error) throw error;
}

export async function removerLogo(storeId: string | null) {
  const { error } = await supabase.storage.from(BUCKET).remove([caminhoLogo(storeId)]);
  if (error) throw error;
}

/** Lojas que têm logotipo próprio (só o administrador consegue listar). */
export async function lojasComLogo(): Promise<Set<string>> {
  const { data, error } = await supabase.storage.from(BUCKET).list("lojas", { limit: 1000 });
  if (error) throw error;
  return new Set((data || []).map((d) => d.name));
}

/** book-resultados-<loja>-<aaaa-mm>.pdf, com o nome da loja sem acentos, espaços ou símbolos. */
export function nomeArquivoPdf(loja: string, mes: string): string {
  const slug = loja.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `book-resultados-${slug || "loja"}-${mes}.pdf`;
}
