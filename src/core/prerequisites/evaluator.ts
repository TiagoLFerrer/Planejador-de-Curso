import type { DisciplinaMatriz, ExpressaoLogica } from "../../types/curriculum";

export interface ContextoAvaliacao {
  /** Códigos de disciplinas diretamente cumpridas (aprovadas ou consideradas cumpridas). */
  codigosCumpridos: ReadonlySet<string>;
  /** Carga horária total integralizada em horas (usada para pré-requisitos de CH mínima). */
  cargaHorariaAcumulada?: number;
  /** Catálogo da matriz para verificar equivalências cruzadas. */
  disciplinasMatriz?: Record<string, DisciplinaMatriz>;
  /** Índice global de equivalências da UnB (usado quando o código alvo não está na matriz). */
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
}

/**
 * Avalia recursivamente uma expressão lógica de pré-requisito ou equivalência do SIGAA.
 */
export function avaliarExpressao(
  expressao: ExpressaoLogica | null | undefined,
  contexto: ContextoAvaliacao,
  visitados: Set<string> = new Set()
): boolean {
  if (!expressao) {
    return true;
  }

  switch (expressao.tipo) {
    case "DISCIPLINA": {
      const codigo = expressao.codigo.toUpperCase();
      if (contexto.codigosCumpridos.has(codigo)) {
        return true;
      }
      // Verifica equivalências na matriz atual ou no índice global da UnB evitando ciclos
      const equivalenciasAlvo =
        contexto.disciplinasMatriz?.[codigo]?.equivalencias ??
        contexto.equivalenciasGlobais?.[codigo];
      if (equivalenciasAlvo && !visitados.has(codigo)) {
        const proximoVisitados = new Set(visitados);
        proximoVisitados.add(codigo);
        return avaliarExpressao(equivalenciasAlvo, contexto, proximoVisitados);
      }
      return false;
    }

    case "CARGA_HORARIA_MINIMA":
      return (contexto.cargaHorariaAcumulada ?? 0) >= expressao.horas;

    case "E":
      return expressao.filhos.every((filho) =>
        avaliarExpressao(filho, contexto, visitados)
      );

    case "OU":
      return expressao.filhos.some((filho) =>
        avaliarExpressao(filho, contexto, visitados)
      );

    case "TEXTO_BRUTO":
      // Expressão não estruturada: não bloqueia automaticamente sem validação manual
      return false;

    default:
      return false;
  }
}

/**
 * Verifica se uma disciplina da matriz já foi integralizada diretamente ou por equivalência.
 */
export function disciplinaCumprida(
  disciplina: DisciplinaMatriz,
  contexto: ContextoAvaliacao
): boolean {
  const codigo = disciplina.codigo.toUpperCase();
  if (contexto.codigosCumpridos.has(codigo)) {
    return true;
  }
  const equivalencias =
    disciplina.equivalencias ?? contexto.equivalenciasGlobais?.[codigo];
  if (equivalencias) {
    return avaliarExpressao(equivalencias, contexto, new Set([codigo]));
  }
  return false;
}

/**
 * Verifica se todos os pré-requisitos de uma disciplina foram satisfeitos.
 */
export function preRequisitosSatisfeitos(
  disciplina: DisciplinaMatriz,
  contexto: ContextoAvaliacao
): boolean {
  return avaliarExpressao(disciplina.preRequisitos, contexto);
}

/**
 * Devolve a árvore lógica de correquisitos (preservando E/OU quando disponível).
 */
export function obterExpressaoCoRequisitos(
  disciplina: DisciplinaMatriz
): ExpressaoLogica | null {
  if (disciplina.coRequisitosExpr) {
    return disciplina.coRequisitosExpr;
  }
  const lista = (disciplina.coRequisitos ?? [])
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  if (lista.length === 0) {
    return null;
  }
  if (lista.length === 1) {
    return { tipo: "DISCIPLINA", codigo: lista[0] };
  }
  return {
    tipo: "E",
    filhos: lista.map((codigo) => ({ tipo: "DISCIPLINA", codigo })),
  };
}

/**
 * Verifica se os correquisitos de uma disciplina foram atendidos (no mesmo semestre ou antes,
 * considerando equivalências).
 */
export function coRequisitosSatisfeitos(
  disciplina: DisciplinaMatriz,
  contextoAteMesmoSemestre: ContextoAvaliacao
): boolean {
  const expr = obterExpressaoCoRequisitos(disciplina);
  if (!expr) {
    return true;
  }
  return avaliarExpressao(expr, contextoAteMesmoSemestre);
}

/**
 * Formata a expressão de correquisitos para exibição legível.
 */
export function formatarCoRequisitos(disciplina: DisciplinaMatriz): string {
  const expr = obterExpressaoCoRequisitos(disciplina);
  if (!expr) {
    return "";
  }
  return formatarExpressao(expr);
}

/**
 * Formata uma árvore ExpressaoLogica para exibição legível na interface.
 */
export function formatarExpressao(expressao: ExpressaoLogica | null | undefined): string {
  if (!expressao) {
    return "Sem pré-requisitos";
  }

  switch (expressao.tipo) {
    case "DISCIPLINA":
      return expressao.codigo;
    case "CARGA_HORARIA_MINIMA":
      return `${expressao.horas}h integralizadas`;
    case "E":
      return expressao.filhos
        .map((f) => (f.tipo === "OU" ? `(${formatarExpressao(f)})` : formatarExpressao(f)))
        .join(" E ");
    case "OU":
      return expressao.filhos
        .map((f) => (f.tipo === "E" ? `(${formatarExpressao(f)})` : formatarExpressao(f)))
        .join(" OU ");
    case "TEXTO_BRUTO":
      return expressao.expressao;
    default:
      return "";
  }
}
