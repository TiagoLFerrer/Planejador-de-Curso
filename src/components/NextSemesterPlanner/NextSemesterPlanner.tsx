import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  chaveDeduplicacaoItem,
  MENCOES_APROVADAS,
  registrarCodigosDoItem,
} from "../../core/curriculum/graph";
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
  decodificarHorarioSigaa,
  detectarConflitosGrade,
  DIAS_SIGAA,
  gerarCombinacoesOtimas,
  SLOTS_ORDENADOS_UNB,
  turmaCompativelComTurnos,
  type CombinacaoOtima,
  type TurnoSigaa,
} from "../../core/schedule/sigaaTime";
import { carregarCatalogoOptativas } from "../../services/catalogService";
import {
  buscarOferta,
  buscarPeriodosOferta,
  carregarTurmasPeriodoSnapshot,
  filtrarTurmasPorTermo,
} from "../../services/suagrade/suaGradeClient";
import { useHorizontalDragScroll } from "../../hooks/useHorizontalDragScroll";
import { useVerticalDragScroll } from "../../hooks/useVerticalDragScroll";
import { usePlanStore } from "../../store/usePlanStore";
import { SectionHelpButton } from "../HelpModal";
import type {
  ExpressaoLogica,
  MatrizCurricular,
  TurmaOferta,
} from "../../types/curriculum";

interface OfertaPdfImportada {
  nomeArquivo: string;
  periodoDetectado?: string;
  turmas: TurmaOferta[];
}

const STORAGE_KEY_OFERTAS_PDF = "unb-grade-planner:ofertas-pdf:v1";

function lerOfertasPdfSalvas(): OfertaPdfImportada[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_OFERTAS_PDF);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfertaPdfImportada[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function salvarOfertasPdf(lista: OfertaPdfImportada[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_OFERTAS_PDF, JSON.stringify(lista));
  } catch {
    // Ignora falha de quota em modo privado
  }
}

interface NextSemesterPlannerProps {
  matriz: MatrizCurricular;
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
  onAppliedToFlowchart?: () => void;
}

type StatusElegibilidade = "ELEGIVEL" | "JA_CURSADA" | "BLOQUEADA" | "EXTERNA";
type CategoriaOferta = "OBRIGATORIA" | "OPTATIVA" | "MODULO_LIVRE";
type FiltroCategoriaOferta = "TODAS" | CategoriaOferta;

interface DisciplinaOfertaAgrupada {
  codigo: string;
  nome: string;
  status: StatusElegibilidade;
  categoria: CategoriaOferta;
  motivoBloqueio?: string;
  ehObrigatoriaPendente: boolean;
  creditos: number;
  turmas: TurmaOferta[];
}

function extrairPrefixoDepartamento(codigo: string): string {
  const m = codigo.toUpperCase().match(/^([A-Z]{2,6})(?=\d|-|$)/);
  return m ? m[1] : "OUTROS";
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

  const [periodos, setPeriodos] = useState<string[]>(["2027.1", "2026.2"]);
  const [periodo, setPeriodo] = useState<string>("2027.1");
  const [origem, setOrigem] = useState<"API_SUAGRADE" | "SNAPSHOT_ESTATICO">(
    "SNAPSHOT_ESTATICO"
  );
  const [busca, setBusca] = useState("");
  const [apenasElegiveis, setApenasElegiveis] = useState(true);
  const [filtroCategoria, setFiltroCategoria] =
    useState<FiltroCategoriaOferta>("TODAS");
  const [filtroDepartamento, setFiltroDepartamento] = useState<string>("TODOS");
  const [apenasPdfsImportados, setApenasPdfsImportados] = useState(false);
  const [turnosPermitidos, setTurnosPermitidos] = useState<Record<TurnoSigaa, boolean>>({
    M: true,
    T: true,
    N: true,
  });

  const [disciplinasExpandidas, setDisciplinasExpandidas] = useState<Set<string>>(
    () => new Set()
  );
  const [preferenciaProfessores, setPreferenciaProfessores] = useState<
    Record<string, string[]>
  >({});

  const [ofertasPdf, setOfertasPdf] = useState<OfertaPdfImportada[]>(() =>
    lerOfertasPdfSalvas()
  );
  const [importandoPdf, setImportandoPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const [turmasOferta, setTurmasOferta] = useState<TurmaOferta[]>([]);
  const [turmasCatalogoPeriodo, setTurmasCatalogoPeriodo] = useState<TurmaOferta[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [turmasSelecionadas, setTurmasSelecionadas] = useState<TurmaOferta[]>([]);
  const [codigosDesejados, setCodigosDesejados] = useState<string[]>([]);
  const [combinacoes, setCombinacoes] = useState<CombinacaoOtima[]>([]);
  const [indiceCombinacao, setIndiceCombinacao] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const {
    scrollRef: ofertaVerticalRef,
    isDragging: isDraggingOfertaVertical,
    dragHandlers: ofertaVerticalDragHandlers,
  } = useVerticalDragScroll();

  const {
    scrollRef: gradeHorizontalRef,
    isDragging: isDraggingGradeHorizontal,
    dragHandlers: gradeHorizontalDragHandlers,
  } = useHorizontalDragScroll();

  useEffect(() => {
    salvarOfertasPdf(ofertasPdf);
  }, [ofertasPdf]);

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

  const turmasDosPdfsFiltradas = useMemo(() => {
    const todasPdfs = ofertasPdf.flatMap((arq) => arq.turmas);
    return filtrarTurmasPorTermo(todasPdfs, busca);
  }, [ofertasPdf, busca]);

  const turmasCombinadas = useMemo(() => {
    if (apenasPdfsImportados) {
      return turmasDosPdfsFiltradas;
    }
    const lista: TurmaOferta[] = [];
    const vistos = new Set<string>();

    // PDFs importados têm prioridade para preservar badge local e horários mais recentes
    for (const t of turmasDosPdfsFiltradas) {
      const chave = `${t.codigoDisciplina.toUpperCase()}|${t.turma}|${t.horarioSigaa}`;
      if (!vistos.has(chave)) {
        vistos.add(chave);
        lista.push(t);
      }
    }
    for (const t of turmasOferta) {
      const chave = `${t.codigoDisciplina.toUpperCase()}|${t.turma}|${t.horarioSigaa}`;
      if (!vistos.has(chave)) {
        vistos.add(chave);
        lista.push(t);
      }
    }
    return lista;
  }, [apenasPdfsImportados, turmasDosPdfsFiltradas, turmasOferta]);

  const departamentosDisponiveis = useMemo(() => {
    const contagem = new Map<string, Set<string>>();
    for (const t of turmasCombinadas) {
      const cod = t.codigoDisciplina.toUpperCase();
      const depto = extrairPrefixoDepartamento(cod);
      const set = contagem.get(depto) ?? new Set<string>();
      set.add(cod);
      contagem.set(depto, set);
    }
    return Array.from(contagem.entries())
      .map(([sigla, set]) => ({ sigla, total: set.size }))
      .sort((a, b) => a.sigla.localeCompare(b.sigla));
  }, [turmasCombinadas]);

  const todasTurmasSemFiltroBuscaPorCodigo = useMemo(() => {
    const porCodigo = new Map<string, TurmaOferta[]>();
    const vistos = new Set<string>();
    const adicionar = (lista: TurmaOferta[]) => {
      for (const t of lista) {
        const cod = t.codigoDisciplina.toUpperCase();
        const chave = `${cod}|${t.turma}|${t.horarioSigaa}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        const arr = porCodigo.get(cod) ?? [];
        arr.push(t);
        porCodigo.set(cod, arr);
      }
    };
    adicionar(ofertasPdf.flatMap((arq) => arq.turmas));
    adicionar(turmasOferta);
    adicionar(turmasCatalogoPeriodo);
    return porCodigo;
  }, [ofertasPdf, turmasOferta, turmasCatalogoPeriodo]);

  const { disciplinasAgrupadas, totalOcultasPorFiltro } = useMemo(() => {
    const mapa = new Map<string, TurmaOferta[]>();
    for (const t of turmasCombinadas) {
      if (!turmaCompativelComTurnos(t, turnosPermitidos)) {
        continue;
      }
      const cod = t.codigoDisciplina.toUpperCase();
      const lista = mapa.get(cod) ?? [];
      lista.push(t);
      mapa.set(cod, lista);
    }

    const grupos: DisciplinaOfertaAgrupada[] = [];
    let ocultas = 0;

    for (const [codigo, turmas] of mapa.entries()) {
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

      if (
        filtroDepartamento !== "TODOS" &&
        extrairPrefixoDepartamento(codigo) !== filtroDepartamento
      ) {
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
        nome: discMatriz?.nome ?? turmas[0].nomeDisciplina,
        status,
        categoria,
        motivoBloqueio,
        ehObrigatoriaPendente,
        creditos: discMatriz?.creditos ?? 4,
        turmas,
      });
    }

    grupos.sort((a, b) => {
      const desA = codigosDesejados.includes(a.codigo) ? 0 : 1;
      const desB = codigosDesejados.includes(b.codigo) ? 0 : 1;
      if (desA !== desB) return desA - desB;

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

    return { disciplinasAgrupadas: grupos, totalOcultasPorFiltro: ocultas };
  }, [
    turmasCombinadas,
    turnosPermitidos,
    matriz,
    contextoAvaliacao,
    apenasElegiveis,
    filtroCategoria,
    filtroDepartamento,
    codigosDesejados,
  ]);

  const handleImportarPdfs = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    setImportandoPdf(true);
    setFeedback(null);

    try {
      const [optCatalogo, snapPeriodo] = await Promise.all([
        carregarCatalogoOptativas().catch(() => null),
        carregarTurmasPeriodoSnapshot(periodo).catch(() => ({ turmas: [], atualizadoEm: "" })),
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
      const catalogoGlobal = [...catalogoMap.values()];

      const novosRegistros: OfertaPdfImportada[] = [];
      let totalTurmasLidas = 0;
      let ultimoPeriodoDetectado: string | undefined;

      for (const file of files) {
        const paginas = await extrairPaginasDoPdf(file);
        const res = parseOfertaPdf(paginas, {
          disciplinasMatriz: matriz.disciplinas,
          catalogoGlobal,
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
        return [...prev.filter((r) => !novosNomes.has(r.nomeArquivo)), ...novosRegistros];
      });

      if (ultimoPeriodoDetectado && periodos.includes(ultimoPeriodoDetectado)) {
        setPeriodo(ultimoPeriodoDetectado);
      }

      setFeedback(
        `${files.length} PDF(s) processado(s) localmente no navegador: ${totalTurmasLidas} turma(s) adicionada(s) à busca.`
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

  const removerPdfImportado = (nomeArquivo: string) => {
    setOfertasPdf((prev) => prev.filter((item) => item.nomeArquivo !== nomeArquivo));
  };

  const limparPdfsImportados = () => {
    setOfertasPdf([]);
    setApenasPdfsImportados(false);
  };

  const conflitos = useMemo(
    () => detectarConflitosGrade(turmasSelecionadas),
    [turmasSelecionadas]
  );

  const chavesConflito = useMemo(
    () => new Set(conflitos.map((c) => c.chaveSlot)),
    [conflitos]
  );

  const gradePorSlot = useMemo(() => {
    const mapa = new Map<string, TurmaOferta[]>();
    for (const turma of turmasSelecionadas) {
      for (const slot of decodificarHorarioSigaa(turma.horarioSigaa)) {
        const arr = mapa.get(slot.chave) ?? [];
        arr.push(turma);
        mapa.set(slot.chave, arr);
      }
    }
    return mapa;
  }, [turmasSelecionadas]);

  const alternarTurma = (turma: TurmaOferta) => {
    setTurmasSelecionadas((prev) => {
      const existeMesma = prev.some(
        (t) =>
          t.codigoDisciplina === turma.codigoDisciplina &&
          t.turma === turma.turma &&
          t.horarioSigaa === turma.horarioSigaa
      );
      if (existeMesma) {
        return prev.filter(
          (t) =>
            !(
              t.codigoDisciplina === turma.codigoDisciplina &&
              t.turma === turma.turma &&
              t.horarioSigaa === turma.horarioSigaa
            )
        );
      }
      // Substitui outra turma da mesma disciplina
      const semMesmaDisc = prev.filter(
        (t) => t.codigoDisciplina !== turma.codigoDisciplina
      );
      return [...semMesmaDisc, turma];
    });
  };

  const toggleDesejadaCodigo = (codigo: string) => {
    const up = codigo.toUpperCase();
    setCodigosDesejados((prev) =>
      prev.includes(up) ? prev.filter((c) => c !== up) : [...prev, up]
    );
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

  const togglePreferenciaProfessor = (codigo: string, professor: string) => {
    const cod = codigo.toUpperCase();
    const prof = professor.trim();
    if (!prof || prof === "A definir") return;

    setPreferenciaProfessores((prev) => {
      const atuais = prev[cod] ?? [];
      const existe = atuais.includes(prof);
      const proxima = existe ? atuais.filter((p) => p !== prof) : [...atuais, prof];
      if (proxima.length === 0) {
        const copia = { ...prev };
        delete copia[cod];
        return copia;
      }
      return { ...prev, [cod]: proxima };
    });
  };

  const toggleTurno = (turno: TurnoSigaa) => {
    setTurnosPermitidos((prev) => {
      const proximo = { ...prev, [turno]: !prev[turno] };
      if (!proximo.M && !proximo.T && !proximo.N) {
        return prev; // Mantém ao menos um turno ativo
      }
      return proximo;
    });
  };

  const handleGerarCombinacoesOtimas = () => {
    const grupos = codigosDesejados
      .map((cod) => todasTurmasSemFiltroBuscaPorCodigo.get(cod.toUpperCase()) ?? [])
      .filter((g) => g.length > 0);

    if (grupos.length !== codigosDesejados.length) {
      setFeedback(
        "Uma ou mais matérias desejadas não possuem turmas ofertadas neste período."
      );
      return;
    }

    const geradas = gerarCombinacoesOtimas(grupos, {
      turnosPermitidos,
      preferenciaProfessores,
      limite: 25,
    });
    setCombinacoes(geradas);
    setIndiceCombinacao(0);
    if (geradas.length > 0) {
      setTurmasSelecionadas(geradas[0].turmas);
      setFeedback(
        `${geradas.length} grade(s) ótima(s) sugerida(s) para as ${codigosDesejados.length} matérias desejadas.`
      );
    } else {
      setFeedback(
        "Não foi possível combinar todas as matérias desejadas sem conflito nos turnos selecionados."
      );
    }
  };

  const navegarCombinacao = (novoIndice: number) => {
    if (combinacoes.length === 0) return;
    const ajustado = (novoIndice + combinacoes.length) % combinacoes.length;
    setIndiceCombinacao(ajustado);
    setTurmasSelecionadas(combinacoes[ajustado].turmas);
  };

  const handleAplicarNoFluxograma = () => {
    if (turmasSelecionadas.length === 0) return;
    const itens = turmasSelecionadas.map((t) => {
      const discMatriz = matriz.disciplinas[t.codigoDisciplina.toUpperCase()];
      return {
        codigo: t.codigoDisciplina,
        nomeManual: discMatriz ? undefined : t.nomeDisciplina,
        creditos: discMatriz?.creditos ?? 4,
        mencao: "PLANEJADA" as const,
        horarioSigaa: t.horarioSigaa || undefined,
        turma: t.turma,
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
    if (turmasSelecionadas.length === 0) return;
    const ics = gerarCalendarioIcs(
      turmasSelecionadas.map((t) => ({
        codigo: t.codigoDisciplina,
        nome: t.nomeDisciplina,
        turma: t.turma,
        local: t.local,
        horarioSigaa: t.horarioSigaa,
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

  const creditosSelecionados = turmasSelecionadas.reduce((acc, t) => {
    const disc = matriz.disciplinas[t.codigoDisciplina.toUpperCase()];
    return acc + (disc?.creditos ?? 4);
  }, 0);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Planejador de Grade do Próximo Semestre
              </h2>
              <p className="text-xs text-slate-400">
                Consulte turmas ofertadas, importe PDFs departamentais localmente e monte sua
                grade semanal sem choques de horário.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SectionHelpButton secao="PROXIMO_SEMESTRE" />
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

        <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200/90">
          Aviso: as turmas carregadas automaticamente utilizam os dados da API{" "}
          <strong>Sua Grade UnB</strong>, que podem estar defasados ou incompletos caso
          algum departamento ainda não tenha fechado todas as ofertas. Você também pode importar
          PDFs oficiais de oferta acima.
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar código, nome ou professor..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
              aria-label="Período letivo da oferta"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              {periodos.map((p) => (
                <option key={p} value={p}>
                  Oferta {p}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={filtroCategoria}
              onChange={(e) =>
                setFiltroCategoria(e.target.value as FiltroCategoriaOferta)
              }
              aria-label="Filtrar por categoria da matéria"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="TODAS">Todas (Obrig., Opt. e Livre)</option>
              <option value="OBRIGATORIA">Apenas Obrigatórias do curso</option>
              <option value="OPTATIVA">Apenas Optativas do curso</option>
              <option value="MODULO_LIVRE">Módulo Livre / Outros cursos</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={filtroDepartamento}
              onChange={(e) => setFiltroDepartamento(e.target.value)}
              aria-label="Filtrar por departamento"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="TODOS">
                Todos os departamentos ({departamentosDisponiveis.length})
              </option>
              {departamentosDisponiveis.map((dep) => (
                <option key={dep.sigla} value={dep.sigla}>
                  {dep.sigla} ({dep.total})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={apenasElegiveis}
                onChange={(e) => setApenasElegiveis(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
              />
              Ocultar bloqueadas / já cursadas
            </label>
            {ofertasPdf.length > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-sky-300">
                <input
                  type="checkbox"
                  checked={apenasPdfsImportados}
                  onChange={(e) => setApenasPdfsImportados(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                />
                Mostrar apenas PDFs importados
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-slate-400">Turnos:</span>
            {(
              [
                { id: "M", label: "Manhã" },
                { id: "T", label: "Tarde" },
                { id: "N", label: "Noite" },
              ] as const
            ).map((turno) => (
              <button
                key={turno.id}
                type="button"
                onClick={() => toggleTurno(turno.id)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  turnosPermitidos[turno.id]
                    ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                    : "border-slate-800 bg-slate-950 text-slate-500 hover:text-slate-300"
                }`}
              >
                {turno.label}
              </button>
            ))}
          </div>
        </div>

        {ofertasPdf.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
            <span className="text-slate-400">PDFs carregados localmente:</span>
            {ofertasPdf.map((arq) => (
              <span
                key={arq.nomeArquivo}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] text-sky-200"
              >
                <span className="max-w-[200px] truncate">{arq.nomeArquivo}</span>
                <span className="text-sky-300/80">({arq.turmas.length})</span>
                <button
                  type="button"
                  onClick={() => removerPdfImportado(arq.nomeArquivo)}
                  aria-label={`Remover ${arq.nomeArquivo}`}
                  className="rounded-full p-0.5 text-sky-300 hover:bg-sky-500/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={limparPdfsImportados}
              className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Limpar PDFs
            </button>
          </div>
        )}

        {feedback && (
          <p className="mt-3 text-xs font-medium text-sky-300">{feedback}</p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Coluna Esquerda: Oferta de Disciplinas e Turmas */}
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-100">
                Oferta ({disciplinasAgrupadas.length} disciplinas)
              </h3>
              {disciplinasAgrupadas.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (disciplinasExpandidas.size > 0) {
                      setDisciplinasExpandidas(new Set());
                    } else {
                      setDisciplinasExpandidas(
                        new Set(disciplinasAgrupadas.slice(0, 80).map((g) => g.codigo))
                      );
                    }
                  }}
                  className="rounded border border-slate-800 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                >
                  {disciplinasExpandidas.size > 0 ? "Recolher tudo" : "Expandir tudo"}
                </button>
              )}
            </div>

            {codigosDesejados.length > 0 && (
              <button
                type="button"
                onClick={handleGerarCombinacoesOtimas}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Sugerir Grades Ótimas ({codigosDesejados.length})
              </button>
            )}
          </div>

          {codigosDesejados.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-[11px]">
              <span className="text-slate-400">Desejadas:</span>
              {codigosDesejados.map((cod) => (
                <span
                  key={cod}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 font-mono text-indigo-200"
                >
                  {cod}
                  <button
                    type="button"
                    onClick={() => toggleDesejadaCodigo(cod)}
                    aria-label={`Remover ${cod} das desejadas`}
                    className="rounded-full p-0.5 hover:bg-indigo-500/30"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {combinacoes.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
              <div className="min-w-0">
                <div className="font-semibold">
                  Sugestão ótima {indiceCombinacao + 1} de {combinacoes.length}
                </div>
                <div className="text-[11px] text-indigo-300/90">
                  ★ {combinacoes[indiceCombinacao].professoresPreferidosAtendidos} prof.
                  preferido(s) • {combinacoes[indiceCombinacao].janelas} janela(s) •{" "}
                  {combinacoes[indiceCombinacao].diasNaSemana} dia(s)
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => navegarCombinacao(indiceCombinacao - 1)}
                  aria-label="Sugestão anterior"
                  className="rounded p-1 hover:bg-indigo-500/20"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navegarCombinacao(indiceCombinacao + 1)}
                  aria-label="Próxima sugestão"
                  className="rounded p-1 hover:bg-indigo-500/20"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {totalOcultasPorFiltro > 0 &&
            (busca.trim().length > 0 || disciplinasAgrupadas.length === 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <span>
                  {totalOcultasPorFiltro} disciplina(s) correspondem à oferta, mas estão
                  ocultas pelos filtros atuais.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setApenasElegiveis(false);
                    setFiltroCategoria("TODAS");
                    setFiltroDepartamento("TODOS");
                  }}
                  className="shrink-0 rounded-md bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-500/30"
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
              Nenhuma turma encontrada para os filtros atuais. Experimente ajustar os turnos,
              buscar pelo nome/código ou importar um PDF de oferta.
            </p>
          ) : (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400">
                Arraste para cima ou para baixo com o mouse (ou deslize no celular) para navegar
                pelas disciplinas.
              </p>
              <div
                ref={ofertaVerticalRef}
                {...ofertaVerticalDragHandlers}
                className={`vertical-drag-scroll max-h-[640px] space-y-2 overflow-y-auto pr-1 ${
                  isDraggingOfertaVertical ? "cursor-grabbing select-none" : "cursor-grab"
                }`}
              >
              {disciplinasAgrupadas.slice(0, 80).map((grupo) => {
                const expandida = disciplinasExpandidas.has(grupo.codigo);
                const turmaEscolhida = turmasSelecionadas.find(
                  (t) => t.codigoDisciplina.toUpperCase() === grupo.codigo
                );
                const prefsGrupo = preferenciaProfessores[grupo.codigo] ?? [];
                const desejada = codigosDesejados.includes(grupo.codigo);

                return (
                  <div
                    key={grupo.codigo}
                    className={`rounded-xl border text-xs transition ${
                      turmaEscolhida
                        ? "border-sky-500/50 bg-slate-950"
                        : "border-slate-800 bg-slate-950/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 p-3">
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
                          <div className="flex flex-wrap items-center gap-1.5">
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
                                Obrigatória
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
                            {formatarRegraOfertaSazonal(grupo.codigo) && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                {formatarRegraOfertaSazonal(grupo.codigo)}
                              </span>
                            )}
                            {prefsGrupo.length > 0 && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                ★ {prefsGrupo.length} pref.
                              </span>
                            )}
                            {turmaEscolhida && (
                              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                                T{turmaEscolhida.turma} ({turmaEscolhida.horarioSigaa})
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-medium text-slate-200">{grupo.nome}</p>
                          {grupo.motivoBloqueio && (
                            <p className="mt-0.5 text-[11px] text-rose-300/90">
                              Requer: {grupo.motivoBloqueio}
                            </p>
                          )}
                        </div>
                      </button>

                      <label
                        className="flex shrink-0 cursor-pointer items-center gap-1 pt-0.5 text-[11px] text-indigo-300"
                        title="Marcar como matéria desejada para sugerir grades ótimas"
                      >
                        <input
                          type="checkbox"
                          checked={desejada}
                          onChange={() => toggleDesejadaCodigo(grupo.codigo)}
                          className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-indigo-500"
                        />
                        Desejar
                      </label>
                    </div>

                    {expandida && (
                      <div className="space-y-1.5 border-t border-slate-800/80 px-3 pb-3 pt-2">
                        {grupo.turmas.map((turma, idx) => {
                          const ativa = turmasSelecionadas.some(
                            (s) =>
                              s.codigoDisciplina === turma.codigoDisciplina &&
                              s.turma === turma.turma &&
                              s.horarioSigaa === turma.horarioSigaa
                          );
                          const ehProfPreferido = prefsGrupo.includes(
                            turma.professor.trim()
                          );
                          const podePreferirProf =
                            turma.professor.trim().length > 0 &&
                            turma.professor.trim() !== "A definir";

                          return (
                            <div
                              key={`${turma.codigoDisciplina}_${turma.turma}_${turma.horarioSigaa}_${idx}`}
                              className="flex items-center gap-1.5"
                            >
                              {podePreferirProf && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    togglePreferenciaProfessor(
                                      grupo.codigo,
                                      turma.professor
                                    )
                                  }
                                  title={
                                    ehProfPreferido
                                      ? "Remover professor preferido"
                                      : "Marcar professor como preferido"
                                  }
                                  aria-label={`Preferir professor ${turma.professor}`}
                                  className={`shrink-0 rounded-lg border p-1.5 transition ${
                                    ehProfPreferido
                                      ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                                      : "border-slate-800 bg-slate-900/70 text-slate-500 hover:text-amber-300"
                                  }`}
                                >
                                  <Star
                                    className="h-3.5 w-3.5"
                                    fill={ehProfPreferido ? "currentColor" : "none"}
                                  />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => alternarTurma(turma)}
                                className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                                  ativa
                                    ? "border-sky-500 bg-sky-500/20 text-sky-100"
                                    : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold">T{turma.turma}</span> •{" "}
                                  <span className="truncate">{turma.professor}</span>
                                  {turma.local && (
                                    <span className="ml-1 text-slate-400">
                                      ({turma.local})
                                    </span>
                                  )}
                                  {turma.origemPdf && (
                                    <span className="ml-1.5 rounded bg-sky-500/20 px-1 py-0.5 text-[9px] font-semibold text-sky-300">
                                      PDF
                                    </span>
                                  )}
                                </div>
                                <span className="shrink-0 font-mono font-semibold text-sky-300">
                                  {turma.horarioSigaa || "A definir"}
                                </span>
                              </button>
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
                  Exibindo 80 de {disciplinasAgrupadas.length} disciplinas. Refine a busca
                  acima para filtrar outras matérias.
                </p>
              )}
              </div>
            </div>
          )}
        </section>

        {/* Coluna Direita: Grade Horária Semanal */}
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Grade Semanal Montada ({turmasSelecionadas.length} disciplinas •{" "}
                {creditosSelecionados} créditos)
              </h3>
              <p className="text-xs text-slate-400">
                {conflitos.length === 0
                  ? "Nenhum conflito de horário detectado."
                  : `${conflitos.length} horário(s) em conflito!`}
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
                disabled={turmasSelecionadas.length === 0 || conflitos.length > 0}
                onClick={handleAplicarNoFluxograma}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Aplicar ao Fluxograma ({periodo})
              </button>
            </div>
          </div>

          {conflitos.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div>
                <strong>Choque de horário detectado:</strong>{" "}
                {conflitos
                  .map(
                    (c) =>
                      `${c.chaveSlot} (${c.turmas.map((t) => t.codigoDisciplina).join(" × ")})`
                  )
                  .join("; ")}
              </div>
            </div>
          )}

          <div
            ref={gradeHorizontalRef}
            {...gradeHorizontalDragHandlers}
            className={`flowchart-scroll overflow-x-auto overscroll-x-contain ${
              isDraggingGradeHorizontal ? "cursor-grabbing select-none" : "cursor-grab"
            }`}
          >
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="w-24 px-2 py-1.5">Horário</th>
                  {[2, 3, 4, 5, 6, 7].map((dia) => (
                    <th key={dia} className="min-w-[95px] px-2 py-1.5">
                      {DIAS_SIGAA[dia]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {SLOTS_ORDENADOS_UNB.map((slot) => (
                  <tr key={slot.codigo} className="hover:bg-slate-950/40">
                    <td className="px-2 py-1 font-mono text-slate-400">
                      <div className="font-semibold text-slate-300">{slot.codigo}</div>
                      <div className="text-[10px]">
                        {slot.inicio}–{slot.fim}
                      </div>
                    </td>
                    {[2, 3, 4, 5, 6, 7].map((dia) => {
                      const chave = `${dia}${slot.codigo}`;
                      const ocupantes = gradePorSlot.get(chave) ?? [];
                      const emConflito = chavesConflito.has(chave);

                      return (
                        <td key={chave} className="p-1">
                          {ocupantes.map((t) => (
                            <div
                              key={`${t.codigoDisciplina}_${t.turma}`}
                              className={`mb-0.5 rounded px-1.5 py-1 font-medium ${
                                emConflito
                                  ? "border border-rose-500/60 bg-rose-500/25 text-rose-100"
                                  : "border border-sky-500/40 bg-sky-500/15 text-sky-100"
                              }`}
                            >
                              <div className="font-mono font-bold">
                                {t.codigoDisciplina} (T{t.turma})
                              </div>
                            </div>
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {turmasSelecionadas.length > 0 && conflitos.length === 0 && (
            <p className="flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Grade válida e livre de conflitos.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
