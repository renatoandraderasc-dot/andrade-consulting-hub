import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cotacaoDb, type Fornecedor } from "@/lib/cotacao/tipos";
import { gerarSenha } from "@/lib/cotacao/util";

type Rascunho = { id?: string; nome: string; contato: string; telefone: string; email: string; senha: string; ativo: boolean; codigo_erp: string };
const vazio = (): Rascunho => ({ nome: "", contato: "", telefone: "", email: "", senha: gerarSenha(), ativo: true, codigo_erp: "" });

export default function FornecedoresTab({ storeId, fornecedores, carregando, queryKey }: { storeId: string; fornecedores: Fornecedor[]; carregando: boolean; queryKey: unknown[] }) {
  const queryClient = useQueryClient();
  const [edicao, setEdicao] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!edicao || salvando) return;
    const nome = edicao.nome.trim();
    if (!nome) { toast.error("Informe o nome do fornecedor."); return; }
    setSalvando(true);
    const dados = { nome, contato: edicao.contato.trim(), telefone: edicao.telefone.trim(), email: edicao.email.trim(), senha: edicao.senha, ativo: edicao.ativo, codigo_erp: edicao.codigo_erp.trim() };
    const { error } = edicao.id
      ? await cotacaoDb.from("cotacao_fornecedores").update(dados).eq("id", edicao.id)
      : await cotacaoDb.from("cotacao_fornecedores").insert({ ...dados, store_id: storeId });
    setSalvando(false);
    if (error) { toast.error(error.code === "23505" ? "Já existe um fornecedor com esse nome nesta loja." : "Não foi possível salvar o fornecedor."); return; }
    await queryClient.invalidateQueries({ queryKey });
    setEdicao(null);
    toast.success("Fornecedor salvo.");
  }

  async function excluir(f: Fornecedor) {
    if (!window.confirm(`Excluir o fornecedor ${f.nome}?`)) return;
    const { error } = await cotacaoDb.from("cotacao_fornecedores").delete().eq("id", f.id);
    if (error) { toast.error(error.code === "23503" ? "Este fornecedor já participou de cotação. Desative em vez de excluir." : "Não foi possível excluir o fornecedor."); return; }
    await queryClient.invalidateQueries({ queryKey });
    toast.success("Fornecedor excluído.");
  }

  const copiar = (texto: string) => { void navigator.clipboard.writeText(texto).then(() => toast.success("Senha copiada."), () => toast.error("Não foi possível copiar.")); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Cada fornecedor tem uma senha própria, que vale para todas as cotações enviadas a ele.</p>
        <Button size="sm" onClick={() => setEdicao(vazio())}><Plus className="w-4 h-4 mr-2" />Novo fornecedor</Button>
      </div>
      <Card className="overflow-hidden">
        {carregando ? <div className="p-6 text-sm text-muted-foreground">Carregando fornecedores…</div>
          : !fornecedores.length ? <div className="p-10 text-center text-sm text-muted-foreground">Nenhum fornecedor cadastrado nesta loja.</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>{["Fornecedor", "Cód. no ERP", "Contato", "Telefone / WhatsApp", "E-mail", "Senha", "Situação", ""].map((h) => <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {fornecedores.map((f) => (
                    <tr key={f.id} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium min-w-[180px]">{f.nome}</td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums">{f.codigo_erp || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{f.contato || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{f.telefone || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{f.email || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-mono tabular-nums tracking-wider">{f.senha}</span>
                        <Button size="icon" variant="ghost" className="ml-1 h-6 w-6" aria-label={`Copiar senha de ${f.nome}`} onClick={() => copiar(f.senha)}><Copy className="w-3 h-3" /></Button>
                      </td>
                      <td className="px-3 py-2"><Badge variant="outline" className={f.ativo ? "text-success border-success/30" : "text-muted-foreground"}>{f.ativo ? "Ativo" : "Inativo"}</Badge></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setEdicao({ id: f.id, nome: f.nome, contato: f.contato, telefone: f.telefone, email: f.email, senha: f.senha, ativo: f.ativo, codigo_erp: f.codigo_erp ?? "" })}><Pencil className="w-4 h-4 mr-2" />Editar</Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void excluir(f)}><Trash2 className="w-4 h-4" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      <Dialog open={!!edicao} onOpenChange={(aberto) => { if (!aberto && !salvando) setEdicao(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{edicao?.id ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle></DialogHeader>
          {edicao && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label htmlFor="forn-nome">Nome do fornecedor</Label><Input id="forn-nome" value={edicao.nome} maxLength={120} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="forn-contato">Contato (vendedor)</Label><Input id="forn-contato" value={edicao.contato} maxLength={80} onChange={(e) => setEdicao({ ...edicao, contato: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="forn-tel">Telefone / WhatsApp</Label><Input id="forn-tel" inputMode="tel" placeholder="(19) 99999-9999" value={edicao.telefone} maxLength={30} onChange={(e) => setEdicao({ ...edicao, telefone: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="forn-email">E-mail</Label><Input id="forn-email" type="email" value={edicao.email} maxLength={120} onChange={(e) => setEdicao({ ...edicao, email: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="forn-erp">Código do fornecedor no ERP</Label><Input id="forn-erp" inputMode="numeric" placeholder="Ex.: 1234" value={edicao.codigo_erp} maxLength={20} onChange={(e) => setEdicao({ ...edicao, codigo_erp: e.target.value })} /><p className="text-[11px] text-muted-foreground">Usado para gravar o pedido no sistema da loja.</p></div>
              <div className="space-y-1">
                <Label>Senha do fornecedor</Label>
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-base tabular-nums tracking-widest">{edicao.senha}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setEdicao({ ...edicao, senha: gerarSenha() })}><KeyRound className="w-4 h-4 mr-2" />Gerar nova</Button>
                </div>
                {edicao.id && <p className="text-[11px] text-muted-foreground">Ao trocar a senha, a anterior deixa de abrir os links já enviados.</p>}
              </div>
              <div className="flex items-center gap-2 sm:justify-end sm:self-end"><Switch id="forn-ativo" checked={edicao.ativo} onCheckedChange={(v) => setEdicao({ ...edicao, ativo: v })} /><Label htmlFor="forn-ativo">Ativo</Label></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={salvando} onClick={() => setEdicao(null)}>Cancelar</Button>
            <Button disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
