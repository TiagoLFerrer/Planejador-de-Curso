import type { MatrizCurricular, TurmaOferta } from "../../types/curriculum";
import {
  normalizarHorarioParaSigaa,
  TABELA_HORARIOS_UNB,
  type TurnoSigaa,
} from "./sigaaTime";

export interface SlotIntervalo {
  day: number;
  startMin: number;
  endMin: number;
  rawToken: string;
}

export interface OfertaEnriquecida {
  id: string;
  codigoDisciplina: string;
  nomeDisciplina: string;
  turma: string;
  professor: string;
  horarioSigaa: string;
  local?: string;
  periodo: string;
  origemPdf?: string;
  creditos: number;
  departamento: string;
  slots: SlotIntervalo[];
  humanReadable: string;
  turnos: TurnoSigaa[];
  normSubject: string;
  normCode: string;
  normProfessor: string;
  normRawSchedule: string;
  normHumanReadable: string;
  normTurma: string;
  normDept: string;
  turmaOriginal: TurmaOferta;
}

export interface SobreposicaoHorario {
  day: number;
  dayName: string;
  dayShort: string;
  startMin: number;
  endMin: number;
  label: string;
}

export interface MetricasGrade {
  classCount: number;
  credits: number;
  conflictCount: number;
  conflictingIds: Set<string>;
  daysUsed: number[];
  daysUsedLabels: string[];
  freeDays: number[];
  freeDaysLabels: string[];
  gapMinutes: number;
}

export type PesoPrioridadeMateria = 4 | 3 | 2 | 1;

export const PESOS_PRIORIDADE_LABELS: Record<PesoPrioridadeMateria, string> = {
  4: "Obrigatória",
  3: "Alta",
  2: "Média",
  1: "Baixa",
};

export interface PrioridadeMateria {
  codigo: string;
  nome: string;
  weight: PesoPrioridadeMateria;
  profOrder: string[];
  selectedProfs: Record<string, boolean>;
  profRatings: Record<string, number>;
  collapsed?: boolean;
}

export interface CandidatoPontuado {
  offering: OfertaEnriquecida;
  rank: number;
  rating: number;
  isUnselected: boolean;
  profScore: number;
}

export interface SolucaoGradeOtima {
  items: CandidatoPontuado[];
  offerings: OfertaEnriquecida[];
  subjectCount: number;
  totalRequested: number;
  totalWeight: number;
  totalProfScore: number;
  omittedSubjects: string[];
  penalty: number;
  signature: string;
}

export interface ResultadoOtimizacaoGrade {
  solutions: SolucaoGradeOtima[];
  impossiblePairs: { subjectA: string; subjectB: string }[];
  blockedSubjects: string[];
  totalRequested: number;
}

const DIAS_PT: Record<number, string> = {
  2: "Segunda",
  3: "Terça",
  4: "Quarta",
  5: "Quinta",
  6: "Sexta",
  7: "Sábado",
};

const DIAS_CURTOS: Record<number, string> = {
  2: "Seg",
  3: "Ter",
  4: "Qua",
  5: "Qui",
  6: "Sex",
  7: "Sáb",
};

export interface CorDisciplinaPaleta {
  bg: string;
  border: string;
  text: string;
  badgeBg: string;
}

const PALETA_CORES_DARK: CorDisciplinaPaleta[] = [
  { bg: "rgba(37, 99, 235, 0.22)", border: "#3b82f6", text: "#dbeafe", badgeBg: "rgba(37, 99, 235, 0.35)" },
  { bg: "rgba(5, 150, 105, 0.22)", border: "#10b981", text: "#d1fae5", badgeBg: "rgba(5, 150, 105, 0.35)" },
  { bg: "rgba(124, 58, 237, 0.22)", border: "#8b5cf6", text: "#ede9fe", badgeBg: "rgba(124, 58, 237, 0.35)" },
  { bg: "rgba(234, 88, 12, 0.22)", border: "#f97316", text: "#ffedd5", badgeBg: "rgba(234, 88, 12, 0.35)" },
  { bg: "rgba(219, 39, 119, 0.22)", border: "#ec4899", text: "#fce7f3", badgeBg: "rgba(219, 39, 119, 0.35)" },
  { bg: "rgba(8, 145, 178, 0.22)", border: "#06b6d4", text: "#cffafe", badgeBg: "rgba(8, 145, 178, 0.35)" },
  { bg: "rgba(217, 119, 6, 0.22)", border: "#f59e0b", text: "#fef3c7", badgeBg: "rgba(217, 119, 6, 0.35)" },
  { bg: "rgba(79, 70, 229, 0.22)", border: "#6366f1", text: "#e0e7ff", badgeBg: "rgba(79, 70, 229, 0.35)" },
  { bg: "rgba(22, 163, 74, 0.22)", border: "#22c55e", text: "#dcfce7", badgeBg: "rgba(22, 163, 74, 0.35)" },
  { bg: "rgba(192, 38, 211, 0.22)", border: "#d946ef", text: "#fae8ff", badgeBg: "rgba(192, 38, 211, 0.35)" },
  { bg: "rgba(13, 148, 136, 0.22)", border: "#14b8a6", text: "#ccfbf1", badgeBg: "rgba(13, 148, 136, 0.35)" },
  { bg: "rgba(225, 29, 72, 0.22)", border: "#f43f5e", text: "#ffe4e6", badgeBg: "rgba(225, 29, 72, 0.35)" },
];

export function getCorDisciplina(codigo: string): CorDisciplinaPaleta {
  const chave = codigo.trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < chave.length; i += 1) {
    hash = ((hash << 5) - hash + chave.charCodeAt(i)) | 0;
  }
  return PALETA_CORES_DARK[Math.abs(hash) % PALETA_CORES_DARK.length];
}

function normalizeText(str: string | undefined | null): string {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function hhmmParaMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function formatMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function gerarIdOferta(t: TurmaOferta): string {
  return [
    t.periodo,
    t.codigoDisciplina.toUpperCase().trim(),
    (t.turma || "01").trim(),
    normalizarHorarioParaSigaa(t.horarioSigaa) || t.horarioSigaa.trim(),
    (t.professor || "A definir").trim(),
  ].join("::");
}

export function extrairDepartamentoCodigo(codigo: string): string {
  const m = codigo.toUpperCase().match(/^([A-Z]{2,6})\d+/);
  return m ? m[1] : "OUTRO";
}

/**
 * Converte string de horário (SIGAA padrão ou numérico DHH) em intervalos por minuto
 * contíguos e resumo legível.
 */
export function parsearHorarioParaIntervalos(horarioBruto: string): {
  slots: SlotIntervalo[];
  humanReadable: string;
  turnos: TurnoSigaa[];
} {
  const normalizado = normalizarHorarioParaSigaa(horarioBruto || "");
  if (!normalizado) {
    return { slots: [], humanReadable: "Horário a definir", turnos: [] };
  }

  const slots: SlotIntervalo[] = [];
  const turnosSet = new Set<TurnoSigaa>();
  const tokens = normalizado.split(/\s+/).filter(Boolean);

  for (const tok of tokens) {
    const match = /^([2-7]+)([MTN])([1-6]+)$/i.exec(tok);
    if (!match) continue;

    const daysStr = match[1];
    const turno = match[2].toUpperCase() as TurnoSigaa;
    const periodMap = TABELA_HORARIOS_UNB[turno];
    if (!periodMap) continue;
    turnosSet.add(turno);

    const nums = Array.from(
      new Set(
        match[3]
          .split("")
          .map(Number)
          .filter((n) => Boolean(periodMap[n]))
      )
    ).sort((a, b) => a - b);

    if (nums.length === 0) continue;

    const ranges: [number, number][] = [];
    let curStart = hhmmParaMinutos(periodMap[nums[0]].inicio);
    let curEnd = hhmmParaMinutos(periodMap[nums[0]].fim);
    let prevDigit = nums[0];

    for (let k = 1; k < nums.length; k += 1) {
      const d = nums[k];
      if (d === prevDigit + 1) {
        curEnd = hhmmParaMinutos(periodMap[d].fim);
      } else {
        ranges.push([curStart, curEnd]);
        curStart = hhmmParaMinutos(periodMap[d].inicio);
        curEnd = hhmmParaMinutos(periodMap[d].fim);
      }
      prevDigit = d;
    }
    ranges.push([curStart, curEnd]);

    for (const dayCh of daysStr) {
      const day = Number(dayCh);
      if (!DIAS_CURTOS[day]) continue;
      for (const [startMin, endMin] of ranges) {
        slots.push({ day, startMin, endMin, rawToken: tok });
      }
    }
  }

  slots.sort((a, b) => (a.day !== b.day ? a.day - b.day : a.startMin - b.startMin));

  const byTimeKey = new Map<string, number[]>();
  const timeOrder: string[] = [];
  for (const s of slots) {
    const tKey = `${formatMin(s.startMin)}–${formatMin(s.endMin)}`;
    let lista = byTimeKey.get(tKey);
    if (!lista) {
      lista = [];
      byTimeKey.set(tKey, lista);
      timeOrder.push(tKey);
    }
    if (!lista.includes(s.day)) {
      lista.push(s.day);
    }
  }

  const parts = timeOrder.map((tKey) => {
    const daysLabel = (byTimeKey.get(tKey) ?? [])
      .slice()
      .sort((a, b) => a - b)
      .map((d) => DIAS_CURTOS[d])
      .join("/");
    return `${daysLabel} ${tKey}`;
  });

  return {
    slots,
    humanReadable: parts.length > 0 ? parts.join(" · ") : "Horário a definir",
    turnos: Array.from(turnosSet),
  };
}

export function enriquecerTurma(
  turma: TurmaOferta,
  matriz?: MatrizCurricular | null,
  creditosFallbackMap?: Map<string, number>
): OfertaEnriquecida {
  const cod = turma.codigoDisciplina.toUpperCase().trim();
  const parsed = parsearHorarioParaIntervalos(turma.horarioSigaa);
  const creditos =
    matriz?.disciplinas[cod]?.creditos ?? creditosFallbackMap?.get(cod) ?? 4;
  const departamento = extrairDepartamentoCodigo(cod);
  const professorLimpo = (turma.professor || "A definir").trim();
  const turmaLimpa = (turma.turma || "01").trim();
  const nome =
    matriz?.disciplinas[cod]?.nome || turma.nomeDisciplina || cod;

  return {
    id: gerarIdOferta(turma),
    codigoDisciplina: cod,
    nomeDisciplina: nome,
    turma: turmaLimpa,
    professor: professorLimpo,
    horarioSigaa: turma.horarioSigaa,
    local: turma.local,
    periodo: turma.periodo,
    origemPdf: turma.origemPdf,
    creditos,
    departamento,
    slots: parsed.slots,
    humanReadable: parsed.humanReadable,
    turnos: parsed.turnos,
    normSubject: normalizeText(nome),
    normCode: normalizeText(cod),
    normProfessor: normalizeText(professorLimpo),
    normRawSchedule: normalizeText(turma.horarioSigaa),
    normHumanReadable: normalizeText(parsed.humanReadable),
    normTurma: normalizeText(turmaLimpa),
    normDept: normalizeText(departamento),
    turmaOriginal: turma,
  };
}

export function enriquecerTurmas(
  turmas: TurmaOferta[],
  matriz?: MatrizCurricular | null,
  creditosFallbackMap?: Map<string, number>
): OfertaEnriquecida[] {
  return turmas.map((t) => enriquecerTurma(t, matriz, creditosFallbackMap));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsPhrase(text: string, phrase: string): boolean {
  if (!text || !phrase) return false;
  const escaped = escapeRegex(phrase);
  if (/\d$/.test(phrase)) {
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^0-9])`).test(text);
  }
  return new RegExp(`(?:^|[^a-z0-9])${escaped}`).test(text);
}

function buildSearchTerms(normQuery: string): string[] {
  const rawTokens = normQuery.split(" ").filter(Boolean);
  const terms: string[] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const cur = rawTokens[i];
    const next = rawTokens[i + 1];
    if (
      next &&
      /^\d{1,2}$/.test(next) &&
      /[a-z]$/.test(cur) &&
      !/^[2-7]\d{2}$/.test(cur)
    ) {
      terms.push(`${cur} ${next}`);
      i += 1;
    } else {
      terms.push(cur);
    }
  }
  return terms;
}

/**
 * Busca inteligente multi-termo por nome, código, professor, departamento ou horário.
 */
export function matchesSmartSearch(
  offering: OfertaEnriquecida,
  rawQuery: string
): { matched: boolean; score: number } {
  const q = normalizeText(rawQuery);
  if (!q) return { matched: true, score: 0 };

  const subj = offering.normSubject;
  const code = offering.normCode;
  const prof = offering.normProfessor;
  const rawSched = offering.normRawSchedule;
  const humanSched = offering.normHumanReadable;

  if (subj === q || code === q) return { matched: true, score: 100 };
  if (subj.startsWith(q) && containsPhrase(subj, q)) return { matched: true, score: 90 };
  if (containsPhrase(subj, q)) return { matched: true, score: 80 };
  if (code && code.includes(q)) return { matched: true, score: 75 };
  if (prof.includes(q)) return { matched: true, score: 70 };
  if (rawSched.includes(q)) return { matched: true, score: 65 };

  const terms = buildSearchTerms(q);
  if (terms.length === 0) return { matched: true, score: 0 };

  let totalBonus = 0;
  for (const term of terms) {
    let termMatched = false;

    if (term.includes(" ")) {
      if (containsPhrase(subj, term)) {
        termMatched = true;
        totalBonus += 10;
      }
    } else if (/^[2-7]\d{2}$/.test(term) || /^[2-7]+[mtn][1-6]+$/.test(term)) {
      const sigaaConv = normalizeText(normalizarHorarioParaSigaa(term));
      const parsedTermSlots = parsearHorarioParaIntervalos(term).slots;
      if (
        rawSched.includes(term) ||
        humanSched.includes(term) ||
        (sigaaConv && rawSched.includes(sigaaConv)) ||
        (parsedTermSlots.length > 0 && slotsCoincidem(offering.slots, parsedTermSlots))
      ) {
        termMatched = true;
        totalBonus += 8;
      }
    } else if (/^\d{1,2}$/.test(term)) {
      if (containsPhrase(subj, term) || offering.normTurma === term) {
        termMatched = true;
        totalBonus += 5;
      }
    } else if (term === "noturno") {
      termMatched = offering.turnos.includes("N") || subj.includes(term);
    } else if (term === "diurno") {
      termMatched =
        offering.turnos.includes("M") ||
        offering.turnos.includes("T") ||
        subj.includes(term);
    } else {
      termMatched =
        subj.includes(term) ||
        prof.includes(term) ||
        code.includes(term) ||
        rawSched.includes(term) ||
        humanSched.includes(term) ||
        offering.normDept === term;
      if (subj.includes(term)) totalBonus += 6;
    }

    if (!termMatched) {
      return { matched: false, score: 0 };
    }
  }

  return { matched: true, score: 50 + Math.min(20, totalBonus) };
}

export function obterSobreposicoes(
  offA: OfertaEnriquecida | undefined,
  offB: OfertaEnriquecida | undefined
): SobreposicaoHorario[] {
  if (!offA || !offB || offA.id === offB.id) return [];
  const overlaps: SobreposicaoHorario[] = [];

  for (const a of offA.slots) {
    for (const b of offB.slots) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        const ovStart = Math.max(a.startMin, b.startMin);
        const ovEnd = Math.min(a.endMin, b.endMin);
        overlaps.push({
          day: a.day,
          dayName: DIAS_PT[a.day] ?? String(a.day),
          dayShort: DIAS_CURTOS[a.day] ?? String(a.day),
          startMin: ovStart,
          endMin: ovEnd,
          label: `${DIAS_PT[a.day] ?? a.day} ${formatMin(ovStart)}–${formatMin(ovEnd)}`,
        });
      }
    }
  }
  return overlaps;
}

function slotsCoincidem(slotsA: SlotIntervalo[], slotsB: SlotIntervalo[]): boolean {
  for (const a of slotsA) {
    for (const b of slotsB) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        return true;
      }
    }
  }
  return false;
}

export function temConflitoOfertas(
  offA: OfertaEnriquecida | undefined,
  offB: OfertaEnriquecida | undefined
): boolean {
  if (!offA || !offB || offA.id === offB.id) return false;
  return slotsCoincidem(offA.slots, offB.slots);
}

function hasAnySlotConflict(slotsA: SlotIntervalo[], slotsB: SlotIntervalo[]): boolean {
  for (const a of slotsA) {
    for (const b of slotsB) {
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Calcula subcolunas lado a lado para blocos do mesmo dia que se sobrepõem visualmente.
 */
export function computeDayColumns<T extends { startMin: number; endMin: number }>(
  events: T[]
): (T & { colIndex: number; colCount: number })[] {
  if (events.length === 0) return [];
  const sorted = events
    .slice()
    .sort((a, b) =>
      a.startMin !== b.startMin ? a.startMin - b.startMin : a.endMin - b.endMin
    );

  const clusters: T[][] = [];
  let currentCluster: T[] = [];
  let clusterEnd = -1;

  for (const ev of sorted) {
    if (currentCluster.length === 0) {
      currentCluster.push(ev);
      clusterEnd = ev.endMin;
    } else if (ev.startMin < clusterEnd) {
      currentCluster.push(ev);
      if (ev.endMin > clusterEnd) clusterEnd = ev.endMin;
    } else {
      clusters.push(currentCluster);
      currentCluster = [ev];
      clusterEnd = ev.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const result: (T & { colIndex: number; colCount: number })[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: { ev: T; colIndex: number }[] = [];

    for (const ev of cluster) {
      let placedCol = -1;
      for (let col = 0; col < colEnds.length; col += 1) {
        if (colEnds[col] <= ev.startMin) {
          placedCol = col;
          colEnds[col] = ev.endMin;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(ev.endMin);
      }
      assigned.push({ ev, colIndex: placedCol });
    }

    const totalCols = colEnds.length;
    for (const item of assigned) {
      result.push({
        ...item.ev,
        colIndex: item.colIndex,
        colCount: totalCols,
      });
    }
  }

  return result;
}

export function calcularMetricasGrade(ofertas: OfertaEnriquecida[]): MetricasGrade {
  let credits = 0;
  let conflictCount = 0;
  const conflictingIds = new Set<string>();
  const byDay = new Map<number, SlotIntervalo[]>();

  for (let i = 0; i < ofertas.length; i += 1) {
    const o = ofertas[i];
    credits += o.creditos || 0;
    for (const s of o.slots) {
      const lista = byDay.get(s.day) ?? [];
      lista.push(s);
      byDay.set(s.day, lista);
    }
    for (let j = i + 1; j < ofertas.length; j += 1) {
      if (temConflitoOfertas(o, ofertas[j])) {
        conflictCount += 1;
        conflictingIds.add(o.id);
        conflictingIds.add(ofertas[j].id);
      }
    }
  }

  const daysUsed = Array.from(byDay.keys()).sort((a, b) => a - b);
  const freeDays = [2, 3, 4, 5, 6].filter((d) => !daysUsed.includes(d));

  let gapMinutes = 0;
  for (const day of daysUsed) {
    const daySlots = (byDay.get(day) ?? [])
      .slice()
      .sort((a, b) => a.startMin - b.startMin);
    if (daySlots.length === 0) continue;
    let prevEnd = daySlots[0].endMin;
    for (let k = 1; k < daySlots.length; k += 1) {
      const diff = daySlots[k].startMin - prevEnd;
      if (diff > 30) {
        gapMinutes += diff;
      }
      if (daySlots[k].endMin > prevEnd) {
        prevEnd = daySlots[k].endMin;
      }
    }
  }

  return {
    classCount: ofertas.length,
    credits,
    conflictCount,
    conflictingIds,
    daysUsed,
    daysUsedLabels: daysUsed.map((d) => DIAS_CURTOS[d] ?? String(d)),
    freeDays,
    freeDaysLabels: freeDays.map((d) => DIAS_CURTOS[d] ?? String(d)),
    gapMinutes,
  };
}

function calculateCompactnessPenalty(selectedOfferings: OfertaEnriquecida[]): number {
  const metricas = calcularMetricasGrade(selectedOfferings);
  return metricas.daysUsed.length * 100 + Math.round(metricas.gapMinutes / 10);
}

/**
 * Otimizador de grades por prioridade de matéria e ranking/estrelas de professores,
 * encontrando os melhores encaixes sem conflito (mesmo quando nem todas cabem juntas).
 */
export function otimizarGradesPorPrioridade(
  prioridades: PrioridadeMateria[],
  ofertasPorCodigo: Map<string, OfertaEnriquecida[]>,
  opcoes?: {
    allowFallbackUnselected?: boolean;
    turnosPermitidos?: Record<TurnoSigaa, boolean>;
    maxResults?: number;
  }
): ResultadoOtimizacaoGrade {
  const maxResults = opcoes?.maxResults ?? 8;
  const allowFallbackUnselected = Boolean(opcoes?.allowFallbackUnselected);
  const turnosPermitidos = opcoes?.turnosPermitidos ?? { M: true, T: true, N: true };

  if (prioridades.length === 0) {
    return { solutions: [], impossiblePairs: [], blockedSubjects: [], totalRequested: 0 };
  }

  const getSlotSignature = (slots: SlotIntervalo[]): string =>
    slots
      .map((s) => `${s.day}:${s.startMin}-${s.endMin}`)
      .sort()
      .join(",");

  const subjectsData = prioridades.map((pref, idx) => {
    const codUpper = pref.codigo.toUpperCase();
    const subjectRank = idx + 1;
    const effectiveSubjectWeight =
      pref.weight * 1000 + Math.max(0, 100 - subjectRank) * 5;

    const rawCandidates = (ofertasPorCodigo.get(codUpper) ?? []).filter((o) =>
      o.turnos.length === 0
        ? true
        : o.turnos.every((t) => turnosPermitidos[t])
    );

    const profRankMap: Record<string, number> = {};
    pref.profOrder.forEach((profName, pIdx) => {
      profRankMap[profName] = pIdx + 1;
    });

    const scoredCandidates: (CandidatoPontuado & { slotSig: string })[] = [];
    for (const off of rawCandidates) {
      const isSelected = Boolean(pref.selectedProfs[off.professor]);
      const isUnselected = !isSelected;
      if (isUnselected && !allowFallbackUnselected) continue;

      const rank = profRankMap[off.professor] ?? pref.profOrder.length + 1;
      const rating =
        typeof pref.profRatings[off.professor] === "number"
          ? pref.profRatings[off.professor]
          : 3;

      let profScore = isUnselected
        ? -400
        : rating * 35 + Math.max(10, 100 - (rank - 1) * 14);
      profScore = profScore * (0.75 + pref.weight * 0.25);

      scoredCandidates.push({
        offering: off,
        rank,
        rating,
        isUnselected,
        profScore,
        slotSig: getSlotSignature(off.slots),
      });
    }

    scoredCandidates.sort((a, b) => {
      if (a.isUnselected !== b.isUnselected) return a.isUnselected ? 1 : -1;
      if (b.profScore !== a.profScore) return b.profScore - a.profScore;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.offering.id.localeCompare(b.offering.id);
    });

    const dedupedBySlot: CandidatoPontuado[] = [];
    const seenSlots = new Set<string>();
    for (const c of scoredCandidates) {
      if (!seenSlots.has(c.slotSig)) {
        seenSlots.add(c.slotSig);
        dedupedBySlot.push({
          offering: c.offering,
          rank: c.rank,
          rating: c.rating,
          isUnselected: c.isUnselected,
          profScore: c.profScore,
        });
      }
    }

    return {
      pref,
      subjectRank,
      effectiveSubjectWeight,
      candidates: dedupedBySlot,
    };
  });

  subjectsData.sort((a, b) => {
    if (b.effectiveSubjectWeight !== a.effectiveSubjectWeight) {
      return b.effectiveSubjectWeight - a.effectiveSubjectWeight;
    }
    return a.candidates.length - b.candidates.length;
  });

  const suffixMaxWeight = new Array<number>(subjectsData.length + 1).fill(0);
  for (let i = subjectsData.length - 1; i >= 0; i -= 1) {
    const hasCand = subjectsData[i].candidates.length > 0;
    suffixMaxWeight[i] =
      suffixMaxWeight[i + 1] + (hasCand ? subjectsData[i].effectiveSubjectWeight : 0);
  }

  const bestSolutions: SolucaoGradeOtima[] = [];
  let nodesVisited = 0;
  const MAX_NODES = 65000;

  const recordSolution = (
    chosenItems: CandidatoPontuado[],
    totalWeight: number,
    totalProfScore: number
  ) => {
    if (chosenItems.length === 0) return;
    const offerings = chosenItems.map((c) => c.offering);
    const penalty = calculateCompactnessPenalty(offerings);

    const chosenKeys = new Set(offerings.map((o) => o.codigoDisciplina));
    const omittedSubjects = subjectsData
      .filter((g) => !chosenKeys.has(g.pref.codigo.toUpperCase()))
      .map((g) => `${g.pref.codigo} (${g.pref.nome})`);

    const signature = offerings
      .map((o) => o.id)
      .sort()
      .join("|");

    if (bestSolutions.some((s) => s.signature === signature)) {
      return;
    }

    bestSolutions.push({
      items: chosenItems.slice(),
      offerings,
      subjectCount: chosenItems.length,
      totalRequested: subjectsData.length,
      totalWeight,
      totalProfScore: Math.round(totalProfScore),
      omittedSubjects,
      penalty,
      signature,
    });

    bestSolutions.sort((a, b) => {
      if (b.totalWeight !== a.totalWeight) return b.totalWeight - a.totalWeight;
      if (b.subjectCount !== a.subjectCount) return b.subjectCount - a.subjectCount;
      if (b.totalProfScore !== a.totalProfScore) return b.totalProfScore - a.totalProfScore;
      return a.penalty - b.penalty;
    });

    if (bestSolutions.length > maxResults) {
      bestSolutions.length = maxResults;
    }
  };

  const backtrack = (
    idx: number,
    chosenItems: CandidatoPontuado[],
    occupiedSlots: SlotIntervalo[],
    curWeight: number,
    curProfScore: number
  ) => {
    nodesVisited += 1;
    if (nodesVisited > MAX_NODES) return;

    if (
      bestSolutions.length >= maxResults &&
      curWeight + suffixMaxWeight[idx] <
        bestSolutions[bestSolutions.length - 1].totalWeight
    ) {
      return;
    }

    if (idx === subjectsData.length) {
      recordSolution(chosenItems, curWeight, curProfScore);
      return;
    }

    const group = subjectsData[idx];
    const limitCand = Math.min(group.candidates.length, 16);

    for (let i = 0; i < limitCand; i += 1) {
      const cand = group.candidates[i];
      if (!hasAnySlotConflict(occupiedSlots, cand.offering.slots)) {
        chosenItems.push(cand);
        backtrack(
          idx + 1,
          chosenItems,
          occupiedSlots.concat(cand.offering.slots),
          curWeight + group.effectiveSubjectWeight,
          curProfScore + cand.profScore
        );
        chosenItems.pop();
      }
    }

    if (
      bestSolutions.length < maxResults ||
      curWeight + suffixMaxWeight[idx + 1] >=
        bestSolutions[bestSolutions.length - 1].totalWeight
    ) {
      backtrack(idx + 1, chosenItems, occupiedSlots, curWeight, curProfScore);
    }
  };

  backtrack(0, [], [], 0, 0);

  const impossiblePairs: { subjectA: string; subjectB: string }[] = [];
  for (let i = 0; i < subjectsData.length; i += 1) {
    for (let j = i + 1; j < subjectsData.length; j += 1) {
      const groupA = subjectsData[i];
      const groupB = subjectsData[j];
      if (groupA.candidates.length === 0 || groupB.candidates.length === 0) continue;

      let anyCompatible = false;
      for (let a = 0; a < groupA.candidates.length && !anyCompatible; a += 1) {
        for (let b = 0; b < groupB.candidates.length; b += 1) {
          if (!temConflitoOfertas(groupA.candidates[a].offering, groupB.candidates[b].offering)) {
            anyCompatible = true;
            break;
          }
        }
      }
      if (!anyCompatible) {
        impossiblePairs.push({
          subjectA: `${groupA.pref.codigo} (${groupA.pref.nome})`,
          subjectB: `${groupB.pref.codigo} (${groupB.pref.nome})`,
        });
      }
    }
  }

  const blockedSubjects = subjectsData
    .filter((g) => g.candidates.length === 0)
    .map((g) => `${g.pref.codigo} (${g.pref.nome})`);

  return {
    solutions: bestSolutions,
    impossiblePairs,
    blockedSubjects,
    totalRequested: subjectsData.length,
  };
}
