import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Scale, Trash2, X } from "lucide-react";
import {
  obterSobreposicoes,
  temConflitoOfertas,
  type OfertaEnriquecida,
} from "../../core/schedule/scheduleEngine";

interface ConflictCompareModalProps {
  compareIds: string[];
  selectedOfferings: OfertaEnriquecida[];
  ofertasPorId: Map<string, OfertaEnriquecida>;
  ofertasPorCodigo: Map<string, OfertaEnriquecida[]>;
  getProfessorBadge?: (
    codigo: string,
    professor: string
  ) => { isSelected: boolean; rank: number | null; rating: number } | null;
  onKeepAndResolve: (keepId: string) => void;
  onAddOffering: (offering: OfertaEnriquecida) => void;
  onRemoveOffering: (id: string) => void;
  onSwapOffering: (oldId: string | null, nextOffering: OfertaEnriquecida) => void;
  onClose: () => void;
}

export function ConflictCompareModal({
  compareIds,
  selectedOfferings,
  ofertasPorId,
  ofertasPorCodigo,
  getProfessorBadge,
  onKeepAndResolve,
  onAddOffering,
  onRemoveOffering,
  onSwapOffering,
  onClose,
}: ConflictCompareModalProps) {
  const selectedIdsSet = useMemo(
    () => new Set(selectedOfferings.map((s) => s.id)),
    [selectedOfferings]
  );

  const items = useMemo(
    () =>
      compareIds
        .map((id) => ofertasPorId.get(id))
        .filter((item): item is OfertaEnriquecida => Boolean(item)),
    [compareIds, ofertasPorId]
  );

  const itemOverlaps = useMemo(() => {
    const mapa = new Map<
      string,
      { other: OfertaEnriquecida; labels: string[] }[]
    >();
    for (const item of items) {
      mapa.set(item.id, []);
    }
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const ovs = obterSobreposicoes(items[i], items[j]);
        if (ovs.length > 0) {
          mapa.get(items[i].id)!.push({
            other: items[j],
            labels: ovs.map((o) => o.label),
          });
          mapa.get(items[j].id)!.push({
            other: items[i],
            labels: ovs.map((o) => o.label),
          });
        }
      }
    }
    return mapa;
  }, [items]);

  const gruposAlternativas = useMemo(() => {
    const vistos = new Set<string>();
    const lista: {
      referencia: OfertaEnriquecida;
      atualNaGrade: OfertaEnriquecida | undefined;
      alternativasLivres: OfertaEnriquecida[];
    }[] = [];

    for (const ref of items) {
      if (vistos.has(ref.codigoDisciplina)) continue;
      vistos.add(ref.codigoDisciplina);

      const outrasDaGrade = selectedOfferings.filter(
        (s) => s.codigoDisciplina !== ref.codigoDisciplina
      );
      const todasDisc = ofertasPorCodigo.get(ref.codigoDisciplina) ?? [];
      const alternativasLivres = todasDisc.filter(
        (cand) =>
          cand.id !== ref.id &&
          !outrasDaGrade.some((s) => temConflitoOfertas(cand, s))
      );

      alternativasLivres.sort((a, b) => {
        const pa = getProfessorBadge?.(a.codigoDisciplina, a.professor);
        const pb = getProfessorBadge?.(b.codigoDisciplina, b.professor);
        const ra = pa ? (pa.isSelected ? pa.rank ?? 500 : 999) : 500;
        const rb = pb ? (pb.isSelected ? pb.rank ?? 500 : 999) : 500;
        return ra - rb;
      });

      const atualNaGrade = selectedOfferings.find(
        (s) => s.codigoDisciplina === ref.codigoDisciplina
      );

      lista.push({ referencia: ref, atualNaGrade, alternativasLivres });
    }
    return lista;
  }, [items, selectedOfferings, ofertasPorCodigo, getProfessorBadge]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-amber-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Comparador de Horários e Resolução de Conflitos
              </h3>
              <p className="text-xs text-slate-400">
                Compare turmas lado a lado, identifique choques exatos e troque por turmas
                compatíveis com 1 clique.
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

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center text-slate-400">
              Não há turmas em conflito ou na Bandeja de Comparação no momento. Clique em{" "}
              <strong className="text-slate-200">Comparar</strong> em qualquer turma do
              catálogo para analisá-las aqui.
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {items.map((o) => {
                  const ovList = itemOverlaps.get(o.id) ?? [];
                  const hasOv = ovList.length > 0;
                  const isSel = selectedIdsSet.has(o.id);
                  const prio = getProfessorBadge?.(o.codigoDisciplina, o.professor);

                  return (
                    <div
                      key={o.id}
                      className={`flex flex-col gap-2 rounded-xl border p-3.5 ${
                        hasOv
                          ? "border-rose-500/50 bg-rose-950/20"
                          : "border-slate-800 bg-slate-950/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-100">
                          {o.codigoDisciplina} · T{o.turma}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            isSel
                              ? "bg-sky-500/20 text-sky-300"
                              : hasOv
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-emerald-500/20 text-emerald-300"
                          }`}
                        >
                          {isSel ? "Na grade" : hasOv ? "Conflita" : "Compatível"}
                        </span>
                      </div>

                      <div className="font-semibold text-slate-100">{o.nomeDisciplina}</div>
                      <div className="text-slate-300">
                        Prof.: <strong>{o.professor}</strong>
                        {prio && (
                          <span className="ml-1.5 text-amber-300">
                            {prio.isSelected && prio.rank
                              ? `★${prio.rank}º (${prio.rating}★)`
                              : "Não sel."}
                          </span>
                        )}
                      </div>

                      <div className="rounded bg-slate-900 px-2 py-1 text-[11px]">
                        <span className="font-mono font-semibold text-sky-300">
                          {o.horarioSigaa}
                        </span>{" "}
                        <span className="text-slate-300">· {o.humanReadable}</span>{" "}
                        <span className="text-slate-400">({o.creditos} cr)</span>
                      </div>

                      {hasOv ? (
                        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-200">
                          <div className="mb-1 flex items-center gap-1 font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                            Choques detectados:
                          </div>
                          {ovList.map((ov) => (
                            <div key={ov.other.id}>
                              • Com <strong>{ov.other.codigoDisciplina}</strong>:{" "}
                              {ov.labels.join(", ")}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="inline-flex w-fit items-center gap-1 rounded bg-emerald-500/15 px-2 py-1 text-[11px] text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Sem choques neste grupo
                        </div>
                      )}

                      <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                        {hasOv ? (
                          <button
                            type="button"
                            onClick={() => onKeepAndResolve(o.id)}
                            className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                          >
                            Manter esta e remover conflitantes
                          </button>
                        ) : !isSel ? (
                          <button
                            type="button"
                            onClick={() => onAddOffering(o)}
                            className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                          >
                            + Adicionar à grade
                          </button>
                        ) : null}

                        {isSel && (
                          <button
                            type="button"
                            onClick={() => onRemoveOffering(o.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 border-t border-slate-800 pt-4">
                {gruposAlternativas.map(({ referencia, atualNaGrade, alternativasLivres }) => (
                  <div
                    key={referencia.codigoDisciplina}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <h4 className="mb-2 text-xs font-semibold text-slate-100">
                      Alternativas sem conflito para {referencia.codigoDisciplina} —{" "}
                      {referencia.nomeDisciplina}
                    </h4>

                    {alternativasLivres.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        Nenhuma outra turma livre compatível com o restante da grade atual.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {alternativasLivres.map((alt) => {
                          const prio = getProfessorBadge?.(
                            alt.codigoDisciplina,
                            alt.professor
                          );
                          return (
                            <div
                              key={alt.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2"
                            >
                              <div>
                                <div className="font-medium text-slate-100">
                                  {alt.professor} (Turma {alt.turma})
                                  {prio && (
                                    <span className="ml-2 text-[11px] text-amber-300">
                                      {prio.isSelected && prio.rank
                                        ? `★${prio.rank}º`
                                        : "Não sel."}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  <span className="font-mono text-sky-300">
                                    {alt.horarioSigaa}
                                  </span>{" "}
                                  · {alt.humanReadable}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onSwapOffering(atualNaGrade?.id ?? null, alt)
                                }
                                className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                              >
                                {atualNaGrade
                                  ? "Trocar para esta turma"
                                  : "+ Adicionar esta turma"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
