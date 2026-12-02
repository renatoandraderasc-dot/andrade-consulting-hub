import { useEffect, useMemo, useState } from "react";
import { useHierarquiaVendas } from "@/hooks/useHierarquiaVendas";
import { analisarProdutosGestao, periodosGestao } from "@/lib/gestaoProdutos";
import { normalizarCodigo } from "@/lib/catalogoProdutos";
import { carregarBaseEstoque, type BaseEstoque } from "@/lib/estoqueBase";

export function useGestaoProdutos(storeId: string, ano: number, mes: number) {
  const periodos = useMemo(() => periodosGestao(ano, mes), [ano, mes]);
  const atual = useHierarquiaVendas(storeId, periodos[0].inicio, periodos[0].fim);
  const m1 = useHierarquiaVendas(storeId, periodos[1].inicio, periodos[1].fim);
  const m2 = useHierarquiaVendas(storeId, periodos[2].inicio, periodos[2].fim);
  const m3 = useHierarquiaVendas(storeId, periodos[3].inicio, periodos[3].fim);
  const itens = useMemo(() => analisarProdutosGestao(atual.linhas ?? [], [m1.linhas ?? [], m2.linhas ?? [], m3.linhas ?? []]), [atual.linhas, m1.linhas, m2.linhas, m3.linhas]);
  const [base, setBase] = useState<BaseEstoque | null>(null);
  const fim = periodos[0].fim;

  useEffect(() => {
    let ativo = true;
    setBase(null);
    if (!storeId) return;
    void carregarBaseEstoque(storeId).then((b) => { if (ativo) setBase(b); });
    return () => { ativo = false; };
  }, [storeId]);

  const produtos = useMemo(() => itens.map((p) => {
    const codigo = normalizarCodigo(p.codigo);
    const ean = p.ean || base?.ean.get(codigo) || "";
    return { ...p, ean, estoque: base?.estoque.get(`c:${codigo}`) ?? base?.estoque.get(`e:${ean}`) ?? null };
  }), [itens, base]);
  return {
    produtos,
    periodos,
    fim,
    loading: atual.loading || m1.loading || m2.loading || m3.loading || !atual.linhas || !m1.linhas || !m2.linhas || !m3.linhas,
    erro: [atual.errorMsg, m1.errorMsg, m2.errorMsg, m3.errorMsg].filter(Boolean).join(" · "),
    nivelProduto: [atual, m1, m2, m3].some((r) => r.nivelProduto),
    refresh: async () => { for (const r of [atual, m1, m2, m3]) await r.refresh(); },
  };
}