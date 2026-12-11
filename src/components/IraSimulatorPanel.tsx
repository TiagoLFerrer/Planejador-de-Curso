import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  ehMencaoNumericaIra,
  estiloBadgeMencao,
} from "../core/curriculum/statusHelpers";
import {
  calcularIra,
  calcularPesoSemestrePorId,
  PESOS_MENCAO_IRA,
  type MencaoSimulacaoIra,
} from "../core/ira/iraCalculator";
import { usePlanStore } from "../store/usePlanStore";
import type {
  MatrizCurricular,
  MencaoUnB,
  SemestreUsuario,
} from "../types/curriculum";
import { SectionHelpButton } from "./HelpModal";

interface IraSimulatorPanelProps {
  matriz: MatrizCurricular;
}

const MENCOES_SIMULACAO: { value: MencaoUnB; label: string }[] = [
  { value: "SS", label: "SS (5)" },
  { value: "MS", label: "MS (4)" },
  { value: "MM", label: "MM (3)" },
  { value: "MI", label: "MI (2)" },
  { value: "II", label: "II (1)" },
  { value: "SR", label: "SR (0)" },
];

const MENCOES_SEMPRE_NEUTRAS = new Set<MencaoUnB>(["TR", "DISP", "CC"]);

function statusSemestreLabel(status: SemestreUsuario["status"]): string {
  if (status === "CONCLUIDO") return "Concluído";
  if (status === "EM_CURSO") return "Em curso";
  return "Planejado";
}

function selecionarIdsPadrao(semestres: SemestreUsuario[]): string[] {
  const cursadosOuAtuais = semestres
    .filter((s) => s.status === "CONCLUIDO" || s.status === "EM_CURSO")
    .map((s) => s.id);
  if (cursadosOuAtuais.length > 0) {
    return cursadosOuAtuais;
  }
  return semestres.map((s) => s.id);
}

export function IraSimulatorPanel({ matriz }: IraSimulatorPanelProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const configuracao = usePlanStore((s) => s.configuracao);
  const atualizarConfiguracao = usePlanStore((s) => s.atualizarConfiguracao);
  const mostrarMencoes = Boolean(configuracao.mostrarMencoes);

  const [semestresSelecionados, setSemestresSelecionados] = useState<string[]>(() =>
    selecionarIdsPadrao(semestres)
  );
  const [simulacoes, setSimulacoes] = useState<Record<string, MencaoSimulacaoIra>>({});
  const [avisoCalculo, setAvisoCalculo] = useState<string | null>(null);
  const [destacarResultado, setDestacarResultado] = useState(false);

  const resultadoRef = useRef<HTMLDivElement | null>(null);
  const limpaManualRef = useRef(false);

  // Sincroniza lista de semestres selecionados quando o plano ou PDF muda
  useEffect(() => {
    const idsExistentes = new Set(semestres.map((s) => s.id));
    setSemestresSelecionados((prev) => {
      const filtrados = prev.filter((id) => idsExistentes.has(id));
      if (filtrados.length > 0) {
        return filtrados;
      }
      if (limpaManualRef.current) {
        return [];
      }
      return selecionarIdsPadrao(semestres);
    });
  }, [semestres]);

  // Arraste horizontal no fluxograma somente-leitura
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingScroll, setIsDraggingScroll] = useState(false);
  const dragInfoRef = useRef({
    ativo: false,
    startX: 0,
    startScrollLeft: 0,
    arrastou: false,
  });

  useEffect(() => {
    if (!isDraggingScroll) return;
    const handleMouseMove = (event: MouseEvent) => {
      const container = scrollRef.current;
      if (!container || !dragInfoRef.current.ativo) return;
      const dx = event.clientX - dragInfoRef.current.startX;
      if (Math.abs(dx) > 5) {
        dragInfoRef.current.arrastou = true;
      }
      container.scrollLeft = dragInfoRef.current.startScrollLeft - dx;
    };
    const handleMouseUp = () => {
      dragInfoRef.current.ativo = false;
      setIsDraggingScroll(false);
      setTimeout(() => {
        dragInfoRef.current.arrastou = false;
      }, 40);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingScroll]);

  const handleMouseDownScroll = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest("button, input, select, option, textarea, a, label")
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    dragInfoRef.current = {
      ativo: true,
      startX: event.clientX,
      startScrollLeft: container.scrollLeft,
      arrastou: false,
    };
    setIsDraggingScroll(true);
  };

  const handleClickCaptureScroll = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (dragInfoRef.current.arrastou) {
      event.stopPropagation();
      event.preventDefault();
      dragInfoRef.current.arrastou = false;
    }
  };

  const pesosPorSemestre = useMemo(
    () => calcularPesoSemestrePorId(semestres),
    [semestres]
  );

  const selecionadosSet = useMemo(
    () => new Set(semestresSelecionados),
    [semestresSelecionados]
  );

  const semestresVisiveis = useMemo(
    () =>
      semestres
        .filter((s) => selecionadosSet.has(s.id))
        .sort((a, b) => a.ordem - b.ordem),
    [semestres, selecionadosSet]
  );

  const resultado = useMemo(
    () =>
      calcularIra(semestres, simulacoes, {
        semestresSelecionados,
      }),
    [semestres, simulacoes, semestresSelecionados]
  );

  const pontoPorSemestre = useMemo(() => {
    const mapa = new Map<string, (typeof resultado.historicoPorSemestre)[number]>();
    for (const p of resultado.historicoPorSemestre) {
      mapa.set(p.semestreId, p);
    }
    return mapa;
  }, [resultado]);

  const totalSemNotaSelecionados = useMemo(
    () =>
      resultado.historicoPorSemestre.reduce(
        (acc, p) => acc + p.disciplinasSemNota,
        0
      ),
    [resultado]
  );

  const toggleSemestre = (id: string) => {
    limpaManualRef.current = false;
    setSemestresSelecionados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selecionarConcluidosEAtuais = () => {
    limpaManualRef.current = false;
    setSemestresSelecionados(selecionarIdsPadrao(semestres));
  };

  const selecionarTodosSemestres = () => {
    limpaManualRef.current = false;
    setSemestresSelecionados(semestres.map((s) => s.id));
  };

  const limparSelecaoSemestres = () => {
    limpaManualRef.current = true;
    setSemestresSelecionados([]);
  };

  const preencherSemNota = (mencaoAlvo: MencaoUnB) => {
    setSimulacoes((prev) => {
      const proximo = { ...prev };
      for (const sem of semestresVisiveis) {
        const pesoSem = pesosPorSemestre.get(sem.id) ?? 0;
        if (pesoSem <= 0) continue;
        for (const item of sem.disciplinas) {
          if (item.creditos <= 0 || MENCOES_SEMPRE_NEUTRAS.has(item.mencao)) {
            continue;
          }
          const temNotaReal = PESOS_MENCAO_IRA[item.mencao] !== undefined;
          const jaSimulada = proximo[item.id] !== undefined && proximo[item.id] !== "IGNORAR";
          if (!temNotaReal && !jaSimulada) {
            proximo[item.id] = mencaoAlvo;
          }
        }
      }
      return proximo;
    });
  };

  const handleCalcularIra = () => {
    if (semestresVisiveis.length === 0) {
      setAvisoCalculo("Selecione ao menos um semestre para calcular o IRA.");
      return;
    }
    if (resultado.iraProjetado === null) {
      setAvisoCalculo(
        "Atribua menções (SS, MS, MM, MI, II ou SR) às disciplinas dos semestres selecionados para calcular o IRA."
      );
      return;
    }
    setAvisoCalculo(
      `IRA calculado em ${semestresVisiveis.length} semestre(s): ${resultado.iraProjetado.toFixed(4)} (${resultado.creditosConsideradosProjetado} créditos considerados).`
    );
    setDestacarResultado(true);
    setTimeout(() => setDestacarResultado(false), 1800);
    resultadoRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const alteracoesAtivas = Object.keys(simulacoes).length;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e seleção de semestres */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Calculator className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Calculadora e Simulador de IRA (UnB)
              </h2>
              <p className="text-xs text-slate-400">
                Selecione os semestres e preencha ou simule menções no fluxograma sem alterar
                seu plano principal.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                atualizarConfiguracao({ mostrarMencoes: !mostrarMencoes })
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                mostrarMencoes
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
              }`}
              title="Mostrar ou ocultar as menções reais (SS, MS, MM...) na aba Fluxograma"
            >
              {mostrarMencoes ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {mostrarMencoes
                ? "Menções visíveis no Fluxograma"
                : "Mostrar menções no Fluxograma"}
            </button>
            <SectionHelpButton secao="IRA" />
          </div>
        </div>

        {semestres.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
            Nenhum semestre cadastrado ainda. Importe seu Histórico Escolar em PDF ou adicione
            semestres na aba <strong className="text-slate-200">Fluxograma</strong> para
            calcular seu IRA.
          </div>
        ) : (
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">
                1. Selecione os semestres para incluir no cálculo ({semestresVisiveis.length}/
                {semestres.length})
              </span>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={selecionarConcluidosEAtuais}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-sky-500"
                >
                  Concluídos + Em curso
                </button>
                <button
                  type="button"
                  onClick={selecionarTodosSemestres}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-sky-500"
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={limparSelecaoSemestres}
                  className="rounded-md border border-slate-800 px-2.5 py-1 text-slate-400 hover:text-slate-200"
                >
                  Limpar seleção
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {semestres.map((sem) => {
                const marcado = selecionadosSet.has(sem.id);
                const peso = pesosPorSemestre.get(sem.id) ?? 0;
                return (
                  <button
                    key={sem.id}
                    type="button"
                    onClick={() => toggleSemestre(sem.id)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                      marcado
                        ? "border-sky-500/70 bg-sky-500/15 text-sky-100"
                        : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        marcado ? "bg-sky-400" : "bg-slate-600"
                      }`}
                    />
                    <span className="font-semibold">{sem.id}</span>
                    <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {statusSemestreLabel(sem.status)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {peso > 0 ? `Peso ${peso}` : "Sem peso"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Fluxograma somente-leitura dos semestres selecionados */}
      {semestres.length > 0 && (
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <Lock className="h-3.5 w-3.5 text-amber-400" />
                2. Fluxograma dos Semestres Selecionados (Somente leitura)
              </h3>
              <p className="text-[11px] text-slate-400">
                Defina ou simule menções abaixo (ideal para disciplinas sem nota lançada ou em
                curso). Arraste horizontalmente para navegar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 text-[11px] text-slate-400">Preencher sem nota:</span>
              {(["SS", "MS", "MM"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={semestresVisiveis.length === 0}
                  onClick={() => preencherSemNota(m)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-sky-500 disabled:opacity-40"
                >
                  {m}
                </button>
              ))}
              {alteracoesAtivas > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSimulacoes({});
                    setAvisoCalculo(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-500 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurar ({alteracoesAtivas})
                </button>
              )}
              <button
                type="button"
                onClick={handleCalcularIra}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Calcular IRA
              </button>
            </div>
          </div>

          {avisoCalculo && (
            <div className="flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
              <span>{avisoCalculo}</span>
            </div>
          )}

          {semestresVisiveis.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              Nenhum semestre selecionado acima. Marque ao menos um semestre para visualizar as
              disciplinas e escolher as menções.
            </div>
          ) : (
            <div
              ref={scrollRef}
              onMouseDown={handleMouseDownScroll}
              onClickCapture={handleClickCaptureScroll}
              className={`flowchart-scroll overflow-x-auto pb-2 select-none ${
                isDraggingScroll ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              <div className="flex gap-4">
                {semestresVisiveis.map((sem) => {
                  const pesoSem = pesosPorSemestre.get(sem.id) ?? 0;
                  const resumoSem = pontoPorSemestre.get(sem.id);
                  const creditosValidados = sem.disciplinas
                    .filter((d) => d.mencao !== "TR")
                    .reduce((acc, d) => acc + d.creditos, 0);

                  return (
                    <div
                      key={sem.id}
                      className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-800 bg-slate-950/90 p-3"
                    >
                      <div className="mb-3 space-y-1.5 border-b border-slate-800 pb-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-sky-300">
                            {sem.id}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                            {pesoSem > 0 ? `Peso ${pesoSem}` : "Sem peso no IRA"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {statusSemestreLabel(sem.status)} • {creditosValidados} cr
                          </span>
                          <span className="font-semibold text-emerald-300">
                            IRA sem.:{" "}
                            {resumoSem?.iraSemestreProjetado !== null &&
                            resumoSem?.iraSemestreProjetado !== undefined
                              ? resumoSem.iraSemestreProjetado.toFixed(4)
                              : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {sem.disciplinas.map((item) => {
                          const codUpper = item.codigo.toUpperCase();
                          const nomeDisc =
                            matriz.disciplinas[codUpper]?.nome ??
                            item.nomeManual ??
                            "Disciplina";
                          const ehTrancada = item.mencao === "TR";
                          const ehNeutra = MENCOES_SEMPRE_NEUTRAS.has(item.mencao);
                          const override = simulacoes[item.id];
                          const valorSelect =
                            override === "IGNORAR"
                              ? "IGNORAR"
                              : override !== undefined
                                ? override
                                : ehMencaoNumericaIra(item.mencao)
                                  ? item.mencao
                                  : "";
                          const mencaoEfetiva =
                            valorSelect && valorSelect !== "IGNORAR"
                              ? (valorSelect as MencaoUnB)
                              : item.mencao;
                          const foiEditada = override !== undefined;

                          return (
                            <article
                              key={item.id}
                              className={`rounded-lg border p-2.5 text-xs ${
                                ehTrancada
                                  ? "border-slate-800 bg-slate-900/45 text-slate-400 opacity-55"
                                  : foiEditada
                                    ? "border-sky-500/60 bg-sky-950/25"
                                    : ehMencaoNumericaIra(mencaoEfetiva)
                                      ? "border-emerald-500/40 bg-emerald-950/20"
                                      : "border-slate-800 bg-slate-900/80"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono font-semibold text-slate-100">
                                  {codUpper}
                                </span>
                                <div className="flex items-center gap-1">
                                  {valorSelect && valorSelect !== "IGNORAR" && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${estiloBadgeMencao(
                                        valorSelect as MencaoUnB
                                      )}`}
                                    >
                                      {valorSelect}
                                    </span>
                                  )}
                                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                                    {item.creditos} cr
                                  </span>
                                </div>
                              </div>

                              <p className="mt-1 font-medium leading-snug text-slate-200">
                                {nomeDisc}
                              </p>

                              {ehNeutra || pesoSem === 0 || item.creditos <= 0 ? (
                                <p className="mt-2 rounded bg-slate-800/80 px-2 py-1 text-[10px] text-slate-400">
                                  {ehTrancada
                                    ? "Trancada (não entra no IRA)"
                                    : pesoSem === 0
                                      ? "Aproveitamento (fora do IRA)"
                                      : `${item.mencao} (não entra no IRA)`}
                                </p>
                              ) : (
                                <div className="mt-2 space-y-1">
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-slate-400">
                                      {ehMencaoNumericaIra(item.mencao)
                                        ? `Histórico: ${item.mencao}`
                                        : `Sem nota (${item.mencao})`}
                                    </span>
                                    {foiEditada && (
                                      <span className="font-semibold text-sky-300">
                                        Simulada
                                      </span>
                                    )}
                                  </div>
                                  <select
                                    value={valorSelect}
                                    aria-label={`Menção para IRA de ${codUpper}`}
                                    onChange={(e) => {
                                      const val = e.target.value as MencaoUnB | "";
                                      setSimulacoes((prev) => {
                                        const copia = { ...prev };
                                        if (!val) {
                                          if (ehMencaoNumericaIra(item.mencao)) {
                                            copia[item.id] = "IGNORAR";
                                          } else {
                                            delete copia[item.id];
                                          }
                                        } else if (val === item.mencao) {
                                          delete copia[item.id];
                                        } else {
                                          copia[item.id] = val;
                                        }
                                        return copia;
                                      });
                                    }}
                                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
                                  >
                                    <option value="">— Não entra no IRA</option>
                                    {MENCOES_SIMULACAO.map((op) => (
                                      <option key={op.value} value={op.value}>
                                        {op.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Resultado e evolução por semestre */}
      <section
        ref={resultadoRef}
        className={`space-y-4 rounded-xl border bg-slate-900/70 p-4 transition ${
          destacarResultado
            ? "border-sky-500 ring-1 ring-sky-500/40"
            : "border-slate-800"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            3. Resultado do Cálculo do IRA
          </h3>
          <span className="text-[11px] text-slate-400">
            Fórmula: Σ(Menção × Créditos × Peso) / Σ(Créditos × Peso)
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="text-xs text-slate-400">IRA do Histórico (nos selecionados)</p>
            <p className="mt-1 text-2xl font-bold text-slate-100">
              {resultado.iraAtual !== null ? resultado.iraAtual.toFixed(4) : "—"}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {resultado.creditosConsideradosAtual} créditos com nota oficial
            </p>
          </div>

          <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-4">
            <p className="text-xs text-sky-200/80">IRA Calculado (com menções escolhidas)</p>
            <p className="mt-1 text-2xl font-bold text-sky-300">
              {resultado.iraProjetado !== null ? resultado.iraProjetado.toFixed(4) : "—"}
            </p>
            <p className="mt-1 text-[11px] text-slate-300">
              {resultado.creditosConsideradosProjetado} créditos considerados
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              Variação vs. Histórico
            </p>
            <p
              className={`mt-1 text-2xl font-bold ${
                resultado.deltaIra === null
                  ? "text-slate-400"
                  : resultado.deltaIra >= 0
                    ? "text-emerald-400"
                    : "text-rose-400"
              }`}
            >
              {resultado.deltaIra !== null
                ? `${resultado.deltaIra >= 0 ? "+" : ""}${resultado.deltaIra.toFixed(4)}`
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {semestresVisiveis.length} semestre(s) no recorte
            </p>
          </div>
        </div>

        {totalSemNotaSelecionados > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              {totalSemNotaSelecionados} disciplina(s) nos semestres selecionados ainda estão
              sem menção numérica e não entraram na conta. Selecione a menção desejada nos cards
              acima para incluí-las.
            </span>
          </div>
        )}

        {resultado.historicoPorSemestre.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Semestre</th>
                  <th className="px-3 py-2">Peso</th>
                  <th className="px-3 py-2">Créditos considerados</th>
                  <th className="px-3 py-2">Sem nota</th>
                  <th className="px-3 py-2">IRA do semestre</th>
                  <th className="px-3 py-2">IRA acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {resultado.historicoPorSemestre.map((ponto) => (
                  <tr key={ponto.semestreId} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2 font-semibold text-sky-300">
                      {ponto.semestreId}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {ponto.pesoPeriodo > 0 ? ponto.pesoPeriodo : "—"}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {ponto.creditosSemestreProjetado} cr
                    </td>
                    <td className="px-3 py-2 text-slate-400">
                      {ponto.disciplinasSemNota > 0 ? ponto.disciplinasSemNota : "0"}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-200">
                      {ponto.iraSemestreProjetado !== null
                        ? ponto.iraSemestreProjetado.toFixed(4)
                        : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-emerald-300">
                      {ponto.iraAcumuladoProjetado !== null
                        ? ponto.iraAcumuladoProjetado.toFixed(4)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
