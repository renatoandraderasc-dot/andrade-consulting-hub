// Exceções de planejamento do cliente, sem modificar o motor fornecido.
import { gerarEscala, validarEscala, diasDoMes, numParaData, dataParaNum, diaSemana, hhmmParaMin, type ContextoEscala, type Alocacao, type ResultadoValidacao, type Violacao } from './escala-motor';
export type Funcionamento = Record<string, { abre?: string | null; fecha?: string | null; fechado?: boolean }>;
export type ContextoRegras = ContextoEscala & { funcionamento?: Funcionamento };
export const administrativo = (dep: string) => dep.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() === 'ADMINISTRATIVO';
const hora = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
function contextoAprendiz(ctx: ContextoRegras): ContextoEscala {
  return { ...ctx, funcionarios: ctx.funcionarios.filter(f => f.aprendiz).map(f => ({ ...f, carga_semanal_contratual: Math.min(f.carga_semanal_contratual || 30, 30) })), cobertura: [], config: { ...ctx.config, regime: '5x2' }, marcos: [{ vigencia_inicio: '1900-01-01', horas_semanais: 30, folgas_semanais: 1, rotulo: 'Aprendiz · 6x1 · 30h' }] };
}
function comFolgasFixas(ctx: ContextoRegras, aprendiz: boolean): ContextoEscala {
  const base = aprendiz ? contextoAprendiz(ctx) : { ...ctx, funcionarios: ctx.funcionarios.filter(f => !f.aprendiz) };
  const alocacoes = [...(base.alocacoes || [])];
  for (const f of base.funcionarios) for (const n of diasDoMes(ctx.ano, ctx.mes)) {
    const dow = diaSemana(n), data = numParaData(n);
    if (!(aprendiz ? dow === 0 : administrativo(f.departamento) && (dow === 0 || dow === 6))) continue;
    if (f.ativo === false || (f.admissao && f.admissao > data) || (f.desligamento && f.desligamento < data)) continue;
    const i = alocacoes.findIndex(a => a.funcionario_id === f.id && a.data === data);
    const old = alocacoes[i];
    if ((ctx.ausencias || []).some(a => a.funcionario_id === f.id && a.inicio <= data && a.fim >= data)) continue;
    if ((ctx.datas || []).some(d => d.data === data && d.tipo === 'feriado' && (d.loja_abre === false || !ctx.config?.feriado_autorizado_cct))) continue;
    if (old?.travado || (old && ['FERIAS','ATESTADO','AFASTADO','FERIADO'].includes(old.status))) continue;
    const a: Alocacao = { funcionario_id: f.id, data, status: 'FOLGA', travado: true, origem: 'auto' };
    if (i < 0) alocacoes.push(a); else alocacoes[i] = a;
  }
  return { ...base, alocacoes };
}
/** Aplica limites a novas alocações; nunca mascara horários antigos na leitura. */
export function ajustarHorario(a: Alocacao, ctx: ContextoRegras): Alocacao {
  if (a.status !== 'TRABALHO' || a.travado) return a;
  const f = ctx.funcionarios.find(f => f.id === a.funcionario_id);
  const t = ctx.turnos.find(t => t.id === a.turno_id);
  const ini = a.inicio ?? t?.inicio, fim = a.fim ?? t?.fim;
  if (!ini || !fim) return a;
  let entrada = hhmmParaMin(ini.slice(0,5)), saida = hhmmParaMin(fim.slice(0,5));
  if (saida <= entrada) saida += 1440;
  let intervalo = a.intervalo_min ?? t?.intervalo_min ?? 0;
  const d = ctx.funcionamento?.[String(diaSemana(dataParaNum(a.data)))];
  if (d?.fechado) return { ...a, status: 'FERIADO', turno_id: null, inicio: null, fim: null, intervalo_min: null };
  if (d?.abre) entrada = Math.max(entrada, hhmmParaMin(d.abre));
  if (d?.fecha) saida = Math.min(saida, hhmmParaMin(d.fecha));
  if (f?.aprendiz) {
    intervalo = Math.max(15, a.origem === 'manual' ? intervalo : (t?.intervalo_min ?? intervalo));
    const jornada = 300 + intervalo;
    const fecha = d?.fecha ? hhmmParaMin(d.fecha) : 1320;
    // Mantém 5h líquidas sem passar do fechamento; se a janela não comporta,
    // preserva a jornada curta para a validação sinalizar, nunca inventa 5h.
    entrada = Math.max(d?.abre ? hhmmParaMin(d.abre) : 300, Math.min(entrada, fecha - jornada));
    saida = Math.min(fecha, entrada + jornada);
  }
  if (saida <= entrada) return { ...a, status: 'FOLGA', turno_id: null, inicio: null, fim: null, intervalo_min: null };
  return { ...a, inicio: hora(entrada), fim: hora(saida), intervalo_min: Math.min(intervalo, saida - entrada) };
}
export function validarComRegras(ctx: ContextoRegras): ResultadoValidacao {
  const cobertura = (ctx.cobertura || []).map(c => administrativo(c.departamento) && [0,6].includes(c.dia_semana) ? { ...c, minimo: 0 } : c);
  const comum = validarEscala({ ...ctx, funcionarios: ctx.funcionarios.filter(f => !f.aprendiz), cobertura: [] });
  const avisosCobertura = validarEscala({ ...ctx, cobertura }).violacoes.filter(v => v.regra === 'cobertura');
  const aprendiz = validarEscala(contextoAprendiz(ctx));
  const violacoes: Violacao[] = [...comum.violacoes, ...aprendiz.violacoes, ...avisosCobertura];
  for (const a of ctx.alocacoes || []) {
    if (a.status !== 'TRABALHO') continue;
    const f = ctx.funcionarios.find(f => f.id === a.funcionario_id); if (!f) continue;
    const dow = diaSemana(dataParaNum(a.data));
    const erro = (regra: string, mensagem: string) => violacoes.push({ nivel:'erro', regra, data:a.data, funcionario_id:f.id, departamento:f.departamento, mensagem: `${f.nome}: ${mensagem}` });
    if (f.aprendiz && dow === 0) erro('aprendiz_domingo', 'aprendiz não trabalha domingo.');
    if (!f.aprendiz && administrativo(f.departamento) && (dow === 0 || dow === 6)) erro('administrativo_folga', 'Administrativo folga sábado e domingo.');
    const t = ctx.turnos.find(t => t.id === a.turno_id), ini = a.inicio ?? t?.inicio, fim = a.fim ?? t?.fim;
    if (!ini || !fim) continue;
    const entrada = hhmmParaMin(ini.slice(0,5)); let saida = hhmmParaMin(fim.slice(0,5)); if (saida <= entrada) saida += 1440;
    const liquido = saida - entrada - (a.intervalo_min ?? t?.intervalo_min ?? 0);
    if (f.aprendiz && liquido !== 300) erro('aprendiz_cinco_horas', 'aprendiz deve trabalhar 5 horas por dia.');
    const d = ctx.funcionamento?.[String(dow)];
    if (d && (d.fechado || (d.abre && entrada < hhmmParaMin(d.abre)) || (d.fecha && saida > hhmmParaMin(d.fecha)))) erro('funcionamento', 'horário fora do funcionamento da loja.');
  }
  // O motor classifica excesso semanal como alerta; para aprendiz é um limite obrigatório.
  for (const v of violacoes) if (v.regra === 'horas_semanais' && ctx.funcionarios.some(f => f.id === v.funcionario_id && f.aprendiz)) v.nivel = 'erro';
  return { ...comum, resumo: [...comum.resumo, ...aprendiz.resumo], violacoes, erros: violacoes.filter(v => v.nivel === 'erro').length, alertas: violacoes.filter(v => v.nivel === 'alerta').length };
}
export function gerarComRegras(ctx: ContextoRegras) {
  const comum = gerarEscala(comFolgasFixas(ctx, false));
  const apr = gerarEscala(comFolgasFixas(ctx, true));
  const originais = new Map((ctx.alocacoes || []).filter(a => a.travado).map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const alocacoes = [...comum.alocacoes, ...apr.alocacoes].map(a => {
    const original = originais.get(`${a.funcionario_id}|${a.data}`);
    if (original) return original;
    return ajustarHorario({ ...a, travado: false }, ctx);
  });
  return { ...comum, alocacoes, avisos: [...comum.avisos, ...apr.avisos], validacao: validarComRegras({ ...ctx, alocacoes }) };
}
