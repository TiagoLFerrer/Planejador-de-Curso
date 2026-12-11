import { useMemo, useState } from "react";
import { Calculator, TrendingUp } from "lucide-react";
import { calcularIra } from "../core/ira/iraCalculator";
import { usePlanStore } from "../store/usePlanStore";
import type { MatrizCurricular, MencaoUnB } from "../types/curriculum";

interface IraSimulatorPanelProps {
  matriz: MatrizCurricular;
}

const MENCOES_SIMULACAO: MencaoUnB[] = ["SS", "MS", "MM", "MI", "II", "SR"];

export function IraSimulatorPanel({ matriz }: IraSimulatorPanelProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const [simulacoes, setSimulacoes] = useState<Record<string, MencaoUnB>>({});

  const itensSimulaveis = useMemo(() => {
    const lista: {
      semestreId: string;
      id: string;
      codigo: string;
      nome: string;
      creditos: number;
      mencaoAtual: MencaoUnB;
    }[] = [];

    for (const sem of semestres) {
      for (const item of sem.disciplinas) {
        if (item.mencao === "MATR" || item.mencao === "PLANEJADA") {
          const cod = item.codigo.toUpperCase();
          lista.push({
            semestreId: sem.id,
            id: item.id,
            codigo: cod,
            nome: matriz.disciplinas[cod]?.nome ?? item.nomeManual ?? cod,
            creditos: item.creditos,
            mencaoAtual: item.mencao,
          });
        }
      }
    }
    return lista;
  }, [semestres, matriz]);

  const resultado = useMemo(
    () => calcularIra(semestres, simulacoes),
    [semestres, simulacoes]
  );

  const aplicarTodas = (mencao: MencaoUnB) => {
    const mapa: Record<string, MencaoUnB> = {};
    for (const item of itensSimulaveis) {
      mapa[item.id] = mencao;
    }
    setSimulacoes(mapa);
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-5 w-5 text-sky-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Simulador de IRA (Índice de Rendimento Acadêmico - UnB)
            </h2>
            <p className="text-xs text-slate-400">
              Ponderado por créditos e semestre (até peso 6). Menções TR, CC e DISP não alteram
              o IRA.
            </p>
          </div>
        </div>

        {itensSimulaveis.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(["SS", "MS", "MM"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => aplicarTodas(m)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-200 hover:border-sky-500"
              >
                Simular tudo {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSimulacoes({})}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-400 hover:text-slate-200"
            >
              Limpar simulação
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="text-xs text-slate-400">IRA Atual Estimado</p>
          <p className="mt-1 text-2xl font-bold text-slate-100">
            {resultado.iraAtual !== null ? resultado.iraAtual.toFixed(4) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {resultado.creditosConsideradosAtual} créditos com menção numérica
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="text-xs text-slate-400">IRA Projetado (com Simulações)</p>
          <p className="mt-1 text-2xl font-bold text-sky-300">
            {resultado.iraProjetado !== null ? resultado.iraProjetado.toFixed(4) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {resultado.creditosConsideradosProjetado} créditos considerados
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            Variação Projetada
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
        </div>
      </div>

      {itensSimulaveis.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2">Semestre</th>
                <th className="px-3 py-2">Disciplina</th>
                <th className="px-3 py-2">Créd.</th>
                <th className="px-3 py-2">Menção Simulada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {itensSimulaveis.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2 text-slate-300">{item.semestreId}</td>
                  <td className="px-3 py-2">
                    <span className="font-mono font-semibold text-slate-100">
                      {item.codigo}
                    </span>{" "}
                    <span className="text-slate-300">{item.nome}</span>
                  </td>
                  <td className="px-3 py-2 text-slate-300">{item.creditos}</td>
                  <td className="px-3 py-2">
                    <select
                      value={simulacoes[item.id] ?? ""}
                      onChange={(e) => {
                        const val = e.target.value as MencaoUnB | "";
                        setSimulacoes((prev) => {
                          const copia = { ...prev };
                          if (!val) {
                            delete copia[item.id];
                          } else {
                            copia[item.id] = val;
                          }
                          return copia;
                        });
                      }}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="">Não simular ({item.mencaoAtual})</option>
                      {MENCOES_SIMULACAO.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
