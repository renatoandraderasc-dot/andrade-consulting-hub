import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize, Pause, Play, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { saveSelectedStore } from '@/lib/selectedStore';
import { carregarDadosEscala, type DadosEscala } from '@/lib/escala/carregarContexto';
import { escalaDoDia, folgasDoDia, hojeBrasilia, type EscalaLida } from '@/lib/escala/cartao';
import { dataParaNum, diaSemana } from '@/lib/escala/escala-motor';
import andradeLogo from '@/assets/andrade-logo.png';

/**
 * Tela da escala para TV: folgas de hoje, quem entra de folga amanhã e a escala
 * geral do dia por setor. Quem não gerencia a escala vê só a publicada; quem
 * gerencia também vê o rascunho, marcado como tal. Lê os dados uma vez por
 * dia (na virada da data) ou pelo botão Atualizar.
 */
const SEGUNDOS = 20;
const POR_CENA = 12;
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const dataExtenso = (d: string) => `${DIAS[diaSemana(dataParaNum(d))]}, ${d.slice(8)}/${d.slice(5, 7)}`;
const visivel = (d: DadosEscala) => d.periodo?.status === 'publicada' || (d.podeGerir && d.alocacoes.length > 0);

type Grupo = ReturnType<typeof escalaDoDia>[number];
type Cena = { tipo: 'folgas' } | { tipo: 'setor'; grupo: Grupo; parte: number; partes: number };

export default function EscalaTv() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!authLoading && !user) navigate('/login'); }, [authLoading, user, navigate]);
  const { hoje, amanha } = useMemo(() => hojeBrasilia(now), [now]);

  // Loja escolhida no login, conferida pelas regras de acesso.
  const loja = useQuery({
    queryKey: ['escala-tv-loja', user?.id], enabled: !!user, staleTime: Infinity,
    queryFn: async () => {
      const salvo = sessionStorage.getItem('selectedStoreId');
      const { data, error } = await supabase.from('stores').select('id,name').order('name');
      if (error) throw error;
      const sel = (salvo && data?.find((s) => s.id === salvo)) || data?.[0] || null;
      if (sel && !salvo) saveSelectedStore(sel.id);
      return sel;
    },
  });
  const storeId = loja.data?.id || '';
  const escala = useQuery({
    queryKey: ['escala-tv', storeId, hoje, amanha], enabled: !!storeId, staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: async () => {
      const mesDe = (d: string) => carregarDadosEscala(storeId, Number(d.slice(0, 4)), Number(d.slice(5, 7)));
      const doHoje = await mesDe(hoje);
      return { doHoje, doAmanha: amanha.slice(0, 7) === hoje.slice(0, 7) ? doHoje : await mesDe(amanha) };
    },
  });

  const visao = useMemo(() => {
    const d = escala.data;
    if (!d) return null;
    const lida = (x: DadosEscala): EscalaLida | null => (visivel(x) ? x : null);
    const h = lida(d.doHoje), a = lida(d.doAmanha);
    return {
      publicadaHoje: !!h, publicadaAmanha: !!a, rascunho: !!h && d.doHoje.periodo?.status !== 'publicada',
      folgasHoje: h ? folgasDoDia(h, hoje) : [], folgasAmanha: a ? folgasDoDia(a, amanha) : [],
      grupos: h ? escalaDoDia(h, hoje) : [],
    };
  }, [escala.data, hoje, amanha]);

  const cenas = useMemo<Cena[]>(() => [
    { tipo: 'folgas' },
    ...(visao?.grupos || []).flatMap((grupo) => {
      const partes = Math.ceil(grupo.pessoas.length / POR_CENA);
      return Array.from({ length: partes }, (_, parte) => ({ tipo: 'setor' as const, grupo, parte, partes }));
    }),
  ], [visao]);

  const [idx, setIdx] = useState(0);
  const [pausado, setPausado] = useState(false);
  useEffect(() => {
    if (pausado || cenas.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % cenas.length), SEGUNDOS * 1000);
    return () => clearInterval(t);
  }, [pausado, cenas.length, idx]);
  const ir = (d: number) => setIdx((i) => (i + d + cenas.length) % cenas.length);
  useEffect(() => {
    let lock: { release?: () => Promise<void> } | null = null;
    const req = async () => { try { lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* recusado */ } };
    void req();
    const onVis = () => document.visibilityState === 'visible' && void req();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); lock?.release?.().catch(() => {}); };
  }, []);
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const cena = cenas[idx % cenas.length];
  const botao = 'rounded-md p-2 text-muted-foreground hover:text-foreground hover:bg-secondary';

  return (
    <div className="dark pic-tv escala-tv min-h-screen bg-background text-foreground flex flex-col">
      <header className="tv-header">
        <img src={andradeLogo} alt="Andrade [REDACTED]ia" className="tv-logo" />
        <span className="tv-num rounded-md bg-primary px-3 py-1 text-primary-foreground text-2xl">ESCALA</span>
        {visao?.rascunho && <span className="rounded-md border px-3 py-1 text-muted-foreground">Rascunho, ainda não publicada</span>}
        <h1 className="tv-num tv-store" translate="no">{loja.data?.name || '—'}</h1>
        <span className="flex-1" />
        <div className="text-right tv-clock">
          <div className="tv-num" style={{ fontSize: 'clamp(22px,2.6vw,56px)' }}>
            {now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}
          </div>
          <div className="text-muted-foreground capitalize" style={{ fontSize: 'clamp(12px,1vw,22px)' }}>{dataExtenso(hoje)}</div>
        </div>
      </header>

      <main className="flex-1 min-h-0 px-[3vw] py-[2vh]">
        {loja.isLoading || escala.isLoading ? <Aviso texto="Carregando a escala…" />
          : loja.isError || escala.isError ? <Aviso texto="Não foi possível carregar a escala. Toque em Atualizar." />
          : !loja.data ? <Aviso texto="Nenhuma loja autorizada para este login." />
          : !visao?.publicadaHoje && !visao?.publicadaAmanha ? <Aviso texto="A escala deste mês ainda não foi publicada." detalhe="Publique a escala em Escala do Mês para ela aparecer nesta tela." />
          : cena?.tipo === 'setor' ? <CenaSetor cena={cena} hoje={hoje} />
          : <CenaFolgas hoje={hoje} amanha={amanha} visao={visao} />}
      </main>

      <footer className="flex items-center gap-2 px-[3vw] pb-3 text-muted-foreground">
        <Link to="/escala" className={botao} aria-label="Voltar para a escala"><ArrowLeft size={18} /></Link>
        <button type="button" className={botao} aria-label="Cena anterior" onClick={() => ir(-1)}><ChevronLeft size={18} /></button>
        <button type="button" className={botao} aria-label={pausado ? 'Continuar' : 'Pausar'} onClick={() => setPausado((p) => !p)}>{pausado ? <Play size={18} /> : <Pause size={18} />}</button>
        <button type="button" className={botao} aria-label="Próxima cena" onClick={() => ir(1)}><ChevronRight size={18} /></button>
        <span className="text-sm tabular-nums">{cenas.length ? `${(idx % cenas.length) + 1} / ${cenas.length}` : ''}</span>
        <span className="flex-1" />
        <button type="button" className={`${botao} flex items-center gap-2 text-sm`} onClick={() => void escala.refetch()} disabled={escala.isFetching}><RefreshCw size={16} className={escala.isFetching ? 'animate-spin' : ''} />Atualizar</button>
        <button type="button" className={botao} aria-label="Tela cheia" onClick={fullscreen}><Maximize size={18} /></button>
      </footer>
    </div>
  );
}

function Aviso({ texto, detalhe }: { texto: string; detalhe?: string }) {
  return <div className="h-full flex flex-col items-center justify-center text-center gap-3">
    <p style={{ fontSize: 'clamp(22px,2.4vw,52px)' }}>{texto}</p>
    {detalhe && <p className="text-muted-foreground" style={{ fontSize: 'clamp(14px,1.2vw,26px)' }}>{detalhe}</p>}
  </div>;
}

function ListaFolgas({ titulo, data, pessoas, publicada, destaque }: { titulo: string; data: string; pessoas: { id: string; nome: string; departamento: string }[]; publicada: boolean; destaque: string }) {
  const setores = [...new Set(pessoas.map((p) => p.departamento))];
  return <section className="rounded-xl border bg-card p-[1.6vw] flex flex-col min-h-0">
    <div className="flex items-baseline justify-between gap-4 border-b pb-3 mb-4">
      <h2 className="font-semibold" style={{ fontSize: 'clamp(20px,2.2vw,48px)', color: destaque }}>{titulo}</h2>
      <span className="text-muted-foreground" style={{ fontSize: "clamp(13px,1.2vw,26px)" }}>{dataExtenso(data)} · {publicada ? `${pessoas.length} pessoa(s)` : 'não publicada'}</span>
    </div>
    {!publicada ? <p className="text-muted-foreground" style={{ fontSize: 'clamp(14px,1.4vw,30px)' }}>A escala deste dia ainda não foi publicada.</p>
      : !pessoas.length ? <p className="text-muted-foreground" style={{ fontSize: 'clamp(14px,1.4vw,30px)' }}>Ninguém de folga.</p>
      : <div className="overflow-hidden grid gap-x-[2vw] gap-y-[1.4vh] content-start" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 16vw), 1fr))' }}>
        {setores.map((s) => <div key={s} className="min-w-0">
          <div className="text-muted-foreground uppercase tracking-wide" style={{ fontSize: 'clamp(11px,0.9vw,20px)' }}>{s}</div>
          {pessoas.filter((p) => p.departamento === s).map((p) => <div key={p.id} className="truncate font-medium" translate="no" style={{ fontSize: 'clamp(15px,1.5vw,34px)' }}>{p.nome}</div>)}
        </div>)}
      </div>}
  </section>;
}

function CenaFolgas({ hoje, amanha, visao }: { hoje: string; amanha: string; visao: { publicadaHoje: boolean; publicadaAmanha: boolean; folgasHoje: { id: string; nome: string; departamento: string }[]; folgasAmanha: { id: string; nome: string; departamento: string }[] } }) {
  return <div className="h-full grid grid-cols-1 lg:grid-cols-2 gap-[2vw]">
    <ListaFolgas titulo="De folga hoje" data={hoje} pessoas={visao.folgasHoje} publicada={visao.publicadaHoje} destaque="hsl(var(--success))" />
    <ListaFolgas titulo="Entram de folga amanhã" data={amanha} pessoas={visao.folgasAmanha} publicada={visao.publicadaAmanha} destaque="hsl(var(--warning))" />
  </div>;
}

function CenaSetor({ cena, hoje }: { cena: Extract<Cena, { tipo: 'setor' }>; hoje: string }) {
  const pessoas = cena.grupo.pessoas.slice(cena.parte * POR_CENA, (cena.parte + 1) * POR_CENA);
  const celula = { fontSize: 'clamp(15px,1.6vw,36px)' };
  return <section className="h-full rounded-xl border bg-card p-[1.6vw] flex flex-col min-h-0">
    <div className="flex items-baseline justify-between gap-4 border-b pb-3 mb-3">
      <h2 className="font-semibold" style={{ fontSize: 'clamp(20px,2.2vw,48px)' }}>Escala de hoje · {cena.grupo.departamento}{cena.partes > 1 ? ` (${cena.parte + 1}/${cena.partes})` : ''}</h2>
      <span className="text-muted-foreground" style={{ fontSize: "clamp(13px,1.2vw,26px)" }}>{dataExtenso(hoje)} · {cena.grupo.pessoas.length} pessoa(s)</span>
    </div>
    <table className="w-full tabular-nums">
      <thead><tr className="text-muted-foreground text-left" style={{ fontSize: 'clamp(11px,1vw,22px)' }}>
        {['Funcionário', 'Entrada', 'Saída almoço', 'Volta almoço', 'Saída'].map((t, i) => <th key={t} className={`font-medium pb-2 ${i ? 'text-center' : ''}`}>{t}</th>)}
      </tr></thead>
      <tbody>{pessoas.map(({ pessoa, horas }) => <tr key={pessoa.id} className="border-t">
        <td className="py-[0.9vh] font-medium truncate max-w-0 w-[40%]" translate="no" style={celula}>{pessoa.nome}</td>
        <td className="text-center" style={celula}>{horas[0]}</td>
        <td className="text-center text-muted-foreground" style={celula}>{horas.length === 4 ? horas[1] : '—'}</td>
        <td className="text-center text-muted-foreground" style={celula}>{horas.length === 4 ? horas[2] : '—'}</td>
        <td className="text-center" style={celula}>{horas[horas.length - 1]}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}
