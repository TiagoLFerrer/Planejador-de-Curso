import type { TurmaOferta } from "../../types/curriculum";

/**
 * Expressão regular para blocos de horário do SIGAA-UnB.
 * Exemplos: 24M34, 35T12, 6N1234, 246M12.
 */
export const HORARIO_SIGAA_REGEX = /\b([2-7]{1,6})([MTN])([1-6]{1,6})\b/gi;
const HORARIO_NUMERICO_REGEX = /\b([2-7])(0[89]|1[0-9]|2[0-2])\b/g;

const MAPA_HORA_PARA_SIGAA: Record<string, { turno: TurnoSigaa; periodos: string }[]> = {
  "08": [{ turno: "M", periodos: "12" }],
  "09": [{ turno: "M", periodos: "2" }],
  "10": [{ turno: "M", periodos: "34" }],
  "11": [{ turno: "M", periodos: "4" }],
  "12": [
    { turno: "M", periodos: "5" },
    { turno: "T", periodos: "1" },
  ],
  "13": [{ turno: "T", periodos: "1" }],
  "14": [{ turno: "T", periodos: "23" }],
  "15": [{ turno: "T", periodos: "3" }],
  "16": [{ turno: "T", periodos: "45" }],
  "17": [{ turno: "T", periodos: "5" }],
  "18": [{ turno: "T", periodos: "6" }],
  "19": [{ turno: "N", periodos: "12" }],
  "20": [{ turno: "N", periodos: "2" }],
  "21": [{ turno: "N", periodos: "34" }],
  "22": [{ turno: "N", periodos: "4" }],
};

export type TurnoSigaa = "M" | "T" | "N";

export interface SlotHorario {
  dia: number;
  diaLabel: string;
  turno: TurnoSigaa;
  periodo: number;
  chave: string; // Ex.: "2M1"
  inicio: string;
  fim: string;
}

export const DIAS_SIGAA: Record<number, string> = {
  2: "Segunda",
  3: "Terça",
  4: "Quarta",
  5: "Quinta",
  6: "Sexta",
  7: "Sábado",
};

export const TABELA_HORARIOS_UNB: Record<
  TurnoSigaa,
  Record<number, { inicio: string; fim: string }>
> = {
  M: {
    1: { inicio: "08:00", fim: "08:55" },
    2: { inicio: "08:55", fim: "09:50" },
    3: { inicio: "10:00", fim: "10:55" },
    4: { inicio: "10:55", fim: "11:50" },
    5: { inicio: "12:00", fim: "12:55" },
  },
  T: {
    1: { inicio: "12:55", fim: "13:50" },
    2: { inicio: "14:00", fim: "14:55" },
    3: { inicio: "14:55", fim: "15:50" },
    4: { inicio: "16:00", fim: "16:55" },
    5: { inicio: "16:55", fim: "17:50" },
    6: { inicio: "18:00", fim: "18:55" },
  },
  N: {
    1: { inicio: "19:00", fim: "19:50" },
    2: { inicio: "19:50", fim: "20:40" },
    3: { inicio: "20:50", fim: "21:40" },
    4: { inicio: "21:40", fim: "22:30" },
  },
};

export const SLOTS_ORDENADOS_UNB: {
  turno: TurnoSigaa;
  periodo: number;
  codigo: string;
  inicio: string;
  fim: string;
}[] = [
  { turno: "M", periodo: 1, codigo: "M1", ...TABELA_HORARIOS_UNB.M[1] },
  { turno: "M", periodo: 2, codigo: "M2", ...TABELA_HORARIOS_UNB.M[2] },
  { turno: "M", periodo: 3, codigo: "M3", ...TABELA_HORARIOS_UNB.M[3] },
  { turno: "M", periodo: 4, codigo: "M4", ...TABELA_HORARIOS_UNB.M[4] },
  { turno: "M", periodo: 5, codigo: "M5", ...TABELA_HORARIOS_UNB.M[5] },
  { turno: "T", periodo: 1, codigo: "T1", ...TABELA_HORARIOS_UNB.T[1] },
  { turno: "T", periodo: 2, codigo: "T2", ...TABELA_HORARIOS_UNB.T[2] },
  { turno: "T", periodo: 3, codigo: "T3", ...TABELA_HORARIOS_UNB.T[3] },
  { turno: "T", periodo: 4, codigo: "T4", ...TABELA_HORARIOS_UNB.T[4] },
  { turno: "T", periodo: 5, codigo: "T5", ...TABELA_HORARIOS_UNB.T[5] },
  { turno: "T", periodo: 6, codigo: "T6", ...TABELA_HORARIOS_UNB.T[6] },
  { turno: "N", periodo: 1, codigo: "N1", ...TABELA_HORARIOS_UNB.N[1] },
  { turno: "N", periodo: 2, codigo: "N2", ...TABELA_HORARIOS_UNB.N[2] },
  { turno: "N", periodo: 3, codigo: "N3", ...TABELA_HORARIOS_UNB.N[3] },
  { turno: "N", periodo: 4, codigo: "N4", ...TABELA_HORARIOS_UNB.N[4] },
];

/**
 * Extrai e normaliza todos os blocos de horário SIGAA presentes em uma linha ou célula,
 * preservando a ordem e removendo duplicatas.
 */
export function extrairHorariosSigaa(texto: string): string {
  if (!texto) {
    return "";
  }
  const encontrados: string[] = [];
  const vistos = new Set<string>();
  const matches = texto.matchAll(HORARIO_SIGAA_REGEX);
  for (const match of matches) {
    const bloco = `${match[1]}${match[2].toUpperCase()}${match[3]}`;
    if (!vistos.has(bloco)) {
      vistos.add(bloco);
      encontrados.push(bloco);
    }
  }
  return encontrados.join(" ");
}

/**
 * Converte códigos numéricos no formato DHH (ex.: "208", "516", "308-508-608", "219-321-521")
 * para blocos de horário SIGAA-UnB equivalentes (ex.: "2M12", "5T45", "356M12", "2N12 35N34").
 */
export function converterHorarioNumericoParaSigaa(texto: string): string {
  if (!texto) {
    return "";
  }

  const diasPorGrupo = new Map<
    string,
    { turno: TurnoSigaa; periodos: string; dias: Set<number> }
  >();

  for (const match of texto.matchAll(HORARIO_NUMERICO_REGEX)) {
    const dia = Number(match[1]);
    const hora = match[2];
    const equivalencias = MAPA_HORA_PARA_SIGAA[hora];
    if (!equivalencias || !DIAS_SIGAA[dia]) {
      continue;
    }

    for (const eq of equivalencias) {
      const chaveGrupo = `${eq.turno}|${eq.periodos}`;
      const existente = diasPorGrupo.get(chaveGrupo);
      if (existente) {
        existente.dias.add(dia);
      } else {
        diasPorGrupo.set(chaveGrupo, {
          turno: eq.turno,
          periodos: eq.periodos,
          dias: new Set([dia]),
        });
      }
    }
  }

  if (diasPorGrupo.size === 0) {
    return "";
  }

  const ordemTurno: Record<TurnoSigaa, number> = { M: 0, T: 1, N: 2 };
  const gruposOrdenados = [...diasPorGrupo.values()]
    .map((g) => ({
      ...g,
      diasOrdenados: [...g.dias].sort((a, b) => a - b),
    }))
    .sort((a, b) => {
      if (ordemTurno[a.turno] !== ordemTurno[b.turno]) {
        return ordemTurno[a.turno] - ordemTurno[b.turno];
      }
      if (a.periodos !== b.periodos) {
        return a.periodos.localeCompare(b.periodos);
      }
      return (a.diasOrdenados[0] ?? 0) - (b.diasOrdenados[0] ?? 0);
    });

  return gruposOrdenados
    .map((g) => `${g.diasOrdenados.join("")}${g.turno}${g.periodos}`)
    .join(" ");
}

/**
 * Reconhece silenciosamente qualquer um dos formatos de horário suportados
 * (SIGAA padrão ou numérico DHH) e devolve no formato SIGAA normalizado.
 */
export function normalizarHorarioParaSigaa(texto: string): string {
  if (!texto) {
    return "";
  }
  const sigaa = extrairHorariosSigaa(texto);
  if (sigaa) {
    return sigaa;
  }
  return converterHorarioNumericoParaSigaa(texto);
}

/**
 * Decodifica uma string de horário SIGAA (ex.: "24M34 6M12") em slots individuais únicos.
 */
export function decodificarHorarioSigaa(horario: string): SlotHorario[] {
  if (!horario) {
    return [];
  }
  const slots: SlotHorario[] = [];
  const vistos = new Set<string>();

  for (const match of horario.matchAll(HORARIO_SIGAA_REGEX)) {
    const diasStr = match[1];
    const turno = match[2].toUpperCase() as TurnoSigaa;
    const periodosStr = match[3];

    for (const dChar of diasStr) {
      const dia = Number(dChar);
      const diaLabel = DIAS_SIGAA[dia];
      if (!diaLabel) continue;

      for (const pChar of periodosStr) {
        const periodo = Number(pChar);
        const faixa = TABELA_HORARIOS_UNB[turno]?.[periodo];
        if (!faixa) continue;

        const chave = `${dia}${turno}${periodo}`;
        if (!vistos.has(chave)) {
          vistos.add(chave);
          slots.push({
            dia,
            diaLabel,
            turno,
            periodo,
            chave,
            inicio: faixa.inicio,
            fim: faixa.fim,
          });
        }
      }
    }
  }

  return slots;
}

/**
 * Verifica se dois horários SIGAA possuem ao menos um slot em comum.
 */
export function haConflitoHorario(horarioA: string, horarioB: string): boolean {
  if (!horarioA || !horarioB) {
    return false;
  }
  const slotsA = new Set(decodificarHorarioSigaa(horarioA).map((s) => s.chave));
  if (slotsA.size === 0) {
    return false;
  }
  for (const slotB of decodificarHorarioSigaa(horarioB)) {
    if (slotsA.has(slotB.chave)) {
      return true;
    }
  }
  return false;
}

/**
 * Detecta todos os slots em choque dentro de um conjunto de turmas selecionadas.
 */
export function detectarConflitosGrade(
  turmas: TurmaOferta[]
): { chaveSlot: string; turmas: TurmaOferta[] }[] {
  const porSlot = new Map<string, TurmaOferta[]>();

  for (const turma of turmas) {
    for (const slot of decodificarHorarioSigaa(turma.horarioSigaa)) {
      const arr = porSlot.get(slot.chave) ?? [];
      arr.push(turma);
      porSlot.set(slot.chave, arr);
    }
  }

  const conflitos: { chaveSlot: string; turmas: TurmaOferta[] }[] = [];
  for (const [chaveSlot, lista] of porSlot.entries()) {
    if (lista.length > 1) {
      conflitos.push({ chaveSlot, turmas: lista });
    }
  }
  return conflitos;
}

/**
 * Gera combinações de turmas sem conflito de horário via backtracking limitado.
 */
export function gerarCombinacoesSemConflito(
  gruposPorDisciplina: TurmaOferta[][],
  limite = 20
): TurmaOferta[][] {
  const gruposValidos = gruposPorDisciplina.filter((g) => g.length > 0);
  if (gruposValidos.length === 0) {
    return [];
  }

  // Ordena disciplinas com menos opções de turma primeiro para podar conflitos mais cedo
  const ordenados = [...gruposValidos].sort((a, b) => a.length - b.length);
  const resultados: TurmaOferta[][] = [];
  const slotsOcupados = new Set<string>();
  const escolhidas: TurmaOferta[] = [];

  const backtrack = (idx: number) => {
    if (resultados.length >= limite) {
      return;
    }
    if (idx === ordenados.length) {
      resultados.push([...escolhidas]);
      return;
    }

    for (const turma of ordenados[idx]) {
      const slots = decodificarHorarioSigaa(turma.horarioSigaa).map((s) => s.chave);
      const colide = slots.some((chave) => slotsOcupados.has(chave));
      if (colide) {
        continue;
      }

      for (const chave of slots) {
        slotsOcupados.add(chave);
      }
      escolhidas.push(turma);

      backtrack(idx + 1);

      escolhidas.pop();
      for (const chave of slots) {
        slotsOcupados.delete(chave);
      }

      if (resultados.length >= limite) {
        return;
      }
    }
  };

  backtrack(0);
  return resultados;
}

export interface OpcoesCombinacaoOtima {
  turnosPermitidos?: Record<TurnoSigaa, boolean>;
  preferenciaProfessores?: Record<string, string[]>;
  limite?: number;
  maxExploradas?: number;
}

export interface CombinacaoOtima {
  turmas: TurmaOferta[];
  pontuacao: number;
  professoresPreferidosAtendidos: number;
  janelas: number;
  diasNaSemana: number;
}

const INDICE_SLOT_MAP = new Map<string, number>(
  SLOTS_ORDENADOS_UNB.map((s, idx) => [`${s.turno}${s.periodo}`, idx])
);

function normalizarNomeProf(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

export function turmaCompativelComTurnos(
  turma: TurmaOferta,
  turnosPermitidos?: Record<TurnoSigaa, boolean>
): boolean {
  if (!turnosPermitidos) {
    return true;
  }
  const slots = decodificarHorarioSigaa(turma.horarioSigaa);
  if (slots.length === 0) {
    return true;
  }
  return slots.every((s) => Boolean(turnosPermitidos[s.turno]));
}

function obterIndicePreferenciaProfessor(
  turma: TurmaOferta,
  preferencias?: Record<string, string[]>
): number {
  if (!preferencias) return -1;
  const lista = preferencias[turma.codigoDisciplina.toUpperCase()];
  if (!lista || lista.length === 0) return -1;
  const profNorm = normalizarNomeProf(turma.professor);
  return lista.findIndex((p) => {
    const prefNorm = normalizarNomeProf(p);
    return prefNorm === profNorm || profNorm.includes(prefNorm);
  });
}

function avaliarCombinacaoOtima(
  turmas: TurmaOferta[],
  preferencias?: Record<string, string[]>
): CombinacaoOtima {
  let professoresPreferidosAtendidos = 0;
  let bonusOrdemPreferencia = 0;

  const indicesPorDia = new Map<number, number[]>();
  const diasUsados = new Set<number>();

  for (const turma of turmas) {
    const idxPref = obterIndicePreferenciaProfessor(turma, preferencias);
    if (idxPref >= 0) {
      professoresPreferidosAtendidos += 1;
      bonusOrdemPreferencia += Math.max(1, 5 - idxPref);
    }

    for (const slot of decodificarHorarioSigaa(turma.horarioSigaa)) {
      diasUsados.add(slot.dia);
      const slotIdx = INDICE_SLOT_MAP.get(`${slot.turno}${slot.periodo}`);
      if (slotIdx !== undefined) {
        const arr = indicesPorDia.get(slot.dia) ?? [];
        arr.push(slotIdx);
        indicesPorDia.set(slot.dia, arr);
      }
    }
  }

  let janelas = 0;
  for (const indices of indicesPorDia.values()) {
    const unicos = Array.from(new Set(indices)).sort((a, b) => a - b);
    for (let i = 1; i < unicos.length; i += 1) {
      const gap = unicos[i] - unicos[i - 1] - 1;
      if (gap > 0) {
        janelas += gap;
      }
    }
  }

  const diasNaSemana = diasUsados.size;
  const pontuacao =
    professoresPreferidosAtendidos * 100 +
    bonusOrdemPreferencia -
    janelas * 5 -
    diasNaSemana * 3;

  return {
    turmas,
    pontuacao,
    professoresPreferidosAtendidos,
    janelas,
    diasNaSemana,
  };
}

/**
 * Gera e ranqueia grades sem conflito considerando filtros de turno,
 * preferência de professores por disciplina e compactação de janelas/dias.
 */
export function gerarCombinacoesOtimas(
  gruposPorDisciplina: TurmaOferta[][],
  opcoes: OpcoesCombinacaoOtima = {}
): CombinacaoOtima[] {
  const {
    turnosPermitidos,
    preferenciaProfessores,
    limite = 25,
    maxExploradas = 300,
  } = opcoes;

  if (gruposPorDisciplina.length === 0) {
    return [];
  }

  const gruposFiltrados: TurmaOferta[][] = [];
  for (const grupo of gruposPorDisciplina) {
    const filtradas = grupo.filter((t) =>
      turmaCompativelComTurnos(t, turnosPermitidos)
    );
    if (filtradas.length === 0) {
      return [];
    }
    const ordenadas = [...filtradas].sort((a, b) => {
      const pA = obterIndicePreferenciaProfessor(a, preferenciaProfessores);
      const pB = obterIndicePreferenciaProfessor(b, preferenciaProfessores);
      const rankA = pA >= 0 ? pA : 999;
      const rankB = pB >= 0 ? pB : 999;
      return rankA - rankB;
    });
    gruposFiltrados.push(ordenadas);
  }

  const exploradas = gerarCombinacoesSemConflito(gruposFiltrados, maxExploradas);
  return exploradas
    .map((combo) => avaliarCombinacaoOtima(combo, preferenciaProfessores))
    .sort((a, b) => b.pontuacao - a.pontuacao)
    .slice(0, limite);
}
