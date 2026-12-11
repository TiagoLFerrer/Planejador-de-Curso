import { describe, expect, it } from "vitest";
import {
  calcularIra,
  calcularPesoSemestrePorId,
} from "../src/core/ira/iraCalculator";
import type { SemestreUsuario } from "../src/types/curriculum";

describe("Simulador e Calculadora de IRA da UnB", () => {
  it("calcula IRA ponderado por créditos e semestre (teto 6) ignorando TR, DISP e CC", () => {
    const semestres: SemestreUsuario[] = [
      {
        id: "2024.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "d1", codigo: "CIC0004", creditos: 6, mencao: "SS" }, // 5 * 6 * 1 = 30, den = 6
          { id: "d2", codigo: "CIC0003", creditos: 4, mencao: "TR" }, // Ignorada
          { id: "d3", codigo: "MAT0025", creditos: 6, mencao: "DISP" }, // Ignorada
        ],
      },
      {
        id: "2024.2",
        ordem: 2,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "d4", codigo: "CIC0090", creditos: 4, mencao: "MM" }, // 3 * 4 * 2 = 24, den = 8
        ],
      },
      {
        id: "2027.1",
        ordem: 8, // Deve usar peso máximo 6
        status: "EM_CURSO",
        disciplinas: [
          { id: "d5", codigo: "CIC0199", creditos: 4, mencao: "MATR" }, // Simulada
        ],
      },
    ];

    const semSimulacao = calcularIra(semestres);
    // (30 + 24) / (6 + 8) = 54 / 14 = 3.8571
    expect(semSimulacao.iraAtual).toBe(3.8571);
    expect(semSimulacao.creditosConsideradosAtual).toBe(10);
    expect(semSimulacao.deltaIra).toBe(0);

    const comSimulacao = calcularIra(semestres, { d5: "SS" });
    // Numerador: 54 + (5 * 4 * 3 = 60, pois são 3 semestres regulares: 1, 2, 3) = 114;
    // Denominador: 14 + (4 * 3 = 12) = 26 => 114 / 26 = 4.3846
    expect(comSimulacao.iraAtual).toBe(3.8571);
    expect(comSimulacao.iraProjetado).toBe(4.3846);
    expect(comSimulacao.deltaIra).toBe(0.5275);
  });

  it("não desloca o peso dos semestres regulares quando existe Aproveitamento", () => {
    const semestres: SemestreUsuario[] = [
      {
        id: "Aproveitamento",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "a1", codigo: "MAT0025", creditos: 6, mencao: "DISP" },
        ],
      },
      {
        id: "2026.1",
        ordem: 2,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "d1", codigo: "CIC0007", creditos: 4, mencao: "SS" }, // peso 1
        ],
      },
      {
        id: "2026.2",
        ordem: 3,
        status: "EM_CURSO",
        disciplinas: [
          { id: "d2", codigo: "MAT0026", creditos: 6, mencao: "MM" }, // peso 2
        ],
      },
    ];

    const pesos = calcularPesoSemestrePorId(semestres);
    expect(pesos.get("Aproveitamento")).toBe(0);
    expect(pesos.get("2026.1")).toBe(1);
    expect(pesos.get("2026.2")).toBe(2);

    // Mesmo selecionando apenas 2026.2, o peso oficial do semestre continua sendo 2
    const apenasSegundo = calcularIra(semestres, {}, {
      semestresSelecionados: ["2026.2"],
    });
    expect(apenasSegundo.historicoPorSemestre).toHaveLength(1);
    expect(apenasSegundo.historicoPorSemestre[0].pesoPeriodo).toBe(2);
    expect(apenasSegundo.iraProjetado).toBe(3);
  });

  it("simula notas do 2º semestre com matérias MATR/APR e permite sobrescrever ou ignorar", () => {
    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "s1a", codigo: "CIC0007", creditos: 4, mencao: "SS" }, // 5*4*1 = 20
          { id: "s1b", codigo: "MAT0010", creditos: 4, mencao: "SS" }, // 5*4*1 = 20
          { id: "s1c", codigo: "MAT0025", creditos: 6, mencao: "SS" }, // 5*6*1 = 30
          { id: "s1d", codigo: "PAD0028", creditos: 4, mencao: "TR" }, // ignorada
        ],
      },
      {
        id: "2026.2",
        ordem: 2,
        status: "EM_CURSO",
        disciplinas: [
          { id: "s2a", codigo: "IFD0171", creditos: 4, mencao: "SS" }, // 5*4*2 = 40
          { id: "s2b", codigo: "MAT0174", creditos: 4, mencao: "SS" }, // 5*4*2 = 40
          { id: "s2c", codigo: "MAT0371", creditos: 2, mencao: "APR" }, // monitoria sem nota (ignorada se não preenchida)
          { id: "s2d", codigo: "IFD0173", creditos: 2, mencao: "MATR" }, // simulada MS -> 4*2*2 = 16
          { id: "s2e", codigo: "MAT0026", creditos: 6, mencao: "MATR" }, // simulada SS -> 5*6*2 = 60
          { id: "s2f", codigo: "MAT0080", creditos: 4, mencao: "MATR" }, // simulada MM -> 3*4*2 = 24
        ],
      },
      {
        id: "2027.1",
        ordem: 3,
        status: "PLANEJADO",
        disciplinas: [
          { id: "s3a", codigo: "MAT0027", creditos: 6, mencao: "PLANEJADA" },
        ],
      },
    ];

    const res = calcularIra(
      semestres,
      {
        s2d: "MS",
        s2e: "SS",
        s2f: "MM",
      },
      { semestresSelecionados: ["2026.1", "2026.2"] }
    );

    // Histórico: s1 (70 / 14 = 5.0) + s2 reais (80 / 16 = 5.0) => 150 / 30 = 5.0
    expect(res.iraAtual).toBe(5);

    // Projetado 2026.1 (70/14) + 2026.2 ((40+40+16+60+24=180)/(8+8+4+12+8=40)) => 250 / 54 = 4.6296
    expect(res.iraProjetado).toBe(4.6296);
    expect(res.historicoPorSemestre).toHaveLength(2);
    expect(res.historicoPorSemestre[0].iraSemestreProjetado).toBe(5);
    expect(res.historicoPorSemestre[1].iraSemestreProjetado).toBe(4.5);
    expect(res.historicoPorSemestre[1].disciplinasSemNota).toBe(1); // MAT0371 APR sem nota

    // Testa ignorar uma nota já existente do histórico
    const ignorandoUma = calcularIra(
      semestres,
      { s2a: "IGNORAR" },
      { semestresSelecionados: ["2026.1"] }
    );
    expect(ignorandoUma.iraProjetado).toBe(5);

    const ignorandoNoSemestre = calcularIra(
      semestres,
      { s1a: "IGNORAR" },
      { semestresSelecionados: ["2026.1"] }
    );
    expect(ignorandoNoSemestre.creditosConsideradosProjetado).toBe(10);
    expect(ignorandoNoSemestre.historicoPorSemestre[0].disciplinasSemNota).toBe(1);
  });
});
