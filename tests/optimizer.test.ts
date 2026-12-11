import { describe, expect, it } from "vitest";
import { calcularTrajetoriaOtima } from "../src/core/optimizer/trajectoryOptimizer";
import { DEFAULT_CONFIGURACAO } from "../src/store/usePlanStore";
import type {
  DisciplinaMatriz,
  MatrizCurricular,
  SemestreUsuario,
} from "../src/types/curriculum";

function makeDisc(partial: Partial<DisciplinaMatriz> & { codigo: string }): DisciplinaMatriz {
  return {
    nome: partial.codigo,
    creditos: 4,
    cargaHoraria: 60,
    natureza: "OBRIGATORIA",
    semestreSugerido: 1,
    isExtensao: false,
    isEstagio: false,
    chExtensionista: 0,
    preRequisitos: null,
    coRequisitos: [],
    equivalencias: null,
    ...partial,
  };
}

function makeMatrizOtimizador(): MatrizCurricular {
  return {
    codigoCurso: "414599",
    codigoMatriz: "1856/4",
    nomeCurso: "CIÊNCIA DA COMPUTAÇÃO",
    matrizDescricao: "Teste",
    anoVigor: 2026,
    periodoEntradaVigor: "2026.2",
    ativa: true,
    cargaHorariaTotalMinima: 3210,
    creditosObrigatorios: 26,
    creditosOptativosMinimos: 8,
    creditosComplementaresMinimos: 0,
    creditosModuloLivreMinimos: 4,
    creditosExtensaoMinimos: 4,
    cargaHorariaMinPeriodo: 240,
    cargaHorariaMaxPeriodo: 450,
    prazoMinimo: 8,
    prazoMedio: 9,
    prazoMaximo: 16,
    maxSemestresFluxo: 4,
    disciplinas: {
      CIC0004: makeDisc({ codigo: "CIC0004", creditos: 6, semestreSugerido: 1 }),
      CIC0090: makeDisc({
        codigo: "CIC0090",
        semestreSugerido: 2,
        preRequisitos: { tipo: "DISCIPLINA", codigo: "CIC0004" },
      }),
      CIC0199: makeDisc({
        codigo: "CIC0199",
        semestreSugerido: 3,
        preRequisitos: { tipo: "DISCIPLINA", codigo: "CIC0090" },
      }),
      CIC0229: makeDisc({ codigo: "CIC0229", semestreSugerido: 2 }),
      CIC0231: makeDisc({
        codigo: "CIC0231",
        creditos: 2,
        semestreSugerido: 2,
        preRequisitos: { tipo: "DISCIPLINA", codigo: "CIC0004" },
        coRequisitos: ["CIC0229"],
      }),
      CIC0256: makeDisc({
        codigo: "CIC0256",
        semestreSugerido: 2,
        isExtensao: true,
        chExtensionista: 60,
      }),
      EST0001: makeDisc({
        codigo: "EST0001",
        semestreSugerido: 4,
        isEstagio: true,
      }),
    },
    atualizadoEm: "2026-12-10T00:00:00Z",
  };
}

describe("Motor de Trajetória Ótima", () => {
  it("calcula caminho crítico e minimiza semestres mantendo correquisitos juntos", () => {
    const matriz = makeMatrizOtimizador();
    const res = calcularTrajetoriaOtima(matriz, [], [], {
      ...DEFAULT_CONFIGURACAO,
      maxCreditosPorSemestre: 16,
      omitirExtensao: true,
      omitirEstagio: true,
    });

    // Caminho crítico: CIC0004 -> CIC0090 -> CIC0199 (3 semestres)
    expect(res.caminhoCritico).toEqual(["CIC0004", "CIC0090", "CIC0199"]);
    expect(res.totalSemestresRestantes).toBe(3);

    const todasAlocadas = res.semestresFuturos.flatMap((s) =>
      s.disciplinas.map((d) => d.codigo)
    );
    expect(todasAlocadas).not.toContain("CIC0256");
    expect(todasAlocadas).not.toContain("EST0001");

    // CIC0231 e seu correquisito CIC0229 devem estar disponíveis juntos ou CIC0229 antes
    const idxLab = res.semestresFuturos.findIndex((s) =>
      s.disciplinas.some((d) => d.codigo === "CIC0231")
    );
    const idxTeoria = res.semestresFuturos.findIndex((s) =>
      s.disciplinas.some((d) => d.codigo === "CIC0229")
    );
    expect(idxLab).toBeGreaterThan(0);
    expect(idxTeoria).toBeLessThanOrEqual(idxLab);
  });

  it("respeita modo EQUILIBRAR_CARGA e simulação What-If de reprovação em MATR", () => {
    const matriz = makeMatrizOtimizador();
    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "EM_CURSO",
        disciplinas: [{ id: "m1", codigo: "CIC0004", creditos: 6, mencao: "MATR" }],
      },
    ];

    const base = calcularTrajetoriaOtima(
      matriz,
      semestres,
      [],
      { ...DEFAULT_CONFIGURACAO, omitirExtensao: true, omitirEstagio: true },
      { objetivo: "EQUILIBRAR_CARGA" }
    );
    expect(base.totalSemestresRestantes).toBe(2); // 2026.2 (CIC0090, CIC0229, CIC0231) e 2027.1 (CIC0199)

    const simulandoReprovacao = calcularTrajetoriaOtima(
      matriz,
      semestres,
      [],
      { ...DEFAULT_CONFIGURACAO, omitirExtensao: true, omitirEstagio: true },
      { codigosReprovadosSimulados: ["CIC0004"] }
    );
    expect(simulandoReprovacao.totalSemestresRestantes).toBe(3);
  });

  it("respeita trava manual fixadaNoSemestre em semestre planejado", () => {
    const matriz = makeMatrizOtimizador();
    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [{ id: "c1", codigo: "CIC0004", creditos: 6, mencao: "SS" }],
      },
      {
        id: "2026.2",
        ordem: 2,
        status: "PLANEJADO",
        disciplinas: [],
      },
      {
        id: "2027.1",
        ordem: 3,
        status: "PLANEJADO",
        disciplinas: [
          {
            id: "p2",
            codigo: "CIC0229",
            creditos: 4,
            mencao: "PLANEJADA",
            fixadaNoSemestre: true,
          },
        ],
      },
    ];

    const res = calcularTrajetoriaOtima(matriz, semestres, [], {
      ...DEFAULT_CONFIGURACAO,
      omitirExtensao: true,
      omitirEstagio: true,
    });

    // CIC0229 fixada no 2º futuro (índice 1 -> 2027.1), portanto CIC0231 também só entra lá ou depois
    expect(
      res.semestresFuturos[1].disciplinas.some((d) => d.codigo === "CIC0229")
    ).toBe(true);
  });
});
