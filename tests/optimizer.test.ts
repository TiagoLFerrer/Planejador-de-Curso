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

  it("respeita ofertas sazonais de Análise 2/3 e Álgebra 2/3 avançando para o semestre compatível", () => {
    const base = makeMatrizOtimizador();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        MAT0045: makeDisc({ codigo: "MAT0045", nome: "ANALISE 1", semestreSugerido: 1 }),
        MAT0046: makeDisc({
          codigo: "MAT0046",
          nome: "ANALISE 2",
          semestreSugerido: 2,
          preRequisitos: { tipo: "DISCIPLINA", codigo: "MAT0045" },
        }),
        MAT0106: makeDisc({
          codigo: "MAT0106",
          nome: "ANALISE 3",
          semestreSugerido: 3,
          preRequisitos: { tipo: "DISCIPLINA", codigo: "MAT0046" },
        }),
        MAT0040: makeDisc({ codigo: "MAT0040", nome: "ALGEBRA 2", semestreSugerido: 1 }),
        MAT0107: makeDisc({
          codigo: "MAT0107",
          nome: "ALGEBRA 3",
          semestreSugerido: 2,
          preRequisitos: { tipo: "DISCIPLINA", codigo: "MAT0040" },
        }),
      },
    };

    // Último concluído foi 2026.1 -> futuro começa em 2026.2 (2º semestre!)
    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "c1", codigo: "MAT0045", creditos: 4, mencao: "SS" }, // Análise 1 feita
        ],
      },
    ];

    const res = calcularTrajetoriaOtima(matriz, semestres, [], {
      ...DEFAULT_CONFIGURACAO,
      maxCreditosPorSemestre: 24,
    });

    const semPorCodigo = new Map<string, string>();
    for (const sem of res.semestresFuturos) {
      for (const d of sem.disciplinas) {
        semPorCodigo.set(d.codigo, sem.id);
      }
    }

    // 2026.2: Análise 2 (só 2º sem) vai direto em 2026.2; Álgebra 2 (só 1º sem) espera 2027.1
    expect(semPorCodigo.get("MAT0046")).toBe("2026.2");
    expect(semPorCodigo.get("MAT0040")).toBe("2027.1");
    expect(semPorCodigo.get("MAT0106")).toBe("2027.1");
    // Álgebra 3 (só 2º sem) espera 2027.2
    expect(semPorCodigo.get("MAT0107")).toBe("2027.2");
  });

  it("resolve correquisitos com OU e correquisitos por equivalência global no otimizador", () => {
    const base = makeMatrizOtimizador();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        IFD0179: makeDisc({ codigo: "IFD0179", nome: "FISICA 3", semestreSugerido: 3 }),
        // IFD0055 deliberadamente ausente da matriz: Física 3 Exp deve casar com IFD0179
        IFD0181: makeDisc({
          codigo: "IFD0181",
          nome: "FISICA 3 EXP",
          creditos: 2,
          semestreSugerido: 3,
          coRequisitos: ["IFD0179", "IFD0055"],
          coRequisitosExpr: {
            tipo: "OU",
            filhos: [
              { tipo: "DISCIPLINA", codigo: "IFD0179" },
              { tipo: "DISCIPLINA", codigo: "IFD0055" },
            ],
          },
        }),
        IFD0013: makeDisc({ codigo: "IFD0013", nome: "ONDAS E TERMO", semestreSugerido: 2 }),
        // IFD0175 ausente da matriz, mas equivalente a IFD0013 via equivalenciasGlobais
        IFD0177: makeDisc({
          codigo: "IFD0177",
          nome: "FISICA 2 EXP",
          creditos: 2,
          semestreSugerido: 2,
          coRequisitos: ["IFD0175"],
          coRequisitosExpr: { tipo: "DISCIPLINA", codigo: "IFD0175" },
        }),
      },
    };

    const res = calcularTrajetoriaOtima(matriz, [], [], DEFAULT_CONFIGURACAO, {
      equivalenciasGlobais: {
        IFD0175: { tipo: "DISCIPLINA", codigo: "IFD0013" },
      },
    });

    expect(res.naoAlocadas).toHaveLength(0);
    const alocadas = res.semestresFuturos.flatMap((s) => s.disciplinas.map((d) => d.codigo));
    expect(alocadas).toContain("IFD0181");
    expect(alocadas).toContain("IFD0177");
  });
});
