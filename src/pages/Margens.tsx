import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ClientLayout from "@/components/ClientLayout";
import MargemVendaTab from "@/components/margens/MargemVendaTab";
import FimDeSemanaTab from "@/components/margens/FimDeSemanaTab";
import { useAuth } from "@/hooks/useAuth";
import { carregarLojasPermitidas, type LojaSimples } from "@/lib/lojasPermitidas";
import { saveSelectedStore } from "@/lib/selectedStore";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function Margens() {
  const { user, isGlobalAdmin } = useAuth();
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get("aba") === "fim-de-semana" ? "fim-de-semana" : "venda";
  const [lojas, setLojas] = useState<LojaSimples[]>([]);
  const [storeId, setStoreId] = useState("");
  // Cada aba só consulta a loja depois de aberta pela primeira vez.
  const [abertas, setAbertas] = useState<Set<string>>(new Set([aba]));

  useEffect(() => {
    (async () => {
      const ls = await carregarLojasPermitidas(user?.id, !!isGlobalAdmin);
      setLojas(ls);
      const sid = sessionStorage.getItem("selectedStoreId");
      setStoreId(sid && ls.some((l) => l.id === sid) ? sid : ls[0]?.id ?? "");
    })();
  }, [user?.id, isGlobalAdmin]);

  useEffect(() => { setAbertas((a) => (a.has(aba) ? a : new Set(a).add(aba))); }, [aba]);

  const nomeLoja = lojas.find((l) => l.id === storeId)?.name ?? "";
  const trocarAba = (v: string) => setBusca((p) => { const n = new URLSearchParams(p); n.set("aba", v); return n; }, { replace: true });

  return (
    <ClientLayout storeName={nomeLoja}>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-foreground md:text-2xl">Margens</h1>
            <p className="text-sm text-muted-foreground">Somente consulta: nenhum preço ou margem é alterado no sistema da loja.</p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Loja</Label>
            <Select value={storeId} onValueChange={(v) => { setStoreId(v); saveSelectedStore(v); }}>
              <SelectTrigger className="h-9 w-[240px]" aria-label="Loja"><SelectValue placeholder="Selecione a loja" /></SelectTrigger>
              <SelectContent className="max-h-72">{lojas.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>

        <Tabs value={aba} onValueChange={trocarAba}>
          <TabsList>
            <TabsTrigger value="venda">Margem sobre venda</TabsTrigger>
            <TabsTrigger value="fim-de-semana">Fim de semana</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* As duas abas ficam montadas para a seleção e os filtros não se perderem na troca. */}
        <div hidden={aba !== "venda"}>
          <MargemVendaTab storeId={storeId} nomeLoja={nomeLoja} ativa={abertas.has("venda")} />
        </div>
        <div hidden={aba !== "fim-de-semana"}>
          <FimDeSemanaTab storeId={storeId} nomeLoja={nomeLoja} ativa={abertas.has("fim-de-semana")} />
        </div>
      </div>
    </ClientLayout>
  );
}
