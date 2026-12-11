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
