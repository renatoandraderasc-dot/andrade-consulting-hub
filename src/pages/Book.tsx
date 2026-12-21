import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Download, Loader2, Save, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import ClientLayout from "@/components/ClientLayout";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Aviso, Barras, COR, Insight, Semaforo } from "@/components/book/BookPartes";
import { corVariacao, mesValido, moeda, pct, pctSinal, somarMeses, ultimoMesFechado, limitesMes } from "@/lib/carteira";
import {
  INDICADORES, acumuladoPorDepartamento, categoriasQueMaisVariaram, comparar, deptosDoMes, formatarValor,
  fraseResultado, indicadoresDoMes, nomeMes, nomeMesCurto, picPorDepartamento, produtosQueDeixaramDeVender,
  type DefIndicador, type FontesMes,
} from "@/lib/book";
import {
  STATUS_BOOK, carregarBook, carregarFechamento, carregarProdutosBook, gerarInsights, marcarEnviado, salvarFechamento, type Fechamento,
} from "@/lib/bookDados";

import { VERSOES, ehPercentual, fraseSemValor, indice as indicePct, ocultarValores, versaoValida } from "@/lib/bookVersao";
import { FolhasPdf, type FolhaBook } from "@/components/book/BookPdf";
import { baixarLogo, nomeArquivoPdf } from "@/lib/bookIdentidade";
import { baixarArquivo, gerarPdf } from "@/lib/bookPdf";
import logoPadrao from "@/assets/andrade-logo.png";

type EstadoPdf =
  | { fase: "preparando"; feitas: number; logo?: string; logoLoja?: string | null }
  | { fase: "pronto"; blob: Blob; baixado: boolean }
  | { fase: "erro" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Variacao = ({ v }: { v: number | null }) => (
  <Semaforo cor={corVariacao(v)}>{v == null ? "sem histórico" : pctSinal(v)}</Semaforo>
);

const Book = () => {
  const { storeId = "" } = useParams();
  const { user, isGlobalAdmin, loading } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const mesUrl = params.get("mes");
  const mes = mesValido(mesUrl) ? mesUrl : ultimoMesFechado();
  const depto = params.get("depto") || "";
  const paginaUrl = params.get("p") || "resumo";
  // Versão Equipe: só percentuais, na tela e no PDF
  const versao = versaoValida(params.get("versao"));
  const eq = versao === "equipe";
  const texto = (t: string) => (eq ? ocultarValores(t) : t);
  const idValido = UUID.test(storeId);

  const mudar = (novos: Record<string, string | null>) =>
    setParams((p) => {
      const nv = new URLSearchParams(p);
      for (const [k, v] of Object.entries(novos)) v ? nv.set(k, v) : nv.delete(k);
      return nv;
    }, { replace: true });

  // a loja só vem se o banco liberar o acesso a ela para este usuário
  const loja = useQuery({
    queryKey: ["book-loja", storeId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("stores").select("id, name").eq("id", storeId).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: idValido && !!user,
  });
  const chaveDados = ["book", storeId, mes];
  const dados = useQuery({ queryKey: chaveDados, queryFn: () => carregarBook(storeId, mes), enabled: !!loja.data });
  const produtos = useQuery({
    queryKey: ["book-produtos", storeId, mes],
    queryFn: () => carregarProdutosBook(storeId, mes),
    enabled: !!loja.data && paginaUrl === "produtos",
  });
  // Fechamento do mês: para quem não é administrador o banco só entrega o que já foi aprovado.
  const chaveFechamento = ["book-fechamento", storeId, mes];
  const fechamento = useQuery({ queryKey: chaveFechamento, queryFn: () => carregarFechamento(storeId, mes), enabled: !!loja.data });
  const salvo = fechamento.data ?? null;
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [plano, setPlano] = useState("");
  const [alterado, setAlterado] = useState(false);
  // recarrega os campos quando muda a loja, o mês ou a versão salva
  useEffect(() => {
    setTextos(salvo?.insights ?? {});
    setPlano(salvo?.plano_de_acao ?? "");
    setAlterado(false);
  }, [storeId, mes, salvo?.atualizado_em]); // eslint-disable-line react-hooks/exhaustive-deps

  const salvar = useMutation({
    mutationFn: (status: "rascunho" | "aprovado") => salvarFechamento(storeId, mes, status, textos, plano),
    onSuccess: (f, status) => {
      qc.setQueryData<Fechamento | null>(chaveFechamento, f);
      qc.invalidateQueries({ queryKey: ["carteira-books"] });
      toast.success(status === "aprovado" ? "Book aprovado: a loja já pode ver os textos" : "Rascunho salvo");
    },
    onError: () => toast.error("Não foi possível salvar o book"),
  });
  const gerar = useMutation({
    mutationFn: () => gerarInsights(storeId, mes, true),
    onSuccess: (r) => {
      if (r.status === "gerado") {
        qc.invalidateQueries({ queryKey: chaveFechamento });
        qc.invalidateQueries({ queryKey: ["carteira-books"] });
        toast.success(`Rascunho gerado para ${r.paginas} página(s)`, r.descartados
          ? { description: `${r.descartados} texto(s) descartado(s) por citar número que não estava no book.` } : undefined);
      } else toast.error(r.motivo || "Não foi possível gerar os insights");
    },
  });
  const pedirGeracao = () => {
    if ((salvo || alterado) && !window.confirm(
      salvo && salvo.status !== "rascunho"
        ? "Este book já foi aprovado. Gerar de novo substitui os textos e volta para rascunho, e a loja deixa de ver até nova aprovação. Continuar?"
        : "Gerar de novo substitui os textos atuais deste mês. Continuar?")) return;
    gerar.mutate();
  };

  // PDF: as folhas são desenhadas fora da tela, viram imagem e só então o arquivo fica pronto para baixar
  const [pdf, setPdf] = useState<EstadoPdf | null>(null);
  const iniciarPdf = async () => {
    setPdf({ fase: "preparando", feitas: 0 });
    try {
      const [logo, logoLoja] = await Promise.all([
        baixarLogo(),
        baixarLogo(storeId),
        qc.fetchQuery({ queryKey: ["book-produtos", storeId, mes], queryFn: () => carregarProdutosBook(storeId, mes) }),
      ]);
      setPdf((p) => (p?.fase === "preparando" ? { ...p, logo: logo ?? logoPadrao, logoLoja } : p));
    } catch {
      setPdf({ fase: "erro" });
    }
  };
  const montarArquivo = async (folhas: HTMLElement[]) => {
    try {
      const blob = await gerarPdf(folhas, (feitas) => setPdf((p) => (p?.fase === "preparando" ? { ...p, feitas } : p)));
      setPdf((p) => (p?.fase === "preparando" ? { fase: "pronto", blob, baixado: false } : p));
    } catch (e) {
      console.error("PDF do book", e);
      setPdf((p) => (p ? { fase: "erro" } : p));
    }
  };
  const enviar = useMutation({
    mutationFn: () => marcarEnviado(storeId, mes),
    onSuccess: (f) => {
      qc.setQueryData<Fechamento | null>(chaveFechamento, f);
      qc.invalidateQueries({ queryKey: ["carteira-books"] });
      toast.success("Book marcado como enviado");
    },
    onError: () => toast.error("Não foi possível marcar como enviado"),
  });

  const fontes: Record<string, FontesMes> = dados.data?.fontes ?? {};
  const mAnt = somarMeses(mes, -1), mAno = somarMeses(mes, -12);
  const deptos = useMemo(
    () => [...deptosDoMes(fontes[mes]).values()].sort((a, b) => b.faturamento - a.faturamento),
    [fontes, mes],
  );
  const deptoAtivo = deptos.find((d) => d.chave === depto);
  const deptoTela = deptoAtivo;

  const paginas = useMemo(() => [
    { id: "resumo", titulo: "Resumo do mês" },
    ...INDICADORES.map((i) => ({ id: i.id, titulo: i.titulo })),
    { id: "pic", titulo: "PIC por departamento" },
    { id: "departamentos", titulo: "Departamentos no acumulado" },
    ...deptos.map((d) => ({ id: `depto:${d.chave}`, titulo: d.nome })),
    { id: "produtos", titulo: "Produtos que deixaram de vender" },
    { id: "plano", titulo: "Insights e plano de ação" },
  ], [deptos]);
  const indice = Math.max(paginas.findIndex((p) => p.id === paginaUrl), 0);
  const pagina = paginas[indice];

  if (loading) return null;
  if (!idValido || (loja.isSuccess && !loja.data)) {
    return (
      <ClientLayout>
        <div className="p-6"><Aviso>Loja não encontrada ou você não tem acesso a ela.</Aviso></div>
      </ClientLayout>
    );
  }

  const insights = textos;
  const ocupado = salvar.isPending || gerar.isPending;
  const campoInsight = (id: string) => (
    <Insight
      key={`${id}|${mes}`}
      texto={texto(textos[id] || "")}
      podeEditar={isGlobalAdmin && !ocupado && !eq}
      onMudar={(texto) => { setTextos((t) => ({ ...t, [id]: texto })); setAlterado(true); }}
    />
  );
  const acoesAdmin = isGlobalAdmin && (eq ? (
    <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
      Versão Equipe: os valores ficam ocultos. Para editar os textos ou aprovar, volte para a Versão Proprietário.
    </p>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2">
      <p className="text-sm">
        <span className="font-semibold">{salvo ? STATUS_BOOK[salvo.status] : "Book ainda não gerado"}</span>
        <span className="text-muted-foreground">
          {alterado ? " · alterações não salvas"
            : !salvo ? ""
            : salvo.status === "rascunho" ? " · a loja ainda não vê estes textos"
            : " · visível para a loja"}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" disabled={ocupado} onClick={pedirGeracao}>
          {gerar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {gerar.isPending ? "Gerando..." : "Gerar com IA"}
        </Button>
        <Button variant="outline" size="sm" disabled={ocupado} onClick={() => salvar.mutate("rascunho")}>
          <Save className="h-4 w-4" /> Salvar rascunho
        </Button>
        <Button size="sm" disabled={ocupado} onClick={() => salvar.mutate("aprovado")}>
          <Check className="h-4 w-4" /> Aprovar
        </Button>
      </div>
    </div>
  ));

  // ---------- páginas ----------
  const montar = (pagina: { id: string; titulo: string }, pdf = false) => {
  // no PDF vale sempre a loja toda, mesmo com um departamento filtrado na tela
  const deptoAtivo = pdf ? undefined : deptoTela;
  let titulo = pagina.titulo;
  let corpo: React.ReactNode = null;
  let insightId: string | null = pagina.id;

  const def = INDICADORES.find((i) => i.id === pagina.id);
  if (pagina.id === "resumo") {
    const a = indicadoresDoMes(fontes[mes]), b = indicadoresDoMes(fontes[mAnt]), c = indicadoresDoMes(fontes[mAno]);
    titulo = a.faturamento == null
      ? `Resumo de ${nomeMes(mes)}: faturamento ainda não sincronizado`
      : (eq ? fraseSemValor : fraseResultado)(INDICADORES[0], mes, a.faturamento, b.faturamento);
    corpo = (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {INDICADORES.map((i) => {
          const v = a[i.campo];
          const oculto = eq && !ehPercentual(i.tipo);
          return (
            <button key={i.id} type="button" onClick={() => mudar({ p: i.id })}
              className="rounded-lg border bg-card p-4 text-left hover:border-primary transition-colors">
              <div className="text-xs text-muted-foreground">{i.titulo}</div>
              <div className={`mt-1 tabular-nums ${v == null ? "text-sm text-muted-foreground" : "text-xl font-bold"}`}>
                {v == null ? "dado ainda não sincronizado" : oculto ? comparar(i, v, b[i.campo]).texto : formatarValor(i.tipo, v, i.casas)}
              </div>
              {oculto && v != null && <div className="text-xs text-muted-foreground">variação contra o mês anterior</div>}
              <div className="mt-2 space-y-0.5 text-xs">
                <div className="flex justify-between gap-2"><span className="text-muted-foreground">vs. mês anterior</span>
                  <Semaforo cor={comparar(i, v, b[i.campo]).cor}>{comparar(i, v, b[i.campo]).texto}</Semaforo></div>
                <div className="flex justify-between gap-2"><span className="text-muted-foreground">vs. ano anterior</span>
                  <Semaforo cor={comparar(i, v, c[i.campo]).cor}>{comparar(i, v, c[i.campo]).texto}</Semaforo></div>
              </div>
            </button>
          );
        })}
      </div>
    );
  } else if (def) {
    const chave = deptoAtivo?.chave;
    const v = (m: string) => indicadoresDoMes(fontes[m], chave)[def.campo];
    const atual = v(mes), ant = v(mAnt), ano = v(mAno);
    const oculto = eq && !ehPercentual(def.tipo);
    // Versão Equipe: cada período aparece em relação ao mês atual (100%)
    const escrever = (x: number) => (oculto ? pct(indicePct(x, atual) ?? 0) : formatarValor(def.tipo, x, def.casas));
    titulo = (eq ? fraseSemValor : fraseResultado)(def, mes, atual, ant) + (deptoAtivo ? ` — ${deptoAtivo.nome}` : "");
    insightId = deptoAtivo ? `${def.id}@${deptoAtivo.chave}` : def.id;
    const ref = (rotulo: string, base: number | null) => {
      const c = comparar(def, atual, base);
      return {
        rotulo, valor: base, texto: base == null ? "sem histórico" : escrever(base),
        extra: <span className="text-muted-foreground">Mês atual contra este: <Semaforo cor={c.cor}>{c.texto}</Semaforo></span>,
      };
    };
    corpo = atual == null ? <Aviso /> : (
      <div className="space-y-3">
        <Barras barras={[
          ref(`Ano anterior · ${nomeMes(mAno)}`, ano),
          ref(`Mês anterior · ${nomeMes(mAnt)}`, ant),
          { rotulo: `Mês atual · ${nomeMes(mes)}`, valor: atual, texto: escrever(atual), destaque: true },
        ]} />
        {oculto && <p className="text-xs text-muted-foreground">Versão Equipe: cada período aparece em relação ao mês atual, que vale 100%.</p>}
      </div>
    );
  } else if (pagina.id === "pic") {
    const linhas = picPorDepartamento(dados.data?.metasPic ?? [], fontes[mes], dados.data?.mapaSecoes ?? {});
    const comDado = linhas.filter((l) => l.pct != null);
    titulo = linhas.length === 0
      ? "PIC por departamento: sem meta de vendas cadastrada no mês"
      : `${comDado.filter((l) => l.pct! >= 100).length} de ${comDado.length} departamentos bateram a meta de vendas em ${nomeMes(mes)}`;
    corpo = linhas.length === 0 ? <Aviso>Sem meta de vendas cadastrada no PIC para este mês.</Aviso> : (
      <Barras
        maximo={120}
        marca={{ valor: 100, rotulo: "a meta (100%)" }}
        barras={linhas.map((l) => ({
          rotulo: l.departamento, valor: l.pct, destaque: true, cor: COR[l.cor],
          texto: l.pct == null ? "dado ainda não sincronizado" : pct(l.pct),
          extra: eq ? undefined : <span className="text-muted-foreground">
            {l.realizado == null ? "Realizado não sincronizado" : moeda(l.realizado)} de {moeda(l.meta)} de meta
          </span>,
        }))}
      />
    );
  } else if (pagina.id === "departamentos") {
    const linhas = acumuladoPorDepartamento(fontes, mes);
    const inicioAno = `${mes.slice(0, 4)}-01`;
    const totalAcumulado = linhas.reduce((s, l) => s + l.acumulado, 0);
    const valorAcumulado = (v: number) => (eq ? pct(indicePct(v, totalAcumulado) ?? 0) : moeda(v));
    titulo = linhas.length === 0
      ? "Departamentos no acumulado: dado ainda não sincronizado"
      : `${linhas[0].nome} lidera o acumulado de ${nomeMes(inicioAno)} a ${nomeMes(mes)}, com ${valorAcumulado(linhas[0].acumulado)}${eq ? " do total da loja" : ""}`;
    corpo = linhas.length === 0 ? <Aviso /> : (
      <Barras barras={linhas.map((l) => ({
        rotulo: l.nome, valor: l.acumulado, texto: valorAcumulado(l.acumulado), destaque: true,
        extra: (
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            <span>Ano vs. ano anterior: <Variacao v={l.varAno} /></span>
            <span>Mês vs. mês anterior: <Variacao v={l.varMes} /></span>
            <span>Mês vs. mesmo mês do ano anterior: <Variacao v={l.varMesAno} /></span>
          </span>
        ),
      }))} />
    );
  } else if (pagina.id.startsWith("depto:")) {
    const chave = pagina.id.slice(6);
    const { ano, mes: m } = limitesMes(mes);
    const p2 = (x: number) => String(x).padStart(2, "0");
    const fat = (k: string) => indicadoresDoMes(fontes[k], chave).faturamento;
    const atual = indicadoresDoMes(fontes[mes], chave);
    const fatLoja = indicadoresDoMes(fontes[mes]).faturamento;
    const part = atual.faturamento && fatLoja ? (atual.faturamento / fatLoja) * 100 : null;
    const cats = categoriasQueMaisVariaram(
      deptosDoMes(fontes[mes]).get(chave)?.categorias ?? {},
      deptosDoMes(fontes[mAnt]).get(chave)?.categorias ?? {},
    );
    const temAnterior = !!deptosDoMes(fontes[mAnt]).get(chave);
    titulo = part == null
      ? `${pagina.titulo}: dado ainda não sincronizado`
      : `${pagina.titulo} respondeu por ${pct(part)} do faturamento da loja em ${nomeMes(mes)}`;
    const evolucao = Array.from({ length: m }, (_, i) => i + 1).flatMap((i) => {
      const a = fat(`${ano - 1}-${p2(i)}`), b = fat(`${ano}-${p2(i)}`);
      // no PDF, mês sem dado nos dois anos não ocupa espaço da folha
      if (pdf && a == null && b == null) return [];
      return [
        { rotulo: nomeMesCurto(`${ano - 1}-${p2(i)}`), valor: a, texto: a == null ? "sem histórico" : eq ? "100%" : moeda(a) },
        {
          rotulo: nomeMesCurto(`${ano}-${p2(i)}`), valor: b, destaque: true,
          texto: b == null ? "não sincronizado" : !eq ? moeda(b) : a ? pct(indicePct(b, a) ?? 0) : "sem histórico",
          extra: <span className="text-muted-foreground">Contra o ano anterior: <Variacao v={a != null && b != null ? ((b - a) / a) * 100 : null} /></span>,
        },
      ];
    });
    const listaCat = (tit: string, itens: typeof cats.cresceram) => (
      <div className="rounded-lg border p-4">
        <h3 className="text-sm font-semibold mb-2">{tit}</h3>
        {!temAnterior ? <p className="text-sm text-muted-foreground">sem histórico</p>
          : itens.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma categoria.</p>
          : (
            <ul className="space-y-1 text-sm">
              {itens.map((c) => (
                <li key={c.categoria} className="flex justify-between gap-3">
                  <span className="truncate">{c.categoria}</span>
                  <span className="tabular-nums whitespace-nowrap" style={{ color: COR[c.diferenca > 0 ? "verde" : "vermelho"] }}>
                    {eq
                      ? c.anterior > 0 ? pctSinal((c.diferenca / c.anterior) * 100) : "nova no mês"
                      : `${c.diferenca > 0 ? "+" : "−"}${moeda(Math.abs(c.diferenca))}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
      </div>
    );
    corpo = (
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border p-4">
            <div className="text-xs text-muted-foreground">Participação no faturamento da loja</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{part == null ? <span className="text-sm font-normal text-muted-foreground">dado ainda não sincronizado</span> : pct(part)}</div>
          </div>
          <div className="rounded-lg border p-4">
            <div className="text-xs text-muted-foreground">Compras contra vendas</div>
            <div className="mt-1 text-xl font-bold tabular-nums">
              {atual.comprasVendasPct == null ? <span className="text-sm font-normal text-muted-foreground">dado ainda não sincronizado</span> : pct(atual.comprasVendasPct)}
            </div>
            {!eq && atual.compras != null && atual.faturamento != null && (
              <div className="text-xs text-muted-foreground">{moeda(atual.compras)} de compras para {moeda(atual.faturamento)} de vendas</div>
            )}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold mb-3">Evolução mês a mês: {ano} contra {ano - 1}</h3>
          <Barras barras={evolucao} />
          {eq && <p className="mt-2 text-xs text-muted-foreground">Versão Equipe: cada mês de {ano} aparece em relação ao mesmo mês de {ano - 1}, que vale 100%.</p>}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {listaCat("Categorias que mais cresceram contra o mês anterior", cats.cresceram)}
          {listaCat("Categorias que mais caíram contra o mês anterior", cats.cairam)}
        </div>
      </div>
    );
  } else if (pagina.id === "produtos") {
    const p = produtos.data;
    if (produtos.isLoading) corpo = <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>;
    else if (!p || p.atual.length === 0 || p.anterior.length === 0) {
      titulo = "Produtos que deixaram de vender: dado ainda não sincronizado";
      corpo = <Aviso>Dado ainda não sincronizado: falta a venda por produto de {nomeMes(mAnt)} ou de {nomeMes(mes)}.</Aviso>;
    } else {
      const itens = produtosQueDeixaramDeVender(p.anterior, p.atual);
      const limite = pdf ? 14 : 200;
      const perdida = itens.reduce((s, i) => s + i.vendaPerdida, 0);
      titulo = `${itens.length.toLocaleString("pt-BR")} produtos deixaram de vender em ${nomeMes(mes)}`
        + (eq ? "" : `, com ${moeda(perdida)} de venda perdida estimada`);
      corpo = (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produto</TableHead>
                  <TableHead>Departamento</TableHead>
                  {eq ? <TableHead className="text-right">Queda contra {nomeMesCurto(mAnt)}</TableHead> : (
                    <>
                      <TableHead className="text-right">Venda em {nomeMesCurto(mAnt)}</TableHead>
                      <TableHead className="text-right">Venda em {nomeMesCurto(mes)}</TableHead>
                      <TableHead className="text-right">Estoque</TableHead>
                      <TableHead className="text-right">Venda perdida estimada</TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {itens.slice(0, limite).map((i) => (
                  <TableRow key={i.codigo}>
                    <TableCell>
                      <div className="font-medium">{i.descricao || "Sem descrição"}</div>
                      <div className="text-xs text-muted-foreground">Cód. {i.codigo}{i.ean ? ` · EAN ${i.ean}` : ""}</div>
                    </TableCell>
                    <TableCell>{i.departamento || "—"}</TableCell>
                    {eq ? (
                      <TableCell className="text-right tabular-nums font-medium">{pctSinal(-(i.vendaPerdida / i.vendaAnterior) * 100)}</TableCell>
                    ) : (
                      <>
                        <TableCell className="text-right tabular-nums">{moeda(i.vendaAnterior)}</TableCell>
                        <TableCell className="text-right tabular-nums">{moeda(i.vendaAtual)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {i.estoque == null ? <span className="text-muted-foreground">sem dado</span> : i.estoque.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">{moeda(i.vendaPerdida)}</TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {itens.length > limite && <p className="text-xs text-muted-foreground">Mostrando os {limite} itens com maior venda perdida, de {itens.length.toLocaleString("pt-BR")}.</p>}
          <p className="text-xs text-muted-foreground">
            {eq ? "Queda = quanto a venda do produto caiu contra o mês anterior; −100% é produto que parou de vender."
              : "Venda perdida estimada = venda do mês anterior menos a venda do mês atual."}
          </p>
        </div>
      );
    }
  } else if (pagina.id === "plano") {
    insightId = null;
    const escritos = paginas
      .filter((p) => p.id !== "plano")
      .flatMap((p) => Object.entries(insights)
        .filter(([k, t]) => t.trim() && (k === p.id || k.startsWith(`${p.id}@`)))
        .map(([k, t]) => ({ k, titulo: p.titulo + (k.includes("@") ? ` — ${deptos.find((d) => d.chave === k.split("@")[1])?.nome ?? k.split("@")[1]}` : ""), t })));
    titulo = `Insights e plano de ação de ${nomeMes(mes)}`;
    // no PDF cada insight já está na folha do seu indicador; esta folha traz só o plano
    corpo = pdf ? (
      <div className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">Plano de ação</h3>
        <p className="whitespace-pre-wrap text-lg leading-relaxed">
          {texto(plano).trim() || <span className="text-muted-foreground">Sem plano de ação registrado.</span>}
        </p>
      </div>
    ) : (
      <div className="space-y-6">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Insights do mês</h3>
          {escritos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum insight registrado nas páginas deste mês.</p>
            : escritos.map((e) => (
              <div key={e.k} className="rounded-lg border p-3">
                <div className="text-xs font-semibold text-muted-foreground">{e.titulo}</div>
                <p className="mt-1 whitespace-pre-wrap text-sm">{texto(e.t)}</p>
              </div>
            ))}
        </div>
        <Insight
          titulo="Plano de ação" linhas={10} texto={texto(plano)} podeEditar={isGlobalAdmin && !ocupado && !eq}
          onMudar={(t) => { setPlano(t); setAlterado(true); }}
        />
      </div>
    );
  }

  return { titulo, corpo, insightId, def };
  };
  const { titulo, corpo, insightId, def } = montar(pagina);

  const ehIndicador = !!def;
  // a loja só baixa o book aprovado (o banco nem entrega o rascunho a ela); o administrador baixa sempre
  const publicado = salvo?.status === "aprovado" || salvo?.status === "enviado";
  const podeBaixar = isGlobalAdmin || publicado;
  const nomeLoja = loja.data?.name ?? "";
  const totalFolhas = paginas.length + 1;
  const arquivoPdf = eq ? nomeArquivoPdf(nomeLoja, mes).replace(/\.pdf$/, "-equipe.pdf") : nomeArquivoPdf(nomeLoja, mes);
  const rotuloVersao = eq ? "Versão Equipe" : "Versão Proprietário";
  const folhasPdf: FolhaBook[] = pdf?.fase === "preparando" && pdf.logo
    ? paginas.map((p) => {
        const m = montar(p, true);
        return {
          id: p.id, titulo: m.titulo, corpo: m.corpo, rotulo: p.titulo,
          insight: m.insightId ? texto(textos[m.insightId] || "").trim() : null,
        };
      })
    : [];

  return (
    <ClientLayout>
      <div className="p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {isGlobalAdmin && (
              <Link to={`/carteira?mes=${mes}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> Carteira
              </Link>
            )}
            <h1 className="text-2xl font-bold">Book {loja.data ? `· ${loja.data.name}` : ""}</h1>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {podeBaixar && (
              <Button variant="outline" disabled={!!pdf || !dados.data} onClick={iniciarPdf}>
                <Download className="h-4 w-4" /> Baixar PDF
              </Button>
            )}
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Versão</span>
              <Select value={versao} onValueChange={(v) => mudar({ versao: v === "equipe" ? "equipe" : null })}>
                <SelectTrigger className="w-56" aria-label="Versão do book"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {VERSOES.map((v) => <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Mês</span>
              <Input type="month" value={mes} className="w-44"
                onChange={(e) => mesValido(e.target.value) && mudar({ mes: e.target.value })} />
            </label>
            <label className="text-sm space-y-1">
              <span className="block text-muted-foreground">Loja toda / Departamento</span>
              <Select value={deptoAtivo?.chave ?? "loja"} onValueChange={(v) => mudar({ depto: v === "loja" ? null : v })}>
                <SelectTrigger className="w-56" aria-label="Loja toda ou departamento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="loja">Loja toda</SelectItem>
                  {deptos.map((d) => <SelectItem key={d.chave} value={d.chave}>{d.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <label className="text-sm space-y-1 lg:hidden">
              <span className="block text-muted-foreground">Página</span>
              <Select value={pagina.id} onValueChange={(v) => mudar({ p: v })}>
                <SelectTrigger className="w-56" aria-label="Página"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {paginas.map((p, i) => <SelectItem key={p.id} value={p.id}>{i + 1}. {p.titulo}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          </div>
        </div>

        {loja.isLoading || dados.isLoading || fechamento.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Montando o book...
          </div>
        ) : dados.error || loja.error || fechamento.error ? (
          <p className="py-16 text-center text-sm text-destructive">Não foi possível carregar o book. Tente novamente.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
            <nav aria-label="Páginas do book" className="hidden lg:block rounded-lg border bg-card p-2 self-start">
              <ol className="space-y-0.5">
                {paginas.map((p, i) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => mudar({ p: p.id })} aria-current={p.id === pagina.id ? "page" : undefined}
                      className={`w-full rounded px-2 py-1.5 text-left text-sm ${p.id === pagina.id ? "bg-primary text-primary-foreground font-medium" : "hover:bg-muted"}`}>
                      <span className="tabular-nums opacity-70">{i + 1}.</span> {p.titulo}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            <section className="rounded-lg border bg-card p-4 md:p-6 space-y-6 min-w-0">
              <header className="space-y-1">
                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                  <span>{loja.data?.name} · {nomeMes(mes)} · {rotuloVersao}{ehIndicador ? ` · ${deptoAtivo ? deptoAtivo.nome : "Loja toda"}` : ""}</span>
                  <span>Página {indice + 1} de {paginas.length} · {pagina.titulo}</span>
                </div>
                <h2 className="text-xl md:text-2xl font-bold leading-snug">{titulo}</h2>
              </header>

              {corpo}

              {insightId && campoInsight(insightId)}
              {acoesAdmin}

              <footer className="flex justify-between gap-2 pt-2 border-t">
                <Button variant="outline" disabled={indice === 0} onClick={() => mudar({ p: paginas[indice - 1].id })}>
                  <ChevronLeft className="h-4 w-4" /> Anterior
                </Button>
                <Button variant="outline" disabled={indice === paginas.length - 1} onClick={() => mudar({ p: paginas[indice + 1].id })}>
                  Próxima <ChevronRight className="h-4 w-4" />
                </Button>
              </footer>
            </section>
          </div>
        )}
      </div>

      {pdf?.fase === "preparando" && pdf.logo && (
        <FolhasPdf
          loja={nomeLoja} mes={nomeMes(mes)} versao={rotuloVersao} logo={pdf.logo} logoLoja={pdf.logoLoja ?? null}
          rascunho={!publicado || alterado} folhas={folhasPdf} onPronto={montarArquivo}
        />
      )}
      <Dialog open={!!pdf} onOpenChange={(o) => !o && pdf?.fase !== "preparando" && setPdf(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>PDF do book</DialogTitle>
            <DialogDescription>{nomeLoja} · {nomeMes(mes)} · {rotuloVersao}</DialogDescription>
          </DialogHeader>
          {pdf?.fase === "preparando" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Montando a página {Math.min(pdf.feitas + 1, totalFolhas)} de {totalFolhas}...
            </p>
          )}
          {pdf?.fase === "erro" && <p className="text-sm text-destructive">Não foi possível montar o PDF. Feche e tente de novo.</p>}
          {pdf?.fase === "pronto" && (
            <>
              <p className="text-sm">
                O arquivo <span className="font-medium break-all">{arquivoPdf}</span> está pronto, com {totalFolhas} páginas.
                {isGlobalAdmin && !publicado && " Este book ainda é rascunho; as páginas saem marcadas como rascunho."}
              </p>
              {isGlobalAdmin && salvo?.status === "enviado" && salvo.enviado_em && (
                <p className="text-sm text-muted-foreground">
                  Marcado como enviado em {new Date(salvo.enviado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
                </p>
              )}
              <DialogFooter className="gap-2 sm:gap-2">
                {isGlobalAdmin && salvo?.status === "aprovado" && !alterado && pdf.baixado && (
                  <Button variant="outline" disabled={enviar.isPending} onClick={() => enviar.mutate()}>
                    {enviar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Marcar como enviado
                  </Button>
                )}
                <Button onClick={() => { baixarArquivo(pdf.blob, arquivoPdf); setPdf({ ...pdf, baixado: true }); }}>
                  <Download className="h-4 w-4" /> Salvar arquivo
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </ClientLayout>
  );
};

export default Book;
