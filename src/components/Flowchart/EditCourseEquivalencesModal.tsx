import { useState, type FormEvent } from "react";
import { CheckCircle2, Link2, X } from "lucide-react";
import type { DisciplinaNoSemestre, MatrizCurricular } from "../../types/curriculum";
import { EquivalencesPicker } from "./EquivalencesPicker";

interface EditCourseEquivalencesModalProps {
  semestreId: string;
  item: DisciplinaNoSemestre;
  matriz: MatrizCurricular;
  onSave: (patch: Partial<DisciplinaNoSemestre>) => void;
  onClose: () => void;
}

export function EditCourseEquivalencesModal({
  semestreId,
  item,
  matriz,
  onSave,
  onClose,
}: EditCourseEquivalencesModalProps) {
  const codUpper = item.codigo.trim().toUpperCase();
  const discMatriz = codUpper ? matriz.disciplinas[codUpper] : undefined;
  const ehAvulsa = !discMatriz;

  const [codigo, setCodigo] = useState(item.codigo);
  const [nomeManual, setNomeManual] = useState(item.nomeManual ?? "");
  const [creditos, setCreditos] = useState(item.creditos);
  const [equivalencias, setEquivalencias] = useState<string[]>(
    item.equivalenciasManuais ?? []
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const patch: Partial<DisciplinaNoSemestre> = {
      equivalenciasManuais: equivalencias,
    };

    if (ehAvulsa) {
      const codLimpo = codigo.toUpperCase().trim();
      const nomeLimpo = nomeManual.trim();
      if (!codLimpo && !nomeLimpo) {
        return;
      }
      patch.codigo = codLimpo;
      patch.nomeManual = nomeLimpo || undefined;
      patch.creditos = Math.max(0, creditos);
    }

    onSave(patch);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-cyan-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Equivalências e Dados da Disciplina ({semestreId})
              </h3>
              <p className="text-xs text-slate-400">
                {discMatriz
                  ? `${discMatriz.codigo} — ${discMatriz.nome}`
                  : item.nomeManual || item.codigo || "Matéria avulsa"}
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

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
        >
          {ehAvulsa && (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div>
                <label className="mb-1 block text-slate-300">Nome da matéria</label>
                <input
                  type="text"
                  required={!codigo.trim()}
                  value={nomeManual}
                  onChange={(e) => setNomeManual(e.target.value)}
                  placeholder="Ex.: Tópicos em Matemática Aplicada"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-slate-400">
                    Código (opcional)
                  </label>
                  <input
                    type="text"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                    placeholder="Opcional — deixe vazio se não tiver"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Créditos</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={creditos}
                    onChange={(e) => setCreditos(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}

          <EquivalencesPicker
            matriz={matriz}
            value={equivalencias}
            onChange={setEquivalencias}
            codigoProprio={ehAvulsa ? codigo : codUpper}
          />

          <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Salvar alterações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
