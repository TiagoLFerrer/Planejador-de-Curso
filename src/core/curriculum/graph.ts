import type {
  ConfiguracaoOtimizacao,
  DisciplinaMatriz,
  ExpressaoLogica,
  MatrizCurricular,
  MencaoUnB,
  SemestreUsuario,
} from "../../types/curriculum";
import {
  avaliarExpressao,
  coRequisitosSatisfeitos,
  disciplinaCumprida,
  formatarExpressao,
  obterExpressaoCoRequisitos,
  preRequisitosSatisfeitos,
  type ContextoAvaliacao,
} from "../prerequisites/evaluator";
import {
  obterRegraOfertaSazonal,
  ofertaCompativelComSemestre,
} from "./seasonalOfferings";

export const MENCOES_APROVADAS = new Set<MencaoUnB>([
  "SS",
  "MS",
  "MM",
  "APR",
  "CC",
  "CUMP",
  "DISP",
]);

export const MENCOES_SEM_CREDITO = new Set<MencaoUnB>(["MI", "II", "SR", "TR"]);

export type StatusDisciplinaFluxo =
  | "APROVADA"
  | "EM_CURSO"
  | "PLANEJADA"
  | "OMITIDA"
  | "DISPONIVEL"
  | "BLOQUEADA";

export interface GrafoDependencias {
  preRequisitosPorCodigo: Map<string, Set<string>>;
  coRequisitosPorCodigo: Map<string, Set<string>>;
  destravaPorCodigo: Map<string, Set<string>>;
}

export interface CadeiaDependencias {
  ancestrais: Set<string>;
  descendentes: Set<string>;
  correquisitos: Set<string>;
}

/**
 * Extrai todos os códigos de disciplinas referenciados em uma ExpressaoLogica.
 */
export function extrairCodigosDaExpressao(
  expressao: ExpressaoLogica | null | undefined
): string[] {
  if (!expressao) {
    return [];
  }

  const codigos = new Set<string>();
  const visitar = (node: ExpressaoLogica) => {
    if (node.tipo === "DISCIPLINA") {
      codigos.add(node.codigo.toUpperCase());
      return;
    }
    if (node.tipo === "E" || node.tipo === "OU") {
      for (const filho of node.filhos) {
        visitar(filho);
      }
    }
  };

  visitar(expressao);
  return Array.from(codigos);
}

/**
 * Constrói o grafo de adjacências (pré-requisitos, correquisitos e matérias destravadas).
 */
export function construirGrafoDependencias(matriz: MatrizCurricular): GrafoDependencias {
  const preRequisitosPorCodigo = new Map<string, Set<string>>();
  const coRequisitosPorCodigo = new Map<string, Set<string>>();
  const destravaPorCodigo = new Map<string, Set<string>>();

  const garantirSet = (mapa: Map<string, Set<string>>, chave: string) => {
    let set = mapa.get(chave);
    if (!set) {
      set = new Set<string>();
      mapa.set(chave, set);
    }
    return set;
  };

  for (const disc of Object.values(matriz.disciplinas)) {
    const codigo = disc.codigo.toUpperCase();
    const pres = extrairCodigosDaExpressao(disc.preRequisitos);
    const coExpr = obterExpressaoCoRequisitos(disc);
    const cos = coExpr
      ? extrairCodigosDaExpressao(coExpr)
      : disc.coRequisitos.map((c) => c.toUpperCase());

    const preSet = garantirSet(preRequisitosPorCodigo, codigo);
    for (const pre of pres) {
      preSet.add(pre);
      garantirSet(destravaPorCodigo, pre).add(codigo);
    }

    const coSet = garantirSet(coRequisitosPorCodigo, codigo);
    for (const co of cos) {
      coSet.add(co);
      garantirSet(destravaPorCodigo, co).add(codigo);
    }
  }

  return { preRequisitosPorCodigo, coRequisitosPorCodigo, destravaPorCodigo };
}

/**
 * Faz busca em largura (BFS) para obter todos os pré-requisitos transitivos e matérias destravadas.
 */
export function obterCadeiaDependencias(
  grafo: GrafoDependencias,
  codigoAlvo: string
): CadeiaDependencias {
  const alvo = codigoAlvo.toUpperCase();
  const ancestrais = new Set<string>();
  const descendentes = new Set<string>();
  const correquisitos = new Set<string>(grafo.coRequisitosPorCodigo.get(alvo) ?? []);

  const filaAnc = Array.from(grafo.preRequisitosPorCodigo.get(alvo) ?? []);
  while (filaAnc.length > 0) {
    const atual = filaAnc.shift()!;
    if (atual === alvo || ancestrais.has(atual)) {
      continue;
    }
    ancestrais.add(atual);
    for (const prox of grafo.preRequisitosPorCodigo.get(atual) ?? []) {
      if (!ancestrais.has(prox)) {
        filaAnc.push(prox);
      }
    }
  }

  const filaDesc = Array.from(grafo.destravaPorCodigo.get(alvo) ?? []);
  while (filaDesc.length > 0) {
    const atual = filaDesc.shift()!;
    if (atual === alvo || descendentes.has(atual)) {
      continue;
    }
    descendentes.add(atual);
    for (const prox of grafo.destravaPorCodigo.get(atual) ?? []) {
      if (!descendentes.has(prox)) {
        filaDesc.push(prox);
      }
    }
  }

  return { ancestrais, descendentes, correquisitos };
}

/**
 * Verifica se uma disciplina da matriz está omitida pelas regras atuais do usuário.
 */
export function estaOmitida(
  disciplina: DisciplinaMatriz,
  configuracao: ConfiguracaoOtimizacao
): boolean {
  if (configuracao.omitirExtensao && disciplina.isExtensao) {
    return true;
  }
  if (configuracao.omitirEstagio && disciplina.isEstagio) {
    return true;
  }
  return configuracao.codigosOmitidosManualmente
    .map((c) => c.toUpperCase())
    .includes(disciplina.codigo.toUpperCase());
}

/**
 * Calcula o status atual de cada disciplina obrigatória da matriz curricular.
 */
export function calcularMapaStatus(
  matriz: MatrizCurricular,
  semestres: SemestreUsuario[],
  configuracao: ConfiguracaoOtimizacao,
  cargaHorariaExtrasHoras = 0,
  equivalenciasGlobais?: Record<string, ExpressaoLogica>
): Map<string, StatusDisciplinaFluxo> {
  const codigosAprovados = new Set<string>();
  const codigosEmCurso = new Set<string>();
  const codigosPlanejados = new Set<string>();
  let cargaHorariaDisciplinas = 0;

  for (const sem of semestres) {
    for (const item of sem.disciplinas) {
      const cod = item.codigo.toUpperCase();
      if (MENCOES_APROVADAS.has(item.mencao)) {
        if (!codigosAprovados.has(cod)) {
          codigosAprovados.add(cod);
          cargaHorariaDisciplinas += item.creditos * 15;
        }
      } else if (item.mencao === "MATR") {
        codigosEmCurso.add(cod);
      } else if (item.mencao === "PLANEJADA") {
        codigosPlanejados.add(cod);
      }
      // MENCOES_SEM_CREDITO (MI, II, SR, TR) não contam como cumpridas
    }
  }

  const codigosParaPreReq = new Set<string>(codigosAprovados);
  let cargaHorariaParaPreReq = cargaHorariaDisciplinas + cargaHorariaExtrasHoras;

  if (configuracao.considerarEmCursoComoAprovadas) {
    for (const cod of codigosEmCurso) {
      if (!codigosParaPreReq.has(cod)) {
        codigosParaPreReq.add(cod);
        const disc = matriz.disciplinas[cod];
        cargaHorariaParaPreReq += (disc?.creditos ?? 4) * 15;
      }
    }
  }

  const contextoAprovado: ContextoAvaliacao = {
    codigosCumpridos: codigosAprovados,
    cargaHorariaAcumulada: cargaHorariaDisciplinas + cargaHorariaExtrasHoras,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  const contextoEmCurso: ContextoAvaliacao = {
    codigosCumpridos: codigosEmCurso,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  const contextoPlanejado: ContextoAvaliacao = {
    codigosCumpridos: codigosPlanejados,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  const contextoPreReq: ContextoAvaliacao = {
    codigosCumpridos: codigosParaPreReq,
    cargaHorariaAcumulada: cargaHorariaParaPreReq,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  const resultado = new Map<string, StatusDisciplinaFluxo>();

  for (const disc of Object.values(matriz.disciplinas)) {
    const codigo = disc.codigo.toUpperCase();

    if (disciplinaCumprida(disc, contextoAprovado)) {
      resultado.set(codigo, "APROVADA");
      continue;
    }

    if (disciplinaCumprida(disc, contextoEmCurso)) {
      resultado.set(codigo, "EM_CURSO");
      continue;
    }

    if (disciplinaCumprida(disc, contextoPlanejado)) {
      resultado.set(codigo, "PLANEJADA");
      continue;
    }

    if (estaOmitida(disc, configuracao)) {
      resultado.set(codigo, "OMITIDA");
      continue;
    }

    const preOk = preRequisitosSatisfeitos(disc, contextoPreReq);
    resultado.set(codigo, preOk ? "DISPONIVEL" : "BLOQUEADA");
  }

  return resultado;
}

/**
 * Calcula o status das disciplinas quando o usuário seleciona um semestre específico para alocar,
 * liberando matérias cujos pré-requisitos já foram cumpridos ou planejados em semestres
 * estritamente anteriores ao semestre selecionado.
 */
export function calcularMapaStatusParaSemestreAlvo(
  matriz: MatrizCurricular,
  semestres: SemestreUsuario[],
  semestreAlvoId: string | null | undefined,
  configuracao: ConfiguracaoOtimizacao,
  cargaHorariaExtrasHoras = 0,
  equivalenciasGlobais?: Record<string, ExpressaoLogica>
): Map<string, StatusDisciplinaFluxo> {
  if (!semestreAlvoId) {
    return calcularMapaStatus(
      matriz,
      semestres,
      configuracao,
      cargaHorariaExtrasHoras,
      equivalenciasGlobais
    );
  }

  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const alvoIdx = ordenados.findIndex((s) => s.id === semestreAlvoId);
  if (alvoIdx < 0) {
    return calcularMapaStatus(
      matriz,
      semestres,
      configuracao,
      cargaHorariaExtrasHoras,
      equivalenciasGlobais
    );
  }

  const statusGlobal = calcularMapaStatus(
    matriz,
    semestres,
    configuracao,
    cargaHorariaExtrasHoras,
    equivalenciasGlobais
  );

  const cumpridosAntesAlvo = new Set<string>();
  let chAntesAlvo = cargaHorariaExtrasHoras;

  for (let i = 0; i < alvoIdx; i += 1) {
    const sem = ordenados[i];
    for (const item of sem.disciplinas) {
      const cod = item.codigo.toUpperCase();
      const contaParaLiberacao =
        MENCOES_APROVADAS.has(item.mencao) ||
        item.mencao === "PLANEJADA" ||
        (item.mencao === "MATR" && configuracao.considerarEmCursoComoAprovadas);

      if (contaParaLiberacao && !cumpridosAntesAlvo.has(cod)) {
        cumpridosAntesAlvo.add(cod);
        chAntesAlvo += item.creditos * 15;
      }
    }
  }

  const contextoAntesAlvo: ContextoAvaliacao = {
    codigosCumpridos: cumpridosAntesAlvo,
    cargaHorariaAcumulada: chAntesAlvo,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais,
  };

  const resultado = new Map<string, StatusDisciplinaFluxo>(statusGlobal);
  for (const disc of Object.values(matriz.disciplinas)) {
    const codigo = disc.codigo.toUpperCase();
    const st = statusGlobal.get(codigo);
    if (st !== "DISPONIVEL" && st !== "BLOQUEADA") {
      continue;
    }
    const preOk = preRequisitosSatisfeitos(disc, contextoAntesAlvo);
    resultado.set(codigo, preOk ? "DISPONIVEL" : "BLOQUEADA");
  }

  return resultado;
}

/**
 * Valida cronologicamente se há disciplinas alocadas em um semestre sem que seus
 * pré-requisitos tenham sido cumpridos ou planejados em semestres estritamente anteriores.
 */
export function validarPreRequisitosPorSemestre(
  matriz: MatrizCurricular,
  semestres: SemestreUsuario[],
  equivalenciasGlobais?: Record<string, ExpressaoLogica>
): Map<string, string[]> {
  const alertas = new Map<string, string[]>();
  const ordenados = [...semestres].sort((a, b) => a.ordem - b.ordem);
  const cumpridosAntes = new Set<string>();
  let cargaHorariaAntes = 0;

  for (const sem of ordenados) {
    const codigosNoSemestreAtual = new Set<string>();

    for (const item of sem.disciplinas) {
      if (!MENCOES_SEM_CREDITO.has(item.mencao)) {
        codigosNoSemestreAtual.add(item.codigo.toUpperCase());
      }
    }

    const contextoAntes: ContextoAvaliacao = {
      codigosCumpridos: cumpridosAntes,
      cargaHorariaAcumulada: cargaHorariaAntes,
      disciplinasMatriz: matriz.disciplinas,
      equivalenciasGlobais,
    };

    const contextoAteMesmoSemestre: ContextoAvaliacao = {
      codigosCumpridos: new Set([...cumpridosAntes, ...codigosNoSemestreAtual]),
      cargaHorariaAcumulada: cargaHorariaAntes,
      disciplinasMatriz: matriz.disciplinas,
      equivalenciasGlobais,
    };

    for (const item of sem.disciplinas) {
      // Não gera alerta para histórico já trancado/reprovado
      if (MENCOES_SEM_CREDITO.has(item.mencao)) {
        continue;
      }

      const disc = matriz.disciplinas[item.codigo.toUpperCase()];
      if (!disc) {
        continue;
      }

      const avisosItem: string[] = [];

      if (disc.preRequisitos && !avaliarExpressao(disc.preRequisitos, contextoAntes)) {
        const faltantes = extrairCodigosDaExpressao(disc.preRequisitos).filter(
          (cod) =>
            !avaliarExpressao({ tipo: "DISCIPLINA", codigo: cod }, contextoAntes)
        );
        if (faltantes.length > 0) {
          avisosItem.push(`Pré-requisito pendente: ${faltantes.join(", ")}`);
        } else {
          avisosItem.push("Pré-requisito de carga horária/expressão não atendido anteriormente");
        }
      }

      const coExpr = obterExpressaoCoRequisitos(disc);
      if (coExpr && !coRequisitosSatisfeitos(disc, contextoAteMesmoSemestre)) {
        avisosItem.push(
          `Correquisito ausente neste semestre ou anteriores: ${formatarExpressao(coExpr)}`
        );
      }

      if (
        (item.mencao === "PLANEJADA" || item.mencao === "MATR") &&
        !ofertaCompativelComSemestre(item.codigo, sem.id)
      ) {
        const regra = obterRegraOfertaSazonal(item.codigo);
        if (regra === 1 || regra === 2) {
          avisosItem.push(`Oferta usual apenas no ${regra}º semestre do ano`);
        }
      }

      if (avisosItem.length > 0) {
        alertas.set(item.id, avisosItem);
      }
    }

    // Atualiza conjunto acumulado apenas após validar todo o semestre atual
    for (const item of sem.disciplinas) {
      if (
        MENCOES_APROVADAS.has(item.mencao) ||
        item.mencao === "MATR" ||
        item.mencao === "PLANEJADA"
      ) {
        const cod = item.codigo.toUpperCase();
        if (!cumpridosAntes.has(cod)) {
          cumpridosAntes.add(cod);
          cargaHorariaAntes += item.creditos * 15;
        }
      }
    }
  }

  return alertas;
}
