import { Clock, X } from "lucide-react";

interface ScheduleLegendModalProps {
  onClose: () => void;
}

export function ScheduleLegendModal({ onClose }: ScheduleLegendModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-400" />
            <h3 className="text-base font-semibold text-slate-100">
              Legenda de Códigos de Horário (UnB)
            </h3>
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

        <div className="space-y-4 p-5 text-xs text-slate-300">
          <div>
            <h4 className="mb-1.5 font-semibold text-slate-100">
              Códigos dos Dias da Semana
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Dígito</th>
                    <th className="px-3 py-2">Dia</th>
                    <th className="px-3 py-2">Exemplo SIGAA</th>
                    <th className="px-3 py-2">Exemplo Numérico (MAT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">2</td>
                    <td className="px-3 py-1.5">Segunda-feira</td>
                    <td className="px-3 py-1.5 font-mono">2M12 (08:00–09:50)</td>
                    <td className="px-3 py-1.5 font-mono">208 (Seg 08:00–09:50)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">3</td>
                    <td className="px-3 py-1.5">Terça-feira</td>
                    <td className="px-3 py-1.5 font-mono">3T23 (14:00–15:50)</td>
                    <td className="px-3 py-1.5 font-mono">310 (Ter 10:00–11:50)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">4</td>
                    <td className="px-3 py-1.5">Quarta-feira</td>
                    <td className="px-3 py-1.5 font-mono">4N34 (20:50–22:30)</td>
                    <td className="px-3 py-1.5 font-mono">414 (Qua 14:00–15:50)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">5</td>
                    <td className="px-3 py-1.5">Quinta-feira</td>
                    <td className="px-3 py-1.5 font-mono">5T45 (16:00–17:50)</td>
                    <td className="px-3 py-1.5 font-mono">516 (Qui 16:00–17:50)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">6</td>
                    <td className="px-3 py-1.5">Sexta-feira</td>
                    <td className="px-3 py-1.5 font-mono">6N1234 (19:00–22:30)</td>
                    <td className="px-3 py-1.5 font-mono">619 (Sex 19:00–20:50)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-mono font-bold text-sky-300">7</td>
                    <td className="px-3 py-1.5">Sábado</td>
                    <td className="px-3 py-1.5 font-mono">7M12 (08:00–09:50)</td>
                    <td className="px-3 py-1.5 font-mono">708 (Sáb 08:00–09:50)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 className="mb-1.5 font-semibold text-slate-100">
              Turnos e Blocos Oficiais SIGAA (M, T, N)
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Turno</th>
                    <th className="px-3 py-2">Blocos</th>
                    <th className="px-3 py-2">Faixas de Horário</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  <tr>
                    <td className="px-3 py-1.5 font-semibold text-amber-300">M (Manhã)</td>
                    <td className="px-3 py-1.5 font-mono">M1–M2 / M3–M4 / M5</td>
                    <td className="px-3 py-1.5">08:00–09:50 / 10:00–11:50 / 12:00–12:55</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-semibold text-sky-300">T (Tarde)</td>
                    <td className="px-3 py-1.5 font-mono">T1 / T2–T3 / T4–T5 / T6</td>
                    <td className="px-3 py-1.5">
                      12:55–13:50 / 14:00–15:50 / 16:00–17:50 / 18:00–18:55
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5 font-semibold text-indigo-300">N (Noite)</td>
                    <td className="px-3 py-1.5 font-mono">N1–N2 / N3–N4</td>
                    <td className="px-3 py-1.5">19:00–20:40 / 20:50–22:30</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Você também pode pesquisar no Catálogo diretamente por código de horário (ex.:{" "}
            <code className="text-sky-300">35M12</code>,{" "}
            <code className="text-sky-300">516</code>) ou pelos termos{" "}
            <code className="text-sky-300">diurno</code> /{" "}
            <code className="text-sky-300">noturno</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
