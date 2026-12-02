import { useRef } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { baixarLogo, enviarLogo, lojasComLogo, removerLogo, LOGO_TIPOS } from "@/lib/bookIdentidade";
import logoPadrao from "@/assets/andrade-logo.png";

/** Um logotipo: prévia, envio e remoção. `storeId` nulo = logotipo da consultoria. */
const Logo = ({ storeId, nome, existe, grande }: { storeId: string | null; nome: string; existe: boolean; grande?: boolean }) => {
  const qc = useQueryClient();
  const campo = useRef<HTMLInputElement>(null);
  const chave = ["book-logo", storeId ?? "consultoria"];
  const logo = useQuery({ queryKey: chave, queryFn: () => baixarLogo(storeId), enabled: existe });
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: chave });
    qc.invalidateQueries({ queryKey: ["book-logos-lojas"] });
  };
  const enviar = useMutation({
    mutationFn: (arquivo: File) => enviarLogo(storeId, arquivo),
    onSuccess: () => { atualizar(); toast.success(`Logotipo de ${nome} salvo`); },
    onError: (e) => toast.error(e instanceof Error && /PNG|2 MB/.test(e.message) ? e.message : "Não foi possível salvar o logotipo"),
  });
  const remover = useMutation({
    mutationFn: () => removerLogo(storeId),
    onSuccess: () => { qc.setQueryData(chave, null); atualizar(); toast.success(`Logotipo de ${nome} removido`); },
    onError: () => toast.error("Não foi possível remover o logotipo"),
  });
  const ocupado = enviar.isPending || remover.isPending;
  const imagem = existe ? logo.data : null;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className={`flex shrink-0 items-center justify-center rounded-md border bg-white p-2 ${grande ? "h-28 w-56" : "h-14 w-28"}`}>
        {existe && logo.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : imagem ? <img src={imagem} alt={`Logotipo de ${nome}`} className="max-h-full max-w-full object-contain" />
          : !storeId ? <img src={logoPadrao} alt="Logotipo padrão da consultoria" className="max-h-full max-w-full object-contain opacity-60" />
          : <ImageIcon className="h-5 w-5 text-muted-foreground" aria-label="Sem logotipo" />}
      </div>
      <input
        ref={campo} type="file" accept={LOGO_TIPOS.join(",")} className="hidden" aria-label={`Arquivo do logotipo de ${nome}`}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviar.mutate(f); }}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={ocupado} onClick={() => campo.current?.click()}>
          {enviar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {imagem ? "Trocar logotipo" : "Enviar logotipo"}
        </Button>
        {imagem && (
          <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => remover.mutate()}>
            <Trash2 className="h-4 w-4" /> Remover
          </Button>
        )}
      </div>
    </div>
  );
};

const AdminIdentidadeBook = () => {
  const { isGlobalAdmin, loading } = useAuth();
  const lojas = useQuery({
    queryKey: ["identidade-book-lojas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("stores").select("id, name").order("name");
      if (error) throw error;
      return data || [];
    },
    enabled: isGlobalAdmin,
  });
  const comLogo = useQuery({ queryKey: ["book-logos-lojas"], queryFn: lojasComLogo, enabled: isGlobalAdmin });

  if (loading) return null;
  if (!isGlobalAdmin) return <Navigate to="/dashboard" replace />;

  return (
    <ClientLayout>
      <div className="p-4 md:p-6 space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-bold">Identidade do book</h1>
          <p className="text-sm text-muted-foreground">Logotipos usados na capa e no cabeçalho do PDF do book. Imagens PNG, JPG ou WebP de até 2 MB.</p>
        </div>

        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Logotipo da consultoria</h2>
            <p className="text-sm text-muted-foreground">Aparece na capa e no cabeçalho de todas as páginas. Sem um arquivo enviado, o book usa o logotipo padrão.</p>
          </div>
          <Logo storeId={null} nome="consultoria" existe grande />
        </section>

        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Logotipo de cada loja (opcional)</h2>
            <p className="text-sm text-muted-foreground">Quando enviado, aparece na capa do book da loja, abaixo do logotipo da consultoria.</p>
          </div>
          {lojas.isLoading || comLogo.isLoading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando as lojas...</p>
          ) : lojas.error || comLogo.error ? (
            <p className="py-6 text-sm text-destructive">Não foi possível carregar as lojas. Tente novamente.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Loja</TableHead><TableHead>Logotipo</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {(lojas.data || []).map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">{l.name}</TableCell>
                    <TableCell><Logo storeId={l.id} nome={l.name} existe={comLogo.data?.has(l.id) ?? false} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
    </ClientLayout>
  );
};

export default AdminIdentidadeBook;
