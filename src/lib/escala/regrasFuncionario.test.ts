import { describe, it, expect } from 'vitest';
import { gerarComRegras, validarComRegras, ajustarHorario, type ContextoRegras } from './regrasFuncionario';
import { diaSemana, dataParaNum } from './escala-motor';
const base = (): ContextoRegras => ({ ano:2026, mes:12, funcionarios:[{id:'adm',nome:'Administrativo',departamento:'ADMINISTRATIVO',turno_padrao_id:'t'},{id:'apr',nome:'Aprendiz',departamento:'CAIXA',turno_padrao_id:'t',aprendiz:true},{id:'cx',nome:'Caixa',departamento:'CAIXA',turno_padrao_id:'t'}],turnos:[{id:'t',codigo:'A',inicio:'07:00',fim:'16:24',intervalo_min:60}],funcionamento:{'0':{fecha:'15:30'}} });
describe('regras de planejamento', () => {
  it('Administrativo nunca trabalha sábado ou domingo', () => {
    const r=gerarComRegras(base()); const fim=r.alocacoes.filter(a=>a.funcionario_id==='adm'&&[0,6].includes(diaSemana(dataParaNum(a.data))));
    expect(fim).toHaveLength(8); expect(fim.every(a=>a.status==='FOLGA')).toBe(true);
  });
  it('Aprendiz trabalha 6x1, 5h líquidas e não recebe a segunda folga da 5x2', () => {
    const r=gerarComRegras(base()); const semana=r.alocacoes.filter(a=>a.funcionario_id==='apr'&&a.data>='2026-12-14'&&a.data<='2026-12-20');
    expect(semana.filter(a=>a.status==='TRABALHO')).toHaveLength(6);
    expect(semana.find(a=>a.data==='2026-12-20')?.status).toBe('FOLGA');
    expect(semana.filter(a=>a.status==='TRABALHO').map(a=>[a.inicio,a.fim,a.intervalo_min])).toEqual(Array(6).fill(['07:00','13:00',60]));
    expect(r.validacao.violacoes.filter(v=>v.funcionario_id==='apr'&&v.regra==='horas_semanais')).toEqual([]);
  });
  it('Regeneração não herda os 15 minutos automáticos quando o turno tem 60', () => {
    const a=ajustarHorario({funcionario_id:'apr',data:'2026-12-14',status:'TRABALHO',turno_id:'t',inicio:'07:00',fim:'12:15',intervalo_min:15,origem:'auto'},base());
    expect([a.inicio,a.fim,a.intervalo_min]).toEqual(['07:00','13:00',60]);
  });
  it('Intervalo manual do aprendiz prevalece e mantém 5h líquidas', () => {
    const a=ajustarHorario({funcionario_id:'apr',data:'2026-12-14',status:'TRABALHO',turno_id:'t',intervalo_min:30,origem:'manual'},base());
    expect([a.inicio,a.fim,a.intervalo_min]).toEqual(['07:00','12:30',30]);
  });
  it('Almoço configurado não permite saída após o fechamento', () => {
    const ctx=base();ctx.funcionamento={'1':{abre:'07:00',fecha:'12:30'}};
    const a=ajustarHorario({funcionario_id:'apr',data:'2026-12-14',status:'TRABALHO',turno_id:'t'},ctx);
    expect([a.inicio,a.fim,a.intervalo_min]).toEqual(['07:00','12:30',60]);
    expect(validarComRegras({...ctx,alocacoes:[a]}).violacoes.some(v=>v.regra==='aprendiz_cinco_horas')).toBe(true);
  });
  it('Domingo limita saída ao fechamento de 15:30',()=>{
    const a=ajustarHorario({funcionario_id:'cx',data:'2026-12-06',status:'TRABALHO',turno_id:'t'},base());
    expect(a.fim).toBe('15:30'); expect(a.inicio).toBe('07:00');
  });
  it('Preserva travas e denuncia conflito em vez de esconder horário salvo',()=>{
    const ctx=base(); ctx.alocacoes=[{funcionario_id:'apr',data:'2026-12-06',status:'TRABALHO',inicio:'07:00',fim:'16:24',intervalo_min:60,travado:true}];
    const r=gerarComRegras(ctx);expect(r.alocacoes.find(a=>a.funcionario_id==='apr'&&a.data==='2026-12-06')).toEqual(ctx.alocacoes[0]);
    expect(r.validacao.violacoes.map(v=>v.regra)).toEqual(expect.arrayContaining(['aprendiz_domingo','aprendiz_cinco_horas','funcionamento']));
  });
  it('Excesso de 30h semanais é erro para aprendiz',()=>{
    const ctx=base();ctx.alocacoes=Array.from({length:6},(_,i)=>({funcionario_id:'apr',data:`2026-12-${14+i}`,status:'TRABALHO' as const,inicio:'07:00',fim:'12:16',intervalo_min:15}));ctx.alocacoes.push({funcionario_id:'apr',data:'2026-12-20',status:'FOLGA'});
    expect(validarComRegras(ctx).violacoes.some(v=>v.regra==='horas_semanais'&&v.nivel==='erro'&&v.funcionario_id==='apr')).toBe(true);
  });
  it('Ausências cadastradas prevalecem mesmo antes de existirem alocações',()=>{
    const ctx=base();ctx.ausencias=[{funcionario_id:'adm',inicio:'2026-12-05',fim:'2026-12-06',tipo:'FERIAS'},{funcionario_id:'apr',inicio:'2026-12-06',fim:'2026-12-06',tipo:'ATESTADO'}];const r=gerarComRegras(ctx);
    expect(r.alocacoes.find(a=>a.funcionario_id==='adm'&&a.data==='2026-12-05')?.status).toBe('FERIAS');
    expect(r.alocacoes.find(a=>a.funcionario_id==='apr'&&a.data==='2026-12-06')?.status).toBe('ATESTADO');
  });
  it('Aprendizes contam na cobertura do setor',()=>{
    const ctx=base();ctx.funcionarios=ctx.funcionarios.filter(f=>f.aprendiz);ctx.cobertura=[{departamento:'CAIXA',dia_semana:1,turno_id:null,minimo:1}];ctx.alocacoes=[{funcionario_id:'apr',data:'2026-12-14',status:'TRABALHO',inicio:'07:00',fim:'12:15',intervalo_min:15}];
    expect(validarComRegras(ctx).violacoes.filter(v=>v.regra==='cobertura'&&v.data==='2026-12-14')).toEqual([]);
  });
  it('Ausências são preservadas no administrativo',()=>{const ctx=base();ctx.alocacoes=[{funcionario_id:'adm',data:'2026-12-05',status:'FERIAS',travado:true}];expect(gerarComRegras(ctx).alocacoes.find(a=>a.funcionario_id==='adm'&&a.data==='2026-12-05')?.status).toBe('FERIAS');});
});
