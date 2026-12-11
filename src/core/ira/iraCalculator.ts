import type { MencaoUnB, SemestreUsuario } from "../../types/curriculum";

export const PESOS_MENCAO_IRA: Partial<Record<MencaoUnB, number>> = {
  SS: 5,
  MS: 4,
  MM: 3,
  MI: 2,
  II: 1,
  SR: 0,
};

export interface PontoIraSemestre {
  semestreId: string;
  ordem: number;
  pesoPeriodo: number;
  iraAcumuladoAtual: number | null;
  iraAcumuladoProjetado: number | null;
}

export interface ResultadoIra {
  iraAtual: number | null;
  iraProjetado: number | null;
  deltaIra: number | null;
  creditosConsideradosAtual: number;
  creditosConsideradosProjetado: number;
  historicoPorSemestre: PontoIraSemestre[];
}

/**
 * Calcula o IRA oficial da UnB:
 * IRA = Σ(Nota_i * Creditos_i * min(Semestre_i, 6)) / Σ(Creditos_i * min(Semestre_i, 6))
 * Menções consideradas: SS=5, MS=4, MM=3, MI=2, II=1, SR=0.
 * TR, CC, DISP, APR, CUMP não entram no denominador.
 */
export function calcularIra(
  semestres: SemestreUsuario[],
  simulacoes: Record<string, MencaoUnB> = {}
): ResultadoIra {
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);

  let numAtual = 0;
  let denAtual = 0;
  let credAtual = 0;

  let numProj = 0;
  let denProj = 0;
  let credProj = 0;

  const historicoPorSemestre: PontoIraSemestre[] = [];

  for (const sem of ordenados) {
    const pesoPeriodo = Math.max(1, Math.min(sem.ordem, 6));

    for (const item of sem.disciplinas) {
      if (item.creditos <= 0) continue;

      const pesoReal = PESOS_MENCAO_IRA[item.mencao];
      if (pesoReal !== undefined) {
        numAtual += pesoReal * item.creditos * pesoPeriodo;
        denAtual += item.creditos * pesoPeriodo;
        credAtual += item.creditos;

        numProj += pesoReal * item.creditos * pesoPeriodo;
        denProj += item.creditos * pesoPeriodo;
        credProj += item.creditos;
        continue;
      }

      if (item.mencao === "MATR" || item.mencao === "PLANEJADA") {
        const mencaoSimulada = simulacoes[item.id];
        const pesoSimulado = mencaoSimulada
          ? PESOS_MENCAO_IRA[mencaoSimulada]
          : undefined;
        if (pesoSimulado !== undefined) {
          numProj += pesoSimulado * item.creditos * pesoPeriodo;
          denProj += item.creditos * pesoPeriodo;
          credProj += item.creditos;
        }
      }
    }

    historicoPorSemestre.push({
      semestreId: sem.id,
      ordem: sem.ordem,
      pesoPeriodo,
      iraAcumuladoAtual:
        denAtual > 0 ? Number((numAtual / denAtual).toFixed(4)) : null,
      iraAcumuladoProjetado:
        denProj > 0 ? Number((numProj / denProj).toFixed(4)) : null,
    });
  }

  const iraAtual = denAtual > 0 ? Number((numAtual / denAtual).toFixed(4)) : null;
  const iraProjetado = denProj > 0 ? Number((numProj / denProj).toFixed(4)) : null;
  const deltaIra =
    iraAtual !== null && iraProjetado !== null
      ? Number((iraProjetado - iraAtual).toFixed(4))
      : null;

  return {
    iraAtual,
    iraProjetado,
    deltaIra,
    creditosConsideradosAtual: credAtual,
    creditosConsideradosProjetado: credProj,
    historicoPorSemestre,
  };
}
