export interface PicTvStatusEntrada {
  agora: Date;
  carregando: boolean;
  falhou: boolean;
  doCache: boolean;
  leituraEm: Date | null;
  configuracao?: {
    enabled: boolean | null;
    online: boolean | null;
    last_check_at: string | null;
  } | null;
}

const diaLocal = (data: Date) => data.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export function picTvStatus(e: PicTvStatusEntrada) {
  const cfg = e.configuracao;
  const ultimaVerificacao = cfg?.last_check_at ? new Date(cfg.last_check_at) : null;
  const idade = ultimaVerificacao ? e.agora.getTime() - ultimaVerificacao.getTime() : NaN;
  const verificacaoRecente = idade >= 0 && idade <= 30 * 60 * 1000;
  const leituraValida = !!e.leituraEm && Number.isFinite(e.leituraEm.getTime());
  const atualizada = leituraValida && diaLocal(e.leituraEm!) === diaLocal(e.agora) && !e.falhou;
  const conexao = cfg?.enabled === false ? "Conexão desativada"
    : e.falhou ? "Sem resposta da loja"
    : verificacaoRecente && cfg?.online === false ? "Loja desconectada"
    : (verificacaoRecente && cfg?.online === true) || (!e.carregando && leituraValida && !e.doCache) ? "Loja conectada"
    : e.carregando ? "Verificando dados da loja"
    : "Conexão não confirmada";
  const atualizacao = e.carregando ? "Atualizando dados"
    : atualizada ? "Leitura atualizada hoje"
    : leituraValida ? "Dados desatualizados ou não confirmados"
    : "Sem leitura confirmada";
  const avisar = !e.carregando && (conexao !== "Loja conectada" || !atualizada);
  return { conexao, atualizacao, avisar, atualizada, ultimaVerificacao };
}