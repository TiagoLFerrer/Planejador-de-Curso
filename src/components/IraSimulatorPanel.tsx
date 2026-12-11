import { useEffect, useMemo, useRef, useState } from "react";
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
  calcularMp,
  calcularPesoSemestrePorId,
  disciplinaPertenceModuloIntegrante,
  PESOS_MENCAO_IRA,
  type MencaoSimulacaoIra,
} from "../core/ira/iraCalculator";
import { useHorizontalDragScroll } from "../hooks/useHorizontalDragScroll";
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

  const [subAba, setSubAba] = useState<"IRA" | "MP">("IRA");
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
  const {
    scrollRef,
    isDragging: isDraggingScroll,
    dragHandlers: scrollDragHandlers,
  } = useHorizontalDragScroll();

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

  const resultadoMp = useMemo(
    () =>
      calcularMp(semestres, matriz, simulacoes, {
        semestresSelecionados,
      }),
    [semestres, matriz, simulacoes, semestresSelecionados]
  );

  const pontoPorSemestre = useMemo(() => {
    const mapa = new Map<string, (typeof resultado.historicoPorSemestre)[number]>();
    for (const p of resultado.historicoPorSemestre) {
      mapa.set(p.semestreId, p);
    }
    return mapa;
  }, [resultado]);

  const pontoMpPorSemestre = useMemo(() => {
    const mapa = new Map<string, (typeof resultadoMp.historicoPorSemestre)[number]>();
    for (const p of resultadoMp.historicoPorSemestre) {
      mapa.set(p.semestreId, p);
    }
    return mapa;
  }, [resultadoMp]);

  const totalSemNotaSelecionados = useMemo(
    () =>
      subAba === "IRA"
        ? resultado.historicoPorSemestre.reduce(
            (acc, p) => acc + p.disciplinasSemNota,
            0
          )
        : resultadoMp.historicoPorSemestre.reduce(
            (acc, p) => acc + p.disciplinasSemNota,
            0
          ),
    [subAba, resultado, resultadoMp]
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
        if (subAba === "IRA" && pesoSem <= 0) continue;
        for (const item of sem.disciplinas) {
          if (item.creditos <= 0 || MENCOES_SEMPRE_NEUTRAS.has(item.mencao)) {
            continue;
          }
          if (subAba === "MP" && !disciplinaPertenceModuloIntegrante(item, matriz)) {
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

  const handleCalcularIndice = () => {
    const sigla = subAba;
    if (semestresVisiveis.length === 0) {
      setAvisoCalculo(`Selecione ao menos um semestre para calcular ${sigla === "IRA" ? "o IRA" : "a MP"}.`);
      return;
    }
    const valorFinal =
      subAba === "IRA" ? resultado.iraProjetado : resultadoMp.mpProjetada;
    const creditosFinal =
      subAba === "IRA"
        ? resultado.creditosConsideradosProjetado
        : resultadoMp.creditosConsideradosProjetado;

    if (valorFinal === null) {
      setAvisoCalculo(
        `Atribua menções (SS, MS, MM, MI, II ou SR) às disciplinas elegíveis dos semestres selecionados para calcular ${sigla === "IRA" ? "o IRA" : "a MP"}.`
      );
      return;
    }
    setAvisoCalculo(
      `${sigla} calculado${subAba === "MP" ? "a" : ""} em ${semestresVisiveis.length} semestre(s): ${valorFinal.toFixed(4)} (${creditosFinal} créditos considerados).`
    );
    setDestacarResultado(true);
    setTimeout(() => setDestacarResultado(false), 1800);
    resultadoRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const alteracoesAtivas = Object.keys(simulacoes).length;

  return (
    <div className="space-y-6">
      {/* Sub-abas IRA vs MP */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setSubAba("IRA");
              setAvisoCalculo(null);
            }}
            className={`rounded-md px-3.5 py-1.5 font-semibold transition ${
              subAba === "IRA"
                ? "bg-sky-600 text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Calculadora de IRA
          </button>
          <button
            type="button"
            onClick={() => {
              setSubAba("MP");
              setAvisoCalculo(null);
            }}
            className={`rounded-md px-3.5 py-1.5 font-semibold transition ${
              subAba === "MP"
                ? "bg-sky-600 text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Calculadora de MP
          </button>
        </div>

        <span className="text-[11px] text-slate-400">
          {subAba === "IRA"
            ? "IRA: média global ponderada por créditos e semestre (até peso 6)."
            : "MP: média ponderada por créditos apenas nas matérias obrigatórias e optativas do curso (sem Módulo Livre)."}
        </span>
      </div>

      {/* Cabeçalho e seleção de semestres */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Calculator className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {subAba === "IRA"
                  ? "Calculadora e Simulador de IRA (UnB)"
                  : "Calculadora e Simulador de MP — Média Ponderada (UnB)"}
              </h2>
              <p className="text-xs text-slate-400">
                {subAba === "IRA"
                  ? "Selecione os semestres e preencha ou simule menções no fluxograma sem alterar seu plano principal."
                  : "Considera apenas o módulo integrante do curso (obrigatórias e optativas), desconsiderando Módulo Livre e peso por período."}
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
                const qtdCurso = sem.disciplinas.filter((d) =>
                  disciplinaPertenceModuloIntegrante(d, matriz)
                ).length;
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
                      {subAba === "IRA"
                        ? peso > 0
                          ? `Peso ${peso}`
                          : "Sem peso"
                        : `${qtdCurso} no curso`}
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
                onClick={handleCalcularIndice}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {subAba === "IRA" ? "Calcular IRA" : "Calcular MP"}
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
              {...scrollDragHandlers}
              className={`flowchart-scroll overflow-x-auto overscroll-x-contain pb-2 ${
                isDraggingScroll ? "cursor-grabbing select-none" : "cursor-grab"
              }`}
            >
              <div className="flex gap-4">
                {semestresVisiveis.map((sem) => {
                  const pesoSem = pesosPorSemestre.get(sem.id) ?? 0;
                  const resumoSem = pontoPorSemestre.get(sem.id);
                  const resumoMpSem = pontoMpPorSemestre.get(sem.id);
                  const mediaSem =
                    subAba === "IRA"
                      ? resumoSem?.iraSemestreProjetado
                      : resumoMpSem?.mpSemestreProjetada;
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
                            {subAba === "IRA"
                              ? pesoSem > 0
                                ? `Peso ${pesoSem}`
                                : "Sem peso no IRA"
                              : "Módulo Integrante"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {statusSemestreLabel(sem.status)} • {creditosValidados} cr
                          </span>
                          <span className="font-semibold text-emerald-300">
                            {subAba} sem.:{" "}
                            {mediaSem !== null && mediaSem !== undefined
                              ? mediaSem.toFixed(4)
                              : "—"}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {sem.disciplinas.map((item) => {
                          const codUpper = item.codigo.trim().toUpperCase();
                          const nomeDisc =
                            (codUpper ? matriz.disciplinas[codUpper]?.nome : undefined) ??
                            item.nomeManual ??
                            "Matéria avulsa";
                          const ehTrancada = item.mencao === "TR";
                          const ehNeutra = MENCOES_SEMPRE_NEUTRAS.has(item.mencao);
                          const entraNaMp = disciplinaPertenceModuloIntegrante(
                            item,
                            matriz
                          );
                          const foraDoCalculoAtual =
                            ehNeutra ||
                            item.creditos <= 0 ||
                            (subAba === "IRA" ? pesoSem === 0 : !entraNaMp);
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
                                ehTrancada || (subAba === "MP" && !entraNaMp)
                                  ? "border-slate-800 bg-slate-900/45 text-slate-400 opacity-55"
                                  : foiEditada
                                    ? "border-sky-500/60 bg-sky-950/25"
                                    : ehMencaoNumericaIra(mencaoEfetiva)
                                      ? "border-emerald-500/40 bg-emerald-950/20"
                                      : "border-slate-800 bg-slate-900/80"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                {codUpper ? (
                                  <span className="font-mono font-semibold text-slate-100">
                                    {codUpper}
                                  </span>
                                ) : (
                                  <span className="rounded border border-dashed border-slate-600 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                                    Avulsa
                                  </span>
                                )}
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

                              {foraDoCalculoAtual ? (
                                <p className="mt-2 rounded bg-slate-800/80 px-2 py-1 text-[10px] text-slate-400">
                                  {ehTrancada
                                    ? `Trancada (não entra ${subAba === "IRA" ? "no IRA" : "na MP"})`
                                    : subAba === "MP" && !entraNaMp
                                      ? "Módulo Livre (não entra na MP)"
                                      : subAba === "IRA" && pesoSem === 0
                                        ? "Aproveitamento (fora do IRA)"
                                        : `${item.mencao} (não entra ${subAba === "IRA" ? "no IRA" : "na MP"})`}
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
                                    aria-label={`Menção para ${subAba} de ${codUpper || nomeDisc}`}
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
                                    <option value="">
                                      — Não entra {subAba === "IRA" ? "no IRA" : "na MP"}
                                    </option>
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
            {subAba === "IRA"
              ? "3. Resultado do Cálculo do IRA"
              : "3. Resultado do Cálculo da MP (Média Ponderada)"}
          </h3>
          <span className="text-[11px] text-slate-400">
            {subAba === "IRA"
              ? "Fórmula: Σ(Menção × Créditos × Peso) / Σ(Créditos × Peso)"
              : "Fórmula: Σ(Menção × Créditos) / Σ(Créditos) — Módulo Integrante"}
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(() => {
            const valorAtual =
              subAba === "IRA" ? resultado.iraAtual : resultadoMp.mpAtual;
            const credAtual =
              subAba === "IRA"
                ? resultado.creditosConsideradosAtual
                : resultadoMp.creditosConsideradosAtual;
            const valorProj =
              subAba === "IRA" ? resultado.iraProjetado : resultadoMp.mpProjetada;
            const credProj =
              subAba === "IRA"
                ? resultado.creditosConsideradosProjetado
                : resultadoMp.creditosConsideradosProjetado;
            const deltaVal =
              subAba === "IRA" ? resultado.deltaIra : resultadoMp.deltaMp;

            return (
              <>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <p className="text-xs text-slate-400">
                    {subAba} do Histórico (nos selecionados)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-100">
                    {valorAtual !== null ? valorAtual.toFixed(4) : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {credAtual} créditos com nota oficial
                  </p>
                </div>

                <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-4">
                  <p className="text-xs text-sky-200/80">
                    {subAba === "IRA" ? "IRA Calculado" : "MP Calculada"} (com menções
                    escolhidas)
                  </p>
                  <p className="mt-1 text-2xl font-bold text-sky-300">
                    {valorProj !== null ? valorProj.toFixed(4) : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {credProj} créditos considerados
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <p className="flex items-center gap-1.5 text-xs text-slate-400">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                    Variação vs. Histórico
                  </p>
                  <p
                    className={`mt-1 text-2xl font-bold ${
                      deltaVal === null
                        ? "text-slate-400"
                        : deltaVal >= 0
                          ? "text-emerald-400"
                          : "text-rose-400"
                    }`}
                  >
                    {deltaVal !== null
                      ? `${deltaVal >= 0 ? "+" : ""}${deltaVal.toFixed(4)}`
                      : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {semestresVisiveis.length} semestre(s) no recorte
                  </p>
                </div>
              </>
            );
          })()}
        </div>

        {subAba === "MP" && resultadoMp.disciplinasIgnoradasModuloLivre > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
            <AlertCircle className="h-4 w-4 shrink-0 text-sky-400" />
            <span>
              {resultadoMp.disciplinasIgnoradasModuloLivre} disciplina(s) de Módulo Livre
              ficaram de fora do cálculo da MP (Art. 3º da Resolução CEG nº 0001/2020).
            </span>
          </div>
        )}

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

        {((subAba === "IRA" && resultado.historicoPorSemestre.length > 0) ||
          (subAba === "MP" && resultadoMp.historicoPorSemestre.length > 0)) && (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Semestre</th>
                  {subAba === "IRA" && <th className="px-3 py-2">Peso</th>}
                  <th className="px-3 py-2">Créditos considerados</th>
                  <th className="px-3 py-2">Sem nota</th>
                  <th className="px-3 py-2">{subAba} do semestre</th>
                  <th className="px-3 py-2">{subAba} acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {subAba === "IRA"
                  ? resultado.historicoPorSemestre.map((ponto) => (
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
                    ))
                  : resultadoMp.historicoPorSemestre.map((ponto) => (
                      <tr key={ponto.semestreId} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2 font-semibold text-sky-300">
                          {ponto.semestreId}
                        </td>
                        <td className="px-3 py-2 text-slate-300">
                          {ponto.creditosSemestreProjetado} cr
                        </td>
                        <td className="px-3 py-2 text-slate-400">
                          {ponto.disciplinasSemNota > 0 ? ponto.disciplinasSemNota : "0"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-200">
                          {ponto.mpSemestreProjetada !== null
                            ? ponto.mpSemestreProjetada.toFixed(4)
                            : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-emerald-300">
                          {ponto.mpAcumuladaProjetada !== null
                            ? ponto.mpAcumuladaProjetada.toFixed(4)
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
