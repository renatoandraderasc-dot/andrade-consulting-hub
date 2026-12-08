import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, KeyRound, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cotacaoDb } from "@/lib/cotacao/tipos";
import { brl, dataBR, dataHoraBR, lerPreco, numero } from "@/lib/cotacao/util";

// Página pública: o fornecedor abre pelo link, informa a senha dele e grava os preços.
// Não usa login do Hub; tudo passa pelas funções cotacao_fornecedor_abrir/salvar.
interface ItemPublico { id: string; ean: string; descricao: string; quantidade: number; unidade: string; preco: number | null; observacao: string }
interface CotacaoPublica { loja: string; titulo: string; observacao: string; prazo: string | null; aberta: boolean; fornecedor: string; respondido_em: string | null; itens: ItemPublico[] }

const ERROS: Record<string, string> = {
  link_invalido: "Este link não é válido. Peça um novo link ao comprador.",
  senha_incorreta: "Senha incorreta. Confira a senha enviada pelo comprador.",
  bloqueado: "Muitas tentativas com senha errada. Aguarde 15 minutos e tente de novo.",
  encerrada: "Esta cotação já foi encerrada e não aceita mais preços.",
  dados_invalidos: "Não foi possível ler os preços enviados.",
};
const paraCampo = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

export default function CotarFornecedor() {
  const { token = "" } = useParams();
  const [senha, setSenha] = useState("");
  const [cotacao, setCotacao] = useState<CotacaoPublica | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [obs, setObs] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);
  const [alterado, setAlterado] = useState(false);

  function carregar(c: CotacaoPublica) {
    setCotacao(c);
    setValores(Object.fromEntries(c.itens.map((i) => [i.id, paraCampo(i.preco === null ? null : Number(i.preco))])));
    setObs(Object.fromEntries(c.itens.map((i) => [i.id, i.observacao ?? ""])));
    setAlterado(false);
  }

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado || !senha.trim()) return;
    setOcupado(true); setErro("");
    const { data, error } = await cotacaoDb.rpc("cotacao_fornecedor_abrir", { p_token: token, p_senha: senha.trim() });
    setOcupado(false);
    if (error || !data) { setErro("Não foi possível abrir a cotação. Verifique sua internet e tente de novo."); return; }
    if (data.erro) { setErro(ERROS[data.erro] ?? "Não foi possível abrir a cotação."); return; }
    carregar(data as CotacaoPublica);
  }

  const invalidos = useMemo(() => new Set(Object.entries(valores).filter(([, v]) => v.trim() && lerPreco(v) === null).map(([id]) => id)), [valores]);
  const preenchidos = Object.values(valores).filter((v) => lerPreco(v) !== null).length;
  const total = (cotacao?.itens ?? []).reduce((s, i) => s + (lerPreco(valores[i.id] ?? "") ?? 0) * Number(i.quantidade), 0);

  async function salvar() {
    if (!cotacao || ocupado) return;
    if (invalidos.size) { setErro(`Há ${invalidos.size} ${invalidos.size === 1 ? "preço inválido" : "preços inválidos"} (em vermelho). Corrija ou apague antes de salvar.`); return; }
    setOcupado(true); setErro("");
    const precos = cotacao.itens.map((i) => ({ item_id: i.id, preco: lerPreco(valores[i.id] ?? ""), observacao: (obs[i.id] ?? "").trim() }));
    const { data, error } = await cotacaoDb.rpc("cotacao_fornecedor_salvar", { p_token: token, p_senha: senha.trim(), p_precos: precos });
    setOcupado(false);
    if (error || !data) { setErro("Os preços NÃO foram salvos. Verifique sua internet e clique em Salvar de novo."); return; }
    if (data.erro) { setErro(ERROS[data.erro] ?? "Os preços não foram salvos."); if (data.erro === "encerrada") setCotacao({ ...cotacao, aberta: false }); return; }
    setSalvoEm(new Date().toISOString()); setAlterado(false);
  }

  if (!cotacao) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-sm p-6">
          <form className="space-y-4" onSubmit={(e) => void entrar(e)}>
            <div className="space-y-1 text-center">
              <KeyRound className="mx-auto h-8 w-8 text-primary" />
              <h1 className="text-lg font-bold">Cotação de preços</h1>
              <p className="text-sm text-muted-foreground">Digite a senha que o comprador enviou junto com este link.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="senha-fornecedor">Senha</Label>
              <Input id="senha-fornecedor" autoFocus inputMode="numeric" autoComplete="off" maxLength={6} className="text-center font-mono text-xl tracking-[0.4em]" value={senha} onChange={(e) => setSenha(e.target.value.replace(/\D/g, ""))} />
            </div>
            {erro && <p className="text-sm text-destructive" role="alert">{erro}</p>}
            <Button type="submit" className="w-full" disabled={ocupado || senha.length < 6}>{ocupado ? "Abrindo…" : "Abrir cotação"}</Button>
          </form>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-muted/30 pb-28">
      <div className="mx-auto max-w-4xl space-y-4 p-3 sm:p-6">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">{cotacao.loja}</div>
          <h1 className="text-xl font-bold">{cotacao.titulo}</h1>
          <p className="text-sm text-muted-foreground">Fornecedor: <strong className="text-foreground">{cotacao.fornecedor}</strong>{cotacao.prazo ? ` · responder até ${dataBR(cotacao.prazo)}` : ""}</p>
          {cotacao.observacao && <p className="mt-2 text-sm">{cotacao.observacao}</p>}
          {!cotacao.aberta
            ? <p className="mt-2 rounded-md bg-muted p-2 text-sm font-medium">Esta cotação está encerrada. Os preços abaixo são os que você informou e não podem mais ser alterados.</p>
            : <p className="mt-2 text-sm text-muted-foreground">Informe o preço <strong>unitário</strong> de cada produto e clique em Salvar. Deixe em branco o que não for cotar. Você pode voltar a este link e alterar enquanto a cotação estiver aberta.</p>}
        </Card>

        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1fr_110px_130px_220px] gap-3 bg-muted/60 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid">
            <div>Produto</div><div className="text-right">Quantidade</div><div className="text-right">Preço unitário (R$)</div><div>Observação</div>
          </div>
          {cotacao.itens.map((i) => (
            <div key={i.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 border-t border-border px-3 py-3 text-sm first:border-t-0 sm:grid-cols-[1fr_110px_130px_220px] sm:py-2">
              <div className="col-span-2 min-w-0 sm:col-span-1"><div className="font-medium">{i.descricao}</div>{i.ean && <div className="text-xs text-muted-foreground">EAN {i.ean}</div>}</div>
              <div className="whitespace-nowrap tabular-nums text-muted-foreground sm:text-right sm:text-foreground"><span className="sm:hidden">Qtd.: </span>{numero(Number(i.quantidade))} {i.unidade}</div>
              <Input inputMode="decimal" aria-label={`Preço de ${i.descricao}`} aria-invalid={invalidos.has(i.id)} disabled={!cotacao.aberta} placeholder="Preço 0,00"
                className={`h-10 text-right tabular-nums sm:h-9 ${invalidos.has(i.id) ? "border-destructive text-destructive" : ""}`}
                value={valores[i.id] ?? ""} onChange={(e) => { setValores((v) => ({ ...v, [i.id]: e.target.value })); setAlterado(true); }} />
              <Input aria-label={`Observação de ${i.descricao}`} disabled={!cotacao.aberta} maxLength={200} placeholder="Observação (ex.: caixa com 12)" className="col-span-2 h-9 sm:col-span-1" value={obs[i.id] ?? ""} onChange={(e) => { setObs((v) => ({ ...v, [i.id]: e.target.value })); setAlterado(true); }} />
            </div>
          ))}
        </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 p-3 sm:px-6">
          <div className="min-w-0 text-sm">
            <div><strong className="tabular-nums">{preenchidos}</strong> de {cotacao.itens.length} produtos com preço · total <strong className="tabular-nums">{brl(total)}</strong></div>
            {erro ? <div className="text-destructive" role="alert">{erro}</div>
              : alterado ? <div className="text-warning">Há alterações que ainda não foram salvas.</div>
              : salvoEm ? <div className="flex items-center gap-1 text-success" role="status"><CheckCircle2 className="h-4 w-4" />Preços salvos em {dataHoraBR(salvoEm)}.</div>
              : cotacao.respondido_em ? <div className="text-muted-foreground">Último envio em {dataHoraBR(cotacao.respondido_em)}.</div> : null}
          </div>
          {cotacao.aberta && <Button size="lg" disabled={ocupado} onClick={() => void salvar()}><Save className="w-4 h-4 mr-2" />{ocupado ? "Salvando…" : "Salvar preços"}</Button>}
        </div>
      </div>
    </main>
  );
}
