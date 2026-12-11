import { describe, expect, it } from "vitest";
import { gerarCalendarioIcs } from "../src/core/schedule/icsExporter";
import {
  decodificarHorarioSigaa,
  detectarConflitosGrade,
  gerarCombinacoesOtimas,
  gerarCombinacoesSemConflito,
  haConflitoHorario,
  turmaCompativelComTurnos,
} from "../src/core/schedule/sigaaTime";
import {
  expandirTurmasCompactas,
  normalizarRespostaSuaGrade,
} from "../src/services/suagrade/adapter";
import { filtrarTurmasPorTermo } from "../src/services/suagrade/suaGradeClient";
import {
  calcularMetricasGrade,
  computeDayColumns,
  enriquecerTurma,
  matchesSmartSearch,
  obterSobreposicoes,
  otimizarGradesPorPrioridade,
  parsearHorarioParaIntervalos,
  type PrioridadeMateria,
} from "../src/core/schedule/scheduleEngine";
import type { TurmaOferta } from "../src/types/curriculum";

describe("Horários SIGAA, Combinações, Sua Grade UnB e .ics", () => {
  it("decodifica horários compostos do SIGAA-UnB e detecta conflitos", () => {
    const slots = decodificarHorarioSigaa("2T45 5T2345");
    expect(slots).toHaveLength(6);
    expect(slots.map((s) => s.chave)).toEqual([
      "2T4",
      "2T5",
      "5T2",
      "5T3",
      "5T4",
      "5T5",
    ]);

    expect(haConflitoHorario("24M34", "46M34")).toBe(true);
    expect(haConflitoHorario("24M34", "35M34")).toBe(false);
    expect(haConflitoHorario("6N1234", "6N34")).toBe(true);
  });

  it("gera combinações sem choque de horário e aponta conflitos", () => {
    const edTurmas: TurmaOferta[] = [
      {
        codigoDisciplina: "CIC0090",
        nomeDisciplina: "ED",
        turma: "01",
        professor: "Prof A",
        horarioSigaa: "24M34",
        periodo: "2026.2",
      },
      {
        codigoDisciplina: "CIC0090",
        nomeDisciplina: "ED",
        turma: "02",
        professor: "Prof B",
        horarioSigaa: "35T23",
        periodo: "2026.2",
      },
    ];
    const calc2Turmas: TurmaOferta[] = [
      {
        codigoDisciplina: "MAT0026",
        nomeDisciplina: "C2",
        turma: "01",
        professor: "Prof C",
        horarioSigaa: "24M34", // Choca com CIC0090 T01
        periodo: "2026.2",
      },
    ];

    const conflitos = detectarConflitosGrade([edTurmas[0], calc2Turmas[0]]);
    expect(conflitos.map((c) => c.chaveSlot)).toEqual(["2M3", "2M4", "4M3", "4M4"]);

    const combos = gerarCombinacoesSemConflito([edTurmas, calc2Turmas]);
    expect(combos).toHaveLength(1);
    expect(combos[0].map((t) => `${t.codigoDisciplina}-${t.turma}`)).toEqual([
      "MAT0026-01",
      "CIC0090-02",
    ]);
  });

  it("normaliza payload real da API Sua Grade UnB", () => {
    const normalizadas = normalizarRespostaSuaGrade(
      [
        {
          id: 6301,
          code: "CIC0004",
          name: "ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES",
          classes: [
            {
              _class: "01",
              teachers: ["JACIR LUIZ BORDIM"],
              classroom: "BSA N AT 19/41",
              schedule: "235M12",
            },
          ],
        },
      ],
      "2026.2"
    );

    expect(normalizadas).toEqual([
      {
        codigoDisciplina: "CIC0004",
        nomeDisciplina: "ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES",
        turma: "01",
        professor: "JACIR LUIZ BORDIM",
        horarioSigaa: "235M12",
        local: "BSA N AT 19/41",
        periodo: "2026.2",
      },
    ]);
  });

  it("gera arquivo iCalendar (.ics) agrupando horários consecutivos", () => {
    const ics = gerarCalendarioIcs(
      [
        {
          codigo: "CIC0004",
          nome: "APC",
          turma: "01",
          local: "BSA N AT 19/41",
          horarioSigaa: "24M12",
        },
      ],
      {
        nomeCalendario: "Grade UnB 2026.2",
        dataInicio: "2026-08-10",
        dataFim: "2026-12-14",
      }
    );

    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:CIC0004 - APC (T01)");
    expect(ics).toContain("DTSTART;TZID=America/Sao_Paulo:20260810T080000");
    expect(ics).toContain("DTEND;TZID=America/Sao_Paulo:20260810T095000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261214T235959");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20261214T235959");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("expande tuplas compactas da oferta e filtra busca sem diferenciar acentos", () => {
    const expandidas = expandirTurmasCompactas(
      [
        ["MAT0045", "ANÁLISE 1", "01", "LILIANE MAIA", "24M12", "BSA S AT"],
        ["MAT0025", "CÁLCULO 1", "A", "ADAIL CAVALHEIRO", "246M12", ""],
      ],
      "2027.1"
    );

    expect(expandidas[0].local).toBe("BSA S AT");
    expect(expandidas[1].local).toBeUndefined();

    const buscaSemAcento = filtrarTurmasPorTermo(expandidas, "analise", "2027.1");
    expect(buscaSemAcento).toHaveLength(1);
    expect(buscaSemAcento[0].codigoDisciplina).toBe("MAT0045");

    const buscaCalculo = filtrarTurmasPorTermo(expandidas, "calculo", "2027.1");
    expect(buscaCalculo).toHaveLength(1);
    expect(buscaCalculo[0].codigoDisciplina).toBe("MAT0025");
  });
});

describe("Sugestão ótima e filtro de turnos", () => {
  const criarTurma = (
    codigoDisciplina: string,
    turma: string,
    horarioSigaa: string,
    professor: string
  ): TurmaOferta => ({
    codigoDisciplina,
    nomeDisciplina: codigoDisciplina,
    turma,
    professor,
    horarioSigaa,
    vagasTotais: 40,
    vagasOcupadas: 10,
    local: "ICC",
    periodo: "2027.1",
  });

  it("filtra turmas pelos turnos permitidos", () => {
    const matutina = criarTurma("MAT0025", "A", "24M12", "Prof. Manhã");
    const vespertina = criarTurma("MAT0025", "B", "24T34", "Prof. Tarde");
    const noturna = criarTurma("MAT0025", "C", "24N12", "Prof. Noite");

    expect(
      turmaCompativelComTurnos(matutina, { M: true, T: false, N: false })
    ).toBe(true);
    expect(
      turmaCompativelComTurnos(vespertina, { M: true, T: false, N: false })
    ).toBe(false);
    expect(
      turmaCompativelComTurnos(noturna, { M: false, T: false, N: true })
    ).toBe(true);
  });

  it("prioriza professores preferidos e minimiza janelas e dias na semana", () => {
    const a1 = criarTurma("CIC0004", "01", "24M12", "Profa. Alice");
    const a2 = criarTurma("CIC0004", "02", "24M12", "Prof. Bob");

    const bSemJanela = criarTurma("MAT0025", "01", "24M34", "Prof. Carlos");
    const bComJanela = criarTurma("MAT0025", "02", "35T56", "Prof. Carlos");

    const combinacoes = gerarCombinacoesOtimas(
      [
        [a1, a2],
        [bSemJanela, bComJanela],
      ],
      {
        preferenciaProfessores: {
          CIC0004: ["Profa. Alice"],
        },
        turnosPermitidos: { M: true, T: true, N: true },
      }
    );

    expect(combinacoes.length).toBeGreaterThan(0);
    const melhor = combinacoes[0];
    expect(melhor.professoresPreferidosAtendidos).toBe(1);
    expect(melhor.janelas).toBe(0);
    expect(melhor.diasNaSemana).toBe(2);
    expect(melhor.turmas.map((t) => `${t.codigoDisciplina}-${t.turma}`)).toEqual([
      "CIC0004-01",
      "MAT0025-01",
    ]);
  });
});

describe("Motor de grade visual, sobreposições e otimizador por prioridade", () => {
  const mkTurma = (
    codigoDisciplina: string,
    nomeDisciplina: string,
    turma: string,
    horarioSigaa: string,
    professor: string
  ): TurmaOferta => ({
    codigoDisciplina,
    nomeDisciplina,
    turma,
    professor,
    horarioSigaa,
    vagasTotais: 40,
    vagasOcupadas: 10,
    local: "ICC",
    periodo: "2027.1",
  });

  it("mescla horários contíguos SIGAA e calcula rótulo legível", () => {
    const parsed = parsearHorarioParaIntervalos("35T2345");
    expect(parsed.slots).toEqual([
      { day: 3, startMin: 14 * 60, endMin: 17 * 60 + 50, rawToken: "35T2345" },
      { day: 5, startMin: 14 * 60, endMin: 17 * 60 + 50, rawToken: "35T2345" },
    ]);
    expect(parsed.humanReadable).toContain("Ter/Qui 14:00–17:50");
    expect(parsed.turnos).toEqual(["T"]);

    const noturno = parsearHorarioParaIntervalos("6N1234");
    expect(noturno.slots).toHaveLength(1);
    expect(noturno.slots[0]).toMatchObject({
      day: 6,
      startMin: 19 * 60,
      endMin: 22 * 60 + 30,
    });
    expect(noturno.turnos).toEqual(["N"]);
  });

  it("suporta busca inteligente multi-termo, por horário e turno", () => {
    const fis2 = enriquecerTurma(
      mkTurma("IFD0175", "FÍSICA 2", "01", "24M12", "Prof. Newton")
    );
    const fis1 = enriquecerTurma(
      mkTurma("IFD0171", "FÍSICA 1", "01", "35N12", "Prof. Galileu")
    );

    expect(matchesSmartSearch(fis2, "fisica 2").matched).toBe(true);
    expect(matchesSmartSearch(fis1, "fisica 2").matched).toBe(false);
    expect(matchesSmartSearch(fis2, "208").matched).toBe(true);
    expect(matchesSmartSearch(fis2, "24M12").matched).toBe(true);
    expect(matchesSmartSearch(fis1, "noturno").matched).toBe(true);
    expect(matchesSmartSearch(fis2, "noturno").matched).toBe(false);
    expect(matchesSmartSearch(fis2, "diurno").matched).toBe(true);
  });

  it("detecta sobreposições, agrupa colunas lado a lado e calcula métricas da grade", () => {
    const offA = enriquecerTurma(
      mkTurma("MAT0025", "CÁLCULO 1", "01", "24M12", "Prof. A")
    );
    const offB = enriquecerTurma(
      mkTurma("MAT0031", "ÁLGEBRA LINEAR", "01", "24M23", "Prof. B")
    );
    const offC = enriquecerTurma(
      mkTurma("CIC0004", "APC", "01", "24T23", "Prof. C")
    );

    const sobreposicoes = obterSobreposicoes(offA, offB);
    expect(sobreposicoes).toHaveLength(2);
    expect(sobreposicoes[0].label).toContain("08:55–09:50");

    const day2Events = [
      ...offA.slots.filter((s) => s.day === 2),
      ...offB.slots.filter((s) => s.day === 2),
      ...offC.slots.filter((s) => s.day === 2),
    ];
    const layout = computeDayColumns(day2Events);
    const overlappingCols = layout.filter((e) => e.startMin < 11 * 60);
    expect(overlappingCols.every((e) => e.colCount === 2)).toBe(true);
    const afternoonCol = layout.find((e) => e.startMin >= 14 * 60);
    expect(afternoonCol?.colCount).toBe(1);

    const metricas = calcularMetricasGrade([offA, offC]);
    expect(metricas.classCount).toBe(2);
    expect(metricas.conflictCount).toBe(0);
    expect(metricas.daysUsed).toEqual([2, 4]);
    expect(metricas.freeDaysLabels).toEqual(["Ter", "Qui", "Sex"]);
    expect(metricas.gapMinutes).toBe((14 * 60 - (9 * 60 + 50)) * 2);
  });

  it("otimiza por peso da matéria, ranking/nota do professor e diagnostica pares impossíveis", () => {
    const c1Alice = enriquecerTurma(
      mkTurma("MAT0025", "CÁLCULO 1", "01", "24M12", "Profa. Alice")
    );
    const c1Bob = enriquecerTurma(
      mkTurma("MAT0025", "CÁLCULO 1", "02", "24M12", "Prof. Bob")
    );
    const fisConflito = enriquecerTurma(
      mkTurma("IFD0171", "FÍSICA 1", "01", "24M12", "Prof. Conflito")
    );
    const apcLivre = enriquecerTurma(
      mkTurma("CIC0004", "APC", "01", "35M12", "Prof. Ada")
    );

    const ofertasPorCodigo = new Map([
      ["MAT0025", [c1Alice, c1Bob]],
      ["IFD0171", [fisConflito]],
      ["CIC0004", [apcLivre]],
    ]);

    const prioridades: PrioridadeMateria[] = [
      {
        codigo: "MAT0025",
        nome: "CÁLCULO 1",
        weight: 4,
        profOrder: ["Prof. Bob", "Profa. Alice"],
        selectedProfs: { "Prof. Bob": true, "Profa. Alice": true },
        profRatings: { "Prof. Bob": 3, "Profa. Alice": 5 },
      },
      {
        codigo: "IFD0171",
        nome: "FÍSICA 1",
        weight: 2,
        profOrder: ["Prof. Conflito"],
        selectedProfs: { "Prof. Conflito": true },
        profRatings: { "Prof. Conflito": 4 },
      },
      {
        codigo: "CIC0004",
        nome: "APC",
        weight: 3,
        profOrder: ["Prof. Ada"],
        selectedProfs: { "Prof. Ada": false },
        profRatings: { "Prof. Ada": 5 },
      },
    ];

    const resStrict = otimizarGradesPorPrioridade(prioridades, ofertasPorCodigo, {
      allowFallbackUnselected: false,
      turnosPermitidos: { M: true, T: true, N: true },
    });

    expect(resStrict.blockedSubjects.some((b) => b.includes("CIC0004") || b.includes("APC"))).toBe(true);
    expect(resStrict.solutions.length).toBeGreaterThan(0);
    // Melhor solução encaixa MAT0025 (peso 4 > peso 2 de IFD0171) e prefere Profa. Alice por nota/pontuação combinada
    expect(resStrict.solutions[0].offerings.map((o) => o.codigoDisciplina)).toEqual(["MAT0025"]);
    expect(resStrict.solutions[0].offerings[0].professor).toBe("Profa. Alice");
    expect(
      resStrict.impossiblePairs.some(
        (p) =>
          (p.subjectA.includes("CÁLCULO 1") && p.subjectB.includes("FÍSICA 1")) ||
          (p.subjectA.includes("FÍSICA 1") && p.subjectB.includes("CÁLCULO 1")) ||
          (p.subjectA.includes("MAT0025") && p.subjectB.includes("IFD0171"))
      )
    ).toBe(true);

    const resFallback = otimizarGradesPorPrioridade(prioridades, ofertasPorCodigo, {
      allowFallbackUnselected: true,
      turnosPermitidos: { M: true, T: true, N: true },
    });
    expect(resFallback.solutions[0].offerings.map((o) => o.codigoDisciplina).sort()).toEqual([
      "CIC0004",
      "MAT0025",
    ]);
  });
});
