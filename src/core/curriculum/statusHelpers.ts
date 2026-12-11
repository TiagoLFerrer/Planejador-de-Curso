import type { MencaoUnB } from "../../types/curriculum";
import { MENCOES_APROVADAS } from "./graph";

export type SituacaoSimples =
  | "APROVADA"
  | "EM_CURSO"
  | "PLANEJADA"
  | "REPROVADA"
  | "TRANCADA";

export const OPCOES_SITUACAO_SIMPLES: {
  value: SituacaoSimples;
  label: string;
}[] = [
  { value: "APROVADA", label: "Passou" },
  { value: "EM_CURSO", label: "Em curso" },
  { value: "PLANEJADA", label: "Planejada" },
  { value: "REPROVADA", label: "Não passou" },
  { value: "TRANCADA", label: "Trancada" },
];

/**
 * Converte qualquer menção do SIGAA-UnB para a situação simplificada:
 * Passou (>= MM ou APR/CUMP/DISP/CC), Não passou (< MM), Trancada (TR), Em curso (MATR), Planejada.
 */
export function mencaoParaSituacao(mencao: MencaoUnB): SituacaoSimples {
  if (MENCOES_APROVADAS.has(mencao)) {
    return "APROVADA";
  }
  if (mencao === "TR") {
    return "TRANCADA";
  }
  if (mencao === "MATR") {
    return "EM_CURSO";
  }
  if (mencao === "PLANEJADA") {
    return "PLANEJADA";
  }
  return "REPROVADA";
}

/**
 * Converte a escolha simplificada do usuário para a menção interna correspondente.
 */
export function situacaoParaMencao(situacao: SituacaoSimples): MencaoUnB {
  switch (situacao) {
    case "APROVADA":
      return "APR";
    case "REPROVADA":
      return "MI";
    case "TRANCADA":
      return "TR";
    case "EM_CURSO":
      return "MATR";
    case "PLANEJADA":
    default:
      return "PLANEJADA";
  }
}
