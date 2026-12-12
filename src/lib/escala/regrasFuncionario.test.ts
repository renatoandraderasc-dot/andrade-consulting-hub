import { describe, it, expect } from 'vitest';
import { gerarComRegras, validarComRegras, ajustarHorario, cobrirFuncionamento, furosDeFuncionamento, respeitarInterjornada, folgaPreferida, type ContextoRegras } from './regrasFuncionario';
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
  describe('abertura e fechamento cobertos', () => {
    const loja = (): ContextoRegras => ({ ano:2026, mes:12,
      funcionarios:['a','b','c','d','e','f','g'].map((id,i)=>({id,nome:id,departamento:'AÇOUGUE',turno_padrao_id:i<2?'A':i<5?'I':'F'})),
      turnos:[{id:'A',codigo:'ACO-A',inicio:'08:00',fim:'17:24',intervalo_min:60,departamento:'AÇOUGUE'},{id:'I',codigo:'ACO-I',inicio:'09:30',fim:'18:54',intervalo_min:60,departamento:'AÇOUGUE'},{id:'F',codigo:'ACO-F',inicio:'10:36',fim:'20:00',intervalo_min:60,departamento:'AÇOUGUE'}],
      funcionamento:Object.fromEntries([0,1,2,3,4,5,6].map(d=>[String(d),{abre:'08:00',fecha:d===0?'13:00':'20:00'}])) });
    it('nenhum dia aberto fica sem alguém do setor na abertura e no fechamento', () => {
      const ctx=loja(); const r=gerarComRegras(ctx);
      expect(furosDeFuncionamento(r.alocacoes,ctx)).toEqual([]);
      expect(r.validacao.violacoes.filter(v=>['abertura_descoberta','fechamento_descoberto','interjornada'].includes(v.regra))).toEqual([]);
    });
    it('domingo curto: todos entram na abertura e saem no fechamento', () => {
      const ctx=loja(); const dom=gerarComRegras(ctx).alocacoes.filter(a=>a.data==='2026-12-20'&&a.status==='TRABALHO');
      expect(dom.length).toBeGreaterThan(0);
      expect(dom.every(a=>a.inicio==='08:00'&&a.fim==='13:00')).toBe(true);
    });
    it('só intermediário e fechamento no dia: um passa para a abertura, sem mudar a duração', () => {
      const ctx=loja(); const base=[{funcionario_id:'c',data:'2026-12-21',status:'TRABALHO' as const,turno_id:'I',inicio:'09:30',fim:'18:54'},{funcionario_id:'f',data:'2026-12-21',status:'TRABALHO' as const,turno_id:'F',inicio:'10:36',fim:'20:00'}];
      expect(furosDeFuncionamento(base,ctx)).toEqual([{data:'2026-12-21',departamento:'AÇOUGUE',ponta:'abertura',hora:'08:00'}]);
      const r=cobrirFuncionamento(base,ctx);
      expect(r.map(a=>[a.funcionario_id,a.turno_id,a.inicio,a.fim])).toEqual([['c','A','08:00','17:24'],['f','F','10:36','20:00']]);
    });
    it('não mexe em célula travada nem quebra as 11h entre jornadas', () => {
      const ctx=loja(); ctx.funcionamento!['1']={abre:'06:00',fecha:'20:00'};
      const base=[{funcionario_id:'c',data:'2026-12-20',status:'TRABALHO' as const,turno_id:'F',inicio:'10:36',fim:'20:00'},{funcionario_id:'c',data:'2026-12-21',status:'TRABALHO' as const,turno_id:'I',inicio:'09:30',fim:'18:54'},{funcionario_id:'f',data:'2026-12-21',status:'TRABALHO' as const,turno_id:'F',inicio:'10:36',fim:'20:00',travado:true}];
      const r=cobrirFuncionamento(base,ctx).filter(a=>a.data==='2026-12-21');
      expect(r.map(a=>a.inicio)).toEqual(['09:30','10:36']);
      expect(validarComRegras({...ctx,alocacoes:base}).violacoes.some(v=>v.regra==='abertura_descoberta'&&v.nivel==='erro')).toBe(true);
    });
  });
  describe('dois turnos: abertura e fechamento', () => {
    const doisTurnos = (): ContextoRegras => ({ ano:2026, mes:12,
      funcionarios:[{id:'a1',nome:'Abre 1',departamento:'CAIXA',turno_padrao_id:'A'},{id:'a2',nome:'Abre 2',departamento:'CAIXA',turno_padrao_id:'A'},{id:'f1',nome:'Fecha 1',departamento:'CAIXA',turno_padrao_id:'F'},{id:'f2',nome:'Fecha 2',departamento:'CAIXA',turno_padrao_id:'F'},{id:'novo',nome:'Admitido dia 7',departamento:'CAIXA',turno_padrao_id:'F',admissao:'2026-12-07'}],
      turnos:[{id:'A',codigo:'CAI-A',inicio:'07:00',fim:'16:24',intervalo_min:60,departamento:'CAIXA'},{id:'F',codigo:'CAI-F',inicio:'11:06',fim:'20:30',intervalo_min:60,departamento:'CAIXA'}],
      funcionamento:{'0':{abre:'07:00',fecha:'13:00'},'1':{abre:'07:00',fecha:'20:30'},'2':{abre:'07:00',fecha:'20:30'},'3':{abre:'07:00',fecha:'20:30'},'4':{abre:'07:00',fecha:'20:30'},'5':{abre:'07:00',fecha:'20:30'},'6':{abre:'07:00',fecha:'20:30'}} });
    it('quem fecha sábado às 20:30 só entra domingo às 07:30', () => {
      const ctx=doisTurnos();
      const r=respeitarInterjornada([{funcionario_id:'f1',data:'2026-12-05',status:'TRABALHO',turno_id:'F',inicio:'11:06',fim:'20:30',intervalo_min:60},{funcionario_id:'f1',data:'2026-12-06',status:'TRABALHO',turno_id:'F',inicio:'07:00',fim:'13:00',intervalo_min:60}],ctx);
      expect([r[1].inicio,r[1].fim]).toEqual(['07:30','13:00']);
    });
    it('não atrasa a entrada de célula travada', () => {
      const r=respeitarInterjornada([{funcionario_id:'f1',data:'2026-12-05',status:'TRABALHO',turno_id:'F',inicio:'11:06',fim:'20:30'},{funcionario_id:'f1',data:'2026-12-06',status:'TRABALHO',turno_id:'F',inicio:'07:00',fim:'13:00',travado:true}],doisTurnos());
      expect(r[1].inicio).toBe('07:00');
    });
    it('mês gerado sem erro: 11h de descanso, domingo de folga do admitido e setor coberto', () => {
      const r=gerarComRegras(doisTurnos());
      expect(r.validacao.violacoes.filter(v=>v.nivel==='erro').map(v=>v.mensagem)).toEqual([]);
      expect(furosDeFuncionamento(r.alocacoes,doisTurnos())).toEqual([]);
      const domingos=r.alocacoes.filter(a=>a.funcionario_id==='novo'&&diaSemana(dataParaNum(a.data))===0);
      expect(domingos.some(a=>a.status==='FOLGA')).toBe(true);
      expect(r.alocacoes.every(a=>!a.travado)).toBe(true);
    });
    it('turno cadastrado antes da abertura mantém a entrada às 06:00, sem erro de funcionamento', () => {
      const ctx=doisTurnos(); ctx.turnos.push({id:'P',codigo:'Fab',inicio:'06:00',fim:'15:24',intervalo_min:60});
      const semana=ajustarHorario({funcionario_id:'a1',data:'2026-12-14',status:'TRABALHO',turno_id:'P'},ctx);
      const domingo=ajustarHorario({funcionario_id:'a1',data:'2026-12-13',status:'TRABALHO',turno_id:'P'},ctx);
      expect([semana.inicio,semana.fim]).toEqual(['06:00','15:24']);
      expect([domingo.inicio,domingo.fim]).toEqual(['06:00','13:00']);
      expect(validarComRegras({...ctx,alocacoes:[semana,domingo]}).violacoes.filter(v=>v.regra==='funcionamento')).toEqual([]);
      // entrada antes da abertura sem turno antecipado continua sendo erro
      expect(validarComRegras({...ctx,alocacoes:[{funcionario_id:'a1',data:'2026-12-14',status:'TRABALHO',turno_id:'A',inicio:'06:00',fim:'15:24',travado:true}]}).violacoes.some(v=>v.regra==='funcionamento')).toBe(true);
    });
    it('folgas preferidas viram folga nos dias escolhidos, respeitando 6x1, 5x2 e dias de pico', () => {
      const ctx=doisTurnos();
      ctx.funcionarios=[...ctx.funcionarios,{id:'g',nome:'Gerente',departamento:'GERENTE',turno_padrao_id:'A',folgas_preferidas:[0,3]} as never];
      ctx.marcos=[{vigencia_inicio:'1900-01-01',horas_semanais:44,folgas_semanais:1,rotulo:'6x1'},{vigencia_inicio:'2026-12-14',horas_semanais:42,folgas_semanais:2,rotulo:'5x2'}];
      ctx.datas=[{data:'2026-12-23',nome:'Pico',tipo:'pico'}];
      const g=ctx.funcionarios[ctx.funcionarios.length-1];
      expect(folgaPreferida(g,'2026-12-06',ctx)).toBe(true);   // domingo, 6x1
      expect(folgaPreferida(g,'2026-12-09',ctx)).toBe(false);  // quarta na 6x1: só a primeira escolhida
      expect(folgaPreferida(g,'2026-12-16',ctx)).toBe(true);   // quarta na 5x2
      expect(folgaPreferida(g,'2026-12-23',ctx)).toBe(false);  // dia de pico
      const r=gerarComRegras(ctx).alocacoes.filter(a=>a.funcionario_id==='g');
      expect(r.find(a=>a.data==='2026-12-16')?.status).toBe('FOLGA');
      expect(r.find(a=>a.data==='2026-12-20')?.status).toBe('FOLGA');
      expect(r.find(a=>a.data==='2026-12-23')?.status).toBe('TRABALHO');
    });
  });
});
