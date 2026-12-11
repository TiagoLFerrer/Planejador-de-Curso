import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
} from "lucide-react";
import { MENCOES_APROVADAS } from "../../core/curriculum/graph";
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
  gerarCombinacoesSemConflito,
  SLOTS_ORDENADOS_UNB,
} from "../../core/schedule/sigaaTime";
import { buscarOferta, buscarPeriodosOferta } from "../../services/suagrade/suaGradeClient";
import { usePlanStore } from "../../store/usePlanStore";
import type { MatrizCurricular, TurmaOferta } from "../../types/curriculum";

interface NextSemesterPlannerProps {
  matriz: MatrizCurricular;
  onAppliedToFlowchart?: () => void;
}

type StatusElegibilidade = "ELEGIVEL" | "JA_CURSADA" | "BLOQUEADA" | "EXTERNA";

interface DisciplinaOfertaAgrupada {
  codigo: string;
  nome: string;
  status: StatusElegibilidade;
  motivoBloqueio?: string;
  ehObrigatoriaPendente: boolean;
  creditos: number;
  turmas: TurmaOferta[];
}

export function NextSemesterPlanner({
  matriz,
  onAppliedToFlowchart,
}: NextSemesterPlannerProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const configuracao = usePlanStore((s) => s.configuracao);
  const aplicarGradeProximoSemestre = usePlanStore(
    (s) => s.aplicarGradeProximoSemestre
  );

  const [periodos, setPeriodos] = useState<string[]>(["2026.2", "2027.1"]);
  const [periodo, setPeriodo] = useState<string>("2026.2");
  const [origem, setOrigem] = useState<"API_SUAGRADE" | "SNAPSHOT_ESTATICO">(
    "SNAPSHOT_ESTATICO"
  );
  const [busca, setBusca] = useState("");
  const [apenasElegiveis, setApenasElegiveis] = useState(true);
  const [apenasObrigatoriasPendentes, setApenasObrigatoriasPendentes] = useState(false);

  const [turmasOferta, setTurmasOferta] = useState<TurmaOferta[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [turmasSelecionadas, setTurmasSelecionadas] = useState<TurmaOferta[]>([]);
  const [codigosParaCombinar, setCodigosParaCombinar] = useState<string[]>([]);
  const [combinacoes, setCombinacoes] = useState<TurmaOferta[][]>([]);
  const [indiceCombinacao, setIndiceCombinacao] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    buscarPeriodosOferta().then((res) => {
      setPeriodos(res.periodos);
      setPeriodo(res.padrao);
      setOrigem(res.origem);
    });
  }, []);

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
    let cargaHorariaAcumulada = atividadesExtras.reduce(
      (acc, item) => acc + item.cargaHoraria,
      0
    );

    for (const sem of semestres) {
      for (const item of sem.disciplinas) {
        const cod = item.codigo.toUpperCase();
        if (
          MENCOES_APROVADAS.has(item.mencao) ||
          (item.mencao === "MATR" && configuracao.considerarEmCursoComoAprovadas)
        ) {
          if (!codigosCumpridos.has(cod)) {
            codigosCumpridos.add(cod);
            cargaHorariaAcumulada += item.creditos * 15;
          }
        }
      }
    }

    return {
      codigosCumpridos,
      cargaHorariaAcumulada,
      disciplinasMatriz: matriz.disciplinas,
    };
  }, [semestres, atividadesExtras, configuracao.considerarEmCursoComoAprovadas, matriz]);

  const disciplinasAgrupadas = useMemo(() => {
    const mapa = new Map<string, TurmaOferta[]>();
    for (const t of turmasOferta) {
      const cod = t.codigoDisciplina.toUpperCase();
      const lista = mapa.get(cod) ?? [];
      lista.push(t);
      mapa.set(cod, lista);
    }

    const grupos: DisciplinaOfertaAgrupada[] = [];
    for (const [codigo, turmas] of mapa.entries()) {
      const discMatriz = matriz.disciplinas[codigo];
      let status: StatusElegibilidade = "EXTERNA";
      let motivoBloqueio: string | undefined;
      let ehObrigatoriaPendente = false;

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

      if (apenasElegiveis && (status === "BLOQUEADA" || status === "JA_CURSADA")) {
        continue;
      }
      if (apenasObrigatoriasPendentes && !ehObrigatoriaPendente) {
        continue;
      }

      grupos.push({
        codigo,
        nome: discMatriz?.nome ?? turmas[0].nomeDisciplina,
        status,
        motivoBloqueio,
        ehObrigatoriaPendente,
        creditos: discMatriz?.creditos ?? 4,
        turmas,
      });
    }

    return grupos.sort((a, b) => {
      if (a.ehObrigatoriaPendente !== b.ehObrigatoriaPendente) {
        return a.ehObrigatoriaPendente ? -1 : 1;
      }
      return a.codigo.localeCompare(b.codigo);
    });
  }, [turmasOferta, matriz, contextoAvaliacao, apenasElegiveis, apenasObrigatoriasPendentes]);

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

  const toggleCombinarCodigo = (codigo: string) => {
    setCodigosParaCombinar((prev) =>
      prev.includes(codigo) ? prev.filter((c) => c !== codigo) : [...prev, codigo]
    );
  };

  const handleGerarCombinacoes = () => {
    const grupos = codigosParaCombinar
      .map((cod) => disciplinasAgrupadas.find((d) => d.codigo === cod)?.turmas ?? [])
      .filter((g) => g.length > 0);

    const geradas = gerarCombinacoesSemConflito(grupos, 25);
    setCombinacoes(geradas);
    setIndiceCombinacao(0);
    if (geradas.length > 0) {
      setTurmasSelecionadas(geradas[0]);
      setFeedback(`${geradas.length} combinação(ões) sem choque de horário gerada(s).`);
    } else {
      setFeedback(
        "Não foi possível combinar todas as disciplinas selecionadas sem conflito de horário."
      );
    }
  };

  const navegarCombinacao = (novoIndice: number) => {
    if (combinacoes.length === 0) return;
    const ajustado = (novoIndice + combinacoes.length) % combinacoes.length;
    setIndiceCombinacao(ajustado);
    setTurmasSelecionadas(combinacoes[ajustado]);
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
                Planejador de Grade do Próximo Semestre (Sua Grade UnB)
              </h2>
              <p className="text-xs text-slate-400">
                Consulte turmas ofertadas, filtre pelos seus pré-requisitos e monte sua grade
                semanal sem choques de horário.
              </p>
            </div>
          </div>

          <span
            className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
              origem === "API_SUAGRADE"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-sky-500/40 bg-sky-500/10 text-sky-300"
            }`}
          >
            Fonte:{" "}
            {origem === "API_SUAGRADE"
              ? "API Sua Grade UnB (Tempo Real)"
              : "Snapshot Estático Local (Fallback CORS/Offline)"}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar na oferta por código, nome ou professor (ex: CIC0090)..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
              aria-label="Período letivo da oferta"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              {periodos.map((p) => (
                <option key={p} value={p}>
                  Oferta {p}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-center gap-1 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={apenasElegiveis}
                onChange={(e) => setApenasElegiveis(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
              />
              Ocultar bloqueadas / já cursadas
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={apenasObrigatoriasPendentes}
                onChange={(e) => setApenasObrigatoriasPendentes(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
              />
              Apenas obrigatórias pendentes
            </label>
          </div>
        </div>

        {feedback && (
          <p className="mt-3 text-xs font-medium text-sky-300">{feedback}</p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Coluna Esquerda: Oferta de Disciplinas e Turmas */}
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Oferta ({disciplinasAgrupadas.length} disciplinas)
            </h3>

            {codigosParaCombinar.length > 0 && (
              <button
                type="button"
                onClick={handleGerarCombinacoes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Gerar Grades ({codigosParaCombinar.length})
              </button>
            )}
          </div>

          {combinacoes.length > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
              <span>
                Combinação {indiceCombinacao + 1} de {combinacoes.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => navegarCombinacao(indiceCombinacao - 1)}
                  className="rounded p-1 hover:bg-indigo-500/20"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navegarCombinacao(indiceCombinacao + 1)}
                  className="rounded p-1 hover:bg-indigo-500/20"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {carregando ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
              <RefreshCw className="h-4 w-4 animate-spin" />
              Consultando oferta...
            </div>
          ) : disciplinasAgrupadas.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Nenhuma turma encontrada para os filtros atuais. Digite um código ou nome na busca
              acima para consultar diretamente na API Sua Grade UnB.
            </p>
          ) : (
            <div className="max-h-[640px] space-y-3 overflow-y-auto pr-1">
              {disciplinasAgrupadas.slice(0, 50).map((grupo) => (
                <div
                  key={grupo.codigo}
                  className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-100">
                          {grupo.codigo}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {grupo.creditos} cr
                        </span>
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
                            Falta pré-requisito
                          </span>
                        )}
                        {grupo.status === "EXTERNA" && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                            Módulo Livre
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

                    <label
                      className="flex cursor-pointer items-center gap-1 text-[11px] text-indigo-300"
                      title="Incluir no gerador automático de combinações"
                    >
                      <input
                        type="checkbox"
                        checked={codigosParaCombinar.includes(grupo.codigo)}
                        onChange={() => toggleCombinarCodigo(grupo.codigo)}
                        className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-indigo-500"
                      />
                      Combinar
                    </label>
                  </div>

                  <div className="mt-2 space-y-1.5">
                    {grupo.turmas.map((turma) => {
                      const ativa = turmasSelecionadas.some(
                        (s) =>
                          s.codigoDisciplina === turma.codigoDisciplina &&
                          s.turma === turma.turma &&
                          s.horarioSigaa === turma.horarioSigaa
                      );
                      return (
                        <button
                          key={`${turma.codigoDisciplina}_${turma.turma}_${turma.horarioSigaa}`}
                          type="button"
                          onClick={() => alternarTurma(turma)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                            ativa
                              ? "border-sky-500 bg-sky-500/20 text-sky-100"
                              : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-semibold">T{turma.turma}</span> •{" "}
                            <span className="truncate">{turma.professor}</span>
                            {turma.local && (
                              <span className="ml-1 text-slate-400">({turma.local})</span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono font-semibold text-sky-300">
                            {turma.horarioSigaa || "A definir"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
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

          <div className="overflow-x-auto">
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
