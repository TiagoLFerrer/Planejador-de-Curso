import type {
  AtividadeExtracurricular,
  ConfiguracaoOtimizacao,
  ExpressaoLogica,
  MatrizCurricular,
  SemestreUsuario,
} from "../../types/curriculum";
import { disciplinaCumprida, type ContextoAvaliacao } from "../prerequisites/evaluator";
import {
  chaveDeduplicacaoItem,
  estaOmitida,
  MENCOES_APROVADAS,
  registrarCodigosDoItem,
} from "./graph";

export interface ResumoProgresso {
  regulares: {
    totalDisciplinas: number;
    aprovadas: number;
    emCurso: number;
    planejadas: number;
    pendentes: number;
    creditosTotais: number;
    creditosAprovados: number;
    creditosEmCurso: number;
    creditosPlanejados: number;
    creditosRestantes: number;
  };
  omitidas: {
    totalDisciplinas: number;
    extensaoOmitidas: number;
    estagioOmitidos: number;
    aprovadas: number;
    creditosRestantes: number;
  };
  extras: {
    totalCreditos: number;
    totalHoras: number;
    porCategoria: {
      EXTENSAO: number;
      OPTATIVA: number;
      MODULO_LIVRE: number;
      COMPLEMENTAR: number;
    };
  };
  integralizacao: {
    cargaHorariaAprovada: number;
    cargaHorariaTotalMinima: number;
    creditosOptativosAprovados: number;
    creditosModuloLivreAprovados: number;
    percentualRegulares: number;
  };
}

/**
 * Calcula métricas completas de integralização separando obrigatórias regulares,
 * disciplinas omitidas (extensão/estágio) e créditos de atividades extracurriculares.
 */
export function calcularResumoProgresso(
  matriz: MatrizCurricular,
  semestres: SemestreUsuario[],
  atividadesExtras: AtividadeExtracurricular[],
  configuracao: ConfiguracaoOtimizacao,
  equivalenciasGlobais?: Record<string, ExpressaoLogica>
): ResumoProgresso {
  const codigosAprovados = new Set<string>();
  const codigosEmCurso = new Set<string>();
  const codigosPlanejados = new Set<string>();
  const chavesAprovadas = new Set<string>();

  let creditosOptativosDisciplinas = 0;
  let creditosModuloLivreDisciplinas = 0;
  let cargaHorariaDisciplinasAprovadas = 0;

  for (const sem of semestres) {
    for (const item of sem.disciplinas) {
      const cod = item.codigo.trim().toUpperCase();
      const chave = chaveDeduplicacaoItem(item);
      if (MENCOES_APROVADAS.has(item.mencao)) {
        registrarCodigosDoItem(codigosAprovados, item);
        if (!chavesAprovadas.has(chave)) {
          chavesAprovadas.add(chave);
          cargaHorariaDisciplinasAprovadas += item.creditos * 15;

          const discMatriz = cod ? matriz.disciplinas[cod] : undefined;
          const equivObrigatoria = (item.equivalenciasManuais ?? []).some(
            (eq) =>
              matriz.disciplinas[eq.trim().toUpperCase()]?.natureza === "OBRIGATORIA"
          );
          const equivOptativa = (item.equivalenciasManuais ?? []).some(
            (eq) =>
              matriz.disciplinas[eq.trim().toUpperCase()]?.natureza === "OPTATIVA"
          );

          if (
            item.categoriaAlvo === "OBRIGATORIA" ||
            discMatriz?.natureza === "OBRIGATORIA" ||
            equivObrigatoria
          ) {
            // Integraliza obrigatória da matriz; não conta em Optativa/Módulo Livre
          } else if (
            item.categoriaAlvo === "OPTATIVA" ||
            discMatriz?.natureza === "OPTATIVA" ||
            equivOptativa
          ) {
            creditosOptativosDisciplinas += item.creditos;
          } else if (item.categoriaAlvo !== "EXTENSAO") {
            creditosModuloLivreDisciplinas += item.creditos;
          }
        }
      } else if (item.mencao === "MATR") {
        registrarCodigosDoItem(codigosEmCurso, item);
      } else if (item.mencao === "PLANEJADA") {
        registrarCodigosDoItem(codigosPlanejados, item);
      }
    }
  }

  const ctxAprov: ContextoAvaliacao = {
    codigosCumpridos: codigosAprovados,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };
  const ctxEmCurso: ContextoAvaliacao = {
    codigosCumpridos: codigosEmCurso,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };
  const ctxPlan: ContextoAvaliacao = {
    codigosCumpridos: codigosPlanejados,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  let regTotal = 0;
  let regAprov = 0;
  let regEmCurso = 0;
  let regPlan = 0;
  let regCredTotal = 0;
  let regCredAprov = 0;
  let regCredEmCurso = 0;
  let regCredPlan = 0;

  let omitTotal = 0;
  let omitExt = 0;
  let omitEst = 0;
  let omitAprov = 0;
  let omitCredRestantes = 0;

  for (const disc of Object.values(matriz.disciplinas)) {
    if (disc.natureza !== "OBRIGATORIA") {
      continue;
    }

    const aprovada = disciplinaCumprida(disc, ctxAprov);
    const emCurso = !aprovada && disciplinaCumprida(disc, ctxEmCurso);
    const planejada = !aprovada && !emCurso && disciplinaCumprida(disc, ctxPlan);

    if (estaOmitida(disc, configuracao)) {
      omitTotal += 1;
      if (disc.isExtensao) omitExt += 1;
      if (disc.isEstagio) omitEst += 1;
      if (aprovada) {
        omitAprov += 1;
      } else {
        omitCredRestantes += disc.creditos;
      }
      continue;
    }

    regTotal += 1;
    regCredTotal += disc.creditos;
    if (aprovada) {
      regAprov += 1;
      regCredAprov += disc.creditos;
    } else if (emCurso) {
      regEmCurso += 1;
      regCredEmCurso += disc.creditos;
    } else if (planejada) {
      regPlan += 1;
      regCredPlan += disc.creditos;
    }
  }

  const porCategoria = {
    EXTENSAO: 0,
    OPTATIVA: 0,
    MODULO_LIVRE: 0,
    COMPLEMENTAR: 0,
  };
  let totalCreditosExtras = 0;
  let totalHorasExtras = 0;

  for (const extra of atividadesExtras) {
    porCategoria[extra.incideEm] += extra.creditos;
    totalCreditosExtras += extra.creditos;
    totalHorasExtras += extra.cargaHoraria;
  }

  const regPendentes = Math.max(0, regTotal - regAprov - regEmCurso - regPlan);
  const regCredRestantes = Math.max(0, regCredTotal - regCredAprov);
  const percentualRegulares =
    regCredTotal > 0 ? Math.round((regCredAprov / regCredTotal) * 100) : 0;

  return {
    regulares: {
      totalDisciplinas: regTotal,
      aprovadas: regAprov,
      emCurso: regEmCurso,
      planejadas: regPlan,
      pendentes: regPendentes,
      creditosTotais: regCredTotal,
      creditosAprovados: regCredAprov,
      creditosEmCurso: regCredEmCurso,
      creditosPlanejados: regCredPlan,
      creditosRestantes: regCredRestantes,
    },
    omitidas: {
      totalDisciplinas: omitTotal,
      extensaoOmitidas: omitExt,
      estagioOmitidos: omitEst,
      aprovadas: omitAprov,
      creditosRestantes: omitCredRestantes,
    },
    extras: {
      totalCreditos: totalCreditosExtras,
      totalHoras: totalHorasExtras,
      porCategoria,
    },
    integralizacao: {
      cargaHorariaAprovada: cargaHorariaDisciplinasAprovadas + totalHorasExtras,
      cargaHorariaTotalMinima: matriz.cargaHorariaTotalMinima,
      creditosOptativosAprovados: creditosOptativosDisciplinas + porCategoria.OPTATIVA,
      creditosModuloLivreAprovados:
        creditosModuloLivreDisciplinas + porCategoria.MODULO_LIVRE,
      percentualRegulares,
    },
  };
}

export interface IntegralizacaoSemestre {
  percentual: number;
  cargaHorariaAcumulada: number;
  cargaHorariaTotalMinima: number;
}

/**
 * Calcula a porcentagem acumulada de integralização do curso ao término de cada
 * semestre concluído, preservando a ordem cronológica.
 */
export function calcularIntegralizacaoPorSemestreConcluido(
  matriz: MatrizCurricular,
  semestres: SemestreUsuario[],
  atividadesExtras: AtividadeExtracurricular[],
  configuracao: ConfiguracaoOtimizacao,
  equivalenciasGlobais?: Record<string, ExpressaoLogica>
): Map<string, IntegralizacaoSemestre> {
  const mapa = new Map<string, IntegralizacaoSemestre>();
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const semestresConcluidosAteAqui: SemestreUsuario[] = [];
  const idsConcluidos = new Set<string>();

  for (const sem of ordenados) {
    if (sem.status !== "CONCLUIDO") {
      continue;
    }
    semestresConcluidosAteAqui.push(sem);
    idsConcluidos.add(sem.id);

    const extrasAteAqui = atividadesExtras.filter((e) => idsConcluidos.has(e.semestreId));
    const resumo = calcularResumoProgresso(
      matriz,
      semestresConcluidosAteAqui,
      extrasAteAqui,
      configuracao,
      equivalenciasGlobais
    );

    const chAcum = resumo.integralizacao.cargaHorariaAprovada;
    const chMin = resumo.integralizacao.cargaHorariaTotalMinima;
    const percentual =
      chMin > 0
        ? Math.min(100, Math.round((chAcum / chMin) * 1000) / 10)
        : resumo.integralizacao.percentualRegulares;

    mapa.set(sem.id, {
      percentual,
      cargaHorariaAcumulada: chAcum,
      cargaHorariaTotalMinima: chMin,
    });
  }

  return mapa;
}
