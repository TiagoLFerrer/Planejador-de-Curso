import { describe, expect, it } from "vitest";
import { calcularIra } from "../src/core/ira/iraCalculator";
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
    // Numerador: 54 + (5 * 4 * 6 = 120) = 174; Denominador: 14 + (4 * 6 = 24) = 38 => 4.5789
    expect(comSimulacao.iraAtual).toBe(3.8571);
    expect(comSimulacao.iraProjetado).toBe(4.5789);
    expect(comSimulacao.deltaIra).toBe(0.7218);
  });
});
