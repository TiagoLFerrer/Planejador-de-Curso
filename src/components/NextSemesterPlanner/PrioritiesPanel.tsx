import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Maximize2,
  Plus,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  matchesSmartSearch,
  PESOS_PRIORIDADE_LABELS,
  type OfertaEnriquecida,
  type PesoPrioridadeMateria,
  type PrioridadeMateria,
  type ResultadoOtimizacaoGrade,
  type SolucaoGradeOtima,
} from "../../core/schedule/scheduleEngine";
import { useVerticalDragScroll } from "../../hooks/useVerticalDragScroll";

export interface DisciplinaResumoOferta {
  codigo: string;
  nome: string;
  departamento: string;
  turmas: OfertaEnriquecida[];
}

interface PrioritiesPanelProps {
  prioridades: PrioridadeMateria[];
  disciplinasDisponiveis: DisciplinaResumoOferta[];
  ofertasPorCodigo: Map<string, OfertaEnriquecida[]>;
  allowFallbackUnselected: boolean;
  onChangeAllowFallback: (val: boolean) => void;
  resultado: ResultadoOtimizacaoGrade | null;
  previewIds: string[] | null;
  onAddSubject: (codigo: string) => void;
  onImportFromGrid: () => void;
  canImportFromGrid: boolean;
  onRemoveSubject: (codigo: string) => void;
  onMoveSubject: (index: number, delta: -1 | 1) => void;
  onChangeWeight: (codigo: string, weight: PesoPrioridadeMateria) => void;
  onToggleCollapse: (codigo: string) => void;
  onToggleSelectAllProfs: (codigo: string, selectAll: boolean) => void;
  onToggleProf: (codigo: string, prof: string) => void;
  onMoveProf: (codigo: string, prof: string, delta: -1 | 1) => void;
  onRateProf: (codigo: string, prof: string, rating: number) => void;
  onRunOptimizer: () => void;
  onTogglePreviewSolution: (sol: SolucaoGradeOtima) => void;
  onClearPreview: () => void;
  onApplySolution: (sol: SolucaoGradeOtima) => void;
  onSaveSolution: (sol: SolucaoGradeOtima, idx: number) => void;
  onOpenWideModal?: () => void;
  modoModal?: boolean;
}

export function PrioritiesPanel({
  prioridades,
  disciplinasDisponiveis,
  ofertasPorCodigo,
  allowFallbackUnselected,
  onChangeAllowFallback,
  resultado,
  previewIds,
  onAddSubject,
  onImportFromGrid,
  canImportFromGrid,
  onRemoveSubject,
  onMoveSubject,
  onChangeWeight,
  onToggleCollapse,
  onToggleSelectAllProfs,
  onToggleProf,
  onMoveProf,
  onRateProf,
  onRunOptimizer,
  onTogglePreviewSolution,
  onClearPreview,
  onApplySolution,
  onSaveSolution,
  onOpenWideModal,
  modoModal = false,
}: PrioritiesPanelProps) {
  const [busca, setBusca] = useState("");
  const { scrollRef, isDragging, dragHandlers } = useVerticalDragScroll();

  const codigosNaLista = useMemo(
    () => new Set(prioridades.map((p) => p.codigo.toUpperCase())),
    [prioridades]
  );

  const resultadosBusca = useMemo(() => {
    const q = busca.trim();
    if (!q) return [];
    const encontrados: { disc: DisciplinaResumoOferta; score: number }[] = [];
    for (const disc of disciplinasDisponiveis) {
      let best = -1;
      for (const o of disc.turmas) {
        const m = matchesSmartSearch(o, q);
        if (m.matched && m.score > best) best = m.score;
      }
      if (best >= 0) {
        encontrados.push({ disc, score: best });
      }
    }
    const maxScore = encontrados.reduce((m, it) => Math.max(m, it.score), -1);
    const filtrados =
      maxScore >= 90 ? encontrados.filter((it) => it.score >= 90) : encontrados;
    return filtrados
      .sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.disc.codigo.localeCompare(b.disc.codigo)
      )
      .slice(0, 10)
      .map((it) => it.disc);
  }, [busca, disciplinasDisponiveis]);

  const previewSig = previewIds ? previewIds.slice().sort().join("|") : "";

  const listaCards = (
    <div className="space-y-3">
      {prioridades.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
          Nenhuma matéria na lista de prioridades. Busque matérias acima ou clique em{" "}
          <strong className="text-sky-300">★ Priorizar</strong> /{" "}
          <strong className="text-sky-300">+ Ótima</strong> no Catálogo.
        </div>
      ) : (
        prioridades.map((pref, subjIdx) => {
          const turmasDisc = ofertasPorCodigo.get(pref.codigo.toUpperCase()) ?? [];
          const porProfessor = new Map<string, OfertaEnriquecida[]>();
          for (const t of turmasDisc) {
            const arr = porProfessor.get(t.professor) ?? [];
            arr.push(t);
            porProfessor.set(t.professor, arr);
          }

          const selectedCount = pref.profOrder.filter(
            (p) => Boolean(pref.selectedProfs[p])
          ).length;

          let rankCounter = 0;

          return (
            <div
              key={pref.codigo}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                    {subjIdx + 1}ª
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleCollapse(pref.codigo)}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                    title="Expandir/recolher professores"
                  >
                    {pref.collapsed ? (
                      <ChevronRight className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <span className="font-mono font-bold text-slate-100">{pref.codigo}</span>
                  <span className="truncate font-medium text-slate-300" title={pref.nome}>
                    {pref.nome}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={subjIdx === 0}
                    onClick={() => onMoveSubject(subjIdx, -1)}
                    title="Subir prioridade da matéria"
                    className="rounded border border-slate-800 p-1 text-slate-400 hover:text-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={subjIdx === prioridades.length - 1}
                    onClick={() => onMoveSubject(subjIdx, 1)}
                    title="Descer prioridade da matéria"
                    className="rounded border border-slate-800 p-1 text-slate-400 hover:text-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveSubject(pref.codigo)}
                    title="Remover da lista de prioridades"
                    className="rounded border border-slate-800 p-1 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  Prioridade:
                  <select
                    value={pref.weight}
                    onChange={(e) =>
                      onChangeWeight(
                        pref.codigo,
                        Number(e.target.value) as PesoPrioridadeMateria
                      )
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-100"
                  >
                    <option value={4}>Obrigatória (Máxima)</option>
                    <option value={3}>Alta</option>
                    <option value={2}>Média</option>
                    <option value={1}>Baixa (Optativa)</option>
                  </select>
                </label>

                <span className="text-[11px] text-slate-400">
                  {selectedCount}/{pref.profOrder.length} prof(s) aceito(s)
                </span>
              </div>

              {!pref.collapsed && (
                <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">
                      Ordene e avalie os professores (1–5★):
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleSelectAllProfs(pref.codigo, true)}
                        className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:border-sky-500"
                      >
                        Marcar todos
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSelectAllProfs(pref.codigo, false)}
                        className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400 hover:text-slate-200"
                      >
                        Desmarcar todos
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {pref.profOrder.map((profName, pIdx) => {
                      const offs = porProfessor.get(profName) ?? [];
                      const isSel = Boolean(pref.selectedProfs[profName]);
                      if (isSel) rankCounter += 1;
                      const rankLabel = isSel ? `${rankCounter}º` : "—";
                      const rating = pref.profRatings[profName] ?? 3;
                      const schedulesStr = offs
                        .map((o) => `${o.horarioSigaa} (${o.humanReadable})`)
                        .join(" · ");

                      return (
                        <div
                          key={profName}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                            isSel
                              ? "border-slate-700 bg-slate-900/90"
                              : "border-slate-800/70 bg-slate-900/40 opacity-55"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isSel}
                              onChange={() => onToggleProf(pref.codigo, profName)}
                              className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                            />
                            <span className="w-5 shrink-0 font-mono text-[10px] font-bold text-amber-300">
                              {rankLabel}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-100">
                                {profName}
                              </div>
                              {schedulesStr && (
                                <div className="truncate text-[10px] text-slate-400">
                                  {schedulesStr}
                                </div>
                              )}
                            </div>
                          </label>

                          <div className="flex shrink-0 items-center gap-1">
                            <div className="flex items-center">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => onRateProf(pref.codigo, profName, s)}
                                  title={`${s} estrela(s)`}
                                  className={`p-0.5 ${
                                    s <= rating ? "text-amber-400" : "text-slate-600"
                                  }`}
                                >
                                  <Star
                                    className="h-3 w-3"
                                    fill={s <= rating ? "currentColor" : "none"}
                                  />
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => onMoveProf(pref.codigo, profName, -1)}
                              title="Subir professor"
                              className="rounded border border-slate-700 p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === pref.profOrder.length - 1}
                              onClick={() => onMoveProf(pref.codigo, profName, 1)}
                              title="Descer professor"
                              className="rounded border border-slate-700 p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  const listaSolucoes = resultado && (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <strong className="text-slate-100">
          Melhores grades encontradas ({resultado.solutions.length})
        </strong>
        {previewIds && previewIds.length > 0 && (
          <button
            type="button"
            onClick={onClearPreview}
            className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
          >
            Limpar prévia
          </button>
        )}
      </div>

      {resultado.blockedSubjects.length > 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          Sem professor/turno compatível selecionado: {resultado.blockedSubjects.join(", ")}
        </div>
      )}

      {resultado.impossiblePairs.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>
            Conflito inevitável nas turmas aceitas:{" "}
            {resultado.impossiblePairs
              .map((p) => `${p.subjectA} × ${p.subjectB}`)
              .join("; ")}
          </span>
        </div>
      )}

      {resultado.solutions.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
          Nenhuma combinação sem conflito encontrada. Experimente marcar mais professores,
          liberar mais turnos ou ativar a opção de usar não selecionados.
        </div>
      ) : (
        resultado.solutions.map((sol, idx) => {
          const totalCred = sol.offerings.reduce((acc, o) => acc + (o.creditos || 0), 0);
          const solSig = sol.offerings
            .map((o) => o.id)
            .sort()
            .join("|");
          const isPreview = Boolean(previewSig && previewSig === solSig);

          return (
            <div
              key={sol.signature}
              className={`rounded-xl border p-3 text-xs ${
                isPreview
                  ? "border-indigo-400 bg-indigo-950/30"
                  : "border-slate-800 bg-slate-950/80"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-slate-100">Grade Ótima #{idx + 1}</strong>{" "}
                  <span className="text-[11px] text-slate-400">
                    · {sol.subjectCount}/{sol.totalRequested} matérias · {totalCred} cr · Score{" "}
                    {sol.totalProfScore}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onTogglePreviewSolution(sol)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                      isPreview
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-slate-700 text-slate-200 hover:border-sky-500"
                    }`}
                  >
                    {isPreview ? (
                      <>
                        <EyeOff className="h-3 w-3" />
                        Ocultar
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" />
                        Prévia
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveSolution(sol, idx)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-500"
                  >
                    <Save className="h-3 w-3" />
                    Salvar
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplySolution(sol)}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                  >
                    <Sparkles className="h-3 w-3" />
                    Aplicar na Grade
                  </button>
                </div>
              </div>

              <div className="mt-2 space-y-1">
                {sol.items.map((it) => {
                  const o = it.offering;
                  const pref = prioridades.find(
                    (p) => p.codigo.toUpperCase() === o.codigoDisciplina
                  );
                  const subjIdx = pref ? prioridades.indexOf(pref) + 1 : null;
                  return (
                    <div
                      key={o.id}
                      className="flex items-center justify-between gap-2 rounded bg-slate-900/70 px-2 py-1 text-[11px]"
                    >
                      <span className="min-w-0 truncate text-slate-200">
                        {subjIdx && (
                          <span className="mr-1 rounded bg-slate-800 px-1 py-0.5 text-[10px] text-sky-300">
                            {subjIdx}ª {pref ? PESOS_PRIORIDADE_LABELS[pref.weight] : ""}
                          </span>
                        )}
                        <strong>{o.codigoDisciplina}</strong> · {o.professor}{" "}
                        <span className="text-amber-300">
                          {it.isUnselected ? "(Fallback)" : `(★${it.rank}º · ${it.rating}★)`}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-sky-300">
                        {o.horarioSigaa}
                      </span>
                    </div>
                  );
                })}
              </div>

              {sol.omittedSubjects.length > 0 && (
                <p className="mt-1.5 text-[11px] text-amber-300">
                  Não coube por conflito: {sol.omittedSubjects.join(", ")}
                </p>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  const barraToolbarBusca = (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar matéria para priorizar (ex: FISICA 2, MAT0026)..."
          className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
        />
        {resultadosBusca.length > 0 && (
          <div className="absolute left-0 right-0 top-9 z-30 max-h-56 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl">
            {resultadosBusca.map((disc) => {
              const jaNaLista = codigosNaLista.has(disc.codigo.toUpperCase());
              return (
                <button
                  key={disc.codigo}
                  type="button"
                  onClick={() => {
                    onAddSubject(disc.codigo);
                    setBusca("");
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-800"
                >
                  <span className="min-w-0 truncate text-slate-200">
                    <span className="font-mono font-semibold text-sky-300">
                      {disc.codigo}
                    </span>{" "}
                    {disc.nome}{" "}
                    <span className="text-slate-400">({disc.turmas.length} turmas)</span>
                  </span>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ${
                      jaNaLista
                        ? "bg-slate-800 text-slate-300"
                        : "bg-sky-600 text-white"
                    }`}
                  >
                    {jaNaLista ? "Na lista ✓" : "+ Adicionar"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!canImportFromGrid}
            onClick={onImportFromGrid}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-500 disabled:opacity-40"
          >
            <Download className="h-3 w-3" />
            Importar da Grade
          </button>
          {onOpenWideModal && (
            <button
              type="button"
              onClick={onOpenWideModal}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25"
            >
              <Maximize2 className="h-3 w-3" />
              Tela Ampla
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={prioridades.length === 0}
          onClick={onRunOptimizer}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-45"
        >
          <Wand2 className="h-3.5 w-3.5" />
          Montar Grade Ótima
        </button>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
        <input
          type="checkbox"
          checked={allowFallbackUnselected}
          onChange={(e) => onChangeAllowFallback(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
        />
        Usar professores não selecionados apenas se não houver encaixe
      </label>
    </div>
  );

  if (modoModal) {
    return (
      <div className="grid flex-1 gap-4 overflow-hidden lg:grid-cols-2">
        <div className="flex min-h-0 flex-col gap-3">
          {barraToolbarBusca}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">{listaCards}</div>
        </div>
        <div className="min-h-0 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          {resultado ? (
            listaSolucoes
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400">
              Configure a prioridade das matérias e professores à esquerda e clique em{" "}
              <strong className="mx-1 text-indigo-300">Montar Grade Ótima</strong> para
              comparar as melhores combinações sem conflito.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {barraToolbarBusca}
      <div
        ref={scrollRef}
        {...dragHandlers}
        className={`vertical-drag-scroll max-h-[600px] space-y-3 overflow-y-auto pr-1 ${
          isDragging ? "cursor-grabbing select-none" : "cursor-grab"
        }`}
      >
        {listaCards}
        {resultado && (
          <div className="border-t border-slate-800 pt-3">{listaSolucoes}</div>
        )}
      </div>
    </div>
  );
}

interface PrioritiesModalProps extends Omit<PrioritiesPanelProps, "modoModal" | "onOpenWideModal"> {
  onClose: () => void;
}

export function PrioritiesModal({ onClose, ...props }: PrioritiesModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-6xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-indigo-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Prioridades de Matérias × Professores · Montador de Grade Ótima
              </h3>
              <p className="text-xs text-slate-400">
                Defina o ranking das matérias, marque os professores aceitos, atribua
                estrelas (1–5) e gere as melhores combinações sem conflito.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-5">
          <PrioritiesPanel {...props} modoModal />
        </div>
      </div>
    </div>
  );
}
