// O Calendário Promocional da loja manda no nome, na faixa e no AGV do encarte;
// o calendário geral só completa o que a campanha da loja não informa.
type Row = Record<string, unknown>;
const txt = (v: unknown) => (v == null ? "" : String(v).trim());

export function dadosDoEncarte(campanha: Row | null | undefined, geral: Row | null | undefined) {
  const temCampanha = !!campanha && !!txt(campanha.nome);
  const agvCampanha = temCampanha && campanha!.agv_pct != null ? Number(campanha!.agv_pct) : NaN;
  const agvGeral = Number(geral?.agv_pct ?? 0);
  return {
    nome: temCampanha ? txt(campanha!.nome) : txt(geral?.nome) || "Encarte",
    faixa: temCampanha ? (campanha!.destaque === true ? "vermelho" : "amarelo") : txt(geral?.tipo_faixa) || "neutro",
    agv: Number.isFinite(agvCampanha) ? agvCampanha : Number.isFinite(agvGeral) ? agvGeral : 0,
  };
}
