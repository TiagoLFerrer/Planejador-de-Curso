import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import {
  calcularMetricasGrade,
  computeDayColumns,
  formatMin,
  getCorDisciplina,
  temConflitoOfertas,
  type OfertaEnriquecida,
} from "../../core/schedule/scheduleEngine";
import { useHorizontalDragScroll } from "../../hooks/useHorizontalDragScroll";

export interface ProfessorPriorityBadgeInfo {
  isSelected: boolean;
  rank: number | null;
}

interface VisualTimetableProps {
  selected: OfertaEnriquecida[];
  hoverPreview?: OfertaEnriquecida | null;
  comparePreview?: OfertaEnriquecida[];
  optimizerPreview?: OfertaEnriquecida[];
  getProfessorBadge?: (codigo: string, professor: string) => ProfessorPriorityBadgeInfo | null;
  onClickOffering?: (offering: OfertaEnriquecida) => void;
  compact?: boolean;
  diffIds?: Set<string>;
}

const START_MIN = 8 * 60;
const END_MIN = 23 * 60;
const DIAS = [
  { num: 2, label: "Segunda (2)", curto: "Seg" },
  { num: 3, label: "Terça (3)", curto: "Ter" },
  { num: 4, label: "Quarta (4)", curto: "Qua" },
  { num: 5, label: "Quinta (5)", curto: "Qui" },
  { num: 6, label: "Sexta (6)", curto: "Sex" },
  { num: 7, label: "Sábado (7)", curto: "Sáb" },
];

type EventKind = "selected" | "preview" | "compare" | "opt-preview";

interface TimetableEvent {
  offering: OfertaEnriquecida;
  day: number;
  startMin: number;
  endMin: number;
  kind: EventKind;
  isConflict: boolean;
  isDiff: boolean;
}

export function VisualTimetable({
  selected,
  hoverPreview = null,
  comparePreview = [],
  optimizerPreview = [],
  getProfessorBadge,
  onClickOffering,
  compact = false,
  diffIds,
}: VisualTimetableProps) {
  const { scrollRef, isDragging, dragHandlers } = useHorizontalDragScroll();

  const hourHeight = compact ? 32 : 44;
  const pxPerMin = hourHeight / 60;
  const totalHeight = 15 * hourHeight;

  const metricas = useMemo(() => calcularMetricasGrade(selected), [selected]);

  const eventsByDay = useMemo(() => {
    const map = new Map<number, TimetableEvent[]>();
    for (const d of DIAS) {
      map.set(d.num, []);
    }

    const selectedIds = new Set(selected.map((s) => s.id));

    const pushEvents = (
      off: OfertaEnriquecida,
      kind: EventKind,
      forceConflict: boolean
    ) => {
      const isDiff = Boolean(diffIds?.has(off.id));
      for (const slot of off.slots) {
        const arr = map.get(slot.day);
        if (!arr) continue;
        arr.push({
          offering: off,
          day: slot.day,
          startMin: Math.max(START_MIN, slot.startMin),
          endMin: Math.min(END_MIN, slot.endMin),
          kind,
          isConflict: forceConflict,
          isDiff,
        });
      }
    };

    for (const off of selected) {
      pushEvents(off, "selected", metricas.conflictingIds.has(off.id));
    }

    for (const off of comparePreview) {
      if (selectedIds.has(off.id)) continue;
      const conf = selected.some((s) => temConflitoOfertas(off, s));
      pushEvents(off, "compare", conf);
    }

    for (const off of optimizerPreview) {
      if (selectedIds.has(off.id)) continue;
      pushEvents(off, "opt-preview", false);
    }

    if (hoverPreview && !selectedIds.has(hoverPreview.id)) {
      const conf = selected.some((s) => temConflitoOfertas(hoverPreview, s));
      pushEvents(hoverPreview, "preview", conf);
    }

    const laidOut = new Map<
      number,
      (TimetableEvent & { colIndex: number; colCount: number })[]
    >();
    for (const d of DIAS) {
      laidOut.set(d.num, computeDayColumns(map.get(d.num) ?? []));
    }
    return laidOut;
  }, [selected, metricas.conflictingIds, comparePreview, optimizerPreview, hoverPreview, diffIds]);

  const hasAnyVisual =
    selected.length > 0 ||
    Boolean(hoverPreview) ||
    comparePreview.length > 0 ||
    optimizerPreview.length > 0;

  const horasEixo = useMemo(() => {
    const arr: number[] = [];
    for (let h = 8; h <= 22; h += 1) {
      arr.push(h);
    }
    return arr;
  }, []);

  const gridLinesBg = `repeating-linear-gradient(to bottom, transparent, transparent ${
    hourHeight - 1
  }px, rgba(51, 65, 85, 0.45) ${hourHeight - 1}px, rgba(51, 65, 85, 0.45) ${hourHeight}px)`;

  return (
    <div
      ref={scrollRef}
      {...dragHandlers}
      className={`flowchart-scroll overflow-x-auto overscroll-x-contain rounded-xl border border-slate-800 bg-slate-950/80 ${
        isDragging ? "cursor-grabbing select-none" : "cursor-grab"
      }`}
    >
      <div className={compact ? "min-w-[540px]" : "min-w-[680px]"}>
        {/* Cabeçalho dos dias */}
        <div
          className="grid border-b border-slate-800 bg-slate-900/90 text-[11px] font-semibold text-slate-300"
          style={{ gridTemplateColumns: compact ? "46px repeat(6, 1fr)" : "56px repeat(6, 1fr)" }}
        >
          <div className="border-r border-slate-800 px-1.5 py-2 text-center text-slate-400">
            Hora
          </div>
          {DIAS.map((d) => (
            <div
              key={d.num}
              className="border-r border-slate-800/70 px-2 py-2 text-center last:border-r-0"
            >
              {compact ? d.curto : d.label}
            </div>
          ))}
        </div>

        {/* Corpo da grade */}
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: compact ? "46px repeat(6, 1fr)" : "56px repeat(6, 1fr)",
            height: `${totalHeight}px`,
          }}
        >
          {/* Eixo de horas */}
          <div className="border-r border-slate-800 bg-slate-900/50">
            {horasEixo.map((h) => (
              <div
                key={h}
                style={{ height: `${hourHeight}px` }}
                className="flex items-start justify-end border-b border-slate-800/40 pr-1.5 pt-0.5 font-mono text-[10px] text-slate-400"
              >
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {/* Colunas de Segunda a Sábado */}
          {DIAS.map((d) => {
            const eventos = eventsByDay.get(d.num) ?? [];
            return (
              <div
                key={d.num}
                style={{ backgroundImage: gridLinesBg }}
                className="relative border-r border-slate-800/70 last:border-r-0"
              >
                {eventos.map((ev, idx) => {
                  const topPx = (ev.startMin - START_MIN) * pxPerMin;
                  const heightPx = Math.max(
                    compact ? 20 : 26,
                    (ev.endMin - ev.startMin) * pxPerMin - 2
                  );
                  const widthPct = 100 / ev.colCount;
                  const leftPct = ev.colIndex * widthPct;
                  const cor = getCorDisciplina(ev.offering.codigoDisciplina);
                  const isPreviewKind = ev.kind !== "selected";

                  const borderColor = ev.isConflict ? "#ef4444" : cor.border;
                  const bgColor =
                    ev.isConflict && isPreviewKind
                      ? "rgba(239, 68, 68, 0.24)"
                      : ev.isConflict
                        ? "rgba(239, 68, 68, 0.20)"
                        : cor.bg;
                  const textColor = ev.isConflict ? "#fecaca" : cor.text;

                  const prio = getProfessorBadge
                    ? getProfessorBadge(
                        ev.offering.codigoDisciplina,
                        ev.offering.professor
                      )
                    : null;

                  const prioBadge = prio
                    ? prio.isSelected && prio.rank
                      ? `★${prio.rank}º`
                      : "○"
                    : "";

                  const timeLabel = `${formatMin(ev.startMin)}–${formatMin(ev.endMin)}`;
                  const tooltip = `${ev.offering.codigoDisciplina} · ${ev.offering.nomeDisciplina} — ${ev.offering.professor} (${ev.offering.horarioSigaa})`;

                  return (
                    <div
                      key={`${ev.offering.id}-${ev.kind}-${idx}`}
                      title={tooltip}
                      onClick={() => {
                        if (ev.kind === "selected" && onClickOffering) {
                          onClickOffering(ev.offering);
                        }
                      }}
                      style={{
                        top: `${topPx.toFixed(1)}px`,
                        height: `${heightPx.toFixed(1)}px`,
                        left: `calc(${leftPct.toFixed(2)}% + 2px)`,
                        width: `calc(${widthPct.toFixed(2)}% - 4px)`,
                        backgroundColor: bgColor,
                        borderColor,
                        color: textColor,
                      }}
                      className={`absolute flex flex-col overflow-hidden rounded-md border px-1.5 py-1 leading-tight transition ${
                        isPreviewKind ? "border-dashed opacity-90" : "border-l-[3px]"
                      } ${
                        ev.kind === "selected" && onClickOffering
                          ? "cursor-pointer hover:brightness-110"
                          : ""
                      } ${ev.isDiff ? "ring-1 ring-amber-400" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span className="truncate font-mono">
                          {ev.offering.codigoDisciplina} T{ev.offering.turma}
                          {prioBadge ? ` ${prioBadge}` : ""}
                        </span>
                        {ev.isConflict && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-500/30 px-1 py-0.2 text-[9px] text-rose-100">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            {ev.colCount < 2 && !compact ? "Conflito" : ""}
                          </span>
                        )}
                      </div>

                      {heightPx >= 32 && (
                        <div className="truncate text-[10px] font-semibold">
                          {ev.offering.nomeDisciplina}
                        </div>
                      )}

                      {heightPx >= 48 && (
                        <div className="truncate text-[9px] opacity-85">
                          {ev.offering.professor}
                        </div>
                      )}

                      {heightPx >= 62 && (
                        <div className="mt-auto truncate font-mono text-[9px] opacity-80">
                          {timeLabel}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {!hasAnyVisual && !compact && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900/90 px-5 py-4 text-center shadow-lg">
                <p className="text-sm font-semibold text-slate-100">
                  Sua grade semanal está vazia
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Pesquise matérias no catálogo ao lado e clique em{" "}
                  <strong className="text-sky-300">+ Adicionar</strong> (ou configure{" "}
                  <strong className="text-amber-300">Prioridades</strong> para montar sua grade
                  ótima sem choques).
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
