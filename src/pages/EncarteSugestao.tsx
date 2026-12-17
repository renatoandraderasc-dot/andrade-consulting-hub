import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { saveSelectedStore } from "@/lib/selectedStore";
import ClientLayout from "@/components/ClientLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tags } from "lucide-react";
import MontagemTab from "@/components/encarte-sugestao/MontagemTab";
import InserirManualTab from "@/components/encarte-sugestao/InserirManualTab";
import RegrasTab from "@/components/encarte-sugestao/RegrasTab";
import CapaVersoTab from "@/components/encarte-sugestao/CapaVersoTab";
import ModeloTab from "@/components/encarte-sugestao/ModeloTab";
import ImpressaoTab from "@/components/encarte-sugestao/ImpressaoTab";
import ProgramarPromocaoDialog from "@/components/encarte-sugestao/ProgramarPromocaoDialog";
import { avisoRelatorio, chamarRelatorio } from "@/lib/vrReport";
import { produtoBloqueado, produtoNaLinha } from "@/lib/encarteMontagem";
import { hojeLocal } from "@/lib/repricingPrecos";
import {
  Alternativa, CalendarioRow, CategoriaRow, DiagnosticoEncarte, Face, ItemEncarte, ModeloRow,
} from "@/components/encarte-sugestao/types";
import {
  LOJAS_CUSTO_MEDIO, LinhaManual, linhaDoRetorno, margemEncarte,
} from "@/components/encarte-sugestao/manualTypes";

import {
  CampanhaLoja, ajustarDomingo, campanhaDoPeriodo, opcoesDaLoja,
} from "@/lib/encarteCalendarioLoja";

interface Store { id: string; name: string }

const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const diaDoMes = (dia: number) => {
  const hoje = new Date();
  const ultimo = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  return iso(new Date(hoje.getFullYear(), hoje.getMonth(), Math.min(Math.max(dia, 1), ultimo)));
};

const EncarteSugestao = () => {
  const { user, isAdmin, isGlobalAdmin } = useAuth();
  const qc = useQueryClient();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<string>(() => sessionStorage.getItem("selectedStoreId") || "");
  const [sistema, setSistema] = useState<string>("VR");
  const [calendarios, setCalendarios] = useState<CalendarioRow[]>([]);
  const [calendarioId, setCalendarioId] = useState("");
  const [modelos, setModelos] = useState<ModeloRow[]>([]);
  const [modeloId, setModeloId] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [itens, setItens] = useState<ItemEncarte[]>([]);
  const [alternativas, setAlternativas] = useState<Record<string, Alternativa[]>>({});
  const [encarteId, setEncarteId] = useState<string | null>(null);
  const [status, setStatus] = useState("rascunho");
  const [loading, setLoading] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [aba, setAba] = useState("montagem");
  const [codigoLoja, setCodigoLoja] = useState<string | null>(null);
  const [promoAberta, setPromoAberta] = useState(false);
  const [programadaEm, setProgramadaEm] = useState<string | null>(null);
  const [diagnostico, setDiagnostico] = useState<DiagnosticoEncarte | null>(null);
  const [categorias, setCategorias] = useState<CategoriaRow[]>([]);
  const [podeEditar, setPodeEditar] = useState(false);
  const [geradoAutoEm, setGeradoAutoEm] = useState<string | null>(null);

  // loja com dois preços promocionais (oferta e clube)
  const usaClube = useQuery({
    queryKey: ["encarte-usa-clube", storeId],
    enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("encarte_config_loja").select("usa_preco_clube").eq("store_id", storeId).maybeSingle();
      if (error) throw error;
      return data?.usa_preco_clube === true;
    },
  }).data === true;

  // Calendário Promocional da loja (mês atual e o próximo) e se ela fecha no domingo
  const calLoja = useQuery({
    queryKey: ["encarte-campanhas-loja", storeId],
    enabled: !!storeId,
    queryFn: async () => {
      const hoje = new Date();
      const de = isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
      const ate = isoLocal(new Date(hoje.getFullYear(), hoje.getMonth() + 2, 0));
      const [cfg, camps] = await Promise.all([
        supabase.from("encarte_config_loja").select("fecha_domingo").eq("store_id", storeId).maybeSingle(),
        supabase.from("calendario_promocional").select("id, nome, data_inicio, data_fim, agv_pct, destaque")
          .eq("store_id", storeId).gte("data_fim", de).lte("data_inicio", ate).order("data_inicio"),
      ]);
      if (cfg.error) throw cfg.error;
      if (camps.error) throw camps.error;
      return { fechaDomingo: cfg.data?.fecha_domingo === true, campanhas: (camps.data ?? []) as CampanhaLoja[] };
    },
  });
  const fechaDomingo = calLoja.data?.fechaDomingo === true;
  const opcoesLoja = useMemo(
    () => opcoesDaLoja(calLoja.data?.campanhas ?? [], fechaDomingo),
    [calLoja.data, fechaDomingo],
  );
  const campanhaSel = opcoesLoja.find((o) => o.id === calendarioId) ?? null;
  // a campanha da loja vai pelo próprio id; o calendário geral só quando a loja não tem o dela
  const idsCalendario = {
    calendario_id: campanhaSel ? null : calendarioId || null,
    campanha_id: campanhaSel?.id ?? null,
  };

  // encartes já gravados da loja (rascunhos, aprovados e os gerados sozinhos pela agenda)
  const salvos = useQuery({
    queryKey: ["encartes-salvos", storeId],
    enabled: !!storeId,
    queryFn: async () => {
      const { data, error } = await supabase.from("encarte_gerado")
        .select("id, nome, data_inicio, data_fim, status, gerado_automatico, criado_em")
        .eq("store_id", storeId).order("criado_em", { ascending: false }).limit(40);
      if (error) throw error;
      return data ?? [];
    },
  });

  // lojas do usuário
  useEffect(() => {
    if (!user) return;
    const load = async () => {
      let list: Store[] = [];
      if (isAdmin) {
        const { data } = await supabase.from("stores").select("id, name").order("name");
        list = data ?? [];
      } else {
        const { data: acesso } = await supabase
          .from("user_store_access").select("store_id")
          .eq("user_id", user.id).eq("approved", true);
        const ids = (acesso ?? []).map((a) => a.store_id);
        if (ids.length) {
          const { data } = await supabase.from("stores").select("id, name").in("id", ids).order("name");
          list = data ?? [];
        }
      }
      setStores(list);
      setStoreId((cur) => (cur && list.some((s) => s.id === cur) ? cur : (list[0]?.id ?? "")));
    };
    load();
  }, [user, isAdmin]);

  const carregarCalendario = useCallback(async () => {
    const { data } = await supabase
      .from("encarte_calendario")
      .select("id, nome, tipo_faixa, dia_inicio, dia_fim, agv_pct, ordem, modelo_id")
      .order("ordem");
    setCalendarios((data as CalendarioRow[]) ?? []);
  }, []);

  const carregarModelos = useCallback(async () => {
    const { data } = await supabase
      .from("encarte_modelo").select("id, nome, padrao").order("padrao", { ascending: false }).order("nome");
    const list = (data as ModeloRow[]) ?? [];
    setModelos(list);
    setModeloId((cur) => (cur && list.some((m) => m.id === cur) ? cur : (list[0]?.id ?? "")));
  }, []);

  useEffect(() => { carregarCalendario(); carregarModelos(); }, [carregarCalendario, carregarModelos]);

  useEffect(() => {
    supabase.from("encarte_categoria").select("*").order("ordem").then(({ data }) =>
      setCategorias((data as CategoriaRow[]) ?? []),
    );
  }, []);

  // quem gera e edita o encarte desta loja: a mesma regra que o banco aplica
  useEffect(() => {
    setPodeEditar(false);
    if (!storeId || !user) return;
    let ativo = true;
    supabase.rpc("encarte_pode_editar", { _store_id: storeId }).then(({ data }) => {
      if (ativo) setPodeEditar(data === true);
    });
    return () => { ativo = false; };
  }, [storeId, user]);

  // sistema da loja
  useEffect(() => {
    if (!storeId) return;
    supabase.from("store_vr_config").select("sistema, codigo_loja").eq("store_id", storeId).maybeSingle()
      .then(({ data }) => {
        setSistema((data?.sistema ?? "VR").toUpperCase());
        setCodigoLoja(data?.codigo_loja != null ? String(data.codigo_loja) : null);
      });
  }, [storeId]);

  // datas a partir do calendário escolhido
  // ao abrir um encarte salvo, o calendário dele é aplicado sem trocar as datas e o modelo gravados
  const manterDatas = useRef(false);
  useEffect(() => {
    if (manterDatas.current) { manterDatas.current = false; return; }
    const op = opcoesLoja.find((o) => o.id === calendarioId);
    if (op) { setDataInicio(op.inicio); setDataFim(op.fim); return; }
    const cal = calendarios.find((c) => c.id === calendarioId);
    if (!cal) return;
    const ini = diaDoMes(cal.dia_inicio), fim = diaDoMes(cal.dia_fim);
    const periodo = ajustarDomingo(ini, fim, fechaDomingo);
    setDataInicio(periodo?.inicio ?? ini);
    setDataFim(periodo?.fim ?? fim);
    if (cal.modelo_id) setModeloId(cal.modelo_id);
  }, [calendarioId, calendarios, opcoesLoja, fechaDomingo]);

  const trocarLoja = (id: string) => {
    setStoreId(id);
    saveSelectedStore(id);
    setCalendarioId("");
    setItens([]); setAlternativas({}); setEncarteId(null); setStatus("rascunho");
    setAviso(null); setDiagnostico(null); setProgramadaEm(null); setGeradoAutoEm(null);
  };

  // abre um encarte gravado (inclusive o rascunho que a agenda gerou sozinha)
  const abrirEncarte = async (id: string) => {
    setLoading(true); setAviso(null);
    const [cab, linhas] = await Promise.all([
      supabase.from("encarte_gerado")
        .select("id, status, data_inicio, data_fim, calendario_id, modelo_id, diagnostico, gerado_automatico, criado_em, promocao_programada_em")
        .eq("id", id).eq("store_id", storeId).maybeSingle(),
      supabase.from("encarte_item").select("*").eq("encarte_id", id).order("ordem"),
    ]);
    setLoading(false);
    if (cab.error || linhas.error || !cab.data) {
      toast.error("Não foi possível abrir o encarte."); return;
    }
    const g = cab.data;
    setItens(((linhas.data ?? []) as unknown as ItemEncarte[]).map((i) => ({ ...i, face: i.face === "verso" ? "verso" : "capa" })));
    setAlternativas({});
    setDiagnostico((g.diagnostico as unknown as DiagnosticoEncarte) ?? null);
    setEncarteId(g.id);
    setStatus(g.status ?? "rascunho");
    setProgramadaEm(g.promocao_programada_em ?? null);
    setGeradoAutoEm(g.gerado_automatico ? g.criado_em : null);
    const calSalvo = campanhaDoPeriodo(opcoesLoja, g.data_inicio)?.id ?? g.calendario_id ?? "";
    if (calSalvo !== calendarioId) { manterDatas.current = true; setCalendarioId(calSalvo); }
    if (g.modelo_id) setModeloId(g.modelo_id);
    if (g.data_inicio) setDataInicio(g.data_inicio);
    if (g.data_fim) setDataFim(g.data_fim);
  };

  // Preenche só as posições pedidas, mantendo o resto do encarte como está na tela.
  const completar = async (alvos: { face: Face; posicao: number }[], excluir: ItemEncarte[] = []) => {
    if (!storeId || !modeloId) { toast.error("Escolha a loja e o modelo"); return; }
    const chave = (i: { face: string; posicao: number }) => `${i.face}|${i.posicao}`;
    const pedidas = new Set(alvos.map(chave));
    const vazias = itens.filter((i) => pedidas.has(chave(i)));
    if (!vazias.length) { toast.info("Não há posição vazia para completar."); return; }
    const familia = (i: ItemEncarte) => String((i.motivo as Record<string, unknown> | null)?.familia ?? "");
    setLoading(true); setAviso(null);
    // posição já preenchida: a categoria da linha é a do produto; a categoria fixa vem do modelo
    const { data: slotsModelo } = await supabase.from("encarte_modelo_slot")
      .select("face, posicao, categoria").eq("modelo_id", modeloId);
    const categoriaFixa = new Map((slotsModelo ?? []).map((s) => [`${s.face}|${s.posicao}`, s.categoria as string | null]));
    const { data, error } = await supabase.functions.invoke("sugerir-encarte", {
      body: {
        store_id: storeId, ...idsCalendario, modelo_id: modeloId,
        data_inicio: dataInicio || null, data_fim: dataFim || null, encarte_id: encarteId,
        completar: {
          slots: vazias.map((i) => ({
            face: i.face, posicao: i.posicao, departamento: i.departamento, tipo_faixa: i.tipo_faixa,
            categoria: i.codigo ? (categoriaFixa.get(chave(i)) ?? null) : i.categoria,
          })),
          manter: itens.filter((i) => i.codigo && !pedidas.has(chave(i)))
            .map((i) => ({ face: i.face, codigo: i.codigo, descricao: i.descricao, familia: familia(i) })),
          excluir: excluir.filter((i) => i.codigo).map((i) => ({ codigo: i.codigo, descricao: i.descricao, familia: familia(i) })),
        },
      },
    });
    setLoading(false);
    const resp = data as Record<string, unknown> | null;
    if (error || resp?.erro) { toast.error(error?.message ?? String(resp?.erro)); return; }
    const novos = new Map(((resp?.itens as ItemEncarte[]) ?? []).map((n) => [chave(n), n]));
    setItens((prev) => prev.map((i) => {
      const n = novos.get(chave(i));
      return n ? { ...n, travado: false, ciente: false } : i;
    }));
    setAlternativas((prev) => ({ ...prev, ...((resp?.alternativas as Record<string, Alternativa[]>) ?? {}) }));
    const diag = (resp?.diagnostico as DiagnosticoEncarte | undefined)?.slots ?? [];
    setDiagnostico((prev) => (prev ? { ...prev, slots: [...prev.slots.filter((s) => !novos.has(s.slot)), ...diag] } : prev));
    const preenchidas = [...novos.values()].filter((n) => n.codigo).length;
    toast.success(`${preenchidas} de ${vazias.length} posições preenchidas. Salve o rascunho para gravar.`);
  };

  // última promoção no sistema da loja para um produto trocado à mão
  const buscarUltimaOferta = async (codigo: string) => {
    const r = await chamarRelatorio(storeId, "encarte_manual", { loja: codigoLoja ?? "", codigos: codigo, ref: hojeLocal() });
    const l = (r.dados?.[0] ?? null) as Record<string, unknown> | null;
    if (!l) return null;
    const v = (k: string) => l[k] ?? l[k.toUpperCase()];
    const preco = Number(v("preco_ultima_oferta"));
    const data = String(v("data_fim_ultima_oferta") ?? "").slice(0, 10);
    return { preco: preco > 0 ? preco : null, data: data || null };
  };

  // produto digitado pelo código na Montagem: lido no sistema da loja e colocado na linha
  const adicionarPorCodigo = async (face: Face, posicao: number, codigo: string) => {
    const r = await chamarRelatorio(storeId, "encarte_manual", { loja: codigoLoja ?? "", codigos: codigo, ref: hojeLocal() });
    const msg = avisoRelatorio(r);
    if (msg) { toast.error(msg); return false; }
    const limpo = (v: unknown) => String(v ?? "").trim().replace(/^0+/, "");
    const nomeLoja = stores.find((s) => s.id === storeId)?.name ?? "";
    const linha = (r.dados as Record<string, unknown>[])
      .map((d) => linhaDoRetorno(d, codigo, 1, LOJAS_CUSTO_MEDIO.test(nomeLoja)))
      .find((l) => l.encontrado && l.codigo &&
        [l.codigo, l.ean, l.codigo_digitado].some((v) => limpo(v) === limpo(codigo)));
    if (!linha) { toast.error(`Produto ${codigo} não encontrado no sistema da loja`); return false; }
    const { data: bloqueios } = await supabase
      .from("encarte_posicao_regra").select("codigo, ean")
      .eq("store_id", storeId).eq("tipo_alvo", "produto").eq("posicao", "excluir").eq("ativo", true);
    if (produtoBloqueado(bloqueios ?? [], linha)) {
      toast.error(`${linha.descricao} está na lista de produtos que não podem entrar no encarte`);
      return false;
    }
    const repetido = itens.find((i) => i.codigo === linha.codigo && !(i.face === face && i.posicao === posicao));
    if (repetido) { toast.error(`${linha.descricao} já está no encarte (${repetido.face})`); return false; }
    const { data: cfg } = await supabase
      .from("encarte_config_loja").select("carga_tributaria_pct").eq("store_id", storeId).maybeSingle();
    const carga = Number(cfg?.carga_tributaria_pct ?? 0);
    setItens((prev) => prev.map((i) =>
      i.face === face && i.posicao === posicao ? produtoNaLinha(i, linha, carga) : i));
    toast.success(`${linha.descricao} adicionado. Defina o preço de oferta.`);
    return true;
  };

  // A sugestao automatica funciona em VR, Oracle, Director e WebSac.
  const lojaVr = !!sistema;
  const nomeEncarte = useMemo(
    () => campanhaSel?.nome ?? calendarios.find((c) => c.id === calendarioId)?.nome ?? "",
    [calendarios, calendarioId, campanhaSel],
  );

  // "Encarte do mês": campanhas da loja; o calendário geral só quando a loja não tem o dela
  const calendariosTela = opcoesLoja.length
    ? opcoesLoja.map((o, i) => ({
      id: o.id, nome: o.nome, tipo_faixa: o.tipo_faixa, agv_pct: o.agv_pct ?? 0, ordem: i + 1, modelo_id: null,
      dia_inicio: Number(o.inicio.slice(8, 10)), dia_fim: Number(o.fim.slice(8, 10)), rotulo: o.rotulo,
    }))
    : calLoja.isLoading ? [] : calendarios;
  const notaDomingo = fechaDomingo ? " Loja fecha aos domingos: o encarte termina no sábado." : "";
  const notaCalendario = !storeId || calLoja.isLoading ? undefined
    : opcoesLoja.length
      ? `Campanhas do Calendário Promocional desta loja.${notaDomingo}`
      : `Esta loja ainda não tem campanhas no Calendário Promocional deste mês; usando o calendário geral.${notaDomingo}`;

  const gerar = async (manterTravados: boolean) => {
    if (!storeId || !modeloId) { toast.error("Escolha a loja e o modelo"); return; }
    setLoading(true); setAviso(null);
    const travados = manterTravados ? itens.filter((i) => i.travado) : [];
    const { data, error } = await supabase.functions.invoke("sugerir-encarte", {
      body: {
        store_id: storeId, ...idsCalendario, modelo_id: modeloId,
        data_inicio: dataInicio || null, data_fim: dataFim || null, encarte_id: encarteId,
      },
    });
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    const resp = data as Record<string, unknown>;
    if (resp?.erro) {
      const nomeLoja = stores.find((s) => s.id === storeId)?.name ?? "selecionada";
      setAviso(
        resp.erro === "relatorio_ausente"
          ? `A loja ${nomeLoja} ainda não tem o relatório encarte_base instalado na ponte de dados.`
          : String(resp.erro),
      );
      return;
    }
    const novos = ((resp?.itens as ItemEncarte[]) ?? []).map((i) => ({ ...i, travado: false, ciente: false }));
    const mesclados = manterTravados
      ? novos.map((n) => travados.find((t) => t.face === n.face && t.posicao === n.posicao) ?? n)
      : novos;
    setItens(mesclados);
    setAlternativas((resp?.alternativas as Record<string, Alternativa[]>) ?? {});
    setDiagnostico((resp?.diagnostico as DiagnosticoEncarte) ?? null);
    setEncarteId(String(resp?.encarte_id ?? ""));
    setStatus("rascunho");
    setProgramadaEm(null);
    setGeradoAutoEm(null);
    qc.invalidateQueries({ queryKey: ["encartes-salvos", storeId] });
    const resumo = resp?.resumo as Record<string, number> | undefined;
    toast.success(
      `Sugestão gerada: ${resumo?.preenchidos ?? 0}/${resumo?.slots ?? 0} posições` +
      (resumo?.com_alerta ? ` · ${resumo.com_alerta} com alerta` : ""),
    );
  };

  const persistir = async (aprovar: boolean) => {
    if (!encarteId) { toast.error("Gere a sugestão antes de salvar"); return; }
    setSalvando(true);
    const { error: delErr } = await supabase.from("encarte_item").delete().eq("encarte_id", encarteId);
    if (delErr) { toast.error(delErr.message); setSalvando(false); return; }
    const linhas = itens.map((i, idx) => ({
      encarte_id: encarteId, ordem: idx + 1,
      face: i.face, posicao: i.posicao, tipo_faixa: i.tipo_faixa,
      departamento: i.departamento, categoria: i.categoria,
      codigo: i.codigo, descricao: i.descricao, ean: i.ean ?? null,
      custo: i.custo, pmz: i.pmz, venda_atual: i.venda_atual, margem_atual: i.margem_atual,
      preco_oferta: i.preco_oferta, margem_oferta: i.margem_oferta,
      preco_clube: i.preco_clube ?? null, margem_clube: i.margem_clube ?? null,
      estoque: i.estoque ?? null, giro_90d: i.giro_90d ?? null, volume_30d: i.volume_30d ?? null,
      score: i.score ?? null, origem: i.origem ?? "sugerido",
      motivo: (i.motivo ?? null) as never, alerta: i.alerta ?? null,
      ciente: !!i.ciente, travado: !!i.travado, aprovado: aprovar,
      observacao: i.observacao ?? null,
    }));
    const { error } = await supabase.from("encarte_item").insert(linhas);
    if (error) { toast.error(error.message); setSalvando(false); return; }
    if (aprovar) {
      const { error: e2 } = await supabase
        .from("encarte_gerado").update({ status: "aprovado" }).eq("id", encarteId);
      if (e2) { toast.error(e2.message); setSalvando(false); return; }
      setStatus("aprovado");
    }
    setSalvando(false);
    qc.invalidateQueries({ queryKey: ["encartes-salvos", storeId] });
    toast.success(aprovar ? "Encarte aprovado" : "Rascunho salvo");
  };

  const enviarManualParaImpressao = async (linhas: LinhaManual[], nomeLista: string) => {
    if (!storeId || !linhas.length) return;
    const nome = nomeLista.trim() || `Lista manual ${new Date().toLocaleDateString("pt-BR")}`;
    const { data: gerado, error } = await supabase
      .from("encarte_gerado")
      .insert({
        store_id: storeId, nome, status: "rascunho",
        data_inicio: dataInicio || null, data_fim: dataFim || null,
        criado_por: user?.id ?? null,
      })
      .select("id").single();
    if (error || !gerado) { toast.error(error?.message ?? "Falha ao criar o encarte"); return; }

    let capa = 0;
    let verso = 0;
    const novos: ItemEncarte[] = linhas.map((l) => {
      const face: Face = l.posicao === "verso" ? "verso" : "capa";
      const posicao = face === "capa" ? ++capa : ++verso;
      return {
        face, posicao, tipo_faixa: "neutro",
        departamento: l.secao || null, categoria: l.grupo || null,
        codigo: l.codigo, descricao: l.descricao_encarte || l.descricao, ean: l.ean || null,
        custo: l.custo, pmz: l.custo, venda_atual: l.preco_venda, margem_atual: l.margem_pct,
        preco_oferta: l.preco_encarte, margem_encarte: null as never,
        margem_oferta: margemEncarte(l.preco_encarte, l.custo),
        estoque: l.estoque, origem: "manual", ciente: true, travado: true, aprovado: false,
      } as ItemEncarte;
    });

    const { error: e2 } = await supabase.from("encarte_item").insert(
      novos.map((i, idx) => ({
        encarte_id: gerado.id, ordem: idx + 1,
        face: i.face, posicao: i.posicao, tipo_faixa: i.tipo_faixa,
        departamento: i.departamento, categoria: i.categoria,
        codigo: i.codigo, descricao: i.descricao, ean: i.ean ?? null,
        custo: i.custo, pmz: i.pmz, venda_atual: i.venda_atual, margem_atual: i.margem_atual,
        preco_oferta: i.preco_oferta, margem_oferta: i.margem_oferta,
        estoque: i.estoque ?? null, origem: "manual", travado: true,
      })),
    );
    if (e2) { toast.error(e2.message); return; }

    setEncarteId(gerado.id);
    setProgramadaEm(null);
    setItens(novos);
    setStatus("rascunho");
    setAba("impressao");
    toast.success("Lista enviada para Impressão / Export");
  };

  const itensOrdenados = useMemo(
    () =>
      [...itens].sort((a, b) =>
        a.face === b.face ? a.posicao - b.posicao : a.face === "capa" ? -1 : 1,
      ),
    [itens],
  );

  return (
    <ClientLayout>
      <div className={`p-3 md:p-4 mx-auto space-y-5 ${aba === "manual" ? "w-full max-w-none" : "w-full"}`}>
        <div className="flex items-center gap-2">
          <Tags className="w-5 h-5 text-primary" />
          <div>
            <h1 className="text-xl font-semibold">Sugestão de Encarte</h1>
            <p className="text-sm text-muted-foreground">
              Montagem assistida do encarte com dados ao vivo da loja.
            </p>
          </div>
        </div>

        <Tabs value={aba} onValueChange={setAba}>
          <TabsList>
            <TabsTrigger value="montagem">Montagem</TabsTrigger>
            {isAdmin && <TabsTrigger value="modelo">Modelo e calendário</TabsTrigger>}
            <TabsTrigger value="manual">Inserir manualmente</TabsTrigger>
            <TabsTrigger value="capaverso">Capa &amp; Verso</TabsTrigger>
            <TabsTrigger value="regras">Regras</TabsTrigger>
            <TabsTrigger value="impressao">Impressão / Export</TabsTrigger>
          </TabsList>

          <TabsContent value="montagem" className="mt-4">
            <MontagemTab
              stores={stores}
              storeId={storeId}
              onStoreChange={trocarLoja}
              calendarios={calendariosTela}
              notaCalendario={notaCalendario}
              calendarioId={calendarioId}
              onCalendarioChange={setCalendarioId}
              modelos={modelos}
              modeloId={modeloId}
              onModeloChange={setModeloId}
              dataInicio={dataInicio}
              dataFim={dataFim}
              onDataInicio={setDataInicio}
              onDataFim={setDataFim}
              itens={itens}
              setItens={setItens}
              alternativas={alternativas}
              loading={loading}
              salvando={salvando}
              aviso={aviso}
              status={status}
              lojaVr={lojaVr}
              diagnostico={diagnostico}
              isAdmin={isAdmin}
              podeEditar={podeEditar}
              onGerar={gerar}
              usaClube={usaClube}
              geradoAutoEm={geradoAutoEm}
              encarteId={encarteId}
              encartesSalvos={salvos.data ?? []}
              onAbrirEncarte={abrirEncarte}
              onCompletar={completar}
              podeProgramar={sistema === "VR"}
              programadaEm={programadaEm}
              onProgramar={() => setPromoAberta(true)}
              onBuscarUltimaOferta={buscarUltimaOferta}
              onAdicionarPorCodigo={adicionarPorCodigo}
              onSalvar={() => persistir(false)}
              onAprovar={() => persistir(true)}
            />
          </TabsContent>

          {isAdmin && (
            <TabsContent value="modelo" className="mt-4">
              <ModeloTab
                modelos={modelos}
                modeloId={modeloId}
                onModeloChange={setModeloId}
                onModelosChanged={carregarModelos}
                calendarios={calendarios}
                onCalendariosChanged={carregarCalendario}
              />
            </TabsContent>
          )}

          <TabsContent value="manual" className="mt-4">
            <InserirManualTab
              stores={stores}
              storeId={storeId}
              onStoreChange={trocarLoja}
              onEnviarImpressao={enviarManualParaImpressao}
            />
          </TabsContent>

          <TabsContent value="capaverso" className="mt-4">
            <CapaVersoTab storeId={storeId} categorias={categorias} />
          </TabsContent>

          <TabsContent value="regras" className="mt-4">
            <RegrasTab storeId={storeId} isAdmin={isAdmin} podeEditar={podeEditar} isGlobalAdmin={isGlobalAdmin} />
          </TabsContent>

          <TabsContent value="impressao" className="mt-4">
            <ImpressaoTab itens={itensOrdenados} nomeEncarte={nomeEncarte} usaClube={usaClube} />
          </TabsContent>
        </Tabs>

        <ProgramarPromocaoDialog
          open={promoAberta}
          onOpenChange={setPromoAberta}
          storeId={storeId}
          codigoLoja={codigoLoja}
          encarteId={encarteId}
          nomeEncarte={nomeEncarte}
          dataInicio={dataInicio}
          dataFim={dataFim}
          itens={itensOrdenados}
          programadaEm={programadaEm}
          onProgramada={setProgramadaEm}
        />
      </div>
    </ClientLayout>
  );
};

export default EncarteSugestao;
