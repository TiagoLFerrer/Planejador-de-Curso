import type { TurmaOferta } from "../../types/curriculum";

export interface SuaGradeClassRaw {
  id?: number;
  teachers?: string[];
  classroom?: string;
  schedule?: string;
  _class?: string;
}

export interface SuaGradeCourseRaw {
  id?: number;
  code: string;
  name: string;
  classes?: SuaGradeClassRaw[];
}

export interface OfertaSnapshot {
  atualizadoEm: string;
  periodosDisponiveis: string[];
  periodoPadrao: string;
  totalTurmas?: number;
  turmas: TurmaOferta[];
}

export interface ResultadoOferta {
  turmas: TurmaOferta[];
  origem: "API_SUAGRADE" | "SNAPSHOT_ESTATICO";
  atualizadoEm?: string;
}

/**
 * Normaliza a resposta JSON do endpoint `/courses/` da API Sua Grade UnB
 * para o contrato interno `TurmaOferta[]`.
 */
export function normalizarRespostaSuaGrade(
  rawCourses: SuaGradeCourseRaw[],
  periodo: string
): TurmaOferta[] {
  const resultado: TurmaOferta[] = [];
  const vistos = new Set<string>();

  for (const course of rawCourses) {
    const codigo = (course.code ?? "").trim().toUpperCase();
    const nome = (course.name ?? "").trim();
    if (!codigo) continue;

    for (const cls of course.classes ?? []) {
      const turma = (cls._class ?? "").trim() || "01";
      const horarioSigaa = (cls.schedule ?? "").trim().toUpperCase();
      const professor =
        (cls.teachers ?? [])
          .map((t) => t.trim())
          .filter(Boolean)
          .join(", ") || "A definir";
      const local = (cls.classroom ?? "").trim() || undefined;

      const key = `${periodo}|${codigo}|${turma}|${horarioSigaa}`;
      if (vistos.has(key)) continue;
      vistos.add(key);

      resultado.push({
        codigoDisciplina: codigo,
        nomeDisciplina: nome || codigo,
        turma,
        professor,
        horarioSigaa,
        local,
        periodo,
      });
    }
  }

  return resultado;
}
