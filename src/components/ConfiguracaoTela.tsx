import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Settings } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Contexto { alvo: HTMLElement | null; registrar: () => () => void; abrir: () => void }
const Ctx = createContext<Contexto | null>(null);

/**
 * Ícone de configuração presente em todas as telas (montado pelo ClientLayout).
 * Cada tela coloca suas opções no popup com <ConfiguracaoTela>.
 */
export function ConfiguracaoTelaProvider({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const [secoes, setSecoes] = useState(0);
  const registrar = useCallback(() => { setSecoes((n) => n + 1); return () => setSecoes((n) => n - 1); }, []);
  const valor = useMemo(() => ({ alvo, registrar, abrir: () => setAberto(true) }), [alvo, registrar]);
  return (
    <Ctx.Provider value={valor}>
      {children}
      <button
        type="button" data-no-print="true" onClick={() => setAberto(true)}
        title="Configurações desta tela" aria-label="Configurações desta tela"
        className="fixed bottom-[4.25rem] right-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-lg hover:bg-muted print:hidden"
      >
        <Settings className="h-4 w-4" />
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Configurações desta tela</DialogTitle>
            <DialogDescription>{secoes > 0 ? "O que você salvar aqui vale para esta tela." : "Esta tela ainda não tem configurações próprias."}</DialogDescription>
          </DialogHeader>
          <div ref={setAlvo} className="space-y-6" />
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}

/** Coloca uma seção de opções no popup de configuração da tela atual. */
export function ConfiguracaoTela({ titulo, children }: { titulo: string; children: ReactNode }) {
  const ctx = useContext(Ctx);
  const registrar = ctx?.registrar;
  useEffect(() => registrar?.(), [registrar]);
  if (!ctx?.alvo) return null;
  return createPortal(<section className="space-y-3"><h3 className="text-sm font-semibold text-foreground">{titulo}</h3>{children}</section>, ctx.alvo);
}

/** Abre o popup de configuração a partir de um botão da própria tela. */
export function useAbrirConfiguracao() {
  return useContext(Ctx)?.abrir ?? (() => {});
}
