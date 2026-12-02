import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import ClientLayout from "@/components/ClientLayout";
import { supabase } from "@/integrations/supabase/client";
import { salvarWorkbook } from "@/lib/exportBranding";
import { hojeLocal, inicioJanela } from "@/lib/repricingPrecos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface Registro {
  id: string;
  applied_at: string;
  id_produto: number;
  descricao: string | null;
  ean: string | null;
  preco_anterior: number | null;
  preco_pesquisa: number | null;
  pesquisa_origem: string | null;
  preco_sugerido: number | null;
  preco_aplicado: number;
  modo: string;
  vigencia: string | null;
  applied_by: string | null;
}

const brl = (v: number | null) =>
  v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
/** AAAA-MM-DD → DD/MM/AAAA, sem conversão de fuso */
const dataBr = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const variacao = (r: Registro) =>
  r.preco_anterior && r.preco_anterior > 0 ? ((r.preco_aplicado - r.preco_anterior) / r.preco_anterior) * 100 : null;
const limpar = (v: string) => v.replace(/[%,()]/g, " ").trim();

const AdministracaoPrecos = () => {
  const [params, setParams] = useSearchParams();
  const [storeId, setStoreId] = useState(() => params.get("store") || sessionStorage.getItem("selectedStoreId") || "");
  const hoje = hojeLocal();
  const de = params.get("de") || inicioJanela(hoje, 1);
  const ate = params.get("ate") || hoje;
  const busca = params.get("busca") || "";
  const [texto, setTexto] = useState(busca);

  const mudar = (k: string, v: string) =>
    setParams((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });

  useEffect(() => {
    const onStore = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id) setStoreId(id); };
    window.addEventListener("store-changed", onStore);
    return () => window.removeEventListener("store-changed", onStore);
  }, []);

  const loja = useQuery({
    queryKey: ["adm-precos-loja", storeId],
    enabled: !!storeId,
    queryFn: async () => (await supabase.from("stores").select("name").eq("id", storeId).maybeSingle()).data?.name ?? "",
  });

  const lista = useQuery({
    queryKey: ["adm-precos", storeId, de, ate, busca],
    enabled: !!storeId,
    queryFn: async () => {
      // datas no horário de Brasília
      let q = (supabase as any)
        .from("historico_aplicacao_preco")
        .select("id, applied_at, id_produto, descricao, ean, preco_anterior, preco_pesquisa, pesquisa_origem, preco_sugerido, preco_aplicado, modo, vigencia, applied_by")
        .eq("store_id", storeId)
        .gte("applied_at", `${de}T00:00:00-03:00`)
        .lte("applied_at", `${ate}T23:59:59-03:00`)
        .order("applied_at", { ascending: false })
        .limit(2000);
      const b = limpar(busca);
      if (b) {
        const cod = /^\d+$/.test(b) && b.length <= 9 ? `,id_produto.eq.${b}` : "";
        q = q.or(`descricao.ilike.%${b}%,ean.ilike.%${b}%${cod}`);
      }
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const linhas = (data || []) as Registro[];
      const ids = [...new Set(linhas.map((r) => r.applied_by).filter(Boolean))] as string[];
      const nomes: Record<string, string> = {};
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles").select("user_id, full_name").in("user_id", ids);
        for (const p of profs || []) nomes[p.user_id] = p.full_name || "";
      }
      return { linhas, nomes };
    },
  });

  const linhas = lista.data?.linhas ?? [];
  const nomes = lista.data?.nomes ?? {};
  const baixaram = linhas.filter((r) => (variacao(r) ?? 0) < 0).length;
  const subiram = linhas.filter((r) => (variacao(r) ?? 0) > 0).length;

  const exportar = () => {
    const ws = XLSX.utils.json_to_sheet(
      linhas.map((r) => ({
        "Data da alteração": dataHora(r.applied_at),
        Produto: r.descricao ?? "",
        "Cód.": r.id_produto,
        EAN: r.ean ?? "",
        "Preço anterior": r.preco_anterior ?? "",
        "Preço de pesquisa do dia": r.preco_pesquisa ?? "",
        "Origem da pesquisa": r.pesquisa_origem ?? "",
        Sugestão: r.preco_sugerido ?? "",
        "Preço alterado": r.preco_aplicado,
        "Variação %": variacao(r) == null ? "" : Number(variacao(r)!.toFixed(1)),
        "Como foi aplicado": r.modo === "proximo_dia" ? "Vale no dia seguinte" : "Sistema da loja",
        "Vale a partir de": dataBr(r.vigencia),
        "Alterado por": (r.applied_by && nomes[r.applied_by]) || "",
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Preços alterados");
    salvarWorkbook(wb, "Administracao-de-precos");
  };

  return (
    <ClientLayout storeName={loja.data || ""}>
      <div className="p-4 md:p-6 space-y-5 mx-auto">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Administração de preços</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Produtos que tiveram o preço alterado: preço anterior, pesquisa do dia e o preço que ficou.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/repricing"><ArrowLeft className="w-4 h-4 mr-1" /> Re-PRICING</Link>
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-2 bg-card border border-border rounded-lg p-3">
          <div className="space-y-1">
            <label htmlFor="adm-de" className="text-[11px] text-muted-foreground uppercase">De</label>
            <Input id="adm-de" type="date" className="w-[150px]" value={de} onChange={(e) => mudar("de", e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor="adm-ate" className="text-[11px] text-muted-foreground uppercase">Até</label>
            <Input id="adm-ate" type="date" className="w-[150px]" value={ate} onChange={(e) => mudar("ate", e.target.value)} />
          </div>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); mudar("busca", texto.trim()); }}>
            <div className="space-y-1">
              <label htmlFor="adm-busca" className="text-[11px] text-muted-foreground uppercase">Produto</label>
              <Input id="adm-busca" className="w-[240px]" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Descrição, código ou EAN" />
            </div>
            <Button type="submit" variant="secondary">Buscar</Button>
          </form>
          <Button variant="outline" onClick={exportar} disabled={!linhas.length}>
            <Download className="w-4 h-4 mr-1" /> Exportar Excel
          </Button>
          <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">{linhas.length} alterações</Badge>
            <Badge variant="outline" className="text-green-700 border-green-500/30">{baixaram} baixaram</Badge>
            <Badge variant="outline" className="text-destructive border-destructive/30">{subiram} subiram</Badge>
          </div>
        </div>

        <div className="border border-border rounded-lg overflow-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Data</TableHead>
                <TableHead>Produto</TableHead>
                <TableHead>Cód.</TableHead>
                <TableHead>EAN</TableHead>
                <TableHead className="text-right">Preço anterior</TableHead>
                <TableHead className="text-right">Pesquisa do dia</TableHead>
                <TableHead className="text-right">Sugestão</TableHead>
                <TableHead className="text-right">Preço alterado</TableHead>
                <TableHead className="text-right">Variação</TableHead>
                <TableHead>Vale a partir de</TableHead>
                <TableHead>Alterado por</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!storeId && (
                <TableRow><TableCell colSpan={11} className="text-center py-8 text-muted-foreground">Selecione uma loja.</TableCell></TableRow>
              )}
              {storeId && lista.isLoading && (
                <TableRow><TableCell colSpan={11} className="text-center py-8 text-muted-foreground">
                  <Loader2 className="w-4 h-4 inline mr-2 animate-spin" /> Carregando...
                </TableCell></TableRow>
              )}
              {lista.isError && (
                <TableRow><TableCell colSpan={11} className="text-center py-8 text-destructive">
                  Não foi possível carregar os preços alterados. {(lista.error as Error).message}
                </TableCell></TableRow>
              )}
              {storeId && lista.isSuccess && linhas.length === 0 && (
                <TableRow><TableCell colSpan={11} className="text-center py-8 text-muted-foreground">
                  Nenhum preço alterado neste período.
                </TableCell></TableRow>
              )}
              {linhas.map((r) => {
                const v = variacao(r);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">{dataHora(r.applied_at)}</TableCell>
                    <TableCell className="text-sm font-medium max-w-[280px] truncate" title={r.descricao || ""}>{r.descricao || "—"}</TableCell>
                    <TableCell className="text-xs tabular-nums text-muted-foreground">{r.id_produto || "—"}</TableCell>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">{r.ean || "—"}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{brl(r.preco_anterior)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums" title={r.pesquisa_origem || undefined}>{brl(r.preco_pesquisa)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-muted-foreground">{brl(r.preco_sugerido)}</TableCell>
                    <TableCell className="text-right text-sm font-semibold tabular-nums">{brl(r.preco_aplicado)}</TableCell>
                    <TableCell className={`text-right text-xs tabular-nums ${v == null ? "" : v < 0 ? "text-green-600" : v > 0 ? "text-destructive" : ""}`}>
                      {v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {dataBr(r.vigencia ?? r.applied_at)}
                      <span className="block text-[10px] text-muted-foreground">
                        {r.modo === "proximo_dia" ? "assumido no Hub" : "sistema da loja"}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs">{(r.applied_by && nomes[r.applied_by]) || "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </ClientLayout>
  );
};

export default AdministracaoPrecos;
