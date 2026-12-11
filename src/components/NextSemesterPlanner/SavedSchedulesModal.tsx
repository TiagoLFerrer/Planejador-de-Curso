import { useMemo, useState, type FormEvent } from "react";
import { Bookmark, Check, Copy, Pencil, Trash2, Upload, X } from "lucide-react";
import {
  calcularMetricasGrade,
  enriquecerTurmas,
  type OfertaEnriquecida,
} from "../../core/schedule/scheduleEngine";
import type { MatrizCurricular, TurmaOferta } from "../../types/curriculum";
import { VisualTimetable } from "./VisualTimetable";

export interface GradeSalva {
  id: string;
  nome: string;
  periodo: string;
  turmas: TurmaOferta[];
  criadaEm: number;
}

interface SaveScheduleModalProps {
  nomeSugerido: string;
  ofertas: OfertaEnriquecida[];
  onConfirm: (nome: string) => void;
  onClose: () => void;
}

export function SaveScheduleModal({
  nomeSugerido,
  ofertas,
  onConfirm,
  onClose,
}: SaveScheduleModalProps) {
  const [nome, setNome] = useState(nomeSugerido);
  const metricas = useMemo(() => calcularMetricasGrade(ofertas), [ofertas]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(nome.trim() || nomeSugerido);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-100">Salvar Grade</h3>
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-300">
              Nome da grade
            </label>
            <input
              type="text"
              autoFocus
              maxLength={60}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Grade Manhã, Plano A, Sem sexta..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-semibold text-slate-200">
              {metricas.classCount} turma(s) · {metricas.credits} créditos ·{" "}
              <span
                className={
                  metricas.conflictCount > 0 ? "text-rose-400" : "text-emerald-400"
                }
              >
                {metricas.conflictCount > 0
                  ? `${metricas.conflictCount} conflito(s)`
                  : "Sem conflitos"}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              {ofertas
                .map(
                  (o) =>
                    `${o.codigoDisciplina} (${o.professor.split(" ")[0]} · ${o.horarioSigaa})`
                )
                .join(" · ")}
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500"
            >
              Salvar Grade
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SavedSchedulesModalProps {
  gradesSalvas: GradeSalva[];
  matriz: MatrizCurricular;
  canSaveCurrent: boolean;
  onSaveCurrent: () => void;
  onLoadGrade: (grade: GradeSalva) => void;
  onRenameGrade: (id: string, novoNome: string) => void;
  onDuplicateGrade: (id: string) => void;
  onDeleteGrade: (id: string) => void;
  onClose: () => void;
}

export function SavedSchedulesModal({
  gradesSalvas,
  matriz,
  canSaveCurrent,
  onSaveCurrent,
  onLoadGrade,
  onRenameGrade,
  onDuplicateGrade,
  onDeleteGrade,
  onClose,
}: SavedSchedulesModalProps) {
  const [modo, setModo] = useState<"single" | "side-by-side">("single");
  const [ativasIds, setAtivasIds] = useState<string[]>(() =>
    gradesSalvas[0] ? [gradesSalvas[0].id] : []
  );
  const [highlightDiffs, setHighlightDiffs] = useState(true);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nomeEditado, setNomeEditado] = useState("");

  const idsValidos = useMemo(() => {
    const mapa = new Set(gradesSalvas.map((g) => g.id));
    const filtrados = ativasIds.filter((id) => mapa.has(id));
    if (gradesSalvas.length === 0) return [];
    if (modo === "single") {
      return filtrados.length > 0 ? [filtrados[0]] : [gradesSalvas[0].id];
    }
    if (filtrados.length === 0) {
      return gradesSalvas.slice(0, 2).map((g) => g.id);
    }
    if (filtrados.length === 1 && gradesSalvas.length >= 2) {
      const outra = gradesSalvas.find((g) => g.id !== filtrados[0]);
      return outra ? [filtrados[0], outra.id] : filtrados;
    }
    return filtrados.slice(0, 3);
  }, [gradesSalvas, ativasIds, modo]);

  const entradasAtivas = useMemo(
    () =>
      idsValidos
        .map((id) => gradesSalvas.find((g) => g.id === id))
        .filter((g): g is GradeSalva => Boolean(g))
        .map((grade) => {
          const ofertas = enriquecerTurmas(grade.turmas, matriz);
          return {
            grade,
            ofertas,
            metricas: calcularMetricasGrade(ofertas),
          };
        }),
    [idsValidos, gradesSalvas, matriz]
  );

  const diffIds = useMemo(() => {
    const diffs = new Set<string>();
    if (!highlightDiffs || modo !== "side-by-side" || entradasAtivas.length < 2) {
      return diffs;
    }
    const ocorrencias = new Map<string, number>();
    for (const entry of entradasAtivas) {
      const vistos = new Set<string>();
      for (const o of entry.ofertas) {
        if (!vistos.has(o.id)) {
          vistos.add(o.id);
          ocorrencias.set(o.id, (ocorrencias.get(o.id) ?? 0) + 1);
        }
      }
    }
    for (const [id, count] of ocorrencias.entries()) {
      if (count < entradasAtivas.length) {
        diffs.add(id);
      }
    }
    return diffs;
  }, [highlightDiffs, modo, entradasAtivas]);

  const resumoDiferencas = useMemo(() => {
    if (modo !== "side-by-side" || entradasAtivas.length < 2) {
      return { comuns: [] as string[], diferentes: [] as { codigo: string; nome: string; cols: OfertaEnriquecida[][] }[] };
    }
    const porCodigo = new Map<
      string,
      { codigo: string; nome: string; cols: OfertaEnriquecida[][] }
    >();
    entradasAtivas.forEach((entry, colIdx) => {
      for (const o of entry.ofertas) {
        let reg = porCodigo.get(o.codigoDisciplina);
        if (!reg) {
          reg = {
            codigo: o.codigoDisciplina,
            nome: o.nomeDisciplina,
            cols: entradasAtivas.map(() => []),
          };
          porCodigo.set(o.codigoDisciplina, reg);
        }
        reg.cols[colIdx].push(o);
      }
    });

    const comuns: string[] = [];
    const diferentes: { codigo: string; nome: string; cols: OfertaEnriquecida[][] }[] = [];
    for (const info of porCodigo.values()) {
      const sigs = info.cols.map((lista) =>
        lista
          .map((o) => o.id)
          .sort()
          .join(",")
      );
      if (sigs.every((s) => s !== "" && s === sigs[0])) {
        comuns.push(`${info.codigo} (${info.nome})`);
      } else {
        diferentes.push(info);
      }
    }
    return { comuns, diferentes };
  }, [modo, entradasAtivas]);

  const selecionarParaComparar = (id: string) => {
    setModo("side-by-side");
    setAtivasIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[92vh] w-full max-w-6xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Grades Salvas &amp; Comparador Lado a Lado
            </h3>
            <p className="text-xs text-slate-400">
              Visualize uma grade sozinha em detalhes ou compare até 3 grades salvas lado a
              lado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => setModo("single")}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  modo === "single"
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Ver Sozinha
              </button>
              <button
                type="button"
                onClick={() => setModo("side-by-side")}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  modo === "side-by-side"
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Comparar Lado a Lado
              </button>
            </div>

            {modo === "side-by-side" && (
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={highlightDiffs}
                  onChange={(e) => setHighlightDiffs(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-800 text-sky-500"
                />
                Destacar diferenças
              </label>
            )}

            <button
              type="button"
              disabled={!canSaveCurrent}
              onClick={onSaveCurrent}
              className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500 disabled:opacity-45"
            >
              + Salvar Grade Atual
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Faixa de grades salvas */}
          {gradesSalvas.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center text-slate-400">
              Nenhuma grade salva ainda. Monte sua grade semanal e clique em{" "}
              <strong className="text-slate-200">Salvar Grade</strong> (ou salve direto uma
              sugestão das Prioridades).
            </div>
          ) : (
            <>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {gradesSalvas.map((g) => {
                  const ofertas = enriquecerTurmas(g.turmas, matriz);
                  const met = calcularMetricasGrade(ofertas);
                  const isActive = idsValidos.includes(g.id);

                  return (
                    <div
                      key={g.id}
                      className={`w-64 shrink-0 space-y-2 rounded-xl border p-3 ${
                        isActive
                          ? "border-sky-500/70 bg-sky-950/20"
                          : "border-slate-800 bg-slate-950/80"
                      }`}
                    >
                      {editandoId === g.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={nomeEditado}
                            onChange={(e) => setNomeEditado(e.target.value)}
                            className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (nomeEditado.trim()) {
                                onRenameGrade(g.id, nomeEditado.trim());
                              }
                              setEditandoId(null);
                            }}
                            className="rounded bg-sky-600 p-1 text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <strong className="truncate text-slate-100" title={g.nome}>
                            {g.nome}
                          </strong>
                          {isActive && (
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                              {modo === "single" ? "Exibindo" : "Na comp."}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-400">
                        {met.classCount} turmas · {met.credits} cr ·{" "}
                        <span
                          className={
                            met.conflictCount > 0 ? "text-rose-400" : "text-emerald-400"
                          }
                        >
                          {met.conflictCount > 0
                            ? `${met.conflictCount} conf.`
                            : "Sem conflitos"}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setModo("single");
                            setAtivasIds([g.id]);
                          }}
                          className={`rounded border px-2 py-0.5 text-[10px] ${
                            modo === "single" && isActive
                              ? "border-sky-500 bg-sky-600 text-white"
                              : "border-slate-700 text-slate-300 hover:border-sky-500"
                          }`}
                        >
                          Ver sozinha
                        </button>
                        <button
                          type="button"
                          onClick={() => selecionarParaComparar(g.id)}
                          className={`rounded border px-2 py-0.5 text-[10px] ${
                            modo === "side-by-side" && isActive
                              ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                              : "border-slate-700 text-slate-300 hover:border-sky-500"
                          }`}
                        >
                          {modo === "side-by-side" && isActive ? "Comparando ✓" : "Comparar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadGrade(g);
                            onClose();
                          }}
                          title="Carregar na grade principal"
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:border-emerald-500 hover:text-emerald-300"
                        >
                          <Upload className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditandoId(g.id);
                            setNomeEditado(g.nome);
                          }}
                          title="Renomear"
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:border-sky-500"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateGrade(g.id)}
                          title="Duplicar"
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:border-sky-500"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGrade(g.id)}
                          title="Excluir"
                          className="rounded border border-slate-700 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Área principal de visualização */}
              {modo === "single" && entradasAtivas[0] && (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="space-y-3 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                      <div>
                        <strong className="text-sm text-slate-100">
                          {entradasAtivas[0].grade.nome}
                        </strong>
                        <p className="text-[11px] text-slate-400">
                          Dias: {entradasAtivas[0].metricas.daysUsedLabels.join(", ") || "—"} ·
                          Livres (Seg–Sex):{" "}
                          {entradasAtivas[0].metricas.freeDaysLabels.join(", ") || "Nenhum"} ·
                          Janelas:{" "}
                          {entradasAtivas[0].metricas.gapMinutes > 0
                            ? `${Math.floor(entradasAtivas[0].metricas.gapMinutes / 60)}h${String(
                                entradasAtivas[0].metricas.gapMinutes % 60
                              ).padStart(2, "0")}`
                            : "0min"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadGrade(entradasAtivas[0].grade);
                          onClose();
                        }}
                        className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                      >
                        Carregar na Principal
                      </button>
                    </div>
                    <VisualTimetable selected={entradasAtivas[0].ofertas} compact />
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                    <h4 className="font-semibold text-slate-100">
                      Disciplinas desta grade ({entradasAtivas[0].ofertas.length})
                    </h4>
                    <div className="space-y-2">
                      {entradasAtivas[0].ofertas.map((o) => (
                        <div
                          key={o.id}
                          className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-100">
                              {o.codigoDisciplina} · T{o.turma}
                            </span>
                            <span className="font-mono text-[11px] text-sky-300">
                              {o.horarioSigaa}
                            </span>
                          </div>
                          <div className="mt-0.5 font-medium text-slate-200">
                            {o.nomeDisciplina}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {o.professor} · {o.humanReadable}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {modo === "side-by-side" && (
                <div className="space-y-4">
                  <div
                    className={`grid gap-4 ${
                      entradasAtivas.length === 3
                        ? "lg:grid-cols-3"
                        : "lg:grid-cols-2"
                    }`}
                  >
                    {entradasAtivas.map((entry) => (
                      <div
                        key={entry.grade.id}
                        className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <strong className="text-sm text-slate-100">
                              {entry.grade.nome}
                            </strong>
                            <p className="text-[11px] text-slate-400">
                              {entry.metricas.classCount} turmas · {entry.metricas.credits} cr ·
                              Livres:{" "}
                              {entry.metricas.freeDaysLabels.join(", ") || "Nenhum"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onLoadGrade(entry.grade);
                              onClose();
                            }}
                            className="rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                          >
                            Carregar
                          </button>
                        </div>

                        <VisualTimetable
                          selected={entry.ofertas}
                          compact
                          diffIds={diffIds}
                        />
                      </div>
                    ))}
                  </div>

                  {entradasAtivas.length >= 2 && (
                    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-slate-100">
                          Resumo das Diferenças ({resumoDiferencas.diferentes.length}{" "}
                          diferença(s) · {resumoDiferencas.comuns.length} igual(is))
                        </strong>
                        {resumoDiferencas.comuns.length > 0 && (
                          <span className="text-[11px] text-slate-400">
                            Em comum: {resumoDiferencas.comuns.join(", ")}
                          </span>
                        )}
                      </div>

                      {resumoDiferencas.diferentes.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                              <tr>
                                <th className="px-2 py-1.5">Matéria</th>
                                {entradasAtivas.map((e) => (
                                  <th key={e.grade.id} className="px-2 py-1.5">
                                    {e.grade.nome}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {resumoDiferencas.diferentes.map((row) => (
                                <tr key={row.codigo}>
                                  <td className="px-2 py-1.5 font-semibold text-slate-100">
                                    {row.codigo} · {row.nome}
                                  </td>
                                  {row.cols.map((lista, idx) => (
                                    <td key={idx} className="px-2 py-1.5 text-slate-300">
                                      {lista.length === 0 ? (
                                        <span className="text-slate-500">—</span>
                                      ) : (
                                        lista.map((o) => (
                                          <div key={o.id}>
                                            <strong>{o.professor}</strong>{" "}
                                            <span className="font-mono text-[11px] text-sky-300">
                                              {o.horarioSigaa}
                                            </span>
                                          </div>
                                        ))
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
