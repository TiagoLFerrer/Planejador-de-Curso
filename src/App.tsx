import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Calculator,
  Calendar,
  Cpu,
  GitBranch,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import { CourseSelector } from "./components/CourseSelector";
import { ExtraCreditsPanel } from "./components/ExtraCreditsPanel";
import { InteractiveFlowchart } from "./components/Flowchart/InteractiveFlowchart";
import { SectionHelpButton } from "./components/HelpModal";
import { IraSimulatorPanel } from "./components/IraSimulatorPanel";
import { NextSemesterPlanner } from "./components/NextSemesterPlanner/NextSemesterPlanner";
import { OptimizerPanel } from "./components/OptimizerPanel";
import { PdfImporterModal } from "./components/PdfImporter/PdfImporterModal";
import { PlanToolbar } from "./components/PlanToolbar";
import { ProgressSummary } from "./components/ProgressSummary";
import { useHorizontalDragScroll } from "./hooks/useHorizontalDragScroll";
import { calcularMapaStatus } from "./core/curriculum/graph";
import { calcularResumoProgresso } from "./core/curriculum/progress";
import {
  formatarCoRequisitos,
  formatarExpressao,
} from "./core/prerequisites/evaluator";
import {
  carregarCatalogoCursos,
  carregarCurso,
  carregarEquivalenciasGlobais,
} from "./services/catalogService";
import { usePlanStore } from "./store/usePlanStore";
import type {
  ArquivoCurso,
  CatalogoCursos,
  DisciplinaMatriz,
  ExpressaoLogica,
  MatrizCurricular,
} from "./types/curriculum";

type AbaPrincipal =
  | "FLUXOGRAMA"
  | "OTIMIZADOR"
  | "PROXIMO_SEMESTRE"
  | "IRA"
  | "EXTRAS"
  | "MATRIZ";

export default function App() {
  const [catalogo, setCatalogo] = useState<CatalogoCursos | null>(null);
  const [equivalenciasGlobais, setEquivalenciasGlobais] = useState<
    Record<string, ExpressaoLogica>
  >({});
  const [cursoSelecionado, setCursoSelecionado] = useState<ArquivoCurso | null>(null);
  const [abaAtiva, setAbaAtiva] = useState<AbaPrincipal>("FLUXOGRAMA");
  const [erro, setErro] = useState<string | null>(null);
  const [carregandoCurso, setCarregandoCurso] = useState(false);
  const [mostrarImportadorPdf, setMostrarImportadorPdf] = useState(false);
  const {
    scrollRef: matrizScrollRef,
    isDragging: isDraggingMatriz,
    dragHandlers: matrizDragHandlers,
  } = useHorizontalDragScroll();

  const codigoCurso = usePlanStore((s) => s.codigoCurso);
  const codigoMatriz = usePlanStore((s) => s.codigoMatriz);
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const configuracao = usePlanStore((s) => s.configuracao);
  const selecionarCurso = usePlanStore((s) => s.selecionarCurso);
  const selecionarMatriz = usePlanStore((s) => s.selecionarMatriz);

  useEffect(() => {
    carregarEquivalenciasGlobais().then((eqs) => setEquivalenciasGlobais(eqs));
    carregarCatalogoCursos()
      .then((data) => {
        setCatalogo(data);
        if (!usePlanStore.getState().codigoCurso) {
          const primeiroDisponivel = data.cursos.find((c) => c.possuiDados);
          if (primeiroDisponivel) {
            selecionarCurso(primeiroDisponivel.codigoCurso);
          }
        }
      })
      .catch((err: unknown) => {
        setErro(err instanceof Error ? err.message : "Erro ao carregar catálogo da UnB.");
      });
  }, [selecionarCurso]);

  useEffect(() => {
    if (!codigoCurso) {
      setCursoSelecionado(null);
      return;
    }
    setCarregandoCurso(true);
    setErro(null);
    carregarCurso(codigoCurso)
      .then((arquivo) => {
        setCursoSelecionado(arquivo);
        const matrizAtualExiste = arquivo.matrizes.some(
          (m) => m.codigoMatriz === usePlanStore.getState().codigoMatriz
        );
        if (!matrizAtualExiste) {
          const ativa = arquivo.matrizes.find((m) => m.ativa) ?? arquivo.matrizes[0];
          selecionarMatriz(ativa ? ativa.codigoMatriz : null);
        }
      })
      .catch((err: unknown) => {
        setCursoSelecionado(null);
        setErro(err instanceof Error ? err.message : "Erro ao carregar matriz do curso.");
      })
      .finally(() => setCarregandoCurso(false));
  }, [codigoCurso, selecionarMatriz]);

  const matrizAtual: MatrizCurricular | null = useMemo(() => {
    if (!cursoSelecionado || !codigoMatriz) {
      return null;
    }
    return cursoSelecionado.matrizes.find((m) => m.codigoMatriz === codigoMatriz) ?? null;
  }, [cursoSelecionado, codigoMatriz]);

  const matrizesResumo = useMemo(() => {
    if (!cursoSelecionado) {
      return [];
    }
    return cursoSelecionado.matrizes.map((m) => ({
      codigoMatriz: m.codigoMatriz,
      anoVigor: m.anoVigor,
      ativa: m.ativa,
    }));
  }, [cursoSelecionado]);

  const horasExtras = useMemo(
    () => atividadesExtras.reduce((acc, item) => acc + item.cargaHoraria, 0),
    [atividadesExtras]
  );

  const statusPorCodigo = useMemo(() => {
    if (!matrizAtual) {
      return new Map();
    }
    return calcularMapaStatus(
      matrizAtual,
      semestres,
      configuracao,
      horasExtras,
      equivalenciasGlobais
    );
  }, [matrizAtual, semestres, configuracao, horasExtras, equivalenciasGlobais]);

  const resumoProgresso = useMemo(() => {
    if (!matrizAtual) {
      return null;
    }
    return calcularResumoProgresso(
      matrizAtual,
      semestres,
      atividadesExtras,
      configuracao,
      equivalenciasGlobais
    );
  }, [matrizAtual, semestres, atividadesExtras, configuracao, equivalenciasGlobais]);

  const obrigatoriasOficiaisPorSemestre = useMemo(() => {
    if (!matrizAtual) {
      return [];
    }
    const grupos = new Map<number, DisciplinaMatriz[]>();
    for (const disc of Object.values(matrizAtual.disciplinas)) {
      if (disc.natureza !== "OBRIGATORIA") {
        continue;
      }
      if (configuracao.omitirExtensao && disc.isExtensao) {
        continue;
      }
      if (configuracao.omitirEstagio && disc.isEstagio) {
        continue;
      }
      const sem = disc.semestreSugerido ?? 0;
      const lista = grupos.get(sem) ?? [];
      lista.push(disc);
      grupos.set(sem, lista);
    }
    return Array.from(grupos.entries())
      .sort(([a], [b]) => a - b)
      .map(([semestre, disciplinas]) => ({
        semestre,
        disciplinas: disciplinas.sort((a, b) => a.codigo.localeCompare(b.codigo)),
      }));
  }, [matrizAtual, configuracao]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Planejador de Grade UnB</h1>
              <p className="text-xs text-slate-400">
                Planejamento Curricular, Fluxograma e Créditos (100% no Navegador)
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Privacidade local: dados salvos apenas no seu navegador
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {erro && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {erro}
          </div>
        )}

        {catalogo && (
          <CourseSelector
            cursos={catalogo.cursos}
            selectedCourseId={codigoCurso}
            selectedMatrixCode={codigoMatriz}
            matrizesDisponiveis={matrizesResumo}
            onSelectCourse={selecionarCurso}
            onSelectMatrix={selecionarMatriz}
          />
        )}

        <PlanToolbar onOpenPdfImporter={() => setMostrarImportadorPdf(true)} />

        {carregandoCurso && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
            Carregando estrutura curricular do curso...
          </div>
        )}

        {matrizAtual && resumoProgresso && (
          <>
            <ProgressSummary
              resumo={resumoProgresso}
              prazoMedio={matrizAtual.prazoMedio || matrizAtual.maxSemestresFluxo}
            />

            <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
              <button
                type="button"
                onClick={() => setAbaAtiva("FLUXOGRAMA")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "FLUXOGRAMA"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <GitBranch className="h-4 w-4" />
                Fluxograma ({semestres.length})
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva("OTIMIZADOR")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "OTIMIZADOR"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Cpu className="h-4 w-4" />
                Trajetória Ótima
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva("PROXIMO_SEMESTRE")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "PROXIMO_SEMESTRE"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Calendar className="h-4 w-4" />
                Próximo Semestre
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva("IRA")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "IRA"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Calculator className="h-4 w-4" />
                Calculadora de IRA e MP
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva("EXTRAS")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "EXTRAS"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Award className="h-4 w-4" />
                Atividades Extras ({atividadesExtras.length})
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva("MATRIZ")}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  abaAtiva === "MATRIZ"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                }`}
              >
                <BookOpen className="h-4 w-4" />
                Matriz Oficial ({matrizAtual.codigoMatriz})
              </button>
            </div>

            {abaAtiva === "FLUXOGRAMA" && (
              <InteractiveFlowchart
                matriz={matrizAtual}
                resumo={resumoProgresso}
                catalogoCursos={catalogo}
                statusPorCodigo={statusPorCodigo}
                equivalenciasGlobais={equivalenciasGlobais}
                onOpenPdfImporter={() => setMostrarImportadorPdf(true)}
              />
            )}

            {abaAtiva === "OTIMIZADOR" && (
              <OptimizerPanel
                matriz={matrizAtual}
                equivalenciasGlobais={equivalenciasGlobais}
                onApplied={() => setAbaAtiva("FLUXOGRAMA")}
              />
            )}

            {abaAtiva === "PROXIMO_SEMESTRE" && (
              <NextSemesterPlanner
                matriz={matrizAtual}
                equivalenciasGlobais={equivalenciasGlobais}
                onAppliedToFlowchart={() => setAbaAtiva("FLUXOGRAMA")}
              />
            )}

            {abaAtiva === "IRA" && <IraSimulatorPanel matriz={matrizAtual} />}

            {abaAtiva === "EXTRAS" && <ExtraCreditsPanel />}

            {abaAtiva === "MATRIZ" && (
              <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-sky-400" />
                      <h2 className="text-base font-semibold">
                        Fluxo Oficial de Obrigatórias — {matrizAtual.nomeCurso} ({matrizAtual.codigoMatriz})
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Arraste horizontalmente com o mouse ou deslize no celular para navegar pelos semestres.
                    </p>
                  </div>
                  <SectionHelpButton secao="MATRIZ" />
                </div>

                <div
                  ref={matrizScrollRef}
                  {...matrizDragHandlers}
                  className={`flowchart-scroll flex gap-4 overflow-x-auto overscroll-x-contain pb-2 ${
                    isDraggingMatriz ? "cursor-grabbing select-none" : "cursor-grab"
                  }`}
                >
                  {obrigatoriasOficiaisPorSemestre.map(({ semestre, disciplinas }) => (
                    <div
                      key={semestre}
                      className="w-64 shrink-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3"
                    >
                      <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-sm font-semibold text-sky-300">
                          {semestre > 0 ? `${semestre}º Semestre` : "Sem nível"}
                        </span>
                        <span className="text-xs text-slate-400">
                          {disciplinas.reduce((acc, d) => acc + d.creditos, 0)} cr
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {disciplinas.map((disc) => (
                          <article
                            key={disc.codigo}
                            className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-semibold text-slate-100">
                                {disc.codigo}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                                {disc.creditos} cr ({disc.cargaHoraria}h)
                              </span>
                            </div>
                            <p className="mt-1 font-medium leading-snug text-slate-200">
                              {disc.nome}
                            </p>

                            {(disc.isExtensao || disc.isEstagio) && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {disc.isExtensao && (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                    Extensão
                                  </span>
                                )}
                                {disc.isEstagio && (
                                  <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
                                    Estágio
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

                            {(disc.coRequisitosExpr || disc.coRequisitos.length > 0) && (
                              <p className="mt-0.5 text-[11px] text-cyan-300/90">
                                <span className="font-semibold">Co:</span>{" "}
                                {formatarCoRequisitos(disc)}
                              </p>
                            )}
                          </article>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {mostrarImportadorPdf && (
        <PdfImporterModal
          catalogo={catalogo}
          matrizAtual={matrizAtual}
          onClose={() => setMostrarImportadorPdf(false)}
        />
      )}
    </div>
  );
}
