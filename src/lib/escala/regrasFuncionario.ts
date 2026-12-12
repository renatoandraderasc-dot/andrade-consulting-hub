// Exceções de planejamento do cliente, sem modificar o motor fornecido.
import { gerarEscala, validarEscala, marcoEfetivo, diasDoMes, numParaData, dataParaNum, diaSemana, hhmmParaMin, type ContextoEscala, type Alocacao, type ResultadoValidacao, type Violacao, type Turno, type Funcionario } from './escala-motor';
export type Funcionamento = Record<string, { abre?: string | null; fecha?: string | null; fechado?: boolean }>;
export type ContextoRegras = ContextoEscala & { funcionamento?: Funcionamento };
export const administrativo = (dep: string) => dep.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() === 'ADMINISTRATIVO';
/**
 * Folga preferida escolhida no cadastro: vira folga fixa do dia, até o número de folgas
 * semanais do marco vigente (a primeira escolhida vale na 6x1) e nunca em dia de pico.
 */
export function folgaPreferida(f: Funcionario & { folgas_preferidas?: number[] | null }, data: string, ctx: ContextoRegras): boolean {
  const prefs = f.folgas_preferidas || [];
  if (!prefs.length || (ctx.datas || []).some(d => d.data === data && d.tipo === 'pico')) return false;
  return prefs.slice(0, marcoEfetivo(data, ctx.marcos?.length ? ctx.marcos : undefined).folgas_semanais).includes(diaSemana(dataParaNum(data)));
}
/** Turno cadastrado para começar antes de a loja abrir em qualquer dia (ex.: padaria às 06:00): a entrada antecipada é mantida. */
export function entradaAntecipada(t: Pick<Turno, 'inicio'> | undefined, ctx: ContextoRegras): number | null {
  if (!t) return null;
  const aberturas = Object.values(ctx.funcionamento || {}).filter(d => !d.fechado && d.abre).map(d => hhmmParaMin(d.abre!));
  const ini = hhmmParaMin(t.inicio.slice(0,5));
  return aberturas.length && ini < Math.min(...aberturas) ? ini : null;
}
const hora = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
function contextoAprendiz(ctx: ContextoRegras): ContextoEscala {
  return { ...ctx, funcionarios: ctx.funcionarios.filter(f => f.aprendiz).map(f => ({ ...f, carga_semanal_contratual: Math.min(f.carga_semanal_contratual || 30, 30) })), cobertura: [], config: { ...ctx.config, regime: '5x2' }, marcos: [{ vigencia_inicio: '1900-01-01', horas_semanais: 30, folgas_semanais: 1, rotulo: 'Aprendiz · 6x1 · 30h' }] };
}
function comFolgasFixas(ctx: ContextoRegras, aprendiz: boolean): ContextoEscala {
  const base = aprendiz ? contextoAprendiz(ctx) : { ...ctx, funcionarios: ctx.funcionarios.filter(f => !f.aprendiz) };
  const alocacoes = [...(base.alocacoes || [])];
  for (const f of base.funcionarios) for (const n of diasDoMes(ctx.ano, ctx.mes)) {
    const dow = diaSemana(n), data = numParaData(n);
    if (!(aprendiz ? dow === 0 : (administrativo(f.departamento) && (dow === 0 || dow === 6)) || folgaPreferida(f, data, ctx))) continue;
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
  // Turno que não cabe no dia (domingo curto) é deslocado para dentro do funcionamento,
  // em vez de só cortado: senão o setor abre vazio e alguém trabalha 2 horas.
  const duracao = saida - entrada;
  const cedo = entradaAntecipada(t, ctx), antecipado = cedo != null && entrada >= cedo;
  if (d?.abre && entrada < hhmmParaMin(d.abre) && !antecipado) { entrada = hhmmParaMin(d.abre); saida = entrada + duracao; }
  if (d?.fecha && saida > hhmmParaMin(d.fecha)) { saida = hhmmParaMin(d.fecha); if (d.abre) entrada = Math.max(antecipado ? Math.min(entrada, hhmmParaMin(d.abre)) : hhmmParaMin(d.abre), saida - duracao); }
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
const INTERJORNADA = 660;
const NOMES = ['dom','seg','ter','qua','qui','sex','sáb'];
type Horas = { entrada: number; saida: number };
function horasDe(a: Alocacao | undefined, ctx: ContextoRegras): Horas | null {
  if (!a || a.status !== 'TRABALHO') return null;
  const t = ctx.turnos.find(t => t.id === a.turno_id), ini = a.inicio ?? t?.inicio, fim = a.fim ?? t?.fim;
  if (!ini || !fim) return null;
  const entrada = hhmmParaMin(ini.slice(0,5)); let saida = hhmmParaMin(fim.slice(0,5)); if (saida <= entrada) saida += 1440;
  return { entrada, saida };
}
function janelaDoDia(ctx: ContextoRegras, data: string): { abre: number; fecha: number } | null {
  const d = ctx.funcionamento?.[String(diaSemana(dataParaNum(data)))];
  if (!d || d.fechado || !d.abre || !d.fecha) return null;
  return { abre: hhmmParaMin(d.abre), fecha: hhmmParaMin(d.fecha) };
}
function setores(ctx: ContextoRegras) {
  const m = new Map<string, string[]>();
  // Aprendiz não responde sozinho pela abertura nem pelo fechamento do setor.
  for (const f of ctx.funcionarios) if (!f.aprendiz) m.set(f.departamento, [...(m.get(f.departamento) || []), f.id]);
  return m;
}
/** Setores com duas ou mais pessoas no dia e ninguém na abertura ou no fechamento da loja. */
export function furosDeFuncionamento(alocacoes: Alocacao[], ctx: ContextoRegras): { data: string; departamento: string; ponta: 'abertura' | 'fechamento'; hora: string }[] {
  const por = new Map(alocacoes.map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const furos: { data: string; departamento: string; ponta: 'abertura' | 'fechamento'; hora: string }[] = [];
  for (const n of diasDoMes(ctx.ano, ctx.mes)) {
    const data = numParaData(n), j = janelaDoDia(ctx, data); if (!j) continue;
    for (const [departamento, ids] of setores(ctx)) {
      const hs = ids.map(id => horasDe(por.get(`${id}|${data}`), ctx)).filter((h): h is Horas => !!h);
      if (hs.length < 2) continue;
      if (!hs.some(h => h.entrada <= j.abre)) furos.push({ data, departamento, ponta: 'abertura', hora: hora(j.abre) });
      if (!hs.some(h => h.saida >= j.fecha)) furos.push({ data, departamento, ponta: 'fechamento', hora: hora(j.fecha) });
    }
  }
  return furos;
}
/**
 * Garante alguém do setor na abertura e no fechamento da loja em todo dia aberto.
 * Só troca o horário do dia de quem já trabalha (mesma duração, folgas intactas),
 * nunca mexe em célula travada ou manual e respeita as 11h entre jornadas.
 */
export function cobrirFuncionamento(alocacoes: Alocacao[], ctx: ContextoRegras): Alocacao[] {
  const out = alocacoes.map(a => ({ ...a }));
  const por = new Map(out.map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const hist = new Map((ctx.historico || []).map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const vizinho = (id: string, n: number) => horasDe(por.get(`${id}|${numParaData(n)}`) ?? hist.get(`${id}|${numParaData(n)}`), ctx);
  const mover = (a: Alocacao, departamento: string, entrada: number, saida: number, ponta: 'inicio' | 'fim') => {
    const alvo = ponta === 'inicio' ? hora(entrada) : hora(saida % 1440);
    const t = ctx.turnos.find(t => t.departamento === departamento && t[ponta].slice(0,5) === alvo);
    a.inicio = hora(entrada); a.fim = hora(saida % 1440);
    if (t) { a.turno_id = t.id; a.intervalo_min = Math.min(t.intervalo_min, saida - entrada); }
  };
  for (const n of diasDoMes(ctx.ano, ctx.mes)) {
    const data = numParaData(n), j = janelaDoDia(ctx, data); if (!j) continue;
    for (const [departamento, ids] of setores(ctx)) {
      const dia = () => ids.map(id => ({ a: por.get(`${id}|${data}`)!, h: horasDe(por.get(`${id}|${data}`), ctx)! })).filter(x => x.h);
      if (dia().length < 2) continue;
      const livre = (a: Alocacao) => !a.travado && a.origem !== 'manual';
      if (!dia().some(x => x.h.entrada <= j.abre)) {
        for (const x of dia().filter(x => livre(x.a)).sort((p, q) => p.h.entrada - q.h.entrada)) {
          const ontem = vizinho(x.a.funcionario_id, n - 1);
          if (ontem && 1440 - ontem.saida + j.abre < INTERJORNADA) continue;
          mover(x.a, departamento, j.abre, Math.min(j.fecha, j.abre + x.h.saida - x.h.entrada), 'inicio'); break;
        }
      }
      if (!dia().some(x => x.h.saida >= j.fecha)) {
        const abrem = dia().filter(x => x.h.entrada <= j.abre);
        for (const x of dia().filter(x => livre(x.a) && x.h.entrada >= j.abre && !(abrem.length === 1 && abrem[0].a === x.a)).sort((p, q) => q.h.saida - p.h.saida)) {
          const amanha = vizinho(x.a.funcionario_id, n + 1);
          if (amanha && 1440 - j.fecha + amanha.entrada < INTERJORNADA) continue;
          mover(x.a, departamento, Math.max(j.abre, j.fecha - (x.h.saida - x.h.entrada)), j.fecha, 'fim'); break;
        }
      }
    }
  }
  return out;
}
/**
 * Quem fechou a loja na véspera só entra depois das 11h de descanso (CLT art. 66):
 * no domingo curto a entrada atrasa e a saída continua no fechamento.
 * Não mexe em célula travada ou manual.
 */
export function respeitarInterjornada(alocacoes: Alocacao[], ctx: ContextoRegras): Alocacao[] {
  const out = alocacoes.map(a => ({ ...a }));
  const por = new Map(out.map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const hist = new Map((ctx.historico || []).map(a => [`${a.funcionario_id}|${a.data}`, a]));
  for (const n of diasDoMes(ctx.ano, ctx.mes)) {
    const data = numParaData(n), vespera = numParaData(n - 1), j = janelaDoDia(ctx, data);
    for (const a of out) {
      if (a.data !== data || a.travado || a.origem === 'manual') continue;
      const h = horasDe(a, ctx), ontem = horasDe(por.get(`${a.funcionario_id}|${vespera}`) ?? hist.get(`${a.funcionario_id}|${vespera}`), ctx);
      if (!h || !ontem) continue;
      const minima = ontem.saida - 1440 + INTERJORNADA;
      if (h.entrada >= minima) continue;
      const saida = Math.min(j?.fecha ?? Infinity, minima + h.saida - h.entrada);
      if (saida <= minima) continue;
      a.inicio = hora(minima); a.fim = hora(saida % 1440);
      if (a.intervalo_min != null) a.intervalo_min = Math.min(a.intervalo_min, saida - minima);
    }
  }
  return out;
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
    const cedo = entradaAntecipada(t, ctx);
    if (d && (d.fechado || (d.abre && entrada < hhmmParaMin(d.abre) && !(cedo != null && entrada >= cedo)) || (d.fecha && saida > hhmmParaMin(d.fecha)))) erro('funcionamento', 'horário fora do funcionamento da loja.');
  }
  for (const f of furosDeFuncionamento(ctx.alocacoes || [], ctx)) {
    const [, m, d] = f.data.split('-');
    violacoes.push({ nivel: 'erro', regra: f.ponta === 'abertura' ? 'abertura_descoberta' : 'fechamento_descoberto', data: f.data, departamento: f.departamento, mensagem: `${f.departamento}: ninguém ${f.ponta === 'abertura' ? 'na abertura' : 'no fechamento'} da loja (${f.hora}) em ${NOMES[diaSemana(dataParaNum(f.data))]} ${d}/${m}.` });
  }
  // O motor classifica excesso semanal como alerta; para aprendiz é um limite obrigatório.
  for (const v of violacoes) if (v.regra === 'horas_semanais' && ctx.funcionarios.some(f => f.id === v.funcionario_id && f.aprendiz)) v.nivel = 'erro';
  return { ...comum, resumo: [...comum.resumo, ...aprendiz.resumo], violacoes, erros: violacoes.filter(v => v.nivel === 'erro').length, alertas: violacoes.filter(v => v.nivel === 'alerta').length };
}
export function gerarComRegras(ctx: ContextoRegras) {
  // O motor fornecido não agenda o domingo de folga de quem é admitido no meio do mês
  // (a vez dele cai antes da admissão). Fixa a folga no domingo apontado e gera de novo.
  let base = comFolgasFixas(ctx, false), comum = gerarEscala(base);
  for (let volta = 0; volta < 4; volta++) {
    const alocs = [...(base.alocacoes || [])]; let mudou = false;
    for (const v of comum.validacao.violacoes) {
      if (v.regra !== 'domingo' || v.nivel !== 'erro' || !v.funcionario_id || !v.data) continue;
      const i = alocs.findIndex(a => a.funcionario_id === v.funcionario_id && a.data === v.data);
      if (i >= 0 && alocs[i].travado) continue;
      const a: Alocacao = { funcionario_id: v.funcionario_id, data: v.data, status: 'FOLGA', travado: true, origem: 'auto' };
      if (i < 0) alocs.push(a); else alocs[i] = a;
      mudou = true;
    }
    if (!mudou) break;
    base = { ...base, alocacoes: alocs }; comum = gerarEscala(base);
  }
  const apr = gerarEscala(comFolgasFixas(ctx, true));
  const originais = new Map((ctx.alocacoes || []).filter(a => a.travado).map(a => [`${a.funcionario_id}|${a.data}`, a]));
  const alocacoes = cobrirFuncionamento(respeitarInterjornada([...comum.alocacoes, ...apr.alocacoes].map(a => {
    const original = originais.get(`${a.funcionario_id}|${a.data}`);
    if (original) return original;
    return ajustarHorario({ ...a, travado: false }, ctx);
  }), ctx), ctx);
  return { ...comum, alocacoes, avisos: [...comum.avisos, ...apr.avisos], validacao: validarComRegras({ ...ctx, alocacoes }) };
}
