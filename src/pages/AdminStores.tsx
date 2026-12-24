import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Store, Plus, Pencil, Trash2, Eye, Wifi, Network } from "lucide-react";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import LojaFormDialog from "@/components/admin/LojaFormDialog";
import { MODOS_SYNC, type ConexaoSalva } from "@/lib/lojaCadastro";
import { redesCadastro } from "@/lib/redesCadastro";
import {
  PicDisplayMap,
  PicDisplayMode,
  fetchPicDisplayMap,
  savePicDisplayMap,
} from "@/hooks/usePicDisplay";


interface StoreItem {
  id: string;
  name: string;
  created_at: string;
  area_m2: number | null;
  colaboradores: number | null;
}

interface Teste { testando?: boolean; online?: boolean; erro?: string | null }

const AdminStores = () => {
  const { user, isGlobalAdmin: isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [conexoes, setConexoes] = useState<Record<string, ConexaoSalva>>({});
  const [loading, setLoading] = useState(true);
  // undefined = janela fechada; null = loja nova
  const [editando, setEditando] = useState<StoreItem | null | undefined>(undefined);
  const [testes, setTestes] = useState<Record<string, Teste>>({});
  const [picDisplay, setPicDisplay] = useState<PicDisplayMap>({});
  const [savingPic, setSavingPic] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && (!user || !isAdmin)) {
      navigate("/login");
    }
  }, [user, isAdmin, authLoading]);

  useEffect(() => {
    if (isAdmin) {
      fetchStores();
      fetchPicDisplayMap().then(setPicDisplay);
    }
  }, [isAdmin]);

  const changePicDisplay = async (storeId: string, mode: PicDisplayMode) => {
    const next = { ...picDisplay, [storeId]: mode };
    setPicDisplay(next);
    setSavingPic(storeId);
    const { error } = await savePicDisplayMap(next);
    setSavingPic(null);
    if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
    else toast({ title: "Exibição do PIC atualizada!" });
  };


  const fetchStores = async () => {
    // a chave da conexão nunca é lida para a tela
    const [{ data, error }, { data: cfgs, error: cfgError }] = await Promise.all([
      supabase.from("stores").select("*").order("name"),
      supabase.from("store_vr_config")
        .select("store_id, sistema, api_url, codigo_loja, modo_sync, max_dias_consulta, id_usuario_vr, enabled"),
    ]);
    if (error || cfgError) {
      toast({ title: "Erro ao carregar as lojas", description: (error ?? cfgError)?.message, variant: "destructive" });
    }
    setStores(data || []);
    // sem a leitura das conexões, mantém o que já estava na tela para não tratar loja conectada como nova
    if (!cfgError) setConexoes(Object.fromEntries((cfgs || []).map((c) => [c.store_id, c as ConexaoSalva])));
    setLoading(false);
  };

  const testar = async (storeId: string) => {
    setTestes((t) => ({ ...t, [storeId]: { testando: true } }));
    const { data, error } = await supabase.functions.invoke("vr-health", { body: { store_id: storeId } });
    const online = !error && !!data?.online;
    const erro = error ? error.message : data?.erro ?? null;
    setTestes((t) => ({ ...t, [storeId]: { online, erro } }));
    toast(online
      ? { title: "Conexão respondendo", description: data?.latency_ms != null ? `${data.latency_ms} ms` : undefined }
      : { title: "A conexão não respondeu", description: erro ?? "Sem resposta do sistema da loja.", variant: "destructive" });
  };

  const aoSalvar = async (storeId: string, comTeste: boolean) => {
    toast({ title: editando ? "Loja atualizada!" : "Loja cadastrada!" });
    await fetchStores();
    if (comTeste) testar(storeId);
  };

  const deleteStore = async (id: string, name: string) => {
    if (!confirm(`Tem certeza que deseja excluir "${name}"?`)) return;
    const { error } = await supabase.from("stores").delete().eq("id", id);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Loja excluída!" });
      fetchStores();
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground font-body">Carregando...</p>
      </div>
    );
  }

  return (
    <ClientLayout>
      <div className="container mx-auto px-6 py-10 max-w-2xl">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-3">
            <Store className="w-8 h-8 text-primary" />
            <h1 className="font-display text-3xl font-bold">Cadastro de Lojas</h1>
          </div>
          <p className="text-muted-foreground font-body">Gerencie as lojas da rede e a conexão de cada uma.</p>
        </motion.div>

        <div className="mb-6">
          <Button onClick={() => setEditando(null)} className="w-full">
            <Plus className="w-4 h-4 mr-2" /> Cadastrar loja
          </Button>
        </div>

        <div className="space-y-2">
          {redesCadastro(stores).map((rede) => (
            <div key={rede.nome} className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Network className="w-4 h-4 text-primary shrink-0" />
                <div>
                  <p className="font-body font-semibold text-sm">{rede.nome} — Rede</p>
                  <p className="text-xs text-muted-foreground">Soma de {rede.ids.length} lojas · não é uma loja física</p>
                </div>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link to={`/admin/rede?${new URLSearchParams({ rede: rede.nome, lojas: rede.ids.join(",") })}`}>Abrir rede</Link>
              </Button>
            </div>
          ))}
          {stores.map((store, i) => {
            const cfg = conexoes[store.id];
            const teste = testes[store.id];
            return (
              <motion.div
                key={store.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 12) * 0.03 }}
                className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Store className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <span className="font-body font-semibold text-sm">{store.name}</span>
                    <p className="text-xs text-muted-foreground">
                      {Number(store.area_m2 ?? 500).toLocaleString("pt-BR")} m² · {store.colaboradores ?? 25} colaboradores
                    </p>
                    {cfg ? (
                      <p className="text-xs text-muted-foreground break-all">
                        {(cfg.sistema ?? "VR").toUpperCase()}
                        {cfg.codigo_loja ? ` · código ${cfg.codigo_loja}` : " · sem código da loja"}
                        {` · ${MODOS_SYNC.find((m) => m.value === cfg.modo_sync)?.label ?? "Consulta ao sistema na hora"}`}
                        {cfg.enabled === false ? " · conexão desativada" : ""}
                      </p>
                    ) : (
                      <p className="text-xs text-warning">Sem conexão cadastrada</p>
                    )}
                    {teste && !teste.testando && (
                      <p className={`text-xs ${teste.online ? "text-success" : "text-destructive"}`}>
                        {teste.online ? "Conexão respondendo" : `Sem resposta: ${teste.erro ?? "sistema da loja fora do ar"}`}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  {cfg && (
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8" aria-label={`Testar conexão de ${store.name}`}
                      title="Testar conexão" disabled={teste?.testando} onClick={() => testar(store.id)}
                    >
                      <Wifi className={`w-3.5 h-3.5 ${teste?.testando ? "animate-pulse" : ""}`} />
                    </Button>
                  )}
                  <Button
                    variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${store.name}`} title="Editar"
                    onClick={() => setEditando(store)}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="ghost" size="icon" aria-label={`Excluir ${store.name}`} title="Excluir"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={() => deleteStore(store.id, store.name)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </motion.div>
            );
          })}
          {stores.length === 0 && (
            <p className="text-muted-foreground font-body text-sm bg-card border border-border rounded-xl p-6 text-center">
              Nenhuma loja cadastrada.
            </p>
          )}
        </div>

        <LojaFormDialog
          open={editando !== undefined}
          onOpenChange={(v) => { if (!v) setEditando(undefined); }}
          loja={editando ?? null}
          conexao={editando ? conexoes[editando.id] ?? null : null}
          outrosNomes={stores.filter((s) => s.id !== editando?.id).map((s) => s.name)}
          onSaved={aoSalvar}
        />

        {/* Exibicao do PIC por cliente */}
        <div className="mt-10">
          <div className="flex items-center gap-2 mb-3">
            <Eye className="w-5 h-5 text-primary" />
            <h2 className="font-display text-xl font-bold">Exibição do PIC por cliente</h2>
          </div>
          <p className="text-sm text-muted-foreground font-body mb-4">
            Escolha se o painel PIC mostra valores e percentuais ou somente percentuais para cada loja.
          </p>
          <div className="space-y-2">
            {stores.map((store) => (
              <div
                key={store.id}
                className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <span className="font-body font-semibold text-sm">{store.name}</span>
                <Select
                  value={picDisplay[store.id] === "percentual" ? "percentual" : "valores"}
                  onValueChange={(v) => changePicDisplay(store.id, v as PicDisplayMode)}
                >
                  <SelectTrigger className="w-[200px]" disabled={savingPic === store.id}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="valores">Valores e %</SelectItem>
                    <SelectItem value="percentual">Apenas %</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </div>
      </div>

    </ClientLayout>
  );
};

export default AdminStores;
