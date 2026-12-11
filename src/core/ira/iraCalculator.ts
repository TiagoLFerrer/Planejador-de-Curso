import type {
  DisciplinaNoSemestre,
  MatrizCurricular,
  MencaoUnB,
  SemestreUsuario,
} from "../../types/curriculum";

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

export interface PontoMpSemestre {
  semestreId: string;
  ordem: number;
  mpAcumuladaAtual: number | null;
  mpAcumuladaProjetada: number | null;
  mpSemestreProjetada: number | null;
  creditosSemestreProjetado: number;
  disciplinasSemNota: number;
}

export interface ResultadoMp {
  mpAtual: number | null;
  mpProjetada: number | null;
  deltaMp: number | null;
  creditosConsideradosAtual: number;
  creditosConsideradosProjetado: number;
  disciplinasIgnoradasModuloLivre: number;
  historicoPorSemestre: PontoMpSemestre[];
}

const MENCOES_NEUTRAS_SEMPRE = new Set<MencaoUnB>(["TR", "DISP", "CC"]);

function resolverPesoProjetado(
  item: DisciplinaNoSemestre,
  simulacoes: Record<string, MencaoSimulacaoIra>
): { peso: number | undefined; ignorada: boolean } {
  const override = simulacoes[item.id];
  if (override === "IGNORAR") {
    return { peso: undefined, ignorada: true };
  }
  if (override !== undefined) {
    return { peso: PESOS_MENCAO_IRA[override], ignorada: false };
  }
  return { peso: PESOS_MENCAO_IRA[item.mencao], ignorada: false };
}

/**
 * Verifica se a disciplina compõe o módulo integrante do curso (obrigatórias e optativas)
 * para fins de cálculo da Média Ponderada (MP — Art. 3º da Resolução CEG nº 0001/2020).
 * Disciplinas exclusivamente de Módulo Livre não entram na MP.
 */
export function disciplinaPertenceModuloIntegrante(
  item: DisciplinaNoSemestre,
  matriz?: MatrizCurricular | null
): boolean {
  if (!matriz) {
    return item.categoriaAlvo !== "MODULO_LIVRE";
  }

  const codUpper = item.codigo.trim().toUpperCase();
  if (codUpper && Boolean(matriz.disciplinas[codUpper])) {
    return true;
  }

  const temEquivNaMatriz = (item.equivalenciasManuais ?? []).some((eq) =>
    Boolean(matriz.disciplinas[eq.trim().toUpperCase()])
  );
  if (temEquivNaMatriz) {
    return true;
  }

  return (
    item.categoriaAlvo === "OBRIGATORIA" || item.categoriaAlvo === "OPTATIVA"
  );
}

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

      const { peso: pesoUsadoProj, ignorada } = resolverPesoProjetado(
        item,
        simulacoes
      );
      if (ignorada) {
        if (!MENCOES_NEUTRAS_SEMPRE.has(item.mencao)) {
          disciplinasSemNota += 1;
        }
        continue;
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

/**
 * Calcula a Média Ponderada (MP) oficial da UnB (Resolução CEG nº 0001/2020):
 * MP = Σ(Nota_i * Creditos_i) / Σ(Creditos_i) considerando apenas componentes
 * do módulo integrante (obrigatórias e optativas do curso), excluindo Módulo Livre
 * e sem peso temporal de semestre.
 */
export function calcularMp(
  semestres: SemestreUsuario[],
  matriz?: MatrizCurricular | null,
  simulacoes: Record<string, MencaoSimulacaoIra> = {},
  opcoes?: OpcoesCalculoIra
): ResultadoMp {
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const filtroSemestres =
    opcoes?.semestresSelecionados !== undefined
      ? new Set(opcoes.semestresSelecionados)
      : null;

  const semestresConsiderados = filtroSemestres
    ? ordenados.filter((sem) => filtroSemestres.has(sem.id))
    : ordenados;

  let numAtual = 0;
  let credAtual = 0;

  let numProj = 0;
  let credProj = 0;
  let disciplinasIgnoradasModuloLivre = 0;

  const historicoPorSemestre: PontoMpSemestre[] = [];

  for (const sem of semestresConsiderados) {
    let numSemProj = 0;
    let credSemProj = 0;
    let disciplinasSemNota = 0;

    for (const item of sem.disciplinas) {
      if (item.creditos <= 0) continue;

      if (!disciplinaPertenceModuloIntegrante(item, matriz)) {
        disciplinasIgnoradasModuloLivre += 1;
        continue;
      }

      const pesoReal = PESOS_MENCAO_IRA[item.mencao];
      if (pesoReal !== undefined) {
        numAtual += pesoReal * item.creditos;
        credAtual += item.creditos;
      }

      const { peso: pesoUsadoProj, ignorada } = resolverPesoProjetado(
        item,
        simulacoes
      );
      if (ignorada) {
        if (!MENCOES_NEUTRAS_SEMPRE.has(item.mencao)) {
          disciplinasSemNota += 1;
        }
        continue;
      }

      if (pesoUsadoProj !== undefined) {
        numProj += pesoUsadoProj * item.creditos;
        credProj += item.creditos;

        numSemProj += pesoUsadoProj * item.creditos;
        credSemProj += item.creditos;
      } else if (!MENCOES_NEUTRAS_SEMPRE.has(item.mencao)) {
        disciplinasSemNota += 1;
      }
    }

    historicoPorSemestre.push({
      semestreId: sem.id,
      ordem: sem.ordem,
      mpAcumuladaAtual: credAtual > 0 ? Number((numAtual / credAtual).toFixed(4)) : null,
      mpAcumuladaProjetada: credProj > 0 ? Number((numProj / credProj).toFixed(4)) : null,
      mpSemestreProjetada:
        credSemProj > 0 ? Number((numSemProj / credSemProj).toFixed(4)) : null,
      creditosSemestreProjetado: credSemProj,
      disciplinasSemNota,
    });
  }

  const mpAtual = credAtual > 0 ? Number((numAtual / credAtual).toFixed(4)) : null;
  const mpProjetada = credProj > 0 ? Number((numProj / credProj).toFixed(4)) : null;
  const deltaMp =
    mpAtual !== null && mpProjetada !== null
      ? Number((mpProjetada - mpAtual).toFixed(4))
      : null;

  return {
    mpAtual,
    mpProjetada,
    deltaMp,
    creditosConsideradosAtual: credAtual,
    creditosConsideradosProjetado: credProj,
    disciplinasIgnoradasModuloLivre,
    historicoPorSemestre,
  };
}
