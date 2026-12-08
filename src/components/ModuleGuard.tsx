import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { APP_MODULES } from "@/lib/modules";
import DemoWorkspace from "@/pages/DemoWorkspace";

interface ModuleGuardProps {
  module: string;
  children: React.ReactNode;
}

/**
 * Blocks access to a module when the logged user has explicit module
 * restrictions that do not include it. Admins always pass.
 */
const ModuleGuard = ({ module, children }: ModuleGuardProps) => {
  const { user, isAdmin, isDemo, loading } = useAuth();
  const location = useLocation();
  const [allowed, setAllowed] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user || isAdmin || isDemo) {
      setAllowed(null);
      return;
    }
    let active = true;
    // A segurança dos dados continua nas políticas do banco. A leitura desta
    // tabela serve apenas para organizar a navegação e nunca deve bloquear a tela.
    const timer = window.setTimeout(() => {
      if (active) setAllowed(null);
    }, 4000);
    supabase
      .from("user_module_access")
      .select("module, allowed")
      .eq("user_id", user.id)
      .then(
        ({ data }) => {
          if (!active) return;
          window.clearTimeout(timer);
          const rows = data || [];
          // no rows = no restriction configured
          if (rows.length === 0) return setAllowed(null);
          setAllowed(new Set(rows.filter((r) => r.allowed).map((r) => r.module)));
        },
        () => {
          if (!active) return;
          window.clearTimeout(timer);
          setAllowed(null);
        },
      );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [user, isAdmin, isDemo, loading]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Validando seu acesso...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  // Do not mount production page hooks, readers, ERP calls or mutations for a demo account.
  if (isDemo) return <DemoWorkspace />;
  // The physical player continues using its original store-access RLS, not manager module permissions.
  if (module === "tv_player") return <>{children}</>;
  // O Book abre para quem tem acesso à loja; as regras do banco decidem quais lojas cada um enxerga.
  if (module === "book") return <>{children}</>;

  // módulos que dão acesso à mesma rota (ex.: visualizador só de %)
  // Controladoria: a rota /controladoria abre se o usuário tiver o módulo
  // completo OU qualquer uma das abas liberadas individualmente.
  const CONTROLADORIA_KEYS = [
    "controladoria", "controladoria_contrede", "controladoria_lancamentos",
    "controladoria_historico", "controladoria_classificacoes", "controladoria_categorias",
    "controladoria_agenda", "controladoria_analise_financeira", "controladoria_agenda_analise",
    "controladoria_dados_vr", "controladoria_classificacao_vr",
  ];
  const ALIASES: Record<string, string[]> = {
    gestao_produtos: ["gestao_produtos", "pic", "pic_percentual"],
    cotacoes: ["cotacoes", "compras"],
    pic: ["pic", "pic_percentual"],
    pic_percentual: ["pic", "pic_percentual"],
    ...Object.fromEntries(
      CONTROLADORIA_KEYS.map((k) => [k, CONTROLADORIA_KEYS])
    ),
  };
  const keys = ALIASES[module] || [module];

  if (allowed === null || keys.some((k) => allowed.has(k))) return <>{children}</>;

  const first = APP_MODULES.find((m) => allowed.has(m.key));
  if (!first || first.path === location.pathname) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6 text-center">
        <p className="text-sm text-muted-foreground">
          Você não tem permissão para acessar esta área. Fale com o administrador.
        </p>
      </div>
    );
  }
  return <Navigate to={first.path} replace />;
};

export default ModuleGuard;
