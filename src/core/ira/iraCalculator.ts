import type { MencaoUnB, SemestreUsuario } from "../../types/curriculum";

export const PESOS_MENCAO_IRA: Partial<Record<MencaoUnB, number>> = {
  SS: 5,
  MS: 4,
  MM: 3,
  MI: 2,
  II: 1,
  SR: 0,
};

export type MencaoSimulacaoIra = MencaoUnB | "IGNORAR";

export interface OpcoesCalculoIra {
  semestresSelecionados?: string[];
}

export interface PontoIraSemestre {
  semestreId: string;
  ordem: number;
  pesoPeriodo: number;
  iraAcumuladoAtual: number | null;
  iraAcumuladoProjetado: number | null;
  iraSemestreProjetado: number | null;
  creditosSemestreProjetado: number;
  disciplinasSemNota: number;
}

export interface ResultadoIra {
  iraAtual: number | null;
  iraProjetado: number | null;
  deltaIra: number | null;
  creditosConsideradosAtual: number;
  creditosConsideradosProjetado: number;
  historicoPorSemestre: PontoIraSemestre[];
}

const MENCOES_NEUTRAS_SEMPRE = new Set<MencaoUnB>(["TR", "DISP", "CC"]);

/**
 * Calcula o peso oficial de cada semestre no IRA da UnB (Resolução CEG nº 0001/2020):
 * 1º período regular = 1 ... até teto 6 a partir do 6º período.
 * Semestres de "Aproveitamento" recebem peso 0 e não deslocam a contagem dos semestres regulares.
 * Períodos de verão (`YYYY.0`) recebem o peso do período regular atual (mínimo 1) sem incrementá-lo.
 */
export function calcularPesoSemestrePorId(
  semestres: SemestreUsuario[]
): Map<string, number> {
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const mapa = new Map<string, number>();
  let contadorRegular = 0;

  for (const sem of ordenados) {
    const idLimpo = sem.id.trim();
    if (idLimpo.toLowerCase().includes("aproveitamento")) {
      mapa.set(sem.id, 0);
      continue;
    }

    if (/^\d{4}[./]0$/.test(idLimpo)) {
      mapa.set(sem.id, Math.max(1, Math.min(contadorRegular || 1, 6)));
      continue;
    }

    contadorRegular += 1;
    mapa.set(sem.id, Math.min(contadorRegular, 6));
  }

  return mapa;
}

/**
 * Calcula o IRA oficial da UnB:
 * IRA = Σ(Nota_i * Creditos_i * min(Semestre_i, 6)) / Σ(Creditos_i * min(Semestre_i, 6))
 * Menções consideradas: SS=5, MS=4, MM=3, MI=2, II=1, SR=0.
 * TR, CC, DISP, APR, CUMP sem nota não entram no denominador.
 */
export function calcularIra(
  semestres: SemestreUsuario[],
  simulacoes: Record<string, MencaoSimulacaoIra> = {},
  opcoes?: OpcoesCalculoIra
): ResultadoIra {
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const pesosPorId = calcularPesoSemestrePorId(ordenados);
  const filtroSemestres =
    opcoes?.semestresSelecionados !== undefined
      ? new Set(opcoes.semestresSelecionados)
      : null;

  const semestresConsiderados = filtroSemestres
    ? ordenados.filter((sem) => filtroSemestres.has(sem.id))
    : ordenados;

  let numAtual = 0;
  let denAtual = 0;
  let credAtual = 0;

  let numProj = 0;
  let denProj = 0;
  let credProj = 0;

  const historicoPorSemestre: PontoIraSemestre[] = [];

  for (const sem of semestresConsiderados) {
    const pesoPeriodo = pesosPorId.get(sem.id) ?? Math.max(1, Math.min(sem.ordem, 6));
    let numSemProj = 0;
    let denSemProj = 0;
    let credSemProj = 0;
    let disciplinasSemNota = 0;

    for (const item of sem.disciplinas) {
      if (item.creditos <= 0 || pesoPeriodo <= 0) continue;

      const pesoReal = PESOS_MENCAO_IRA[item.mencao];
      if (pesoReal !== undefined) {
        numAtual += pesoReal * item.creditos * pesoPeriodo;
        denAtual += item.creditos * pesoPeriodo;
        credAtual += item.creditos;
      }

      const override = simulacoes[item.id];
      if (override === "IGNORAR") {
        if (!MENCOES_NEUTRAS_SEMPRE.has(item.mencao)) {
          disciplinasSemNota += 1;
        }
        continue;
      }

      let pesoUsadoProj: number | undefined;
      if (override !== undefined) {
        pesoUsadoProj = PESOS_MENCAO_IRA[override];
      } else if (pesoReal !== undefined) {
        pesoUsadoProj = pesoReal;
      }

      if (pesoUsadoProj !== undefined) {
        numProj += pesoUsadoProj * item.creditos * pesoPeriodo;
        denProj += item.creditos * pesoPeriodo;
        credProj += item.creditos;

        numSemProj += pesoUsadoProj * item.creditos * pesoPeriodo;
        denSemProj += item.creditos * pesoPeriodo;
        credSemProj += item.creditos;
      } else if (!MENCOES_NEUTRAS_SEMPRE.has(item.mencao)) {
        disciplinasSemNota += 1;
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
      iraSemestreProjetado:
        denSemProj > 0 ? Number((numSemProj / denSemProj).toFixed(4)) : null,
      creditosSemestreProjetado: credSemProj,
      disciplinasSemNota,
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
