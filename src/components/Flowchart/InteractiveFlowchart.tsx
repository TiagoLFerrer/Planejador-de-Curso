import { useLayoutEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Calendar,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  GitBranch,
  GripVertical,
  Link2,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  calcularMapaStatusParaSemestreAlvo,
  construirGrafoDependencias,
  estaOmitida,
  MENCOES_APROVADAS,
  MENCOES_SEM_CREDITO,
  obterCadeiaDependencias,
  obterCodigosCumpridosPeloItem,
  validarPreRequisitosPorSemestre,
  type StatusDisciplinaFluxo,
} from "../../core/curriculum/graph";
import {
  calcularIntegralizacaoPorSemestreConcluido,
  type ResumoProgresso,
} from "../../core/curriculum/progress";
import {
  formatarRegraOfertaSazonal,
  ofertaCompativelComSemestre,
} from "../../core/curriculum/seasonalOfferings";
import {
  estiloBadgeMencao,
  mencaoParaSituacao,
  OPCOES_MENCAO_COMPLETAS,
  OPCOES_SITUACAO_SIMPLES,
  situacaoParaMencao,
  type SituacaoSimples,
} from "../../core/curriculum/statusHelpers";
import { formatarExpressao } from "../../core/prerequisites/evaluator";
import { gerarCalendarioIcs } from "../../core/schedule/icsExporter";
import { useHorizontalDragScroll } from "../../hooks/useHorizontalDragScroll";
import { usePlanStore } from "../../store/usePlanStore";
import type {
  CatalogoCursos,
  DisciplinaMatriz,
  DisciplinaNoSemestre,
  ExpressaoLogica,
  MatrizCurricular,
  MencaoUnB,
  SemestreUsuario,
} from "../../types/curriculum";
import { ElectivesPanel } from "../ElectivesPanel";
import { SectionHelpButton } from "../HelpModal";
import { AddCourseModal } from "./AddCourseModal";
import { EditCourseEquivalencesModal } from "./EditCourseEquivalencesModal";

interface InteractiveFlowchartProps {
  matriz: MatrizCurricular;
  resumo: ResumoProgresso;
  catalogoCursos: CatalogoCursos | null;
  statusPorCodigo: Map<string, StatusDisciplinaFluxo>;
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
  onOpenPdfImporter: () => void;
}

function stripAccentsLower(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

interface SetaSvg {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  tipo: "PRE" | "CO";
  destaque: "ANCESTRAL" | "DESCENDENTE" | "CORREQ" | "NORMAL";
}

function estiloCardPorMencao(mencao: MencaoUnB): string {
  if (MENCOES_APROVADAS.has(mencao)) {
    return "border-emerald-500/50 bg-emerald-950/35";
  }
  if (mencao === "MATR") {
    return "border-sky-500/60 bg-sky-950/40";
  }
  if (mencao === "TR") {
    return "border-slate-700/80 bg-slate-900/45 text-slate-400 opacity-55";
  }
  if (MENCOES_SEM_CREDITO.has(mencao)) {
    return "border-dashed border-rose-500/50 bg-rose-950/25 opacity-80";
  }
  return "border-indigo-500/45 bg-indigo-950/30";
}

export function InteractiveFlowchart({
  matriz,
  resumo,
  catalogoCursos,
  statusPorCodigo,
  equivalenciasGlobais,
  onOpenPdfImporter,
}: InteractiveFlowchartProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const configuracao = usePlanStore((s) => s.configuracao);
  const cenarios = usePlanStore((s) => s.cenarios);
  const cenarioAtivoId = usePlanStore((s) => s.cenarioAtivoId);

  const adicionarSemestre = usePlanStore((s) => s.adicionarSemestre);
  const atualizarSemestre = usePlanStore((s) => s.atualizarSemestre);
  const alternarBloqueioSemestre = usePlanStore((s) => s.alternarBloqueioSemestre);
  const removerSemestre = usePlanStore((s) => s.removerSemestre);
  const reordenarSemestres = usePlanStore((s) => s.reordenarSemestres);
  const adicionarDisciplinaNoSemestre = usePlanStore(
    (s) => s.adicionarDisciplinaNoSemestre
  );
  const atualizarDisciplinaNoSemestre = usePlanStore(
    (s) => s.atualizarDisciplinaNoSemestre
  );
  const moverDisciplinaEntreSemestres = usePlanStore(
    (s) => s.moverDisciplinaEntreSemestres
  );
  const removerDisciplinaDoSemestre = usePlanStore((s) => s.removerDisciplinaDoSemestre);
  const preencherComFluxoOficial = usePlanStore((s) => s.preencherComFluxoOficial);
  const alternarOmissaoManual = usePlanStore((s) => s.alternarOmissaoManual);
  const atualizarConfiguracao = usePlanStore((s) => s.atualizarConfiguracao);
  const selecionarCenario = usePlanStore((s) => s.selecionarCenario);
  const criarCenario = usePlanStore((s) => s.criarCenario);
  const renomearCenario = usePlanStore((s) => s.renomearCenario);
  const removerCenario = usePlanStore((s) => s.removerCenario);
  const mostrarMencoes = Boolean(configuracao.mostrarMencoes);

  const [subAba, setSubAba] = useState<"FLUXOGRAMA" | "OPTATIVAS">("FLUXOGRAMA");
  const [menuNovoCenarioAberto, setMenuNovoCenarioAberto] = useState(false);
  const [codigoFocado, setCodigoFocado] = useState<string | null>(null);
  const [codigoFixado, setCodigoFixado] = useState<string | null>(null);
  const [modoSetas, setModoSetas] = useState<"FOCADA" | "TODAS" | "OCULTAR">("FOCADA");
  const [modalSemestreId, setModalSemestreId] = useState<string | null>(null);
  const [itemEditandoEquiv, setItemEditandoEquiv] = useState<{
    semestreId: string;
    item: DisciplinaNoSemestre;
  } | null>(null);
  const [itemArrastado, setItemArrastado] = useState<{
    semestreOrigemId: string;
    itemId: string;
  } | null>(null);
  const [semestreDestinoHover, setSemestreDestinoHover] = useState<string | null>(null);
  const [abaPendentes, setAbaPendentes] = useState<"DISPONIVEL" | "BLOQUEADA" | "OMITIDA">(
    "DISPONIVEL"
  );
  const [semestreAlvoAlocacao, setSemestreAlvoAlocacao] = useState<string>("");

  // Busca na tabela de optativas da matriz dentro do Fluxograma
  const [buscaOptativas, setBuscaOptativas] = useState("");

  // Arraste horizontal com o mouse no Fluxograma
  const {
    scrollRef: containerRef,
    isDragging: isDraggingScroll,
    dragHandlers: containerDragHandlers,
  } = useHorizontalDragScroll();

  const listaCenarios = useMemo(() => {
    if (cenarios && cenarios.length > 0) {
      return cenarios;
    }
    return [{ id: cenarioAtivoId ?? "principal", nome: "Plano Principal" }];
  }, [cenarios, cenarioAtivoId]);

  const cenarioAtual = useMemo(
    () => listaCenarios.find((c) => c.id === cenarioAtivoId) ?? listaCenarios[0],
    [listaCenarios, cenarioAtivoId]
  );

  const [setas, setSetas] = useState<SetaSvg[]>([]);

  const codigoAtivo = codigoFixado ?? codigoFocado;

  const grafo = useMemo(() => construirGrafoDependencias(matriz), [matriz]);

  const cadeiaAtiva = useMemo(() => {
    if (!codigoAtivo) {
      return null;
    }
    return obterCadeiaDependencias(grafo, codigoAtivo);
  }, [grafo, codigoAtivo]);

  const alertasPreReq = useMemo(
    () => validarPreRequisitosPorSemestre(matriz, semestres, equivalenciasGlobais),
    [matriz, semestres, equivalenciasGlobais]
  );

  const horasExtras = useMemo(
    () => atividadesExtras.reduce((acc, item) => acc + item.cargaHoraria, 0),
    [atividadesExtras]
  );

  const integralizacaoPorSemestre = useMemo(
    () =>
      calcularIntegralizacaoPorSemestreConcluido(
        matriz,
        semestres,
        atividadesExtras,
        configuracao,
        equivalenciasGlobais
      ),
    [matriz, semestres, atividadesExtras, configuracao, equivalenciasGlobais]
  );

  const semestreParaAlocar = useMemo(() => {
    const semSelecionado = semestres.find((s) => s.id === semestreAlvoAlocacao);
    if (semSelecionado && !semSelecionado.bloqueado) {
      return semSelecionado.id;
    }
    const planejadoDesbloqueado = semestres.find(
      (s) => s.status === "PLANEJADO" && !s.bloqueado
    );
    if (planejadoDesbloqueado) {
      return planejadoDesbloqueado.id;
    }
    const qualquerDesbloqueado = semestres.find((s) => !s.bloqueado);
    return qualquerDesbloqueado?.id ?? "";
  }, [semestres, semestreAlvoAlocacao]);

  const statusPorCodigoAlvo = useMemo(() => {
    if (!semestreParaAlocar) {
      return statusPorCodigo;
    }
    return calcularMapaStatusParaSemestreAlvo(
      matriz,
      semestres,
      semestreParaAlocar,
      configuracao,
      horasExtras,
      equivalenciasGlobais
    );
  }, [
    matriz,
    semestres,
    semestreParaAlocar,
    configuracao,
    horasExtras,
    equivalenciasGlobais,
    statusPorCodigo,
  ]);

  const obrigPendentesPorAba = useMemo(() => {
    const listas: Record<"DISPONIVEL" | "BLOQUEADA" | "OMITIDA", DisciplinaMatriz[]> = {
      DISPONIVEL: [],
      BLOQUEADA: [],
      OMITIDA: [],
    };
    for (const disc of Object.values(matriz.disciplinas)) {
      if (disc.natureza !== "OBRIGATORIA") {
        continue;
      }
      const st = statusPorCodigoAlvo.get(disc.codigo.toUpperCase());
      if (st === "DISPONIVEL" || st === "BLOQUEADA" || st === "OMITIDA") {
        listas[st].push(disc);
      }
    }
    for (const key of ["DISPONIVEL", "BLOQUEADA", "OMITIDA"] as const) {
      listas[key].sort((a, b) => {
        const sA = a.semestreSugerido ?? 99;
        const sB = b.semestreSugerido ?? 99;
        return sA !== sB ? sA - sB : a.codigo.localeCompare(b.codigo);
      });
    }
    return listas;
  }, [matriz, statusPorCodigoAlvo]);

  const optativasCursoFiltradas = useMemo(() => {
    const termo = stripAccentsLower(buscaOptativas.trim());
    return Object.values(matriz.disciplinas)
      .filter((disc) => {
        if (disc.natureza !== "OPTATIVA") {
          return false;
        }
        if (!termo) {
          return true;
        }
        return (
          disc.codigo.toLowerCase().includes(termo) ||
          stripAccentsLower(disc.nome).includes(termo)
        );
      })
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [matriz, buscaOptativas]);

  const statusPorCodigoParaModal = useMemo(() => {
    if (!modalSemestreId) {
      return statusPorCodigoAlvo;
    }
    return calcularMapaStatusParaSemestreAlvo(
      matriz,
      semestres,
      modalSemestreId,
      configuracao,
      horasExtras,
      equivalenciasGlobais
    );
  }, [
    matriz,
    semestres,
    modalSemestreId,
    configuracao,
    horasExtras,
    equivalenciasGlobais,
    statusPorCodigoAlvo,
  ]);

  // Recalcula as coordenadas SVG das conexões de pré/correquisitos entre os cards visíveis
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || modoSetas === "OCULTAR") {
      setSetas([]);
      return;
    }

    const recalcular = () => {
      if (modoSetas === "FOCADA" && !codigoAtivo) {
        setSetas([]);
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const scrollLeft = container.scrollLeft;
      const scrollTop = container.scrollTop;

      const elemPorCodigo = new Map<string, HTMLElement[]>();
      const nodes = container.querySelectorAll<HTMLElement>("[data-flow-codes]");
      nodes.forEach((el) => {
        const lista = (el.dataset.flowCodes ?? "")
          .split(",")
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean);
        for (const cod of lista) {
          const arr = elemPorCodigo.get(cod) ?? [];
          arr.push(el);
          elemPorCodigo.set(cod, arr);
        }
      });

      const novasSetas: SetaSvg[] = [];
      const adicionarSeta = (
        origemCod: string,
        destinoCod: string,
        tipo: "PRE" | "CO"
      ) => {
        const origens = elemPorCodigo.get(origemCod);
        const destinos = elemPorCodigo.get(destinoCod);
        if (!origens?.length || !destinos?.length) return;

        const elOrigem = origens[origens.length - 1];
        const elDestino = destinos[destinos.length - 1];
        const r1 = elOrigem.getBoundingClientRect();
        const r2 = elDestino.getBoundingClientRect();

        const x1 = r1.right - containerRect.left + scrollLeft;
        const y1 = r1.top - containerRect.top + scrollTop + r1.height / 2;
        const x2 = r2.left - containerRect.left + scrollLeft;
        const y2 = r2.top - containerRect.top + scrollTop + r2.height / 2;

        let destaque: SetaSvg["destaque"] = "NORMAL";
        if (codigoAtivo) {
          const ativoUpper = codigoAtivo.toUpperCase();
          if (destinoCod === ativoUpper || cadeiaAtiva?.ancestrais.has(destinoCod)) {
            destaque = tipo === "CO" ? "CORREQ" : "ANCESTRAL";
          } else if (
            origemCod === ativoUpper ||
            cadeiaAtiva?.descendentes.has(origemCod)
          ) {
            destaque = "DESCENDENTE";
          }
        }

        novasSetas.push({
          id: `${tipo}-${origemCod}-${destinoCod}`,
          x1,
          y1,
          x2,
          y2,
          tipo,
          destaque,
        });
      };

      for (const [destinoCod, pres] of grafo.preRequisitosPorCodigo.entries()) {
        for (const origemCod of pres) {
          if (modoSetas === "FOCADA" && codigoAtivo) {
            const ativoUpper = codigoAtivo.toUpperCase();
            const ehAncestral =
              destinoCod === ativoUpper ||
              (cadeiaAtiva?.ancestrais.has(destinoCod) &&
                cadeiaAtiva?.ancestrais.has(origemCod));
            const ehDescendente =
              origemCod === ativoUpper ||
              (cadeiaAtiva?.descendentes.has(origemCod) &&
                cadeiaAtiva?.descendentes.has(destinoCod));
            if (!ehAncestral && !ehDescendente) continue;
          }
          adicionarSeta(origemCod, destinoCod, "PRE");
        }
      }

      for (const [destinoCod, cos] of grafo.coRequisitosPorCodigo.entries()) {
        for (const origemCod of cos) {
          if (modoSetas === "FOCADA" && codigoAtivo) {
            const ativoUpper = codigoAtivo.toUpperCase();
            if (destinoCod !== ativoUpper && origemCod !== ativoUpper) continue;
          }
          adicionarSeta(origemCod, destinoCod, "CO");
        }
      }

      setSetas(novasSetas);
    };

    recalcular();
    const observer = new ResizeObserver(recalcular);
    observer.observe(container);
    return () => observer.disconnect();
  }, [semestres, matriz, codigoAtivo, cadeiaAtiva, grafo, modoSetas]);

  const modalSemestre = useMemo(
    () => semestres.find((s) => s.id === modalSemestreId) ?? null,
    [semestres, modalSemestreId]
  );

  const handlePreencherFluxo = () => {
    if (
      semestres.length > 0 &&
      !window.confirm(
        "Isso substituirá os semestres atuais pelo fluxo oficial sugerido da matriz. Deseja continuar?"
      )
    ) {
      return;
    }
    preencherComFluxoOficial(matriz);
  };

  const handleAlocarPendente = (disc: DisciplinaMatriz) => {
    let destino = semestreParaAlocar;
    if (!destino) {
      destino = adicionarSemestre({ status: "PLANEJADO" });
      setSemestreAlvoAlocacao(destino);
    }
    adicionarDisciplinaNoSemestre(destino, {
      codigo: disc.codigo,
      creditos: disc.creditos,
      mencao: "PLANEJADA",
      categoriaAlvo: disc.isExtensao ? "EXTENSAO" : "OBRIGATORIA",
    });
  };

  const handleAlocarOptativaTabela = (disc: DisciplinaMatriz) => {
    let destino = semestreParaAlocar;
    if (!destino) {
      destino = adicionarSemestre({ status: "PLANEJADO" });
      setSemestreAlvoAlocacao(destino);
    }
    adicionarDisciplinaNoSemestre(destino, {
      codigo: disc.codigo,
      creditos: disc.creditos,
      mencao: "PLANEJADA",
      categoriaAlvo: "OPTATIVA",
    });
  };

  const handleRenomearCenario = () => {
    if (!cenarioAtual) return;
    const novo = window.prompt("Nome do fluxograma:", cenarioAtual.nome);
    if (novo && novo.trim()) {
      renomearCenario(cenarioAtual.id, novo.trim());
    }
  };

  const handleRemoverCenario = () => {
    if (!cenarioAtual || listaCenarios.length <= 1) return;
    if (window.confirm(`Excluir o fluxograma "${cenarioAtual.nome}"?`)) {
      removerCenario(cenarioAtual.id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubAba("FLUXOGRAMA")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subAba === "FLUXOGRAMA"
                ? "bg-sky-600 text-white"
                : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Fluxograma
          </button>
          <button
            type="button"
            onClick={() => setSubAba("OPTATIVAS")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subAba === "OPTATIVAS"
                ? "bg-purple-600 text-white"
                : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
            }`}
          >
            <BookMarked className="h-3.5 w-3.5" />
            Módulo Livre
          </button>
        </div>

        <div className="relative flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400">Cenário:</span>
          <select
            value={cenarioAtual?.id ?? ""}
            onChange={(e) => selecionarCenario(e.target.value)}
            aria-label="Selecionar fluxograma"
            className="max-w-[180px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-100"
          >
            {listaCenarios.map((cen) => (
              <option key={cen.id} value={cen.id}>
                {cen.nome}
              </option>
            ))}
          </select>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuNovoCenarioAberto((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo
            </button>
            {menuNovoCenarioAberto && (
              <div className="absolute right-0 top-full z-30 mt-1 w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    criarCenario(undefined, { duplicarAtual: true });
                    setMenuNovoCenarioAberto(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5 text-sky-400" />
                  Duplicar atual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    criarCenario(undefined, { duplicarAtual: false });
                    setMenuNovoCenarioAberto(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-400" />
                  Novo em branco
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleRenomearCenario}
            title="Renomear fluxograma atual"
            aria-label="Renomear fluxograma"
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:border-slate-700 hover:text-slate-200"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          {listaCenarios.length > 1 && (
            <button
              type="button"
              onClick={handleRemoverCenario}
              title="Excluir fluxograma atual"
              aria-label="Excluir fluxograma"
              className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {subAba === "OPTATIVAS" ? (
        <ElectivesPanel
          matriz={matriz}
          resumo={resumo}
          catalogoCursos={catalogoCursos}
          semestreAlvoInicial={semestreParaAlocar}
          onChangeSemestreAlvo={setSemestreAlvoAlocacao}
        />
      ) : (
        <>
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Fluxograma Interativo (Do 1º Semestre ao Planejado)
              </h2>
              <p className="text-xs text-slate-400">
                Arraste para os lados para navegar entre semestres; clique em uma matéria para
                destacar pré-requisitos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => atualizarConfiguracao({ mostrarMencoes: !mostrarMencoes })}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                mostrarMencoes
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
              }`}
              title="Exibir ou ocultar as menções do histórico (SS, MS, MM...) nos cards do fluxograma"
            >
              {mostrarMencoes ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {mostrarMencoes ? "Menções visíveis" : "Mostrar menções"}
            </button>

            <SectionHelpButton secao="FLUXOGRAMA" />

            <select
              value={modoSetas}
              onChange={(e) =>
                setModoSetas(e.target.value as "FOCADA" | "TODAS" | "OCULTAR")
              }
              aria-label="Modo de exibição das setas"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="FOCADA">Setas: Apenas matéria focada</option>
              <option value="TODAS">Setas: Todas as conexões</option>
              <option value="OCULTAR">Setas: Ocultar</option>
            </select>

            <button
              type="button"
              onClick={handlePreencherFluxo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preencher com Fluxo Oficial
            </button>

            <button
              type="button"
              onClick={() => adicionarSemestre()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar Semestre
            </button>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Passou
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Em curso
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Não passou
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" /> Trancada (desconsiderada)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Planejada
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Pré-requisito em foco
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-400" /> Destrava em foco
          </span>
          {codigoFixado && (
            <button
              type="button"
              onClick={() => setCodigoFixado(null)}
              className="ml-auto rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-slate-700"
            >
              Limpar seleção ({codigoFixado})
            </button>
          )}
        </div>

        {semestres.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center">
            <p className="text-sm font-medium text-slate-200">
              Você ainda não adicionou nenhum semestre ao seu fluxograma.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Adicione seu 1º semestre manualmente ou clique em &quot;Preencher com Fluxo
              Oficial&quot; para iniciar a partir das obrigatórias de {matriz.nomeCurso}.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => adicionarSemestre({ status: "CONCLUIDO" })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Começar do 1º Semestre
              </button>
              <button
                type="button"
                onClick={onOpenPdfImporter}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
              >
                <FileUp className="h-3.5 w-3.5" />
                Importar Histórico PDF
              </button>
              <button
                type="button"
                onClick={handlePreencherFluxo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Gerar Fluxo Base da Matriz
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={containerRef}
            {...containerDragHandlers}
            className={`relative overflow-x-auto overscroll-x-contain pb-3 flowchart-scroll ${
              isDraggingScroll ? "cursor-grabbing select-none" : "cursor-grab"
            }`}
          >
            {setas.length > 0 && (
              <svg
                className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                style={{ overflow: "visible" }}
              >
                <defs>
                  <marker
                    id="arrow-pre"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 7 3.5, 0 7" fill="#f59e0b" />
                  </marker>
                  <marker
                    id="arrow-desc"
                    markerWidth="7"
                    markerHeight="7"
                    refX="6"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 7 3.5, 0 7" fill="#22d3ee" />
                  </marker>
                  <marker
                    id="arrow-muted"
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 6 3, 0 6" fill="#475569" />
                  </marker>
                </defs>
                {setas.map((seta) => {
                  const dx = Math.max(28, Math.abs(seta.x2 - seta.x1) * 0.45);
                  const d = `M ${seta.x1} ${seta.y1} C ${seta.x1 + dx} ${seta.y1}, ${seta.x2 - dx} ${seta.y2}, ${seta.x2} ${seta.y2}`;
                  const stroke =
                    seta.destaque === "ANCESTRAL"
                      ? "#f59e0b"
                      : seta.destaque === "DESCENDENTE"
                        ? "#22d3ee"
                        : seta.destaque === "CORREQ"
                          ? "#e879f9"
                          : "#475569";
                  const marker =
                    seta.destaque === "ANCESTRAL"
                      ? "url(#arrow-pre)"
                      : seta.destaque === "DESCENDENTE"
                        ? "url(#arrow-desc)"
                        : "url(#arrow-muted)";
                  return (
                    <path
                      key={seta.id}
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={seta.destaque === "NORMAL" ? 1.2 : 2.2}
                      strokeDasharray={seta.tipo === "CO" ? "4 3" : undefined}
                      strokeOpacity={seta.destaque === "NORMAL" ? 0.35 : 0.9}
                      markerEnd={marker}
                    />
                  );
                })}
              </svg>
            )}

            <div className="relative z-20 flex gap-4">
              {semestres.map((sem, index) => {
                const creditosSemestre = sem.disciplinas
                  .filter((item) => item.mencao !== "TR")
                  .reduce((acc, item) => acc + item.creditos, 0);
                const qtdTrancadas = sem.disciplinas.filter(
                  (item) => item.mencao === "TR"
                ).length;
                const disciplinasComHorario = sem.disciplinas.filter((d) =>
                  Boolean(d.horarioSigaa?.trim())
                );
                const extrasDoSemestre = atividadesExtras.filter(
                  (e) => e.semestreId === sem.id
                );

                const exportarSemestreIcs = () => {
                  const ics = gerarCalendarioIcs(
                    disciplinasComHorario.map((d) => ({
                      codigo: d.codigo || d.nomeManual || "AVULSA",
                      nome:
                        (d.codigo
                          ? matriz.disciplinas[d.codigo.toUpperCase()]?.nome
                          : undefined) ?? d.nomeManual,
                      turma: d.turma,
                      horarioSigaa: d.horarioSigaa ?? "",
                    })),
                    { nomeCalendario: `Grade UnB ${sem.id}` }
                  );
                  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `grade-unb-${sem.id}.ics`;
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                  URL.revokeObjectURL(url);
                };

                const bloqueado = Boolean(sem.bloqueado);
                const integralizacaoSem =
                  sem.status === "CONCLUIDO"
                    ? integralizacaoPorSemestre.get(sem.id)
                    : undefined;
                const ehAlvoAlocacao = !bloqueado && semestreParaAlocar === sem.id;
                const ehDestinoDropValido =
                  Boolean(itemArrastado) &&
                  !bloqueado &&
                  itemArrastado?.semestreOrigemId !== sem.id;
                const estaSobreDrop =
                  ehDestinoDropValido && semestreDestinoHover === sem.id;

                return (
                  <div
                    key={sem.id}
                    onDragOver={(e) => {
                      if (!itemArrastado) return;
                      // Auto-scroll horizontal próximo às bordas durante o arraste
                      const container = containerRef.current;
                      if (container) {
                        const rect = container.getBoundingClientRect();
                        if (e.clientX - rect.left < 80) {
                          container.scrollLeft -= 14;
                        } else if (rect.right - e.clientX < 80) {
                          container.scrollLeft += 14;
                        }
                      }
                      if (bloqueado || itemArrastado.semestreOrigemId === sem.id) {
                        return;
                      }
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (semestreDestinoHover !== sem.id) {
                        setSemestreDestinoHover(sem.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setSemestreDestinoHover((prev) =>
                          prev === sem.id ? null : prev
                        );
                      }
                    }}
                    onDrop={(e) => {
                      if (bloqueado) return;
                      e.preventDefault();
                      let payload = itemArrastado;
                      if (!payload) {
                        try {
                          const raw = e.dataTransfer.getData("application/json");
                          if (raw) {
                            payload = JSON.parse(raw) as {
                              semestreOrigemId: string;
                              itemId: string;
                            };
                          }
                        } catch {
                          payload = null;
                        }
                      }
                      if (payload && payload.semestreOrigemId !== sem.id) {
                        moverDisciplinaEntreSemestres(
                          payload.semestreOrigemId,
                          sem.id,
                          payload.itemId
                        );
                      }
                      setItemArrastado(null);
                      setSemestreDestinoHover(null);
                    }}
                    className={`flex w-72 shrink-0 flex-col rounded-xl border p-3 transition ${
                      estaSobreDrop
                        ? "border-sky-400 bg-sky-950/35 ring-2 ring-sky-400/60"
                        : ehDestinoDropValido
                          ? "border-dashed border-sky-500/45 bg-slate-950/90"
                          : ehAlvoAlocacao
                            ? "border-sky-500/60 bg-slate-950/95 ring-1 ring-sky-500/40"
                            : bloqueado
                              ? "border-slate-800/80 bg-slate-950/70"
                              : "border-slate-800 bg-slate-950/90"
                    }`}
                  >
                    {estaSobreDrop && (
                      <div className="mb-2 rounded-md bg-sky-500/20 px-2 py-1 text-center text-[11px] font-semibold text-sky-200">
                        Solte aqui para mover para {sem.id}
                      </div>
                    )}
                    <div className="mb-3 space-y-2 border-b border-slate-800 pb-2.5">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-medium text-slate-400">
                            {sem.ordem}º Período
                          </span>
                          {bloqueado && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                              Bloqueado
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {!bloqueado && (
                            <button
                              type="button"
                              onClick={() => setSemestreAlvoAlocacao(sem.id)}
                              title="Usar este semestre para ver pré-requisitos liberados e alocar matérias"
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                                ehAlvoAlocacao
                                  ? "bg-sky-500/20 text-sky-300"
                                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                              }`}
                            >
                              {ehAlvoAlocacao ? "Alocando" : "Selecionar"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => alternarBloqueioSemestre(sem.id)}
                            title={
                              bloqueado
                                ? "Desbloquear semestre para permitir edições"
                                : "Bloquear semestre (impede adicionar/remover matérias)"
                            }
                            aria-label={
                              bloqueado
                                ? `Desbloquear semestre ${sem.id}`
                                : `Bloquear semestre ${sem.id}`
                            }
                            className={`rounded p-1 transition ${
                              bloqueado
                                ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                            }`}
                          >
                            {bloqueado ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <Unlock className="h-3 w-3" />
                            )}
                          </button>
                          {disciplinasComHorario.length > 0 && (
                            <button
                              type="button"
                              onClick={exportarSemestreIcs}
                              title="Exportar horários deste semestre (.ics)"
                              className="rounded p-1 text-sky-400 hover:bg-sky-500/15"
                            >
                              <Calendar className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => reordenarSemestres(index, index - 1)}
                            title="Mover semestre para a esquerda"
                            className="rounded p-1 text-slate-400 hover:bg-slate-800 disabled:opacity-30"
                          >
                            <ArrowLeft className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === semestres.length - 1}
                            onClick={() => reordenarSemestres(index, index + 1)}
                            title="Mover semestre para a direita"
                            className="rounded p-1 text-slate-400 hover:bg-slate-800 disabled:opacity-30"
                          >
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={bloqueado}
                            onClick={() => removerSemestre(sem.id)}
                            title={
                              bloqueado
                                ? "Desbloqueie o semestre antes de removê-lo"
                                : "Remover semestre"
                            }
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-25"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          disabled={bloqueado}
                          value={sem.id}
                          onChange={(e) =>
                            atualizarSemestre(sem.id, { id: e.target.value })
                          }
                          aria-label={`Nome do semestre ${sem.ordem}`}
                          className="w-24 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-semibold text-sky-300 focus:border-sky-500 focus:outline-none disabled:opacity-70"
                        />

                        <select
                          disabled={bloqueado}
                          value={sem.status}
                          onChange={(e) =>
                            atualizarSemestre(sem.id, {
                              status: e.target.value as SemestreUsuario["status"],
                            })
                          }
                          aria-label={`Status do semestre ${sem.id}`}
                          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 disabled:opacity-70"
                        >
                          <option value="CONCLUIDO">Concluído</option>
                          <option value="EM_CURSO">Em Curso</option>
                          <option value="PLANEJADO">Planejado</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          {sem.disciplinas.length} disciplina(s)
                          {qtdTrancadas > 0 ? ` (${qtdTrancadas} tranc.)` : ""}
                        </span>
                        <span className="font-semibold text-slate-200">
                          {creditosSemestre} créditos válidos
                        </span>
                      </div>

                      {integralizacaoSem && (
                        <div
                          className="space-y-1 pt-0.5"
                          title={`${integralizacaoSem.cargaHorariaAcumulada}h cumpridas de ${integralizacaoSem.cargaHorariaTotalMinima}h mínimas`}
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-400">Integralização acumulada</span>
                            <span className="font-semibold text-emerald-300">
                              {integralizacaoSem.percentual}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full bg-emerald-500 transition-all"
                              style={{ width: `${integralizacaoSem.percentual}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-2.5">
                      {sem.disciplinas.map((item) => {
                        const codUpper = item.codigo.trim().toUpperCase();
                        const discMatriz = codUpper
                          ? matriz.disciplinas[codUpper]
                          : undefined;
                        const ehAvulsa = !discMatriz;
                        const equivalenciasManuais = (item.equivalenciasManuais ?? [])
                          .map((c) => c.trim().toUpperCase())
                          .filter(Boolean);
                        const codigosCard = obterCodigosCumpridosPeloItem(item);
                        const codigoFocoCard = codigosCard[0] ?? null;
                        const labelAria =
                          codUpper || item.nomeManual || "Matéria avulsa";
                        const omitida = discMatriz
                          ? estaOmitida(discMatriz, configuracao)
                          : false;
                        const alertas = alertasPreReq.get(item.id);
                        const estaSendoArrastada =
                          itemArrastado?.itemId === item.id &&
                          itemArrastado?.semestreOrigemId === sem.id;

                        const ehFocada = Boolean(
                          codigoAtivo && codigosCard.includes(codigoAtivo)
                        );
                        const ehAncestral = codigosCard.some(
                          (c) => cadeiaAtiva?.ancestrais.has(c) ?? false
                        );
                        const ehDescendente = codigosCard.some(
                          (c) => cadeiaAtiva?.descendentes.has(c) ?? false
                        );
                        const ehCorreq = codigosCard.some(
                          (c) => cadeiaAtiva?.correquisitos.has(c) ?? false
                        );

                        let destaqueClasse = "";
                        if (codigoAtivo) {
                          if (ehFocada) {
                            destaqueClasse = "ring-2 ring-white";
                          } else if (ehAncestral) {
                            destaqueClasse = "ring-2 ring-amber-400";
                          } else if (ehDescendente) {
                            destaqueClasse = "ring-2 ring-cyan-400";
                          } else if (ehCorreq) {
                            destaqueClasse = "ring-2 ring-fuchsia-400";
                          } else {
                            destaqueClasse = "opacity-40";
                          }
                        }

                        return (
                          <article
                            key={item.id}
                            data-flow-code={codUpper}
                            data-flow-codes={codigosCard.join(",")}
                            data-flow-item={item.id}
                            onMouseEnter={() => {
                              if (codigoFocoCard) setCodigoFocado(codigoFocoCard);
                            }}
                            onMouseLeave={() => setCodigoFocado(null)}
                            onClick={() => {
                              if (!codigoFocoCard) return;
                              setCodigoFixado((prev) =>
                                prev === codigoFocoCard ? null : codigoFocoCard
                              );
                            }}
                            className={`cursor-pointer rounded-lg border p-2.5 text-xs transition-all ${estiloCardPorMencao(
                              item.mencao
                            )} ${destaqueClasse} ${omitida ? "opacity-55" : ""} ${
                              estaSendoArrastada ? "opacity-45 ring-2 ring-sky-400/70" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                {!bloqueado && (
                                  <span
                                    draggable
                                    data-drag-handle="true"
                                    title="Arrastar matéria para outro semestre"
                                    aria-label={`Arrastar ${labelAria}`}
                                    onClick={(e) => e.stopPropagation()}
                                    onDragStart={(e) => {
                                      e.stopPropagation();
                                      const payload = {
                                        semestreOrigemId: sem.id,
                                        itemId: item.id,
                                      };
                                      setItemArrastado(payload);
                                      e.dataTransfer.effectAllowed = "move";
                                      e.dataTransfer.setData(
                                        "application/json",
                                        JSON.stringify(payload)
                                      );
                                      const cardEl = e.currentTarget.closest("article");
                                      if (cardEl && e.dataTransfer.setDragImage) {
                                        e.dataTransfer.setDragImage(cardEl, 24, 20);
                                      }
                                    }}
                                    onDragEnd={() => {
                                      setItemArrastado(null);
                                      setSemestreDestinoHover(null);
                                    }}
                                    className="-ml-0.5 cursor-grab rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-sky-300 active:cursor-grabbing"
                                  >
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </span>
                                )}
                                {codUpper ? (
                                  <span className="font-mono font-semibold text-slate-100">
                                    {codUpper}
                                  </span>
                                ) : (
                                  <span className="rounded border border-dashed border-slate-600 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                                    Avulsa
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                {mostrarMencoes && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${estiloBadgeMencao(
                                      item.mencao
                                    )}`}
                                    title="Menção"
                                  >
                                    {item.mencao}
                                  </span>
                                )}
                                <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                                  {item.creditos} cr
                                </span>
                                {!bloqueado && (
                                  <>
                                    {!ehAvulsa && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setItemEditandoEquiv({
                                            semestreId: sem.id,
                                            item,
                                          });
                                        }}
                                        title="Definir equivalências"
                                        aria-label={`Equivalências de ${labelAria}`}
                                        className={`rounded p-0.5 ${
                                          equivalenciasManuais.length > 0
                                            ? "text-cyan-300"
                                            : "text-slate-500 hover:text-cyan-300"
                                        }`}
                                      >
                                        <Link2 className="h-3 w-3" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        atualizarDisciplinaNoSemestre(sem.id, item.id, {
                                          fixadaNoSemestre: !item.fixadaNoSemestre,
                                        });
                                      }}
                                      title={
                                        item.fixadaNoSemestre
                                          ? "Destravar no otimizador"
                                          : "Fixar neste semestre"
                                      }
                                      className={`rounded p-0.5 ${
                                        item.fixadaNoSemestre
                                          ? "text-amber-300"
                                          : "text-slate-500 hover:text-slate-200"
                                      }`}
                                    >
                                      {item.fixadaNoSemestre ? (
                                        <Lock className="h-3 w-3" />
                                      ) : (
                                        <Unlock className="h-3 w-3" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removerDisciplinaDoSemestre(sem.id, item.id);
                                      }}
                                      title="Remover do semestre"
                                      className="rounded p-0.5 text-slate-500 hover:text-rose-300"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            <p className="mt-1 font-medium leading-snug text-slate-200">
                              {discMatriz?.nome ?? item.nomeManual ?? "Disciplina Avulsa"}
                            </p>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {equivalenciasManuais.map((eqCod) => (
                                <span
                                  key={eqCod}
                                  title={
                                    matriz.disciplinas[eqCod]?.nome
                                      ? `Equivalente a ${eqCod} — ${matriz.disciplinas[eqCod].nome}`
                                      : `Equivalente a ${eqCod}`
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200"
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  Equiv: {eqCod}
                                </span>
                              ))}
                              {item.mencao === "TR" && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                  Trancada (desconsiderada)
                                </span>
                              )}
                              {discMatriz?.isExtensao && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  Extensão
                                </span>
                              )}
                              {discMatriz?.isEstagio && (
                                <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">
                                  Estágio
                                </span>
                              )}
                              {omitida && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                  Omitida
                                </span>
                              )}
                              {item.horarioSigaa && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                  {item.horarioSigaa}
                                </span>
                              )}
                            </div>

                            {alertas && alertas.length > 0 && (
                              <div
                                className="mt-1.5 flex items-start gap-1 rounded bg-amber-500/15 px-1.5 py-1 text-[10px] text-amber-200"
                                title={alertas.join(" | ")}
                              >
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                                <span>{alertas[0]}</span>
                              </div>
                            )}

                            {ehAvulsa && !bloqueado && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setItemEditandoEquiv({
                                    semestreId: sem.id,
                                    item,
                                  });
                                }}
                                aria-label={`Editar ${labelAria}`}
                                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/25"
                              >
                                <Pencil className="h-3 w-3" />
                                Editar matéria e equivalências
                              </button>
                            )}

                            <div
                              className="mt-2 flex items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {mostrarMencoes ? (
                                <select
                                  disabled={bloqueado}
                                  value={item.mencao}
                                  onChange={(e) =>
                                    atualizarDisciplinaNoSemestre(sem.id, item.id, {
                                      mencao: e.target.value as MencaoUnB,
                                    })
                                  }
                                  aria-label={`Menção de ${labelAria}`}
                                  className="max-w-[132px] rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 disabled:opacity-65"
                                >
                                  {OPCOES_MENCAO_COMPLETAS.map((op) => (
                                    <option key={op.value} value={op.value}>
                                      {op.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <select
                                  disabled={bloqueado}
                                  value={mencaoParaSituacao(item.mencao)}
                                  onChange={(e) =>
                                    atualizarDisciplinaNoSemestre(sem.id, item.id, {
                                      mencao: situacaoParaMencao(
                                        e.target.value as SituacaoSimples
                                      ),
                                    })
                                  }
                                  aria-label={`Situação de ${labelAria}`}
                                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 disabled:opacity-65"
                                >
                                  {OPCOES_SITUACAO_SIMPLES.map((op) => (
                                    <option key={op.value} value={op.value}>
                                      {op.label}
                                    </option>
                                  ))}
                                </select>
                              )}

                              {semestres.length > 1 && !bloqueado && (
                                <select
                                  value={sem.id}
                                  onChange={(e) =>
                                    moverDisciplinaEntreSemestres(
                                      sem.id,
                                      e.target.value,
                                      item.id
                                    )
                                  }
                                  aria-label={`Mover ${labelAria} para outro semestre`}
                                  className="ml-auto max-w-[105px] rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-300"
                                >
                                  {semestres.map((dest) => (
                                    <option
                                      key={dest.id}
                                      value={dest.id}
                                      disabled={Boolean(dest.bloqueado)}
                                    >
                                      {dest.id}
                                      {dest.bloqueado ? " 🔒" : ""}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </article>
                        );
                      })}

                      {extrasDoSemestre.map((extra) => (
                        <div
                          key={extra.id}
                          className="rounded-lg border border-dashed border-sky-500/40 bg-sky-950/20 p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between text-sky-300">
                            <span className="font-semibold">
                              {extra.tipo.replace(/_/g, " ")}
                            </span>
                            <span>+{extra.creditos} cr</span>
                          </div>
                          <p className="mt-0.5 text-slate-200">{extra.titulo}</p>
                        </div>
                      ))}
                    </div>

                    {bloqueado ? (
                      <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/50 py-2 text-[11px] text-slate-400">
                        <Lock className="h-3 w-3 text-amber-300" />
                        Semestre bloqueado
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setModalSemestreId(sem.id)}
                        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 py-2 text-xs font-medium text-slate-300 hover:border-sky-500 hover:text-sky-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar disciplina
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["DISPONIVEL", "BLOQUEADA", "OMITIDA"] as const).map((aba) => (
              <button
                key={aba}
                type="button"
                onClick={() => setAbaPendentes(aba)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  abaPendentes === aba
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
                }`}
              >
                {aba === "DISPONIVEL" &&
                  (semestreParaAlocar
                    ? `Disponíveis em ${semestreParaAlocar} (${obrigPendentesPorAba.DISPONIVEL.length})`
                    : `Disponíveis agora (${obrigPendentesPorAba.DISPONIVEL.length})`)}
                {aba === "BLOQUEADA" &&
                  `Bloqueadas (${obrigPendentesPorAba.BLOQUEADA.length})`}
                {aba === "OMITIDA" &&
                  `Omitidas (${obrigPendentesPorAba.OMITIDA.length})`}
              </button>
            ))}
          </div>

          {semestres.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Alocar / simular em:</span>
              <select
                value={semestreParaAlocar}
                onChange={(e) => setSemestreAlvoAlocacao(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
              >
                {semestres.filter((s) => !s.bloqueado).length === 0 ? (
                  <option value="">Novo semestre planejado</option>
                ) : (
                  semestres.map((s) => (
                    <option key={s.id} value={s.id} disabled={Boolean(s.bloqueado)}>
                      {s.id} ({s.status}){s.bloqueado ? " — Bloqueado" : ""}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>

        {obrigPendentesPorAba[abaPendentes].length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhuma obrigatória nesta categoria.
          </p>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {obrigPendentesPorAba[abaPendentes].map((disc) => {
              const omitidaManual = configuracao.codigosOmitidosManualmente
                .map((c) => c.toUpperCase())
                .includes(disc.codigo.toUpperCase());
              const regraSazonal = formatarRegraOfertaSazonal(disc.codigo);
              const compativelSazonal = semestreParaAlocar
                ? ofertaCompativelComSemestre(disc.codigo, semestreParaAlocar)
                : true;

              return (
                <div
                  key={disc.codigo}
                  onMouseEnter={() => setCodigoFocado(disc.codigo.toUpperCase())}
                  onMouseLeave={() => setCodigoFocado(null)}
                  className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-100">
                        {disc.codigo}
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {disc.creditos} cr • {disc.semestreSugerido ?? "-"}º
                        </span>
                        <button
                          type="button"
                          onClick={() => alternarOmissaoManual(disc.codigo)}
                          title={
                            omitidaManual
                              ? "Reexibir disciplina manualmente"
                              : "Omitir disciplina manualmente"
                          }
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        >
                          {omitidaManual ? (
                            <Eye className="h-3.5 w-3.5 text-amber-300" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="mt-1 font-medium text-slate-200">{disc.nome}</p>

                    {(disc.isExtensao || disc.isEstagio || regraSazonal) && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {disc.isExtensao && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Extensão
                          </span>
                        )}
                        {disc.isEstagio && (
                          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300">
                            Estágio
                          </span>
                        )}
                        {regraSazonal && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              compativelSazonal
                                ? "bg-sky-500/15 text-sky-300"
                                : "bg-amber-500/20 text-amber-300"
                            }`}
                          >
                            {regraSazonal}
                            {!compativelSazonal && semestreParaAlocar
                              ? ` (fora de ${semestreParaAlocar})`
                              : ""}
                          </span>
                        )}
                      </div>
                    )}

                    {disc.preRequisitos && (
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Pré:</span>{" "}
                        {formatarExpressao(disc.preRequisitos)}
                      </p>
                    )}
                  </div>

                  {abaPendentes !== "OMITIDA" && (
                    <button
                      type="button"
                      onClick={() => handleAlocarPendente(disc)}
                      className="mt-2.5 inline-flex items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Alocar {semestreParaAlocar ? `em ${semestreParaAlocar}` : "no plano"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Optativas do Curso ({optativasCursoFiltradas.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Busque por nome ou código para alocar diretamente em{" "}
                <strong className="text-sky-300">
                  {semestreParaAlocar || "novo semestre planejado"}
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={buscaOptativas}
                onChange={(e) => setBuscaOptativas(e.target.value)}
                placeholder="Buscar optativa por nome ou código..."
                className="w-64 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setSubAba("OPTATIVAS")}
              className="rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1.5 text-xs font-medium text-purple-300 hover:bg-purple-500/20"
            >
              Explorar Módulo Livre →
            </button>
          </div>
        </div>

        <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200/90">
          Aviso: devido às ofertas semestrais, nem sempre será possível cursar todas as
          optativas exatamente como planejadas — priorize montar a grade principalmente em
          volta das obrigatórias.
        </p>

        <div className="max-h-[340px] overflow-auto rounded-lg border border-slate-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-950 text-[11px] text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="px-3 py-2">Código</th>
                <th className="px-3 py-2">Disciplina</th>
                <th className="px-3 py-2">Créditos</th>
                <th className="px-3 py-2">Situação</th>
                <th className="px-3 py-2 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 bg-slate-950/50">
              {optativasCursoFiltradas.slice(0, 60).map((disc) => {
                const cod = disc.codigo.toUpperCase();
                const st = statusPorCodigoAlvo.get(cod);
                const regraSazonal = formatarRegraOfertaSazonal(cod);

                return (
                  <tr key={cod} className="hover:bg-slate-900/70">
                    <td className="px-3 py-2 font-mono font-semibold text-slate-100">
                      {cod}
                    </td>
                    <td className="px-3 py-2 text-slate-200">
                      <div>{disc.nome}</div>
                      {disc.preRequisitos && (
                        <div className="text-[10px] text-slate-400">
                          Pré: {formatarExpressao(disc.preRequisitos)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {disc.creditos} cr ({disc.cargaHoraria}h)
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {st && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              st === "DISPONIVEL"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : st === "BLOQUEADA"
                                  ? "bg-rose-500/15 text-rose-300"
                                  : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {st}
                          </span>
                        )}
                        {regraSazonal && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                            {regraSazonal}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleAlocarOptativaTabela(disc)}
                        className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                      >
                        <Plus className="h-3 w-3" />
                        {semestreParaAlocar ? `Em ${semestreParaAlocar}` : "Alocar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {optativasCursoFiltradas.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-xs text-slate-400">
                    {buscaOptativas
                      ? `Nenhuma optativa da matriz encontrada para "${buscaOptativas}".`
                      : "Esta matriz não possui optativas cadastradas."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {optativasCursoFiltradas.length > 60 && (
          <p className="text-[11px] text-slate-400">
            Exibindo as 60 primeiras de {optativasCursoFiltradas.length} optativas. Use a
            busca acima para localizar uma disciplina específica.
          </p>
        )}
      </section>

      {modalSemestre && (
        <AddCourseModal
          semestre={modalSemestre}
          matriz={matriz}
          statusPorCodigo={statusPorCodigoParaModal}
          onAdd={(entrada) => adicionarDisciplinaNoSemestre(modalSemestre.id, entrada)}
          onClose={() => setModalSemestreId(null)}
        />
      )}

      {itemEditandoEquiv && (
        <EditCourseEquivalencesModal
          semestreId={itemEditandoEquiv.semestreId}
          item={itemEditandoEquiv.item}
          matriz={matriz}
          onSave={(patch) =>
            atualizarDisciplinaNoSemestre(
              itemEditandoEquiv.semestreId,
              itemEditandoEquiv.item.id,
              patch
            )
          }
          onClose={() => setItemEditandoEquiv(null)}
        />
      )}
        </>
      )}
    </div>
  );
}
