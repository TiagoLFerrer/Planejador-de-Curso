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

export const MENCOES_NUMERICAS_IRA: readonly MencaoUnB[] = [
  "SS",
  "MS",
  "MM",
  "MI",
  "II",
  "SR",
];

export const OPCOES_MENCAO_COMPLETAS: {
  value: MencaoUnB;
  label: string;
}[] = [
  { value: "SS", label: "SS (9,0–10,0)" },
  { value: "MS", label: "MS (7,0–8,9)" },
  { value: "MM", label: "MM (5,0–6,9)" },
  { value: "MI", label: "MI (3,0–4,9)" },
  { value: "II", label: "II (0,1–2,9)" },
  { value: "SR", label: "SR (0)" },
  { value: "APR", label: "APR (Passou sem nota)" },
  { value: "MATR", label: "MATR (Em curso)" },
  { value: "PLANEJADA", label: "Planejada" },
  { value: "TR", label: "TR (Trancada)" },
  { value: "DISP", label: "DISP (Dispensada)" },
  { value: "CC", label: "CC (Crédito concedido)" },
  { value: "CUMP", label: "CUMP (Cumprida)" },
];

export function ehMencaoNumericaIra(mencao: MencaoUnB): boolean {
  return MENCOES_NUMERICAS_IRA.includes(mencao);
}

export function estiloBadgeMencao(mencao: MencaoUnB): string {
  switch (mencao) {
    case "SS":
      return "border border-emerald-500/40 bg-emerald-500/20 text-emerald-200";
    case "MS":
      return "border border-teal-500/40 bg-teal-500/20 text-teal-200";
    case "MM":
      return "border border-sky-500/40 bg-sky-500/20 text-sky-200";
    case "MI":
    case "II":
    case "SR":
      return "border border-rose-500/40 bg-rose-500/20 text-rose-200";
    case "TR":
      return "border border-slate-700 bg-slate-800/80 text-slate-400";
    case "MATR":
      return "border border-blue-500/40 bg-blue-500/20 text-blue-200";
    case "PLANEJADA":
      return "border border-indigo-500/40 bg-indigo-500/20 text-indigo-200";
    case "APR":
    case "CUMP":
      return "border border-emerald-500/35 bg-emerald-500/15 text-emerald-300";
    case "DISP":
    case "CC":
    default:
      return "border border-slate-700 bg-slate-800 text-slate-300";
  }
}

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
