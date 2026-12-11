import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Route,
  Sparkles,
} from "lucide-react";
import { calcularTrajetoriaOtima } from "../core/optimizer/trajectoryOptimizer";
import { formatarRegraOfertaSazonal } from "../core/curriculum/seasonalOfferings";
import { useHorizontalDragScroll } from "../hooks/useHorizontalDragScroll";
import { usePlanStore } from "../store/usePlanStore";
import { SectionHelpButton } from "./HelpModal";
import type { ExpressaoLogica, MatrizCurricular } from "../types/curriculum";

interface OptimizerPanelProps {
  matriz: MatrizCurricular;
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
  onApplied?: () => void;
}

export function OptimizerPanel({
  matriz,
  equivalenciasGlobais,
  onApplied,
}: OptimizerPanelProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const configuracao = usePlanStore((s) => s.configuracao);
  const atualizarConfiguracao = usePlanStore((s) => s.atualizarConfiguracao);
  const aplicarTrajetoriaOtimizada = usePlanStore((s) => s.aplicarTrajetoriaOtimizada);

  const [maxDisciplinas, setMaxDisciplinas] = useState<string>("");
  const [reprovacoesSimuladas, setReprovacoesSimuladas] = useState<string[]>([]);
  const [aplicadoMsg, setAplicadoMsg] = useState(false);
  const { scrollRef, isDragging, dragHandlers } = useHorizontalDragScroll();

  const disciplinasEmCurso = useMemo(
    () =>
      semestres
        .filter((s) => s.status === "EM_CURSO" || s.disciplinas.some((d) => d.mencao === "MATR"))
        .flatMap((s) => s.disciplinas.filter((d) => d.mencao === "MATR")),
    [semestres]
  );

  const resultadoBase = useMemo(
    () =>
      calcularTrajetoriaOtima(matriz, semestres, atividadesExtras, configuracao, {
        maxDisciplinasPorSemestre: maxDisciplinas ? Number(maxDisciplinas) : null,
        equivalenciasGlobais,
      }),
    [matriz, semestres, atividadesExtras, configuracao, maxDisciplinas, equivalenciasGlobais]
  );

  const resultadoSimulado = useMemo(
    () =>
      calcularTrajetoriaOtima(matriz, semestres, atividadesExtras, configuracao, {
        maxDisciplinasPorSemestre: maxDisciplinas ? Number(maxDisciplinas) : null,
        codigosReprovadosSimulados: reprovacoesSimuladas,
        equivalenciasGlobais,
      }),
    [
      matriz,
      semestres,
      atividadesExtras,
      configuracao,
      maxDisciplinas,
      reprovacoesSimuladas,
      equivalenciasGlobais,
    ]
  );

  const toggleSimulacao = (codigo: string) => {
    const up = codigo.toUpperCase();
    setReprovacoesSimuladas((prev) =>
      prev.includes(up) ? prev.filter((c) => c !== up) : [...prev, up]
    );
  };

  const deltaSemestres =
    resultadoSimulado.totalSemestresRestantes - resultadoBase.totalSemestresRestantes;

  const handleAplicar = () => {
    aplicarTrajetoriaOtimizada(resultadoSimulado.semestresFuturos);
    setAplicadoMsg(true);
    setTimeout(() => setAplicadoMsg(false), 3000);
    onApplied?.();
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Motor de Trajetória Ótima
              </h2>
              <p className="text-xs text-slate-400">
                Escalonamento por caminho crítico respeitando pré-requisitos, correquisitos e
                omissões de extensão/estágio.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SectionHelpButton secao="OTIMIZADOR" />
            <button
              type="button"
              onClick={handleAplicar}
              disabled={resultadoSimulado.semestresFuturos.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              Aplicar Trajetória ao Fluxograma
            </button>
          </div>
        </div>

        <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200/90">
          Aviso: a trajetória ótima é pouco eficiente para ser usada no começo do curso, quando
          ainda há muitas decisões em aberto, optativas e choques de horário. Ela entrega
          estimativas mais realistas após os semestres iniciais.
        </p>

        {aplicadoMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            Semestres planejados atualizados no fluxograma com a trajetória calculada!
          </div>
        )}

        <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Objetivo da otimização</label>
            <select
              value={configuracao.objetivo}
              onChange={(e) =>
                atualizarConfiguracao({
                  objetivo: e.target.value as "MINIMIZAR_SEMESTRES" | "EQUILIBRAR_CARGA",
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
            >
              <option value="MINIMIZAR_SEMESTRES">Menor tempo de formatura</option>
              <option value="EQUILIBRAR_CARGA">Equilibrar créditos por semestre</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Mínimo de créditos/semestre
            </label>
            <input
              type="number"
              min={0}
              max={32}
              value={configuracao.minCreditosPorSemestre}
              onChange={(e) =>
                atualizarConfiguracao({ minCreditosPorSemestre: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Máximo de créditos/semestre
            </label>
            <input
              type="number"
              min={4}
              max={40}
              value={configuracao.maxCreditosPorSemestre}
              onChange={(e) =>
                atualizarConfiguracao({ maxCreditosPorSemestre: Number(e.target.value) })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Máx. matérias/semestre (opcional)
            </label>
            <input
              type="number"
              min={1}
              max={12}
              placeholder="Sem limite"
              value={maxDisciplinas}
              onChange={(e) => setMaxDisciplinas(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-xs text-slate-400">Semestres restantes estimados</p>
            <p className="mt-1 text-2xl font-bold text-sky-300">
              {resultadoSimulado.totalSemestresRestantes}
              {reprovacoesSimuladas.length > 0 && deltaSemestres !== 0 && (
                <span
                  className={`ml-2 text-xs font-semibold ${
                    deltaSemestres > 0 ? "text-rose-400" : "text-emerald-400"
                  }`}
                >
                  ({deltaSemestres > 0 ? `+${deltaSemestres}` : deltaSemestres} na simulação)
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-xs text-slate-400">Média por semestre futuro</p>
            <p className="mt-1 text-2xl font-bold text-slate-100">
              {resultadoSimulado.mediaCreditosPorSemestre} cr
            </p>
            <p className="text-[11px] text-slate-400">
              Total restante: {resultadoSimulado.totalCreditosAlocados} créditos
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <Route className="h-3.5 w-3.5 text-amber-400" />
              Caminho Crítico ({resultadoSimulado.caminhoCritico.length} etapas)
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
              {resultadoSimulado.caminhoCritico.length === 0 ? (
                <span className="text-emerald-400">Todas as obrigatórias concluídas!</span>
              ) : (
                resultadoSimulado.caminhoCritico.map((cod, idx) => (
                  <span key={cod} className="inline-flex items-center gap-1">
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono font-semibold text-amber-300">
                      {cod}
                    </span>
                    {idx < resultadoSimulado.caminhoCritico.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-slate-500" />
                    )}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {disciplinasEmCurso.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-purple-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Simulador &quot;E se...?&quot; (Impacto de Reprovar / Trancar no Semestre Atual)
            </h3>
          </div>
          <p className="mb-3 text-xs text-slate-400">
            Marque disciplinas atualmente em curso (MATR) para simular o impacto no tempo de
            formatura caso não sejam aprovadas agora.
          </p>
          <div className="flex flex-wrap gap-2">
            {disciplinasEmCurso.map((disc) => {
              const cod = disc.codigo.toUpperCase();
              const marcada = reprovacoesSimuladas.includes(cod);
              return (
                <label
                  key={disc.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                    marcada
                      ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                      : "border-slate-800 bg-slate-950/80 text-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    onChange={() => toggleSimulacao(cod)}
                    className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-rose-500"
                  />
                  <span className="font-mono font-semibold">{cod}</span>
                  <span>({matriz.disciplinas[cod]?.nome ?? disc.nomeManual ?? cod})</span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {resultadoSimulado.naoAlocadas.length > 0 && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Disciplinas não alocadas automaticamente ({resultadoSimulado.naoAlocadas.length})
          </div>
          <ul className="space-y-1">
            {resultadoSimulado.naoAlocadas.map((item) => (
              <li key={item.codigo}>
                <span className="font-mono font-semibold">{item.codigo}</span> ({item.nome}) —{" "}
                {item.motivo}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Prévia dos Semestres Futuros Calculados
          </h3>
          {resultadoSimulado.semestresFuturos.length > 0 && (
            <span className="text-[11px] text-slate-400">
              Arraste para os lados para navegar entre os semestres.
            </span>
          )}
        </div>
        {resultadoSimulado.semestresFuturos.length === 0 ? (
          <p className="text-xs text-emerald-400">
            Nenhuma disciplina obrigatória pendente para alocar com os filtros atuais.
          </p>
        ) : (
          <div
            ref={scrollRef}
            {...dragHandlers}
            className={`flowchart-scroll flex gap-4 overflow-x-auto overscroll-x-contain pb-2 ${
              isDragging ? "cursor-grabbing select-none" : "cursor-grab"
            }`}
          >
            {resultadoSimulado.semestresFuturos.map((sem) => {
              const totalCred = sem.disciplinas.reduce((a, d) => a + d.creditos, 0);
              return (
                <div
                  key={sem.id}
                  className="w-64 shrink-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-sm font-semibold text-indigo-300">{sem.id}</span>
                    <span className="text-xs text-slate-400">{totalCred} cr</span>
                  </div>
                  <div className="space-y-2">
                    {sem.disciplinas.map((item) => {
                      const cod = item.codigo.toUpperCase();
                      const critico = resultadoSimulado.caminhoCritico.includes(cod);
                      const regraSazonal = formatarRegraOfertaSazonal(cod);
                      return (
                        <div
                          key={item.id}
                          className={`rounded-lg border p-2 text-xs ${
                            critico
                              ? "border-amber-500/45 bg-amber-950/20"
                              : "border-slate-800 bg-slate-900/90"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-slate-100">{cod}</span>
                            <span className="text-[11px] text-slate-400">{item.creditos} cr</span>
                          </div>
                          <p className="mt-0.5 text-slate-300">
                            {matriz.disciplinas[cod]?.nome ?? cod}
                          </p>
                          {(critico || regraSazonal) && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {critico && (
                                <span className="inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                  Caminho crítico
                                </span>
                              )}
                              {regraSazonal && (
                                <span className="inline-block rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                                  {regraSazonal}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
