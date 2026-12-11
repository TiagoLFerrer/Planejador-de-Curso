export type SemestreOfertaAnual = 1 | 2;

/**
 * Regras conhecidas de oferta anual por semestre na UnB:
 * - MAT0046 (Análise 2): ofertada somente no 2º semestre do ano
 * - MAT0106 (Análise 3): ofertada somente no 1º semestre do ano
 * - MAT0040 (Álgebra 2): ofertada somente no 1º semestre do ano
 * - MAT0107 (Álgebra 3): ofertada somente no 2º semestre do ano
 */
export const OFERTA_SAZONAL_POR_CODIGO: Record<string, SemestreOfertaAnual> = {
  MAT0046: 2,
  MAT0106: 1,
  MAT0040: 1,
  MAT0107: 2,
};

export function extrairPeriodoDoSemestreId(semestreId: string): 1 | 2 | null {
  const match = semestreId.trim().match(/^\d{4}[./]([12])(?:\b|$)/);
  if (!match) {
    return null;
  }
  return match[1] === "1" ? 1 : 2;
}

export function obterRegraOfertaSazonal(codigo: string): SemestreOfertaAnual | null {
  return OFERTA_SAZONAL_POR_CODIGO[codigo.trim().toUpperCase()] ?? null;
}

export function formatarRegraOfertaSazonal(codigo: string): string | null {
  const regra = obterRegraOfertaSazonal(codigo);
  if (!regra) {
    return null;
  }
  return regra === 1 ? "Só 1º sem." : "Só 2º sem.";
}

export function ofertaCompativelComSemestre(codigo: string, semestreId: string): boolean {
  const regra = obterRegraOfertaSazonal(codigo);
  if (!regra) {
    return true;
  }
  const periodo = extrairPeriodoDoSemestreId(semestreId);
  if (periodo === null) {
    return true;
  }
  return regra === periodo;
}
