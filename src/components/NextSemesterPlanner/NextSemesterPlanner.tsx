import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileUp,
  Layers,
  ListChecks,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { MENCOES_APROVADAS, registrarCodigosDoItem, chaveDeduplicacaoItem } from "../../core/curriculum/graph";
import { formatarRegraOfertaSazonal } from "../../core/curriculum/seasonalOfferings";
import { extrairPaginasDoPdf } from "../../core/pdf/extractLines";
import {
  parseOfertaPdf,
  type CatalogoDisciplinaSimples,
} from "../../core/pdf/offerPdfParser";
import {
  disciplinaCumprida,
  formatarExpressao,
  preRequisitosSatisfeitos,
  type ContextoAvaliacao,
} from "../../core/prerequisites/evaluator";
import { gerarCalendarioIcs } from "../../core/schedule/icsExporter";
import {
  calcularMetricasGrade,
  enriquecerTurma,
  extrairDepartamentoCodigo,
  matchesSmartSearch,
  obterSobreposicoes,
  otimizarGradesPorPrioridade,
  temConflitoOfertas,
  type OfertaEnriquecida,
  type PesoPrioridadeMateria,
  type PrioridadeMateria,
  type ResultadoOtimizacaoGrade,
  type SolucaoGradeOtima,
} from "../../core/schedule/scheduleEngine";
import type { TurnoSigaa } from "../../core/schedule/sigaaTime";
import { useVerticalDragScroll } from "../../hooks/useVerticalDragScroll";
import { carregarCatalogoOptativas } from "../../services/catalogService";
import {
  buscarOferta,
  buscarPeriodosOferta,
  carregarTurmasPeriodoSnapshot,
} from "../../services/suagrade/suaGradeClient";
import { usePlanStore } from "../../store/usePlanStore";
import type {
  ExpressaoLogica,
  MatrizCurricular,
  TurmaOferta,
} from "../../types/curriculum";
import { SectionHelpButton } from "../HelpModal";
import { ConflictCompareModal } from "./ConflictCompareModal";
import {
  PrioritiesModal,
  PrioritiesPanel,
  type DisciplinaResumoOferta,
} from "./PrioritiesPanel";
import {
  SavedSchedulesModal,
  SaveScheduleModal,
  type GradeSalva,
} from "./SavedSchedulesModal";
import { ScheduleLegendModal } from "./ScheduleLegendModal";
import { VisualTimetable } from "./VisualTimetable";

interface OfertaPdfImportada {
  nomeArquivo: string;
  periodoDetectado?: string;
  turmas: TurmaOferta[];
}

const STORAGE_KEY_OFERTAS_PDF = "unb-grade-planner:ofertas-pdf:v1";
const STORAGE_KEY_GRADES_SALVAS = "unb-grade-planner:grades-salvas:v1";
const STORAGE_KEY_PRIORIDADES = "unb-grade-planner:prioridades-grade:v1";

function lerStorageJson<T>(chave: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(chave);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function salvarStorageJson<T>(chave: string, valor: T): void {
  try {
    window.localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // Ignora falha de quota em modo privado
  }
}

interface NextSemesterPlannerProps {
  matriz: MatrizCurricular;
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
  onAppliedToFlowchart?: () => void;
}

type AbaLateral = "CATALOGO" | "NA_GRADE" | "PRIORIDADES";
type StatusElegibilidade = "ELEGIVEL" | "JA_CURSADA" | "BLOQUEADA" | "EXTERNA";
type CategoriaOferta = "OBRIGATORIA" | "OPTATIVA" | "MODULO_LIVRE";
type FiltroCategoriaOferta = "TODAS" | CategoriaOferta;

interface DisciplinaCatalogoAgrupada {
  codigo: string;
  nome: string;
  departamento: string;
  status: StatusElegibilidade;
  categoria: CategoriaOferta;
  motivoBloqueio?: string;
  ehObrigatoriaPendente: boolean;
  creditos: number;
  turmas: OfertaEnriquecida[];
  scoreBusca: number;
}

export function NextSemesterPlanner({
  matriz,
  equivalenciasGlobais,
  onAppliedToFlowchart,
}: NextSemesterPlannerProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const configuracao = usePlanStore((s) => s.configuracao);
  const aplicarGradeProximoSemestre = usePlanStore(
    (s) => s.aplicarGradeProximoSemestre
  );

  // Estado de período e fonte de oferta
  const [periodos, setPeriodos] = useState<string[]>(["2027.1", "2026.2"]);
  const [periodo, setPeriodo] = useState<string>("2027.1");
  const [origem, setOrigem] = useState<"API_SUAGRADE" | "SNAPSHOT_ESTATICO">(
    "SNAPSHOT_ESTATICO"
  );
  const [turmasOferta, setTurmasOferta] = useState<TurmaOferta[]>([]);
  const [turmasCatalogoPeriodo, setTurmasCatalogoPeriodo] = useState<TurmaOferta[]>([]);
  const [creditosOptativasMap, setCreditosOptativasMap] = useState<
    Map<string, number>
  >(() => new Map());
  const [carregando, setCarregando] = useState(false);

  // PDFs locais
  const [ofertasPdf, setOfertasPdf] = useState<OfertaPdfImportada[]>(() => {
    const lidos = lerStorageJson<OfertaPdfImportada[]>(STORAGE_KEY_OFERTAS_PDF, []);
    return Array.isArray(lidos) ? lidos : [];
  });
  const [importandoPdf, setImportandoPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Abas laterais e filtros do catálogo
  const [abaLateral, setAbaLateral] = useState<AbaLateral>("CATALOGO");
  const [busca, setBusca] = useState("");
  const [apenasElegiveis, setApenasElegiveis] = useState(true);
  const [apenasCompativeis, setApenasCompativeis] = useState(false);
  const [apenasPdfsImportados, setApenasPdfsImportados] = useState(false);
  const [filtroCategoria, setFiltroCategoria] =
    useState<FiltroCategoriaOferta>("TODAS");
  const [filtroDepartamento, setFiltroDepartamento] = useState<string>("TODOS");
  const [turnosPermitidos, setTurnosPermitidos] = useState<Record<TurnoSigaa, boolean>>({
    M: true,
    T: true,
    N: true,
  });

  // Expansão padrão recolhida (disciplinas + sub-acordeão por professor)
  const [disciplinasExpandidas, setDisciplinasExpandidas] = useState<Set<string>>(
    () => new Set()
  );
  const [professoresRecolhidos, setProfessoresRecolhidos] = useState<Set<string>>(
    () => new Set()
  );

  // Grade montada, bandeja de comparação, prioridades e grades salvas
  const [turmasSelecionadas, setTurmasSelecionadas] = useState<TurmaOferta[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [hoverPreviewId, setHoverPreviewId] = useState<string | null>(null);
  const [prioridades, setPrioridades] = useState<PrioridadeMateria[]>(() => {
    const salvas = lerStorageJson<PrioridadeMateria[]>(STORAGE_KEY_PRIORIDADES, []);
    return Array.isArray(salvas) ? salvas : [];
  });
  const [allowFallbackUnselected, setAllowFallbackUnselected] = useState(false);
  const [resultadoOtimizador, setResultadoOtimizador] =
    useState<ResultadoOtimizacaoGrade | null>(null);
  const [optimizerPreviewIds, setOptimizerPreviewIds] = useState<string[] | null>(null);

  const [gradesSalvas, setGradesSalvas] = useState<GradeSalva[]>(() => {
    const salvas = lerStorageJson<GradeSalva[]>(STORAGE_KEY_GRADES_SALVAS, []);
    return Array.isArray(salvas) ? salvas : [];
  });

  // Modais
  const [mostrarPrioridadesModal, setMostrarPrioridadesModal] = useState(false);
  const [compareModalCustomIds, setCompareModalCustomIds] = useState<string[] | null>(
    null
  );
  const [mostrarCompareModal, setMostrarCompareModal] = useState(false);
  const [saveModalAlvo, setSaveModalAlvo] = useState<{
    turmas: OfertaEnriquecida[];
    nomeSugerido: string;
  } | null>(null);
  const [mostrarGradesSalvasModal, setMostrarGradesSalvasModal] = useState(false);
  const [mostrarLegendaModal, setMostrarLegendaModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Rolagem por arraste vertical no catálogo e na lista Na Grade
  const {
    scrollRef: ofertaVerticalRef,
    isDragging: isDraggingOfertaVertical,
    dragHandlers: ofertaVerticalDragHandlers,
  } = useVerticalDragScroll();

  useEffect(() => {
    salvarStorageJson(STORAGE_KEY_OFERTAS_PDF, ofertasPdf);
  }, [ofertasPdf]);

  useEffect(() => {
    salvarStorageJson(STORAGE_KEY_GRADES_SALVAS, gradesSalvas);
  }, [gradesSalvas]);

  useEffect(() => {
    salvarStorageJson(STORAGE_KEY_PRIORIDADES, prioridades);
  }, [prioridades]);

  useEffect(() => {
    carregarCatalogoOptativas()
      .then((cat) => {
        const mapa = new Map<string, number>();
        for (const item of cat.optativas) {
          mapa.set(item.codigo.toUpperCase(), item.creditos);
        }
        setCreditosOptativasMap(mapa);
      })
      .catch(() => {
        // Ignora erro caso catálogo global esteja indisponível
      });
  }, []);

  useEffect(() => {
    buscarPeriodosOferta().then((res) => {
      setPeriodos(res.periodos);
      setPeriodo(res.padrao);
      setOrigem(res.origem);
    });
  }, []);

  useEffect(() => {
    let ativo = true;
    carregarTurmasPeriodoSnapshot(periodo)
      .then((snap) => {
        if (ativo) setTurmasCatalogoPeriodo(snap.turmas);
      })
      .catch(() => {
        // Ignora erro silenciosamente
      });
    return () => {
      ativo = false;
    };
  }, [periodo]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    buscarOferta(busca, periodo)
      .then((res) => {
        if (!ativo) return;
        setTurmasOferta(res.turmas);
        setOrigem(res.origem);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [busca, periodo]);

  // Contexto curricular para checar pré-requisitos e elegibilidade
  const contextoAvaliacao: ContextoAvaliacao = useMemo(() => {
    const codigosCumpridos = new Set<string>();
    const chavesCumpridasCh = new Set<string>();
    let cargaHorariaAcumulada = atividadesExtras.reduce(
      (acc, item) => acc + item.cargaHoraria,
      0
    );

    for (const sem of semestres) {
      for (const item of sem.disciplinas) {
        const chaveCh = chaveDeduplicacaoItem(item);
        if (
          MENCOES_APROVADAS.has(item.mencao) ||
          (item.mencao === "MATR" && configuracao.considerarEmCursoComoAprovadas)
        ) {
          registrarCodigosDoItem(codigosCumpridos, item);
          if (!chavesCumpridasCh.has(chaveCh)) {
            chavesCumpridasCh.add(chaveCh);
            cargaHorariaAcumulada += item.creditos * 15;
          }
        }
      }
    }

    return {
      codigosCumpridos,
      cargaHorariaAcumulada,
      disciplinasMatriz: matriz.disciplinas,
      equivalenciasGlobais,
    };
  }, [
    semestres,
    atividadesExtras,
    configuracao.considerarEmCursoComoAprovadas,
    matriz,
    equivalenciasGlobais,
  ]);

  // Todas as ofertas enriquecidas do período (PDFs + API + snapshot)
  const {
    todasOfertasEnriquecidas,
    ofertasPorId,
    ofertasPorCodigo,
    disciplinasDisponiveisLista,
  } = useMemo(() => {
    const porChave = new Map<string, TurmaOferta>();
    const adicionarLista = (lista: TurmaOferta[]) => {
      for (const t of lista) {
        const cod = t.codigoDisciplina.toUpperCase().trim();
        const key = `${cod}|${(t.turma || "01").trim()}|${t.horarioSigaa.trim()}|${t.professor.trim()}`;
        if (!porChave.has(key)) {
          porChave.set(key, t);
        }
      }
    };

    const pdfTurmas = ofertasPdf.flatMap((arq) => arq.turmas);
    adicionarLista(pdfTurmas);
    if (!apenasPdfsImportados) {
      adicionarLista(turmasOferta);
      adicionarLista(turmasCatalogoPeriodo);
    }

    const enriquecidas: OfertaEnriquecida[] = [];
    const mapById = new Map<string, OfertaEnriquecida>();
    const mapByCode = new Map<string, OfertaEnriquecida[]>();

    for (const t of porChave.values()) {
      const enr = enriquecerTurma(t, matriz, creditosOptativasMap);
      if (mapById.has(enr.id)) continue;
      enriquecidas.push(enr);
      mapById.set(enr.id, enr);
      const arr = mapByCode.get(enr.codigoDisciplina) ?? [];
      arr.push(enr);
      mapByCode.set(enr.codigoDisciplina, arr);
    }

    const listaDiscs: DisciplinaResumoOferta[] = Array.from(mapByCode.entries())
      .map(([codigo, turmas]) => ({
        codigo,
        nome: turmas[0]?.nomeDisciplina ?? codigo,
        departamento: turmas[0]?.departamento ?? extrairDepartamentoCodigo(codigo),
        turmas,
      }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo));

    return {
      todasOfertasEnriquecidas: enriquecidas,
      ofertasPorId: mapById,
      ofertasPorCodigo: mapByCode,
      disciplinasDisponiveisLista: listaDiscs,
    };
  }, [
    ofertasPdf,
    apenasPdfsImportados,
    turmasOferta,
    turmasCatalogoPeriodo,
    matriz,
    creditosOptativasMap,
  ]);

  // Ofertas enriquecidas atualmente selecionadas na grade
  const selecionadasEnriquecidas = useMemo(
    () =>
      turmasSelecionadas.map((t) => {
        const id = enriquecerTurma(t, matriz, creditosOptativasMap).id;
        return ofertasPorId.get(id) ?? enriquecerTurma(t, matriz, creditosOptativasMap);
      }),
    [turmasSelecionadas, ofertasPorId, matriz, creditosOptativasMap]
  );

  const selectedIdsSet = useMemo(
    () => new Set(selecionadasEnriquecidas.map((o) => o.id)),
    [selecionadasEnriquecidas]
  );

  const compareIdsSet = useMemo(() => new Set(compareIds), [compareIds]);

  const metricasGrade = useMemo(
    () => calcularMetricasGrade(selecionadasEnriquecidas),
    [selecionadasEnriquecidas]
  );

  const departamentosDisponiveis = useMemo(() => {
    const contagem = new Map<string, Set<string>>();
    for (const o of todasOfertasEnriquecidas) {
      const set = contagem.get(o.departamento) ?? new Set<string>();
      set.add(o.codigoDisciplina);
      contagem.set(o.departamento, set);
    }
    return Array.from(contagem.entries())
      .map(([sigla, set]) => ({ sigla, total: set.size }))
      .sort((a, b) => a.sigla.localeCompare(b.sigla));
  }, [todasOfertasEnriquecidas]);

  // Agrupamento e filtragem inteligente do Catálogo
  const { disciplinasAgrupadas, totalTurmasVisiveis, totalOcultasPorFiltro } = useMemo(() => {
    const q = busca.trim();
    const temBusca = q.length > 0;
    const porCodigoMatch = new Map<
      string,
      { turmas: OfertaEnriquecida[]; bestScore: number }
    >();

    for (const o of todasOfertasEnriquecidas) {
      const turnoOk =
        o.turnos.length === 0 ? true : o.turnos.every((t) => turnosPermitidos[t]);
      if (!turnoOk) continue;

      const m = matchesSmartSearch(o, q);
      if (!m.matched) continue;

      if (apenasCompativeis && !selectedIdsSet.has(o.id)) {
        const conflita = selecionadasEnriquecidas.some((sel) =>
          temConflitoOfertas(o, sel)
        );
        if (conflita) continue;
      }

      const atual = porCodigoMatch.get(o.codigoDisciplina);
      if (atual) {
        atual.turmas.push(o);
        if (m.score > atual.bestScore) atual.bestScore = m.score;
      } else {
        porCodigoMatch.set(o.codigoDisciplina, { turmas: [o], bestScore: m.score });
      }
    }

    let grupos: DisciplinaCatalogoAgrupada[] = [];
    let ocultas = 0;

    for (const [codigo, dados] of porCodigoMatch.entries()) {
      const discMatriz = matriz.disciplinas[codigo];
      let status: StatusElegibilidade = "EXTERNA";
      let motivoBloqueio: string | undefined;
      let ehObrigatoriaPendente = false;

      const categoria: CategoriaOferta =
        discMatriz?.natureza === "OBRIGATORIA"
          ? "OBRIGATORIA"
          : discMatriz?.natureza === "OPTATIVA"
            ? "OPTATIVA"
            : "MODULO_LIVRE";

      if (discMatriz) {
        if (disciplinaCumprida(discMatriz, contextoAvaliacao)) {
          status = "JA_CURSADA";
        } else if (preRequisitosSatisfeitos(discMatriz, contextoAvaliacao)) {
          status = "ELEGIVEL";
          ehObrigatoriaPendente = discMatriz.natureza === "OBRIGATORIA";
        } else {
          status = "BLOQUEADA";
          motivoBloqueio = formatarExpressao(discMatriz.preRequisitos);
          ehObrigatoriaPendente = discMatriz.natureza === "OBRIGATORIA";
        }
      }

      const depto = dados.turmas[0]?.departamento ?? extrairDepartamentoCodigo(codigo);
      if (filtroDepartamento !== "TODOS" && depto !== filtroDepartamento) {
        ocultas += 1;
        continue;
      }
      if (filtroCategoria !== "TODAS" && categoria !== filtroCategoria) {
        ocultas += 1;
        continue;
      }
      if (apenasElegiveis && (status === "BLOQUEADA" || status === "JA_CURSADA")) {
        ocultas += 1;
        continue;
      }

      grupos.push({
        codigo,
        nome: discMatriz?.nome ?? dados.turmas[0].nomeDisciplina,
        departamento: depto,
        status,
        categoria,
        motivoBloqueio,
        ehObrigatoriaPendente,
        creditos: discMatriz?.creditos ?? dados.turmas[0]?.creditos ?? 4,
        turmas: dados.turmas,
        scoreBusca: dados.bestScore,
      });
    }

    if (temBusca && grupos.length > 0) {
      const melhorGlobal = grupos.reduce((m, g) => Math.max(m, g.scoreBusca), -1);
      if (melhorGlobal >= 90) {
        grupos = grupos.filter((g) => g.scoreBusca >= 90);
      }
    }

    const codigosPriorizadosSet = new Set(
      prioridades.map((p) => p.codigo.toUpperCase())
    );

    grupos.sort((a, b) => {
      if (temBusca && b.scoreBusca !== a.scoreBusca) {
        return b.scoreBusca - a.scoreBusca;
      }
      const pA = codigosPriorizadosSet.has(a.codigo) ? 0 : 1;
      const pB = codigosPriorizadosSet.has(b.codigo) ? 0 : 1;
      if (pA !== pB) return pA - pB;

      if (a.ehObrigatoriaPendente !== b.ehObrigatoriaPendente) {
        return a.ehObrigatoriaPendente ? -1 : 1;
      }
      if (a.categoria !== b.categoria) {
        const peso: Record<CategoriaOferta, number> = {
          OBRIGATORIA: 0,
          OPTATIVA: 1,
          MODULO_LIVRE: 2,
        };
        return peso[a.categoria] - peso[b.categoria];
      }
      return a.codigo.localeCompare(b.codigo);
    });

    const totalTurmas = grupos.reduce((acc, g) => acc + g.turmas.length, 0);
    return {
      disciplinasAgrupadas: grupos,
      totalTurmasVisiveis: totalTurmas,
      totalOcultasPorFiltro: ocultas,
    };
  }, [
    todasOfertasEnriquecidas,
    busca,
    turnosPermitidos,
    apenasCompativeis,
    selectedIdsSet,
    selecionadasEnriquecidas,
    matriz,
    contextoAvaliacao,
    filtroDepartamento,
    filtroCategoria,
    apenasElegiveis,
    prioridades,
  ]);

  // Helpers de Prioridade por Professor
  const getProfessoresDaDisciplina = (codigo: string): string[] => {
    const lista = ofertasPorCodigo.get(codigo.toUpperCase()) ?? [];
    const seen = new Set<string>();
    const profs: string[] = [];
    for (const o of lista) {
      if (!seen.has(o.professor)) {
        seen.add(o.professor);
        profs.push(o.professor);
      }
    }
    return profs;
  };

  const getProfessorPriorityInfo = (codigo: string, professor: string) => {
    const entry = prioridades.find(
      (p) => p.codigo.toUpperCase() === codigo.toUpperCase()
    );
    if (!entry) return null;
    const isSelected = Boolean(entry.selectedProfs[professor]);
    const idx = entry.profOrder.indexOf(professor);
    const rating = entry.profRatings[professor] ?? 3;
    return {
      isSelected,
      rank: idx === -1 ? null : idx + 1,
      rating,
    };
  };

  const garantirPrioridadeMateria = (
    codigo: string,
    apenasProfessorInicial?: string
  ) => {
    const codUpper = codigo.toUpperCase();
    setPrioridades((prev) => {
      if (prev.some((p) => p.codigo.toUpperCase() === codUpper)) {
        return prev;
      }
      const profs = getProfessoresDaDisciplina(codUpper);
      const profOrder = apenasProfessorInicial
        ? [
            apenasProfessorInicial,
            ...profs.filter((p) => p !== apenasProfessorInicial),
          ]
        : profs;
      const selectedProfs: Record<string, boolean> = {};
      const profRatings: Record<string, number> = {};
      for (const p of profOrder) {
        selectedProfs[p] = apenasProfessorInicial ? p === apenasProfessorInicial : true;
        profRatings[p] =
          apenasProfessorInicial && p === apenasProfessorInicial ? 5 : 3;
      }
      const discMatriz = matriz.disciplinas[codUpper];
      const nome =
        discMatriz?.nome ??
        ofertasPorCodigo.get(codUpper)?.[0]?.nomeDisciplina ??
        codUpper;
      const weight: PesoPrioridadeMateria =
        discMatriz?.natureza === "OBRIGATORIA" ? 4 : 3;

      return [
        ...prev,
        {
          codigo: codUpper,
          nome,
          weight,
          profOrder,
          selectedProfs,
          profRatings,
          collapsed: false,
        },
      ];
    });
  };

  const toggleProfessorNaOtima = (codigo: string, professor: string) => {
    const codUpper = codigo.toUpperCase();
    setPrioridades((prev) => {
      const idx = prev.findIndex((p) => p.codigo.toUpperCase() === codUpper);
      if (idx === -1) {
        const profs = getProfessoresDaDisciplina(codUpper);
        const profOrder = [professor, ...profs.filter((p) => p !== professor)];
        const selectedProfs: Record<string, boolean> = {};
        const profRatings: Record<string, number> = {};
        for (const p of profOrder) {
          selectedProfs[p] = p === professor;
          profRatings[p] = p === professor ? 5 : 3;
        }
        const discMatriz = matriz.disciplinas[codUpper];
        const nome =
          discMatriz?.nome ??
          ofertasPorCodigo.get(codUpper)?.[0]?.nomeDisciplina ??
          codUpper;
        return [
          ...prev,
          {
            codigo: codUpper,
            nome,
            weight: discMatriz?.natureza === "OBRIGATORIA" ? 4 : 3,
            profOrder,
            selectedProfs,
            profRatings,
            collapsed: false,
          },
        ];
      }
      return prev.map((entry, i) => {
        if (i !== idx) return entry;
        const nextSel = { ...entry.selectedProfs };
        nextSel[professor] = !nextSel[professor];
        return { ...entry, selectedProfs: nextSel };
      });
    });
    setResultadoOtimizador(null);
  };

  const promoverProfessorTop1 = (codigo: string, professor: string) => {
    const codUpper = codigo.toUpperCase();
    setPrioridades((prev) => {
      const idx = prev.findIndex((p) => p.codigo.toUpperCase() === codUpper);
      const profsBase = getProfessoresDaDisciplina(codUpper);
      if (idx === -1) {
        const profOrder = [professor, ...profsBase.filter((p) => p !== professor)];
        const selectedProfs: Record<string, boolean> = {};
        const profRatings: Record<string, number> = {};
        for (const p of profOrder) {
          selectedProfs[p] = true;
          profRatings[p] = p === professor ? 5 : 3;
        }
        const discMatriz = matriz.disciplinas[codUpper];
        const nome =
          discMatriz?.nome ??
          ofertasPorCodigo.get(codUpper)?.[0]?.nomeDisciplina ??
          codUpper;
        return [
          ...prev,
          {
            codigo: codUpper,
            nome,
            weight: discMatriz?.natureza === "OBRIGATORIA" ? 4 : 3,
            profOrder,
            selectedProfs,
            profRatings,
            collapsed: false,
          },
        ];
      }
      return prev.map((entry, i) => {
        if (i !== idx) return entry;
        const novaOrdem = [
          professor,
          ...entry.profOrder.filter((p) => p !== professor),
        ];
        const nextSel = { ...entry.selectedProfs, [professor]: true };
        const nextRat = {
          ...entry.profRatings,
          [professor]: Math.max(4, entry.profRatings[professor] ?? 3),
        };
        return {
          ...entry,
          profOrder: novaOrdem,
          selectedProfs: nextSel,
          profRatings: nextRat,
        };
      });
    });
    setResultadoOtimizador(null);
    setFeedback(`${professor} definido(a) como 1ª preferência em ${codUpper}.`);
  };

  const importarDaGradeParaPrioridades = () => {
    for (const o of selecionadasEnriquecidas) {
      garantirPrioridadeMateria(o.codigoDisciplina);
    }
    setFeedback(
      `${selecionadasEnriquecidas.length} matéria(s) da grade atual sincronizada(s) em Prioridades.`
    );
  };

  const executarOtimizador = () => {
    const res = otimizarGradesPorPrioridade(prioridades, ofertasPorCodigo, {
      allowFallbackUnselected,
      turnosPermitidos,
      maxResults: 8,
    });
    setResultadoOtimizador(res);
    setOptimizerPreviewIds(
      res.solutions[0] ? res.solutions[0].offerings.map((o) => o.id) : null
    );
  };

  // Ações da grade principal
  const alternarTurma = (o: OfertaEnriquecida) => {
    setTurmasSelecionadas((prev) => {
      const mesmo = prev.some(
        (t) =>
          t.codigoDisciplina.toUpperCase() === o.codigoDisciplina &&
          t.turma === o.turma &&
          t.horarioSigaa === o.horarioSigaa &&
          t.professor === o.professor
      );
      if (mesmo) {
        return prev.filter(
          (t) =>
            !(
              t.codigoDisciplina.toUpperCase() === o.codigoDisciplina &&
              t.turma === o.turma &&
              t.horarioSigaa === o.horarioSigaa &&
              t.professor === o.professor
            )
        );
      }
      // Mantém apenas 1 turma por disciplina
      const semMesmaDisc = prev.filter(
        (t) => t.codigoDisciplina.toUpperCase() !== o.codigoDisciplina
      );
      return [...semMesmaDisc, o.turmaOriginal];
    });
    setOptimizerPreviewIds(null);
  };

  const trocarTurma = (oldId: string | null, nextOff: OfertaEnriquecida) => {
    setTurmasSelecionadas((prev) => {
      const filtrada = prev.filter((t) => {
        const tid = enriquecerTurma(t, matriz, creditosOptativasMap).id;
        if (oldId && tid === oldId) return false;
        return t.codigoDisciplina.toUpperCase() !== nextOff.codigoDisciplina;
      });
      return [...filtrada, nextOff.turmaOriginal];
    });
  };

  const manterEResolverConflitos = (keepId: string) => {
    const ref = ofertasPorId.get(keepId);
    if (!ref) return;
    setTurmasSelecionadas((prev) => {
      const filtrada = prev.filter((t) => {
        const enr =
          ofertasPorId.get(
            enriquecerTurma(t, matriz, creditosOptativasMap).id
          ) ?? enriquecerTurma(t, matriz, creditosOptativasMap);
        if (enr.id === ref.id) return false;
        if (enr.codigoDisciplina === ref.codigoDisciplina) return false;
        return !temConflitoOfertas(enr, ref);
      });
      return [...filtrada, ref.turmaOriginal];
    });
  };

  const toggleCompareTray = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const abrirComparadorConflitos = (customIds?: string[]) => {
    if (customIds && customIds.length > 0) {
      setCompareModalCustomIds(customIds);
    } else if (metricasGrade.conflictingIds.size > 0) {
      setCompareModalCustomIds(Array.from(metricasGrade.conflictingIds));
    } else if (compareIds.length > 0) {
      setCompareModalCustomIds(compareIds);
    } else {
      setCompareModalCustomIds(selecionadasEnriquecidas.map((s) => s.id));
    }
    setMostrarCompareModal(true);
  };

  const toggleTurno = (turno: TurnoSigaa) => {
    setTurnosPermitidos((prev) => {
      const proximo = { ...prev, [turno]: !prev[turno] };
      if (!proximo.M && !proximo.T && !proximo.N) {
        return prev;
      }
      return proximo;
    });
  };

  const toggleExpandirDisciplina = (codigo: string) => {
    const up = codigo.toUpperCase();
    setDisciplinasExpandidas((prev) => {
      const next = new Set(prev);
      if (next.has(up)) {
        next.delete(up);
      } else {
        next.add(up);
      }
      return next;
    });
  };

  const algumaVisivelExpandida = disciplinasAgrupadas.some((g) =>
    disciplinasExpandidas.has(g.codigo)
  );

  const toggleExpandirTudo = () => {
    if (algumaVisivelExpandida) {
      setDisciplinasExpandidas(new Set());
    } else {
      setDisciplinasExpandidas(
        new Set(disciplinasAgrupadas.slice(0, 80).map((g) => g.codigo))
      );
    }
  };

  // Importação de PDFs departamentais
  const handleImportarPdfs = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    setImportandoPdf(true);
    setFeedback(null);

    try {
      const [optCatalogo, snapPeriodo] = await Promise.all([
        carregarCatalogoOptativas().catch(() => null),
        carregarTurmasPeriodoSnapshot(periodo).catch(() => ({
          turmas: [],
          atualizadoEm: "",
        })),
      ]);

      const catalogoMap = new Map<string, CatalogoDisciplinaSimples>();
      for (const item of optCatalogo?.optativas ?? []) {
        catalogoMap.set(item.codigo.toUpperCase(), {
          codigo: item.codigo.toUpperCase(),
          nome: item.nome,
        });
      }
      for (const t of snapPeriodo.turmas) {
        const cod = t.codigoDisciplina.toUpperCase();
        if (!catalogoMap.has(cod)) {
          catalogoMap.set(cod, { codigo: cod, nome: t.nomeDisciplina });
        }
      }

      const novosRegistros: OfertaPdfImportada[] = [];
      let totalTurmasLidas = 0;
      let ultimoPeriodoDetectado: string | undefined;

      for (const file of files) {
        const paginas = await extrairPaginasDoPdf(file);
        const res = parseOfertaPdf(paginas, {
          disciplinasMatriz: matriz.disciplinas,
          catalogoGlobal: [...catalogoMap.values()],
          periodoFallback: periodo,
          nomeArquivo: file.name,
        });
        totalTurmasLidas += res.totalTurmas;
        if (res.periodoDetectado) {
          ultimoPeriodoDetectado = res.periodoDetectado;
        }
        novosRegistros.push({
          nomeArquivo: file.name,
          periodoDetectado: res.periodoDetectado,
          turmas: res.turmas,
        });
      }

      setOfertasPdf((prev) => {
        const novosNomes = new Set(novosRegistros.map((r) => r.nomeArquivo));
        return [
          ...prev.filter((r) => !novosNomes.has(r.nomeArquivo)),
          ...novosRegistros,
        ];
      });

      if (ultimoPeriodoDetectado && periodos.includes(ultimoPeriodoDetectado)) {
        setPeriodo(ultimoPeriodoDetectado);
      }

      setFeedback(
        `${files.length} PDF(s) processado(s) localmente: ${totalTurmasLidas} turma(s) adicionada(s).`
      );
    } catch (erro) {
      setFeedback(
        erro instanceof Error
          ? `Não foi possível ler o PDF de oferta: ${erro.message}`
          : "Erro inesperado ao processar o PDF de oferta."
      );
    } finally {
      setImportandoPdf(false);
      event.target.value = "";
    }
  };

  // Aplicar no Fluxograma / Exportar ICS
  const handleAplicarNoFluxograma = () => {
    if (selecionadasEnriquecidas.length === 0) return;
    const itens = selecionadasEnriquecidas.map((o) => {
      const discMatriz = matriz.disciplinas[o.codigoDisciplina];
      return {
        codigo: o.codigoDisciplina,
        nomeManual: discMatriz ? undefined : o.nomeDisciplina,
        creditos: o.creditos,
        mencao: "PLANEJADA" as const,
        horarioSigaa: o.horarioSigaa || undefined,
        turma: o.turma,
        categoriaAlvo: (discMatriz?.natureza === "OPTATIVA"
          ? "OPTATIVA"
          : discMatriz
            ? "OBRIGATORIA"
            : "MODULO_LIVRE") as "OBRIGATORIA" | "OPTATIVA" | "MODULO_LIVRE",
      };
    });
    const destino = aplicarGradeProximoSemestre(periodo, itens);
    setFeedback(`Grade aplicada ao semestre ${destino} no seu fluxograma!`);
    onAppliedToFlowchart?.();
  };

  const handleExportarIcs = () => {
    if (selecionadasEnriquecidas.length === 0) return;
    const ics = gerarCalendarioIcs(
      selecionadasEnriquecidas.map((o) => ({
        codigo: o.codigoDisciplina,
        nome: o.nomeDisciplina,
        turma: o.turma,
        local: o.local,
        horarioSigaa: o.horarioSigaa,
      })),
      { nomeCalendario: `Grade UnB ${periodo}` }
    );
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `grade-unb-${periodo}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback("Calendário .ics exportado com sucesso!");
  };

  // Previews na grade visual
  const hoverPreviewOffering = hoverPreviewId
    ? ofertasPorId.get(hoverPreviewId) ?? null
    : null;
  const comparePreviewOfferings = useMemo(
    () =>
      compareIds
        .map((id) => ofertasPorId.get(id))
        .filter((o): o is OfertaEnriquecida => Boolean(o)),
    [compareIds, ofertasPorId]
  );
  const optimizerPreviewOfferings = useMemo(
    () =>
      (optimizerPreviewIds ?? [])
        .map((id) => ofertasPorId.get(id))
        .filter((o): o is OfertaEnriquecida => Boolean(o)),
    [optimizerPreviewIds, ofertasPorId]
  );

  // Handlers de Grades Salvas
  const proximoNomeGrade = (prefixo = "Grade") => {
    const existentes = new Set(gradesSalvas.map((g) => g.nome.toLowerCase()));
    let n = gradesSalvas.length + 1;
    while (existentes.has(`${prefixo} ${n}`.toLowerCase())) n += 1;
    return `${prefixo} ${n}`;
  };

  const confirmarSalvarGrade = (nome: string) => {
    if (!saveModalAlvo) return;
    const nova: GradeSalva = {
      id: `SAVED-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      nome,
      periodo,
      turmas: saveModalAlvo.turmas.map((o) => o.turmaOriginal),
      criadaEm: Date.now(),
    };
    setGradesSalvas((prev) => [...prev, nova]);
    setSaveModalAlvo(null);
    setFeedback(`Grade "${nova.nome}" salva com sucesso!`);
  };

  const prioritiesSharedProps = {
    prioridades,
    disciplinasDisponiveis: disciplinasDisponiveisLista,
    ofertasPorCodigo,
    allowFallbackUnselected,
    onChangeAllowFallback: setAllowFallbackUnselected,
    resultado: resultadoOtimizador,
    previewIds: optimizerPreviewIds,
    onAddSubject: (cod: string) => garantirPrioridadeMateria(cod),
    onImportFromGrid: importarDaGradeParaPrioridades,
    canImportFromGrid: selecionadasEnriquecidas.length > 0,
    onRemoveSubject: (cod: string) => {
      setPrioridades((prev) =>
        prev.filter((p) => p.codigo.toUpperCase() !== cod.toUpperCase())
      );
      setResultadoOtimizador(null);
    },
    onMoveSubject: (index: number, delta: -1 | 1) => {
      setPrioridades((prev) => {
        const alvo = index + delta;
        if (alvo < 0 || alvo >= prev.length) return prev;
        const copia = [...prev];
        const [movida] = copia.splice(index, 1);
        copia.splice(alvo, 0, movida);
        return copia;
      });
      setResultadoOtimizador(null);
    },
    onChangeWeight: (cod: string, weight: PesoPrioridadeMateria) => {
      setPrioridades((prev) =>
        prev.map((p) =>
          p.codigo.toUpperCase() === cod.toUpperCase() ? { ...p, weight } : p
        )
      );
      setResultadoOtimizador(null);
    },
    onToggleCollapse: (cod: string) => {
      setPrioridades((prev) =>
        prev.map((p) =>
          p.codigo.toUpperCase() === cod.toUpperCase()
            ? { ...p, collapsed: !p.collapsed }
            : p
        )
      );
    },
    onToggleSelectAllProfs: (cod: string, selectAll: boolean) => {
      setPrioridades((prev) =>
        prev.map((p) => {
          if (p.codigo.toUpperCase() !== cod.toUpperCase()) return p;
          const nextSel: Record<string, boolean> = {};
          if (selectAll) {
            for (const prof of p.profOrder) nextSel[prof] = true;
          }
          return { ...p, selectedProfs: nextSel };
        })
      );
      setResultadoOtimizador(null);
    },
    onToggleProf: (cod: string, prof: string) => {
      setPrioridades((prev) =>
        prev.map((p) => {
          if (p.codigo.toUpperCase() !== cod.toUpperCase()) return p;
          return {
            ...p,
            selectedProfs: {
              ...p.selectedProfs,
              [prof]: !p.selectedProfs[prof],
            },
          };
        })
      );
      setResultadoOtimizador(null);
    },
    onMoveProf: (cod: string, prof: string, delta: -1 | 1) => {
      setPrioridades((prev) =>
        prev.map((p) => {
          if (p.codigo.toUpperCase() !== cod.toUpperCase()) return p;
          const idx = p.profOrder.indexOf(prof);
          const alvo = idx + delta;
          if (idx === -1 || alvo < 0 || alvo >= p.profOrder.length) return p;
          const next = [...p.profOrder];
          const [mov] = next.splice(idx, 1);
          next.splice(alvo, 0, mov);
          return { ...p, profOrder: next };
        })
      );
      setResultadoOtimizador(null);
    },
    onRateProf: (cod: string, prof: string, rating: number) => {
      setPrioridades((prev) =>
        prev.map((p) =>
          p.codigo.toUpperCase() === cod.toUpperCase()
            ? {
                ...p,
                profRatings: { ...p.profRatings, [prof]: rating },
              }
            : p
        )
      );
      setResultadoOtimizador(null);
    },
    onRunOptimizer: executarOtimizador,
    onTogglePreviewSolution: (sol: SolucaoGradeOtima) => {
      const sigSol = sol.offerings
        .map((o) => o.id)
        .sort()
        .join("|");
      const sigAtual = (optimizerPreviewIds ?? []).slice().sort().join("|");
      setOptimizerPreviewIds(
        sigAtual === sigSol ? null : sol.offerings.map((o) => o.id)
      );
    },
    onClearPreview: () => setOptimizerPreviewIds(null),
    onApplySolution: (sol: SolucaoGradeOtima) => {
      setTurmasSelecionadas(sol.offerings.map((o) => o.turmaOriginal));
      setOptimizerPreviewIds(null);
      setMostrarPrioridadesModal(false);
      setFeedback(`Grade Ótima aplicada (${sol.offerings.length} disciplinas).`);
    },
    onSaveSolution: (sol: SolucaoGradeOtima, idx: number) => {
      setSaveModalAlvo({
        turmas: sol.offerings,
        nomeSugerido: proximoNomeGrade(`Grade Ótima #${idx + 1}`),
      });
    },
  };

  // Render de card individual de turma ofertada
  const renderCardTurma = (o: OfertaEnriquecida, ocultarNomeProf = false) => {
    const isSel = selectedIdsSet.has(o.id);
    const isTray = compareIdsSet.has(o.id);
    const confs = isSel
      ? []
      : selecionadasEnriquecidas.filter((sel) => temConflitoOfertas(o, sel));
    const hasConf = confs.length > 0;
    const prio = getProfessorPriorityInfo(o.codigoDisciplina, o.professor);
    const isOptSel = Boolean(prio?.isSelected);

    return (
      <div
        key={o.id}
        onMouseEnter={() => setHoverPreviewId(o.id)}
        onMouseLeave={() =>
          setHoverPreviewId((prev) => (prev === o.id ? null : prev))
        }
        className={`space-y-1.5 rounded-lg border p-2.5 text-xs transition ${
          isSel
            ? "border-sky-500/70 bg-sky-950/35"
            : hasConf
              ? "border-rose-500/35 bg-rose-950/15"
              : "border-slate-800 bg-slate-900/75 hover:border-slate-700"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {!ocultarNomeProf ? (
              <span className="font-semibold text-slate-100">{o.professor}</span>
            ) : (
              <span className="font-medium text-slate-300">Horário ofertado</span>
            )}
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
              Turma {o.turma}
            </span>
            {prio && !ocultarNomeProf && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  prio.isSelected
                    ? "bg-amber-500/15 text-amber-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {prio.isSelected ? `★${prio.rank}º (${prio.rating}★)` : "Não sel."}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {o.origemPdf && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                PDF
              </span>
            )}
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
              {o.creditos} cr
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-mono font-semibold text-sky-300">{o.horarioSigaa}</span>
          <span className="text-slate-300">{o.humanReadable}</span>
          {o.local && <span className="text-slate-400">({o.local})</span>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          {isSel ? (
            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
              ✓ Na grade
            </span>
          ) : hasConf ? (
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
              ⚠ Conflita: {confs[0].codigoDisciplina}
              {confs.length > 1 ? ` +${confs.length - 1}` : ""}
            </span>
          ) : (
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
              Horário livre
            </span>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {!ocultarNomeProf && o.professor !== "A definir" && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    toggleProfessorNaOtima(o.codigoDisciplina, o.professor)
                  }
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                    isOptSel
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-slate-700 text-slate-300 hover:border-sky-500"
                  }`}
                  title="Incluir/remover professor na geração de grade ótima"
                >
                  {isOptSel ? "✓ Na Ótima" : "+ Ótima"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    promoverProfessorTop1(o.codigoDisciplina, o.professor)
                  }
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-amber-300 hover:border-amber-400"
                  title="Definir como 1º professor desejado nesta matéria"
                >
                  ★ 1º
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => toggleCompareTray(o.id)}
              className={`rounded border px-1.5 py-0.5 text-[10px] ${
                isTray
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-slate-700 text-slate-300 hover:border-sky-500"
              }`}
            >
              {hasConf ? "Comparar" : isTray ? "Bandeja ✓" : "Comparar"}
            </button>

            <button
              type="button"
              onClick={() => alternarTurma(o)}
              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                isSel
                  ? "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  : "bg-sky-600 text-white hover:bg-sky-500"
              }`}
            >
              {isSel ? "Remover" : "+ Adicionar"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e barra principal de ferramentas */}
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Planejador de Grade do Próximo Semestre ({periodo})
              </h2>
              <p className="text-xs text-slate-400">
                Catálogo inteligente, grade visual semanal, comparador de conflitos,
                prioridades por professor e grades salvas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SectionHelpButton secao="PROXIMO_SEMESTRE" />
            <button
              type="button"
              onClick={() => setMostrarLegendaModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60"
            >
              <Clock className="h-3.5 w-3.5 text-sky-400" />
              Legenda
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              multiple
              onChange={handleImportarPdfs}
              className="hidden"
            />
            <button
              type="button"
              disabled={importandoPdf}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-60"
            >
              {importandoPdf ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              {importandoPdf ? "Lendo PDF..." : "Importar PDF(s) de Oferta"}
            </button>

            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                origem === "API_SUAGRADE"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-800/70 text-slate-300"
              }`}
            >
              {origem === "API_SUAGRADE"
                ? "Sua Grade UnB (Tempo Real)"
                : "Base Local de Oferta"}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200/90">
          Aviso: as turmas carregadas automaticamente utilizam os dados da API{" "}
          <strong>Sua Grade UnB</strong>, que podem estar defasados ou incompletos caso todas
          as ofertas do período ainda não tenham sido fechadas. Caso falte alguma matéria,
          importe o PDF oficial do departamento ao lado.
        </div>

        {ofertasPdf.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-950/20 px-3 py-2 text-xs">
            <span className="font-semibold text-sky-300">PDFs importados:</span>
            {ofertasPdf.map((arq) => (
              <span
                key={arq.nomeArquivo}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-200"
              >
                {arq.nomeArquivo} ({arq.turmas.length})
                <button
                  type="button"
                  onClick={() =>
                    setOfertasPdf((prev) =>
                      prev.filter((item) => item.nomeArquivo !== arq.nomeArquivo)
                    )
                  }
                  aria-label={`Remover ${arq.nomeArquivo}`}
                  className="text-slate-400 hover:text-rose-300"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => {
                setOfertasPdf([]);
                setApenasPdfsImportados(false);
              }}
              className="ml-auto text-[11px] text-slate-400 hover:text-rose-300"
            >
              Limpar PDFs
            </button>
          </div>
        )}

        {/* Faixa de métricas e ações rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-slate-300">
              Turmas: <strong className="text-slate-100">{metricasGrade.classCount}</strong>
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-slate-300">
              Créditos: <strong className="text-slate-100">{metricasGrade.credits}</strong>
            </span>
            <button
              type="button"
              onClick={() => abrirComparadorConflitos()}
              className={`rounded-full border px-3 py-1 font-medium transition ${
                metricasGrade.conflictCount > 0
                  ? "border-rose-500/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600"
              }`}
              title="Clique para abrir o Comparador de Conflitos"
            >
              Conflitos: <strong>{metricasGrade.conflictCount}</strong>
            </button>
            {metricasGrade.classCount > 0 && (
              <span className="hidden text-[11px] text-slate-400 xl:inline">
                Livres (Seg–Sex):{" "}
                <strong className="text-emerald-300">
                  {metricasGrade.freeDaysLabels.join(", ") || "Nenhum"}
                </strong>{" "}
                · Janelas:{" "}
                <strong className="text-slate-200">
                  {metricasGrade.gapMinutes > 0
                    ? `${Math.floor(metricasGrade.gapMinutes / 60)}h${String(
                        metricasGrade.gapMinutes % 60
                      ).padStart(2, "0")}`
                    : "0min"}
                </strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={selecionadasEnriquecidas.length === 0}
              onClick={() =>
                setSaveModalAlvo({
                  turmas: selecionadasEnriquecidas,
                  nomeSugerido: proximoNomeGrade("Grade"),
                })
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500 disabled:opacity-45"
            >
              <Bookmark className="h-3.5 w-3.5 text-sky-400" />
              Salvar Grade
            </button>
            <button
              type="button"
              onClick={() => setMostrarGradesSalvasModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500"
            >
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              Grades Salvas ({gradesSalvas.length})
            </button>
            <button
              type="button"
              onClick={() => abrirComparadorConflitos()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/60"
            >
              <Scale className="h-3.5 w-3.5 text-amber-400" />
              Comparar Conflitos
            </button>
            <button
              type="button"
              onClick={() => setMostrarPrioridadesModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Prioridades &amp; Grade Ótima
            </button>
            <button
              type="button"
              disabled={turmasSelecionadas.length === 0}
              onClick={() => {
                setTurmasSelecionadas([]);
                setOptimizerPreviewIds(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar
            </button>
          </div>
        </div>

        {feedback && (
          <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            {feedback}
          </p>
        )}
      </section>

      {/* Layout principal em 2 colunas: Painel lateral (5 cols) + Grade Visual (7 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* PAINEL ESQUERDO */}
        <aside className="flex flex-col space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
          {/* Sub-abas laterais */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
            <button
              type="button"
              onClick={() => setAbaLateral("CATALOGO")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 font-semibold transition ${
                abaLateral === "CATALOGO"
                  ? "bg-sky-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => setAbaLateral("NA_GRADE")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 font-semibold transition ${
                abaLateral === "NA_GRADE"
                  ? "bg-sky-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              Na Grade ({metricasGrade.classCount})
            </button>
            <button
              type="button"
              onClick={() => setAbaLateral("PRIORIDADES")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 font-semibold transition ${
                abaLateral === "PRIORIDADES"
                  ? "bg-sky-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              Prioridades ({prioridades.length})
            </button>
          </div>

          {abaLateral === "CATALOGO" && (
            <>
              <div className="space-y-2.5 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar matéria, código, prof ou horário (ex: 516, 35M12)..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    {busca && (
                      <button
                        type="button"
                        onClick={() => setBusca("")}
                        aria-label="Limpar busca"
                        className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={periodo}
                    onChange={(e) => setPeriodo(e.target.value)}
                    aria-label="Período da oferta"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                  >
                    {periodos.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={filtroCategoria}
                    onChange={(e) =>
                      setFiltroCategoria(e.target.value as FiltroCategoriaOferta)
                    }
                    aria-label="Filtrar por categoria na matriz"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="TODAS">Categoria: Todas</option>
                    <option value="OBRIGATORIA">Obrigatórias do curso</option>
                    <option value="OPTATIVA">Optativas do curso</option>
                    <option value="MODULO_LIVRE">Módulo Livre / Outros</option>
                  </select>

                  <select
                    value={filtroDepartamento}
                    onChange={(e) => setFiltroDepartamento(e.target.value)}
                    aria-label="Filtrar por departamento"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="TODOS">
                      Depto: Todos ({departamentosDisponiveis.length})
                    </option>
                    {departamentosDisponiveis.map((dep) => (
                      <option key={dep.sigla} value={dep.sigla}>
                        {dep.sigla} ({dep.total})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Turnos:</span>
                    {(
                      [
                        { id: "M", label: "Manhã" },
                        { id: "T", label: "Tarde" },
                        { id: "N", label: "Noite" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTurno(t.id)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                          turnosPermitidos[t.id]
                            ? "border-sky-500/60 bg-sky-500/20 text-sky-200"
                            : "border-slate-800 bg-slate-950 text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={apenasElegiveis}
                      onChange={(e) => setApenasElegiveis(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                    />
                    Apenas elegíveis
                  </label>

                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={apenasCompativeis}
                      onChange={(e) => setApenasCompativeis(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                    />
                    Sem conflito com a grade
                  </label>

                  {ofertasPdf.length > 0 && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-sky-300">
                      <input
                        type="checkbox"
                        checked={apenasPdfsImportados}
                        onChange={(e) => setApenasPdfsImportados(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                      />
                      Só PDFs
                    </label>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {disciplinasAgrupadas.length} matéria(s) · {totalTurmasVisiveis} turma(s)
                </span>
                {disciplinasAgrupadas.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandirTudo}
                    className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-500"
                  >
                    {algumaVisivelExpandida ? "Recolher tudo" : "Expandir tudo"}
                  </button>
                )}
              </div>

              {totalOcultasPorFiltro > 0 &&
                (busca.trim().length > 0 || disciplinasAgrupadas.length === 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    <span>
                      {totalOcultasPorFiltro} disciplina(s) ocultas pelos filtros atuais.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setApenasElegiveis(false);
                        setApenasCompativeis(false);
                        setFiltroCategoria("TODAS");
                        setFiltroDepartamento("TODOS");
                      }}
                      className="shrink-0 rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/30"
                    >
                      Mostrar todas
                    </button>
                  </div>
                )}

              {carregando ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Consultando oferta...
                </div>
              ) : disciplinasAgrupadas.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Nenhuma turma encontrada para os filtros atuais. Experimente ajustar os
                  turnos, desmarcar os filtros ou importar um PDF de oferta.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-slate-400">
                    Arraste para cima ou para baixo com o mouse (ou deslize no celular).
                  </p>
                  <div
                    ref={ofertaVerticalRef}
                    {...ofertaVerticalDragHandlers}
                    className={`vertical-drag-scroll max-h-[600px] space-y-2 overflow-y-auto pr-1 ${
                      isDraggingOfertaVertical
                        ? "cursor-grabbing select-none"
                        : "cursor-grab"
                    }`}
                  >
                    {disciplinasAgrupadas.slice(0, 80).map((grupo) => {
                      const expandida = disciplinasExpandidas.has(grupo.codigo);
                      const turmaEscolhida = selecionadasEnriquecidas.find(
                        (t) => t.codigoDisciplina === grupo.codigo
                      );
                      const jaPriorizada = prioridades.some(
                        (p) => p.codigo.toUpperCase() === grupo.codigo
                      );
                      const discMatriz = matriz.disciplinas[grupo.codigo];
                      const regraSazonal = formatarRegraOfertaSazonal(grupo.codigo);

                      // Agrupa por professor quando expandida
                      const porProfessor = useMemoOrDirect(grupo.turmas, expandida, (a, b) => {
                        const pa = getProfessorPriorityInfo(grupo.codigo, a);
                        const pb = getProfessorPriorityInfo(grupo.codigo, b);
                        if (pa && pb) {
                          if (pa.isSelected !== pb.isSelected) return pa.isSelected ? -1 : 1;
                          return (pa.rank ?? 999) - (pb.rank ?? 999);
                        }
                        return a.localeCompare(b);
                      });

                      return (
                        <div
                          key={grupo.codigo}
                          className={`rounded-xl border text-xs transition ${
                            turmaEscolhida
                              ? "border-sky-500/50 bg-slate-950"
                              : "border-slate-800 bg-slate-950/80"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 p-2.5">
                            <button
                              type="button"
                              onClick={() => toggleExpandirDisciplina(grupo.codigo)}
                              aria-expanded={expandida}
                              className="flex min-w-0 flex-1 items-start gap-2 text-left"
                            >
                              {expandida ? (
                                <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                              ) : (
                                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="font-mono font-bold text-slate-100">
                                    {grupo.codigo}
                                  </span>
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                    {grupo.creditos} cr
                                  </span>
                                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                                    {grupo.turmas.length}{" "}
                                    {grupo.turmas.length === 1 ? "turma" : "turmas"}
                                  </span>
                                  {grupo.categoria === "OBRIGATORIA" && (
                                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
                                      Obrig.{discMatriz?.semestreSugerido ? ` ${discMatriz.semestreSugerido}º` : ""}
                                    </span>
                                  )}
                                  {grupo.categoria === "OPTATIVA" && (
                                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-300">
                                      Optativa
                                    </span>
                                  )}
                                  {grupo.status === "ELEGIVEL" && (
                                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                      Elegível
                                    </span>
                                  )}
                                  {grupo.status === "JA_CURSADA" && (
                                    <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300">
                                      Já cursada
                                    </span>
                                  )}
                                  {grupo.status === "BLOQUEADA" && (
                                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                                      Falta pré-req
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate font-medium text-slate-200">
                                  {grupo.nome}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => garantirPrioridadeMateria(grupo.codigo)}
                              className={`shrink-0 rounded-md border px-2 py-1 text-[10px] font-semibold transition ${
                                jaPriorizada
                                  ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50"
                              }`}
                              title="Adicionar à aba de Prioridades para montar grade ótima"
                            >
                              {jaPriorizada ? "★ Priorizada" : "★ Priorizar"}
                            </button>
                          </div>

                          {expandida && (
                            <div className="space-y-2 border-t border-slate-800/80 px-2.5 pb-2.5 pt-2">
                              {grupo.motivoBloqueio && (
                                <p className="text-[11px] text-rose-300/90">
                                  Pré-req.: {grupo.motivoBloqueio}
                                </p>
                              )}
                              {regraSazonal && (
                                <p className="text-[11px] text-sky-300">{regraSazonal}</p>
                              )}

                              {porProfessor.map((pg) => {
                                if (pg.turmas.length === 1) {
                                  return renderCardTurma(pg.turmas[0], false);
                                }

                                const profKey = `${grupo.codigo}||${pg.professor}`;
                                const profRecolhido = professoresRecolhidos.has(profKey);
                                const prio = getProfessorPriorityInfo(
                                  grupo.codigo,
                                  pg.professor
                                );
                                const isOptSel = Boolean(prio?.isSelected);
                                const temNaGrade = pg.turmas.some((t) =>
                                  selectedIdsSet.has(t.id)
                                );

                                return (
                                  <div
                                    key={profKey}
                                    className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900/50"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setProfessoresRecolhidos((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(profKey)) next.delete(profKey);
                                            else next.add(profKey);
                                            return next;
                                          })
                                        }
                                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                      >
                                        {profRecolhido ? (
                                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                        )}
                                        <span className="truncate font-semibold text-slate-100">
                                          {pg.professor}
                                        </span>
                                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                          {pg.turmas.length} horários
                                        </span>
                                        {temNaGrade && (
                                          <span
                                            className="h-2 w-2 rounded-full bg-sky-400"
                                            title="Possui turma na grade"
                                          />
                                        )}
                                      </button>

                                      <div className="flex items-center gap-1">
                                        {pg.professor !== "A definir" && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                toggleProfessorNaOtima(
                                                  grupo.codigo,
                                                  pg.professor
                                                )
                                              }
                                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                                isOptSel
                                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                                  : "border-slate-700 text-slate-300 hover:border-sky-500"
                                              }`}
                                            >
                                              {isOptSel ? "✓ Na Ótima" : "+ Ótima"}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                promoverProfessorTop1(
                                                  grupo.codigo,
                                                  pg.professor
                                                )
                                              }
                                              className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-amber-300 hover:border-amber-400"
                                            >
                                              ★ 1º
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {!profRecolhido && (
                                      <div className="space-y-1.5 p-2">
                                        {pg.turmas.map((t) => renderCardTurma(t, true))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {disciplinasAgrupadas.length > 80 && (
                      <p className="py-2 text-center text-[11px] text-slate-400">
                        Exibindo 80 de {disciplinasAgrupadas.length} disciplinas. Refine a
                        busca acima para filtrar outras matérias.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {abaLateral === "NA_GRADE" && (
            <div className="space-y-3 text-xs">
              {selecionadasEnriquecidas.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-slate-400">
                  Nenhuma turma na grade ainda. Adicione turmas no{" "}
                  <strong className="text-sky-300">Catálogo</strong> ou gere uma{" "}
                  <strong className="text-indigo-300">Grade Ótima</strong> em Prioridades.
                </div>
              ) : (
                <div className="max-h-[640px] space-y-2.5 overflow-y-auto pr-1">
                  {selecionadasEnriquecidas.map((o) => {
                    const confs = selecionadasEnriquecidas
                      .filter((sel) => sel.id !== o.id)
                      .map((sel) => ({
                        other: sel,
                        ovs: obterSobreposicoes(o, sel),
                      }))
                      .filter((c) => c.ovs.length > 0);
                    const outrasGrade = selecionadasEnriquecidas.filter(
                      (s) => s.id !== o.id
                    );
                    const altsLivres = (ofertasPorCodigo.get(o.codigoDisciplina) ?? []).filter(
                      (alt) =>
                        alt.id !== o.id &&
                        !outrasGrade.some((sel) => temConflitoOfertas(alt, sel))
                    );

                    return (
                      <div
                        key={o.id}
                        className={`space-y-2 rounded-xl border p-3 ${
                          confs.length > 0
                            ? "border-rose-500/50 bg-rose-950/20"
                            : "border-slate-800 bg-slate-950/80"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-100">
                                {o.codigoDisciplina} · T{o.turma}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {o.creditos} cr
                              </span>
                            </div>
                            <div className="mt-0.5 font-semibold text-slate-100">
                              {o.nomeDisciplina}
                            </div>
                            <div className="text-[11px] text-slate-400">{o.professor}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => alternarTurma(o)}
                            className="rounded border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/15"
                          >
                            Remover
                          </button>
                        </div>

                        <div className="text-[11px]">
                          <span className="font-mono font-semibold text-sky-300">
                            {o.horarioSigaa}
                          </span>{" "}
                          <span className="text-slate-300">· {o.humanReadable}</span>
                        </div>

                        {confs.length > 0 && (
                          <div className="rounded bg-rose-500/15 px-2 py-1 text-[11px] text-rose-200">
                            ⚠ Conflita com:{" "}
                            {confs
                              .map(
                                (c) =>
                                  `${c.other.codigoDisciplina} (${c.ovs
                                    .map((x) => x.label)
                                    .join(", ")})`
                              )
                              .join(" · ")}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => abrirComparadorConflitos([o.id])}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-500"
                          >
                            {confs.length > 0
                              ? `Resolver conflito (${altsLivres.length} alt. livres)`
                              : `Ver alternativas (${altsLivres.length} livres)`}
                          </button>
                          {o.professor !== "A definir" && (
                            <button
                              type="button"
                              onClick={() =>
                                promoverProfessorTop1(o.codigoDisciplina, o.professor)
                              }
                              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-amber-300 hover:border-amber-400"
                            >
                              ★ Definir prof. 1º
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {abaLateral === "PRIORIDADES" && (
            <PrioritiesPanel
              {...prioritiesSharedProps}
              onOpenWideModal={() => setMostrarPrioridadesModal(true)}
            />
          )}
        </aside>

        {/* PAINEL DIREITO: GRADE VISUAL SEMANAL */}
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
          {metricasGrade.conflictCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>
                  <strong>{metricasGrade.conflictCount} conflito(s) de horário</strong> na
                  grade atual.
                </span>
              </div>
              <button
                type="button"
                onClick={() => abrirComparadorConflitos()}
                className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
              >
                Comparar &amp; Resolver Conflitos
              </button>
            </div>
          )}

          {compareIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="text-amber-200">Bandeja de Comparação:</strong>
                {comparePreviewOfferings.map((o) => (
                  <span
                    key={o.id}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-slate-900 px-2 py-0.5 text-[11px] text-amber-100"
                  >
                    {o.codigoDisciplina} · {o.professor.split(" ")[0]} ({o.horarioSigaa})
                    <button
                      type="button"
                      onClick={() => toggleCompareTray(o.id)}
                      aria-label={`Remover ${o.codigoDisciplina} da comparação`}
                      className="text-amber-300 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => abrirComparadorConflitos(compareIds)}
                  className="rounded border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                >
                  Comparar lado a lado
                </button>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  Limpar
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Grade Semanal Montada ({metricasGrade.classCount} turmas ·{" "}
                {metricasGrade.credits} créditos)
              </h3>
              <p className="text-[11px] text-slate-400">
                Passe o mouse em uma turma do catálogo para pré-visualizar; clique em um
                bloco da grade para comparar/trocar ou arraste horizontalmente.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={turmasSelecionadas.length === 0}
                onClick={handleExportarIcs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar .ics
              </button>
              <button
                type="button"
                disabled={turmasSelecionadas.length === 0}
                onClick={handleAplicarNoFluxograma}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Aplicar ao Fluxograma ({periodo})
              </button>
            </div>
          </div>

          <VisualTimetable
            selected={selecionadasEnriquecidas}
            hoverPreview={hoverPreviewOffering}
            comparePreview={comparePreviewOfferings}
            optimizerPreview={optimizerPreviewOfferings}
            getProfessorBadge={getProfessorPriorityInfo}
            onClickOffering={(off) => abrirComparadorConflitos([off.id])}
          />
        </section>
      </div>

      {/* Modais */}
      {mostrarPrioridadesModal && (
        <PrioritiesModal
          {...prioritiesSharedProps}
          onClose={() => setMostrarPrioridadesModal(false)}
        />
      )}

      {mostrarCompareModal && (
        <ConflictCompareModal
          compareIds={compareModalCustomIds ?? []}
          selectedOfferings={selecionadasEnriquecidas}
          ofertasPorId={ofertasPorId}
          ofertasPorCodigo={ofertasPorCodigo}
          getProfessorBadge={getProfessorPriorityInfo}
          onKeepAndResolve={manterEResolverConflitos}
          onAddOffering={(off) => alternarTurma(off)}
          onRemoveOffering={(id) => {
            const off = ofertasPorId.get(id);
            if (off) alternarTurma(off);
          }}
          onSwapOffering={trocarTurma}
          onClose={() => setMostrarCompareModal(false)}
        />
      )}

      {saveModalAlvo && (
        <SaveScheduleModal
          nomeSugerido={saveModalAlvo.nomeSugerido}
          ofertas={saveModalAlvo.turmas}
          onConfirm={confirmarSalvarGrade}
          onClose={() => setSaveModalAlvo(null)}
        />
      )}

      {mostrarGradesSalvasModal && (
        <SavedSchedulesModal
          gradesSalvas={gradesSalvas}
          matriz={matriz}
          canSaveCurrent={selecionadasEnriquecidas.length > 0}
          onSaveCurrent={() => {
            setMostrarGradesSalvasModal(false);
            setSaveModalAlvo({
              turmas: selecionadasEnriquecidas,
              nomeSugerido: proximoNomeGrade("Grade"),
            });
          }}
          onLoadGrade={(grade) => {
            setTurmasSelecionadas(grade.turmas);
            setOptimizerPreviewIds(null);
            setFeedback(`Grade "${grade.nome}" carregada na grade principal.`);
          }}
          onRenameGrade={(id, novoNome) =>
            setGradesSalvas((prev) =>
              prev.map((g) => (g.id === id ? { ...g, nome: novoNome } : g))
            )
          }
          onDuplicateGrade={(id) => {
            const orig = gradesSalvas.find((g) => g.id === id);
            if (!orig) return;
            setGradesSalvas((prev) => [
              ...prev,
              {
                ...orig,
                id: `SAVED-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
                nome: `${orig.nome} (Cópia)`,
                criadaEm: Date.now(),
              },
            ]);
          }}
          onDeleteGrade={(id) =>
            setGradesSalvas((prev) => prev.filter((g) => g.id !== id))
          }
          onClose={() => setMostrarGradesSalvasModal(false)}
        />
      )}

      {mostrarLegendaModal && (
        <ScheduleLegendModal onClose={() => setMostrarLegendaModal(false)} />
      )}
    </div>
  );
}

function useMemoOrDirect(
  turmas: OfertaEnriquecida[],
  expandida: boolean,
  compareProf: (a: string, b: string) => number
): { professor: string; turmas: OfertaEnriquecida[] }[] {
  if (!expandida) return [];
  const mapa = new Map<string, OfertaEnriquecida[]>();
  for (const t of turmas) {
    const arr = mapa.get(t.professor) ?? [];
    arr.push(t);
    mapa.set(t.professor, arr);
  }
  return Array.from(mapa.entries())
    .sort(([a], [b]) => compareProf(a, b))
    .map(([professor, lista]) => ({ professor, turmas: lista }));
}
