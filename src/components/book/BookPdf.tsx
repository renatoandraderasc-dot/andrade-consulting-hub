import { useEffect, useLayoutEffect, useRef } from "react";
import { FOLHA } from "@/lib/bookPdf";
import { Compacto } from "@/components/book/BookPartes";

export interface FolhaBook { id: string; titulo: string; rotulo: string; corpo: React.ReactNode; insight: string | null }

interface Props {
  loja: string;
  /** mês por extenso, ex.: outubro/2026 */
  mes: string;
  /** ex.: Versão Equipe; aparece na capa e no rodapé */
  versao?: string;
  logo: string;
  logoLoja: string | null;
  rascunho: boolean;
  folhas: FolhaBook[];
  /** chamado quando todas as folhas estão desenhadas e ajustadas */
  onPronto: (folhas: HTMLElement[]) => void;
}

const tamanho = { width: FOLHA.largura, height: FOLHA.altura };

/** Conteúdo de uma folha: ampliado até `maximo` quando sobra espaço e reduzido por igual quando não cabe; nada é cortado entre páginas. */
const Ajustado = ({ children, maximo = 1.25 }: { children: React.ReactNode; maximo?: number }) => {
  const area = useRef<HTMLDivElement>(null);
  const conteudo = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const a = area.current, c = conteudo.current;
    if (!a || !c) return;
    let escala = maximo;
    for (let i = 0; i < 8; i++) {
      c.style.width = `${100 / escala}%`;
      c.style.transform = `scale(${escala})`;
      const altura = c.scrollHeight * escala;
      if (altura <= a.clientHeight) break;
      escala *= (a.clientHeight / altura) * 0.98;
    }
  });
  return (
    <div ref={area} className="min-h-0 flex-1 overflow-hidden">
      <div ref={conteudo} style={{ transformOrigin: "top left" }}>{children}</div>
    </div>
  );
};

/** Folhas do PDF desenhadas fora da área visível, sempre no tema claro. */
export const FolhasPdf = ({ loja, mes, versao, logo, logoLoja, rascunho, folhas, onPronto }: Props) => {
  const raiz = useRef<HTMLDivElement>(null);
  const total = folhas.length + 1;
  useEffect(() => {
    let ativo = true;
    (async () => {
      await document.fonts.ready;
      await Promise.all([...(raiz.current?.querySelectorAll("img") ?? [])].map((img) => img.decode().catch(() => undefined)));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (ativo && raiz.current) onPronto([...raiz.current.querySelectorAll<HTMLElement>("[data-folha]")]);
    })();
    return () => { ativo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={raiz} aria-hidden className="light pointer-events-none fixed top-0" style={{ left: -20000 }}>
      <Compacto.Provider value={true}>
        <div data-folha style={tamanho} className="flex flex-col items-center justify-center gap-10 bg-white p-20 text-center text-foreground">
          <img src={logo} alt="" style={{ maxHeight: 260, maxWidth: 700 }} className="object-contain" />
          {logoLoja && <img src={logoLoja} alt="" style={{ maxHeight: 130, maxWidth: 420 }} className="object-contain" />}
          <div className="space-y-4">
            <h1 className="font-display text-6xl font-bold leading-tight">{loja}</h1>
            <p className="text-3xl text-muted-foreground">Book de Resultados — {mes}</p>
            {versao && <p className="text-xl text-muted-foreground">{versao}</p>}
            {rascunho && <p className="text-lg font-semibold uppercase tracking-widest text-destructive">Rascunho</p>}
          </div>
        </div>

        {folhas.map((f, i) => (
          <div key={f.id} data-folha style={tamanho} className="flex flex-col bg-white text-foreground">
            <header className="flex h-[96px] shrink-0 items-center justify-between border-b-2 border-primary px-12">
              <img src={logo} alt="" style={{ maxHeight: 76, maxWidth: 300 }} className="object-contain" />
              <div className="text-right leading-tight">
                <div className="text-lg font-semibold">{loja}</div>
                <div className="text-sm text-muted-foreground">
                  {mes}{rascunho && <span className="ml-2 font-semibold uppercase text-destructive">Rascunho</span>}
                </div>
              </div>
            </header>
            <main className="flex min-h-0 flex-1 flex-col gap-5 px-12 py-7">
              <div className="shrink-0">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">{f.rotulo}</div>
                <h2 className="font-display text-3xl font-bold leading-snug">{f.titulo}</h2>
              </div>
              <div className="flex min-h-0 flex-1 gap-8">
                <Ajustado>{f.corpo}</Ajustado>
                {f.insight != null && (
                  <aside className="flex w-[380px] shrink-0 flex-col">
                    <Ajustado>
                      <div className="rounded-lg border bg-muted/40 p-5">
                        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-primary">Insight</h3>
                        <p className="whitespace-pre-wrap text-base leading-relaxed">
                          {f.insight || <span className="text-muted-foreground">Sem insight registrado.</span>}
                        </p>
                      </div>
                    </Ajustado>
                  </aside>
                )}
              </div>
            </main>
            <footer className="flex h-[44px] shrink-0 items-center justify-between border-t px-12 text-xs text-muted-foreground">
              <span>Book de Resultados · {loja} · {mes}{versao ? ` · ${versao}` : ""}</span>
              <span>Página {i + 2} de {total}</span>
            </footer>
          </div>
        ))}
      </Compacto.Provider>
    </div>
  );
};
