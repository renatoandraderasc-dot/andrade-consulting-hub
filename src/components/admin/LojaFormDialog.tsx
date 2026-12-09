import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MODOS_SYNC, SISTEMAS, dadosConexao, dadosLoja, formDaLoja, formVazio, querConexao, validarLoja,
  type ConexaoSalva, type LojaForm,
} from "@/lib/lojaCadastro";

export interface LojaEditavel { id: string; name: string; area_m2: number | null; colaboradores: number | null }

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = loja nova */
  loja: LojaEditavel | null;
  conexao: ConexaoSalva | null;
  outrosNomes: string[];
  onSaved: (storeId: string, testar: boolean) => void;
}

const LojaFormDialog = ({ open, onOpenChange, loja, conexao, outrosNomes, onSaved }: Props) => {
  const [form, setForm] = useState<LojaForm>(formVazio());
  // loja criada nesta janela quando a conexão falhou ao salvar: evita cadastrar a loja duas vezes
  const [criada, setCriada] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(loja ? formDaLoja(loja, conexao) : formVazio());
    setCriada(null);
    setErros([]);
  }, [open, loja, conexao]);

  const set = <K extends keyof LojaForm>(k: K, v: LojaForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const temConexao = !!conexao;
  const comConexao = querConexao(form, temConexao);

  const salvar = async (testar: boolean) => {
    const lista = validarLoja(form, { outrosNomes, temConexao });
    if (testar && !comConexao) lista.push("Informe a conexão para poder testar.");
    setErros(lista);
    if (lista.length) return;
    setSalvando(true);
    try {
      let id = loja?.id ?? criada;
      if (id) {
        const { error } = await supabase.from("stores").update(dadosLoja(form)).eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await supabase.from("stores").insert(dadosLoja(form)).select("id").single();
        if (error || !data) throw new Error(error?.message ?? "A loja não foi cadastrada.");
        id = data.id;
        setCriada(id);
      }
      if (comConexao) {
        const dados = dadosConexao(form);
        const { error } = temConexao
          ? await supabase.from("store_vr_config").update(dados).eq("store_id", id)
          : await supabase.from("store_vr_config").insert({ ...(dados as typeof dados & { api_key: string }), store_id: id });
        if (error) throw new Error(`A loja foi salva, mas a conexão não: ${error.message}`);
      }
      onSaved(id, testar);
      onOpenChange(false);
    } catch (e) {
      setErros([e instanceof Error ? e.message : "Não foi possível salvar."]);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !salvando && onOpenChange(v)}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">{loja ? "Editar loja" : "Cadastrar loja"}</DialogTitle>
          <DialogDescription>
            Dados da loja e da conexão com o sistema dela. A conexão pode ser preenchida depois.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); salvar(false); }}>
          <fieldset className="space-y-3">
            <legend className="font-body font-semibold text-sm mb-2">Loja</legend>
            <div className="space-y-1.5">
              <Label htmlFor="loja-nome">Nome da loja *</Label>
              <Input id="loja-nome" value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Sm Gerolamo" autoFocus />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="loja-area">Área de vendas (m²)</Label>
                <Input id="loja-area" inputMode="decimal" value={form.area} onChange={(e) => set("area", e.target.value)} placeholder="500" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loja-colab">Colaboradores</Label>
                <Input id="loja-colab" inputMode="numeric" value={form.colaboradores} onChange={(e) => set("colaboradores", e.target.value)} placeholder="25" />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3 border-t border-border pt-5">
            <legend className="font-body font-semibold text-sm mb-2">Conexão com o sistema da loja</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="loja-sistema">Sistema</Label>
                <Select value={form.sistema} onValueChange={(v) => set("sistema", v)}>
                  <SelectTrigger id="loja-sistema"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SISTEMAS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loja-codigo">Código da loja no sistema{form.sistema === "ORACLE" ? " *" : ""}</Label>
                <Input id="loja-codigo" value={form.codigoLoja} onChange={(e) => set("codigoLoja", e.target.value)} placeholder="Ex.: 1" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loja-url">Endereço da conexão</Label>
              <Input id="loja-url" type="url" value={form.apiUrl} onChange={(e) => set("apiUrl", e.target.value)} placeholder="https://cliente.andradeconsultoria.life" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loja-chave">Chave da conexão</Label>
              <Input
                id="loja-chave" type="password" autoComplete="new-password" value={form.apiKey}
                onChange={(e) => set("apiKey", e.target.value)}
                placeholder={temConexao ? "Deixe em branco para manter a chave atual" : "Chave de acesso"}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="loja-modo">Como os dados são consultados</Label>
                <Select value={form.modoSync} onValueChange={(v) => set("modoSync", v)}>
                  <SelectTrigger id="loja-modo"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MODOS_SYNC.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loja-dias">Limite de dias por consulta</Label>
                <Input id="loja-dias" inputMode="numeric" value={form.maxDias} onChange={(e) => set("maxDias", e.target.value)} placeholder="Sem limite" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground font-body">
              Use o limite de dias só em conexões lentas (ex.: 31): os períodos longos passam a ser lidos mês a mês.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="loja-usuario">Usuário do sistema para aplicar preços</Label>
                <Input id="loja-usuario" inputMode="numeric" value={form.idUsuarioVr} onChange={(e) => set("idUsuarioVr", e.target.value)} placeholder="Número do usuário (só VR)" />
              </div>
              <div className="flex items-center gap-3 h-10">
                <Switch id="loja-ativa" checked={form.ativa} onCheckedChange={(v) => set("ativa", v)} />
                <Label htmlFor="loja-ativa">Conexão ativa</Label>
              </div>
            </div>
          </fieldset>

          {erros.length > 0 && (
            <ul role="alert" className="text-sm text-destructive font-body space-y-1">
              {erros.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={salvando}>Cancelar</Button>
            <Button type="button" variant="outline" onClick={() => salvar(true)} disabled={salvando}>Salvar e testar conexão</Button>
            <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default LojaFormDialog;
