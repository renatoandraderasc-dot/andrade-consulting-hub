// A Z-API Omni aceita (200) o envio para um grupo do qual o número conectado não participa,
// mas a mensagem nunca chega. Esta checagem torna essa falha visível antes do envio.
const conferidos = new Map<string, string | null>();

/** Lança erro quando o destinatário é um grupo inacessível para o número conectado. Falhas temporárias da consulta não bloqueiam o envio. */
export async function validarGrupo(canal: string, secret: string, identifier: string): Promise<void> {
  if (!/-group$/i.test(identifier)) return;
  if (!conferidos.has(identifier)) {
    let erro: string | null = null;
    try {
      const r = await fetch(`https://api.omni.z-api.io/v1/channels/${canal}/groups/${encodeURIComponent(identifier)}`, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000) });
      const corpo = await r.text();
      if (r.status === 404 || r.status === 403 || /GROUP_(FORBIDDEN|NOT_FOUND)/i.test(corpo)) {
        erro = "O número de WhatsApp conectado não participa deste grupo (ou o código do grupo está errado). Corrija o grupo do contato na aba Contatos.";
      }
    } catch (_) { /* consulta indisponível: não bloqueia */ }
    conferidos.set(identifier, erro);
  }
  const e = conferidos.get(identifier);
  if (e) throw new Error(e);
}
