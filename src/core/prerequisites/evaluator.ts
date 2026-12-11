import type { DisciplinaMatriz, ExpressaoLogica } from "../../types/curriculum";

export interface ContextoAvaliacao {
  /** Códigos de disciplinas diretamente cumpridas (aprovadas ou consideradas cumpridas). */
  codigosCumpridos: ReadonlySet<string>;
  /** Carga horária total integralizada em horas (usada para pré-requisitos de CH mínima). */
  cargaHorariaAcumulada?: number;
  /** Catálogo da matriz para verificar equivalências cruzadas. */
  disciplinasMatriz?: Record<string, DisciplinaMatriz>;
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
      // Verifica equivalências cadastradas para o código alvo evitando ciclos
      const alvo = contexto.disciplinasMatriz?.[codigo];
      if (alvo?.equivalencias && !visitados.has(codigo)) {
        const proximoVisitados = new Set(visitados);
        proximoVisitados.add(codigo);
        return avaliarExpressao(alvo.equivalencias, contexto, proximoVisitados);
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
  if (contexto.codigosCumpridos.has(disciplina.codigo.toUpperCase())) {
    return true;
  }
  if (disciplina.equivalencias) {
    return avaliarExpressao(disciplina.equivalencias, contexto, new Set([disciplina.codigo.toUpperCase()]));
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
