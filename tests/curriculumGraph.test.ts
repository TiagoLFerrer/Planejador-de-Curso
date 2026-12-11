import { describe, expect, it } from "vitest";
import {
  calcularMapaStatus,
  calcularMapaStatusParaSemestreAlvo,
  construirGrafoDependencias,
  extrairCodigosDaExpressao,
  obterCadeiaDependencias,
  validarPreRequisitosPorSemestre,
} from "../src/core/curriculum/graph";
import {
  calcularIntegralizacaoPorSemestreConcluido,
  calcularResumoProgresso,
} from "../src/core/curriculum/progress";
import { mencaoParaSituacao, situacaoParaMencao } from "../src/core/curriculum/statusHelpers";
import { DEFAULT_CONFIGURACAO } from "../src/store/usePlanStore";
import type {
  AtividadeExtracurricular,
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

function makeMatriz(): MatrizCurricular {
  const disciplinas: Record<string, DisciplinaMatriz> = {
    CIC0004: makeDisc({ codigo: "CIC0004", creditos: 6, cargaHoraria: 90, semestreSugerido: 1 }),
    CIC0090: makeDisc({
      codigo: "CIC0090",
      semestreSugerido: 2,
      preRequisitos: { tipo: "DISCIPLINA", codigo: "CIC0004" },
      equivalencias: { tipo: "DISCIPLINA", codigo: "CIC0089" },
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
      cargaHoraria: 30,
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
  };

  return {
    codigoCurso: "414599",
    codigoMatriz: "1856/4",
    nomeCurso: "CIÊNCIA DA COMPUTAÇÃO",
    matrizDescricao: "Teste",
    anoVigor: 2026,
    periodoEntradaVigor: "2026.2",
    ativa: true,
    cargaHorariaTotalMinima: 3210,
    creditosObrigatorios: 28,
    creditosOptativosMinimos: 12,
    creditosComplementaresMinimos: 0,
    creditosModuloLivreMinimos: 8,
    creditosExtensaoMinimos: 4,
    cargaHorariaMinPeriodo: 240,
    cargaHorariaMaxPeriodo: 450,
    prazoMinimo: 8,
    prazoMedio: 9,
    prazoMaximo: 16,
    maxSemestresFluxo: 9,
    disciplinas,
    atualizadoEm: "2026-12-10T00:00:00Z",
  };
}

describe("Grafo Curricular e Status de Fluxograma", () => {
  it("extrai códigos de expressões e constrói cadeia transitiva de dependências", () => {
    const matriz = makeMatriz();
    expect(extrairCodigosDaExpressao(matriz.disciplinas.CIC0199.preRequisitos)).toEqual([
      "CIC0090",
    ]);

    const grafo = construirGrafoDependencias(matriz);
    const cadeiaED = obterCadeiaDependencias(grafo, "CIC0090");
    expect(Array.from(cadeiaED.ancestrais)).toEqual(["CIC0004"]);
    expect(Array.from(cadeiaED.descendentes)).toEqual(["CIC0199"]);

    const cadeiaAPC = obterCadeiaDependencias(grafo, "CIC0004");
    expect(cadeiaAPC.descendentes.has("CIC0090")).toBe(true);
    expect(cadeiaAPC.descendentes.has("CIC0199")).toBe(true);
    expect(cadeiaAPC.descendentes.has("CIC0231")).toBe(true);

    const cadeiaLab = obterCadeiaDependencias(grafo, "CIC0231");
    expect(cadeiaLab.correquisitos.has("CIC0229")).toBe(true);
  });

  it("não considera TR, MI, II ou SR como cumpridas nem libera pré-requisitos", () => {
    const matriz = makeMatriz();
    const semestres: SemestreUsuario[] = [
      {
        id: "2025.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          { id: "d1", codigo: "CIC0004", creditos: 6, mencao: "MI" },
          { id: "d2", codigo: "CIC0229", creditos: 4, mencao: "TR" },
        ],
      },
    ];

    const status = calcularMapaStatus(matriz, semestres, DEFAULT_CONFIGURACAO);
    expect(status.get("CIC0004")).toBe("DISPONIVEL");
    expect(status.get("CIC0090")).toBe("BLOQUEADA");
    expect(status.get("CIC0229")).toBe("DISPONIVEL");
  });

  it("respeita equivalências, toggle de MATR e omissão de extensão/estágio/manual", () => {
    const matriz = makeMatriz();
    const semestres: SemestreUsuario[] = [
      {
        id: "2025.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [{ id: "d1", codigo: "CIC0089", creditos: 4, mencao: "SS" }],
      },
      {
        id: "2026.1",
        ordem: 2,
        status: "EM_CURSO",
        disciplinas: [{ id: "d2", codigo: "CIC0004", creditos: 6, mencao: "MATR" }],
      },
    ];

    const configComMatr = {
      ...DEFAULT_CONFIGURACAO,
      omitirExtensao: true,
      omitirEstagio: true,
      codigosOmitidosManualmente: ["CIC0229"],
      considerarEmCursoComoAprovadas: true,
    };

    const status1 = calcularMapaStatus(matriz, semestres, configComMatr);
    expect(status1.get("CIC0090")).toBe("APROVADA"); // Via equivalência CIC0089
    expect(status1.get("CIC0199")).toBe("DISPONIVEL"); // Pré-requisito CIC0090 cumprido
    expect(status1.get("CIC0004")).toBe("EM_CURSO");
    expect(status1.get("CIC0231")).toBe("DISPONIVEL"); // Pois considerarEmCursoComoAprovadas=true
    expect(status1.get("CIC0256")).toBe("OMITIDA");
    expect(status1.get("EST0001")).toBe("OMITIDA");
    expect(status1.get("CIC0229")).toBe("OMITIDA");

    const statusSemMatr = calcularMapaStatus(matriz, semestres, {
      ...configComMatr,
      considerarEmCursoComoAprovadas: false,
    });
    expect(statusSemMatr.get("CIC0231")).toBe("BLOQUEADA");
  });

  it("detecta alertas cronológicos de pré-requisitos e correquisitos por semestre", () => {
    const matriz = makeMatriz();
    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "PLANEJADO",
        disciplinas: [
          { id: "d1", codigo: "CIC0090", creditos: 4, mencao: "PLANEJADA" }, // Sem CIC0004 antes
          { id: "d2", codigo: "CIC0231", creditos: 2, mencao: "PLANEJADA" }, // Sem CIC0229 junto/antes
        ],
      },
    ];

    const alertas = validarPreRequisitosPorSemestre(matriz, semestres);
    expect(alertas.get("d1")?.length).toBeGreaterThan(0);
    expect(alertas.get("d2")?.length).toBe(2);
  });

  it("calcula progresso separando regulares, omitidas e créditos alternativos", () => {
    const matriz = makeMatriz();
    const semestres: SemestreUsuario[] = [
      {
        id: "2025.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [{ id: "d1", codigo: "CIC0004", creditos: 6, mencao: "MS" }],
      },
      {
        id: "2026.1",
        ordem: 2,
        status: "EM_CURSO",
        disciplinas: [{ id: "d2", codigo: "CIC0090", creditos: 4, mencao: "MATR" }],
      },
    ];
    const extras: AtividadeExtracurricular[] = [
      {
        id: "ex1",
        tipo: "MONITORIA",
        titulo: "Monitoria de APC",
        semestreId: "2025.2",
        creditos: 2,
        cargaHoraria: 30,
        incideEm: "MODULO_LIVRE",
      },
      {
        id: "ex2",
        tipo: "EXTENSAO_EXTRA",
        titulo: "Projeto Extensionista",
        semestreId: "2026.1",
        creditos: 4,
        cargaHoraria: 60,
        incideEm: "EXTENSAO",
      },
    ];

    const resumo = calcularResumoProgresso(matriz, semestres, extras, {
      ...DEFAULT_CONFIGURACAO,
      omitirExtensao: true,
      omitirEstagio: true,
    });

    // 7 obrigatórias na matriz, 2 omitidas (CIC0256 e EST0001) => 5 regulares
    expect(resumo.regulares.totalDisciplinas).toBe(5);
    expect(resumo.regulares.aprovadas).toBe(1);
    expect(resumo.regulares.emCurso).toBe(1);
    expect(resumo.regulares.pendentes).toBe(3);

    expect(resumo.omitidas.totalDisciplinas).toBe(2);
    expect(resumo.omitidas.extensaoOmitidas).toBe(1);
    expect(resumo.omitidas.estagioOmitidos).toBe(1);
    expect(resumo.omitidas.creditosRestantes).toBe(8);

    expect(resumo.extras.totalCreditos).toBe(6);
    expect(resumo.extras.totalHoras).toBe(90);
    expect(resumo.extras.porCategoria.MODULO_LIVRE).toBe(2);
    expect(resumo.extras.porCategoria.EXTENSAO).toBe(4);
    expect(resumo.integralizacao.cargaHorariaAprovada).toBe(90 + 90);
  });

  it("simplifica menções para Passou (>= MM), Não passou, Trancada, Em curso e Planejada", () => {
    expect(mencaoParaSituacao("SS")).toBe("APROVADA");
    expect(mencaoParaSituacao("MS")).toBe("APROVADA");
    expect(mencaoParaSituacao("MM")).toBe("APROVADA");
    expect(mencaoParaSituacao("APR")).toBe("APROVADA");
    expect(mencaoParaSituacao("DISP")).toBe("APROVADA");
    expect(mencaoParaSituacao("CC")).toBe("APROVADA");

    expect(mencaoParaSituacao("MI")).toBe("REPROVADA");
    expect(mencaoParaSituacao("II")).toBe("REPROVADA");
    expect(mencaoParaSituacao("SR")).toBe("REPROVADA");

    expect(mencaoParaSituacao("TR")).toBe("TRANCADA");
    expect(mencaoParaSituacao("MATR")).toBe("EM_CURSO");
    expect(mencaoParaSituacao("PLANEJADA")).toBe("PLANEJADA");

    expect(situacaoParaMencao("APROVADA")).toBe("APR");
    expect(situacaoParaMencao("REPROVADA")).toBe("MI");
    expect(situacaoParaMencao("TRANCADA")).toBe("TR");
  });

  it("libera matérias sequenciais quando um semestre futuro é selecionado como alvo", () => {
    const base = makeMatriz();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        ...base.disciplinas,
        MAT0045: makeDisc({ codigo: "MAT0045", nome: "ANALISE 1", semestreSugerido: 5 }),
        MAT0046: makeDisc({
          codigo: "MAT0046",
          nome: "ANALISE 2",
          semestreSugerido: 6,
          preRequisitos: { tipo: "DISCIPLINA", codigo: "MAT0045" },
        }),
      },
    };

    const semestres: SemestreUsuario[] = [
      {
        id: "2027.1",
        ordem: 1,
        status: "PLANEJADO",
        disciplinas: [{ id: "p1", codigo: "MAT0045", creditos: 4, mencao: "PLANEJADA" }],
      },
      {
        id: "2027.2",
        ordem: 2,
        status: "PLANEJADO",
        disciplinas: [],
      },
    ];

    const stEm2027_1 = calcularMapaStatusParaSemestreAlvo(
      matriz,
      semestres,
      "2027.1",
      DEFAULT_CONFIGURACAO
    );
    expect(stEm2027_1.get("MAT0046")).toBe("BLOQUEADA");

    const stEm2027_2 = calcularMapaStatusParaSemestreAlvo(
      matriz,
      semestres,
      "2027.2",
      DEFAULT_CONFIGURACAO
    );
    expect(stEm2027_2.get("MAT0046")).toBe("DISPONIVEL");
  });

  it("calcula integralização acumulada apenas nos semestres concluídos", () => {
    const matriz: MatrizCurricular = {
      ...makeMatriz(),
      cargaHorariaTotalMinima: 300,
    };
    const semestres: SemestreUsuario[] = [
      {
        id: "2025.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [{ id: "d1", codigo: "CIC0004", creditos: 6, mencao: "SS" }], // 90h = 30%
      },
      {
        id: "2025.2",
        ordem: 2,
        status: "CONCLUIDO",
        disciplinas: [{ id: "d2", codigo: "CIC0090", creditos: 4, mencao: "MM" }], // +60h = 150h = 50%
      },
      {
        id: "2026.1",
        ordem: 3,
        status: "EM_CURSO",
        disciplinas: [{ id: "d3", codigo: "CIC0199", creditos: 4, mencao: "MATR" }],
      },
    ];

    const mapa = calcularIntegralizacaoPorSemestreConcluido(
      matriz,
      semestres,
      [],
      DEFAULT_CONFIGURACAO
    );
    expect(mapa.get("2025.1")?.percentual).toBe(30);
    expect(mapa.get("2025.2")?.percentual).toBe(50);
    expect(mapa.has("2026.1")).toBe(false);
  });

  it("alerta quando Análise 2/3 ou Álgebra 2/3 estão planejadas no semestre oposto do ano", () => {
    const base = makeMatriz();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        ...base.disciplinas,
        MAT0046: makeDisc({ codigo: "MAT0046", nome: "ANALISE 2" }),
        MAT0106: makeDisc({ codigo: "MAT0106", nome: "ANALISE 3" }),
        MAT0040: makeDisc({ codigo: "MAT0040", nome: "ALGEBRA 2" }),
        MAT0107: makeDisc({ codigo: "MAT0107", nome: "ALGEBRA 3" }),
      },
    };
    const semestres: SemestreUsuario[] = [
      {
        id: "2027.1",
        ordem: 1,
        status: "PLANEJADO",
        disciplinas: [
          { id: "a2", codigo: "MAT0046", creditos: 4, mencao: "PLANEJADA" }, // Só 2º sem
          { id: "g2", codigo: "MAT0040", creditos: 4, mencao: "PLANEJADA" }, // OK no 1º sem
        ],
      },
      {
        id: "2027.2",
        ordem: 2,
        status: "PLANEJADO",
        disciplinas: [
          { id: "a3", codigo: "MAT0106", creditos: 4, mencao: "PLANEJADA" }, // Só 1º sem
          { id: "g3", codigo: "MAT0107", creditos: 4, mencao: "PLANEJADA" }, // OK no 2º sem
        ],
      },
    ];

    const alertas = validarPreRequisitosPorSemestre(matriz, semestres);
    expect(alertas.get("a2")).toEqual(["Oferta usual apenas no 2º semestre do ano"]);
    expect(alertas.has("g2")).toBe(false);
    expect(alertas.get("a3")).toEqual(["Oferta usual apenas no 1º semestre do ano"]);
    expect(alertas.has("g3")).toBe(false);
  });

  it("valida Física 3 Exp (correquisito OU) e Física 2 Exp (correquisito por equivalência) no mesmo semestre", () => {
    const base = makeMatriz();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        IFD0179: makeDisc({ codigo: "IFD0179", nome: "FISICA 3" }),
        IFD0055: makeDisc({ codigo: "IFD0055", nome: "ELETROMAGNETISMO" }),
        IFD0181: makeDisc({
          codigo: "IFD0181",
          nome: "FISICA 3 EXPERIMENTAL",
          coRequisitos: ["IFD0179", "IFD0055"],
          coRequisitosExpr: {
            tipo: "OU",
            filhos: [
              { tipo: "DISCIPLINA", codigo: "IFD0179" },
              { tipo: "DISCIPLINA", codigo: "IFD0055" },
            ],
          },
        }),
        IFD0177: makeDisc({
          codigo: "IFD0177",
          nome: "FISICA 2 EXPERIMENTAL",
          coRequisitos: ["IFD0175"],
          coRequisitosExpr: { tipo: "DISCIPLINA", codigo: "IFD0175" },
        }),
        IFD0013: makeDisc({ codigo: "IFD0013", nome: "ONDAS, OPTICA E TERMODINAMICA" }),
      },
    };

    const equivalenciasGlobais = {
      IFD0175: {
        tipo: "OU" as const,
        filhos: [
          { tipo: "DISCIPLINA" as const, codigo: "IFD0013" },
          { tipo: "DISCIPLINA" as const, codigo: "IFD0217" },
        ],
      },
    };

    // Caso válido: Física 3 Exp com IFD0179 (sem IFD0055) + Física 2 Exp com equivalente IFD0013
    const ok = validarPreRequisitosPorSemestre(
      matriz,
      [
        {
          id: "2027.1",
          ordem: 1,
          status: "PLANEJADO",
          disciplinas: [
            { id: "c1", codigo: "IFD0179", creditos: 4, mencao: "PLANEJADA" },
            { id: "c2", codigo: "IFD0181", creditos: 2, mencao: "PLANEJADA" },
            { id: "c3", codigo: "IFD0013", creditos: 4, mencao: "PLANEJADA" },
            { id: "c4", codigo: "IFD0177", creditos: 2, mencao: "PLANEJADA" },
          ],
        },
      ],
      equivalenciasGlobais
    );
    expect(ok.has("c2")).toBe(false);
    expect(ok.has("c4")).toBe(false);

    // Caso inválido: Física 3 Exp sozinha -> alerta exibindo OU corretamente
    const faltando = validarPreRequisitosPorSemestre(
      matriz,
      [
        {
          id: "2027.1",
          ordem: 1,
          status: "PLANEJADO",
          disciplinas: [{ id: "f1", codigo: "IFD0181", creditos: 2, mencao: "PLANEJADA" }],
        },
      ],
      equivalenciasGlobais
    );
    expect(faltando.get("f1")).toEqual([
      "Correquisito ausente neste semestre ou anteriores: IFD0179 OU IFD0055",
    ]);
  });

  it("aceita matéria avulsa sem código e considera equivalências manuais em status, pré-requisitos e carga horária", () => {
    const base = makeMatriz();
    const matriz: MatrizCurricular = {
      ...base,
      disciplinas: {
        ...base.disciplinas,
        MAT0025: makeDisc({
          codigo: "MAT0025",
          nome: "Cálculo 1",
          creditos: 6,
          cargaHoraria: 90,
          semestreSugerido: 1,
        }),
        MAT0026: makeDisc({
          codigo: "MAT0026",
          nome: "Cálculo 2",
          creditos: 6,
          cargaHoraria: 90,
          semestreSugerido: 2,
          preRequisitos: { tipo: "DISCIPLINA", codigo: "MAT0025" },
        }),
      },
    };

    const semestres: SemestreUsuario[] = [
      {
        id: "2026.1",
        ordem: 1,
        status: "CONCLUIDO",
        disciplinas: [
          {
            id: "av1",
            codigo: "",
            nomeManual: "Cálculo Diferencial Externo",
            creditos: 6,
            mencao: "APR",
            categoriaAlvo: "OBRIGATORIA",
            equivalenciasManuais: ["MAT0025"],
          },
          {
            id: "av2",
            codigo: "",
            nomeManual: "Seminário Avulso",
            creditos: 2,
            mencao: "APR",
            categoriaAlvo: "MODULO_LIVRE",
          },
        ],
      },
      {
        id: "2026.2",
        ordem: 2,
        status: "PLANEJADO",
        disciplinas: [{ id: "p1", codigo: "MAT0026", creditos: 6, mencao: "PLANEJADA" }],
      },
      {
        id: "2027.1",
        ordem: 3,
        status: "PLANEJADO",
        disciplinas: [],
      },
    ];

    const statusGlobal = calcularMapaStatus(matriz, semestres, DEFAULT_CONFIGURACAO);
    expect(statusGlobal.get("MAT0025")).toBe("APROVADA");
    expect(statusGlobal.get("MAT0026")).toBe("PLANEJADA");

    const statusAlvo = calcularMapaStatusParaSemestreAlvo(
      matriz,
      semestres,
      "2026.2",
      DEFAULT_CONFIGURACAO
    );
    expect(statusAlvo.get("MAT0025")).toBe("APROVADA");

    // Pré-requisito de MAT0026 em 2026.2 foi satisfeito pela matéria avulsa sem código
    const alertas = validarPreRequisitosPorSemestre(matriz, semestres);
    expect(alertas.has("p1")).toBe(false);

    // Duas matérias avulsas sem código não colidem na carga horária acumulada;
    // av1 com equivalência obrigatória não é duplicada em Módulo Livre
    const resumo = calcularResumoProgresso(matriz, semestres, [], DEFAULT_CONFIGURACAO);
    expect(resumo.integralizacao.cargaHorariaAprovada).toBe(120); // (6 + 2) * 15
    expect(resumo.regulares.aprovadas).toBe(1);
    expect(resumo.integralizacao.creditosModuloLivreAprovados).toBe(2);
  });
});
