import { beforeEach, describe, expect, it } from "vitest";
import type { PaginaPdf, TokenPdf } from "../src/core/pdf/extractLines";
import {
  mesclarResultadosPdf,
  parseLinhasSigaa,
  parsePaginasSigaa,
  sugerirCursoNoCatalogo,
} from "../src/core/pdf/sigaaPdfParser";
import { extrairHorariosSigaa } from "../src/core/schedule/sigaaTime";
import { usePlanStore } from "../src/store/usePlanStore";
import type { CursoResumo } from "../src/types/curriculum";

describe("Decodificador de Horários e Parser de PDF do SIGAA-UnB", () => {
  beforeEach(() => {
    usePlanStore.getState().limparTodosOsDados();
  });

  it("extrai blocos de horário SIGAA sem confundir códigos de disciplinas", () => {
    expect(extrairHorariosSigaa("CIC0004 MAT0025 EST0023")).toBe("");
    expect(extrairHorariosSigaa("Turma 01 24M34 6M12 Sala A1")).toBe("24M34 6M12");
    expect(extrairHorariosSigaa("35t23 6n1234 35T23")).toBe("35T23 6N1234");
  });

  it("faz parsing de um Histórico Escolar sintético com quebras de linha e atividades extras", () => {
    const linhasHistorico = [
      "Universidade de Brasília",
      "HISTÓRICO ESCOLAR - EMITIDO EM 10/12/2026",
      "Curso: CIÊNCIA DA COMPUTAÇÃO - DIURNO",
      "Currículo: 1856/4",
      "Ano/Período Componente Curricular CH Freq Situação",
      "2024.1 * CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 01 90 100% SS",
      "2024.1 MAT0025 CÁLCULO 1 02 90 95% MM",
      "2024.2 CIC0090 ESTRUTURAS DE DADOS 01 60 88% MI",
      "2024.2 CIC0229 CIRCUITOS LÓGICOS 01 60 -- TR",
      "2025.1 CIC0090 ESTRUTURAS DE",
      "DADOS APLICADAS",
      "MS",
      "-- CIC0003 INTRODUÇÃO AOS SISTEMAS COMPUTACIONAIS 60 DISP",
      "2026.1 CIC0199 TEORIA E APLICAÇÃO DE GRAFOS 01 60 MATR",
      "Componentes Curriculares Complementares",
      "2025.2 Monitoria de Cálculo 1 30h",
      "2025.2 Projeto de Extensão Inclusão Digital 60h",
    ];

    const res = parseLinhasSigaa(linhasHistorico);

    expect(res.tipoDocumento).toBe("HISTORICO");
    expect(res.cursoDetectado).toContain("CIÊNCIA DA COMPUTAÇÃO");
    expect(res.matrizDetectada).toBe("1856/4");

    expect(res.disciplinas).toHaveLength(7);
    const apc = res.disciplinas.find((d) => d.codigo === "CIC0004");
    expect(apc?.semestreId).toBe("2024.1");
    expect(apc?.creditos).toBe(6);
    expect(apc?.mencao).toBe("SS");

    const edAprovada = res.disciplinas.find(
      (d) => d.codigo === "CIC0090" && d.semestreId === "2025.1"
    );
    expect(edAprovada?.mencao).toBe("MS");

    const dispensa = res.disciplinas.find((d) => d.codigo === "CIC0003");
    expect(dispensa?.semestreId).toBe("Aproveitamento");
    expect(dispensa?.mencao).toBe("DISP");

    expect(res.atividadesExtras).toHaveLength(2);
    expect(res.atividadesExtras[0].tipo).toBe("MONITORIA");
    expect(res.atividadesExtras[0].creditos).toBe(2);
    expect(res.atividadesExtras[1].incideEm).toBe("EXTENSAO");
  });

  it("faz parsing de um Atestado de Matrícula sintético e mescla horários com o Histórico", () => {
    const linhasHistorico = [
      "HISTÓRICO ESCOLAR",
      "Curso: CIÊNCIA DA COMPUTAÇÃO - DIURNO",
      "2025.2 CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 01 90 100% SS",
      "2026.1 CIC0199 TEORIA E APLICAÇÃO DE GRAFOS 01 60 MATR",
    ];

    const linhasAtestado = [
      "ATESTADO DE MATRÍCULA",
      "Curso: CIÊNCIA DA COMPUTAÇÃO",
      "Período Letivo: 2026.1",
      "CIC0199 TEORIA E APLICAÇÃO DE GRAFOS 01 24M34 Sala AT-15",
      "CIC0124 REDES DE COMPUTADORES 02 35T23 Lab-2",
    ];

    const resHist = parseLinhasSigaa(linhasHistorico);
    const resAtestado = parseLinhasSigaa(linhasAtestado);
    expect(resAtestado.tipoDocumento).toBe("ATESTADO_MATRICULA");

    const mesclado = mesclarResultadosPdf([resHist, resAtestado]);
    const grafos = mesclado.disciplinas.filter((d) => d.codigo === "CIC0199");
    expect(grafos).toHaveLength(1);
    expect(grafos[0].horarioSigaa).toBe("24M34");
    expect(grafos[0].turma).toBe("01");

    const redes = mesclado.disciplinas.find((d) => d.codigo === "CIC0124");
    expect(redes?.semestreId).toBe("2026.1");
    expect(redes?.horarioSigaa).toBe("35T23");
    expect(redes?.mencao).toBe("MATR");
  });

  it("sugere o curso correto no catálogo da UnB e aplica importação na store", () => {
    const catalogoMock: CursoResumo[] = [
      {
        codigoCurso: "414220",
        nome: "DIREITO",
        grau: "Bacharelado",
        turno: "DIURNO",
        campus: "Darcy Ribeiro",
        unidade: "FD",
        modalidade: "Presencial",
        possuiDados: true,
        matrizes: [{ codigoMatriz: "8486/1", anoVigor: 2019, ativa: true }],
      },
      {
        codigoCurso: "414599",
        nome: "CIÊNCIA DA COMPUTAÇÃO",
        grau: "Bacharelado",
        turno: "DIURNO",
        campus: "Darcy Ribeiro",
        unidade: "CIC",
        modalidade: "Presencial",
        possuiDados: true,
        matrizes: [{ codigoMatriz: "1856/4", anoVigor: 2026, ativa: true }],
      },
    ];

    const sugerido = sugerirCursoNoCatalogo("CIENCIA DA COMPUTACAO - DIURNO", catalogoMock);
    expect(sugerido?.codigoCurso).toBe("414599");

    const parsed = parseLinhasSigaa([
      "HISTÓRICO ESCOLAR",
      "2025.2 CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 90 SS",
      "2026.1 CIC0090 ESTRUTURAS DE DADOS 60 MATR",
    ]);

    usePlanStore.getState().aplicarImportacaoPdf({
      codigoCurso: "414599",
      codigoMatriz: "1856/4",
      disciplinas: parsed.disciplinas,
      atividadesExtras: parsed.atividadesExtras,
      modo: "SUBSTITUIR",
    });

    let semestres = usePlanStore.getState().semestres;
    expect(semestres).toHaveLength(2);
    expect(semestres[0].id).toBe("2025.2");
    expect(semestres[0].status).toBe("CONCLUIDO");
    expect(semestres[1].id).toBe("2026.1");
    expect(semestres[1].status).toBe("EM_CURSO");

    // Mescla atestado completando horário em 2026.1
    const atestado = parseLinhasSigaa([
      "ATESTADO DE MATRÍCULA",
      "Período Letivo: 2026.1",
      "CIC0090 ESTRUTURAS DE DADOS 01 35M12",
    ]);
    usePlanStore.getState().aplicarImportacaoPdf({
      disciplinas: atestado.disciplinas,
      atividadesExtras: [],
      modo: "MESCLAR",
    });

    semestres = usePlanStore.getState().semestres;
    expect(semestres[1].disciplinas).toHaveLength(1);
    expect(semestres[1].disciplinas[0].horarioSigaa).toBe("35M12");
  });

  it("usa geometria (x, y) em parsePaginasSigaa, ignora ENADE/docentes/pendentes e casa matriz exata", () => {
    const t = (text: string, x: number, y: number): TokenPdf => ({
      text,
      x,
      y,
      width: text.length * 4,
    });

    const pagina1: PaginaPdf = {
      pagina: 1,
      tokens: [
        t("SIGAA - Sistema Integrado de Gestão de Atividades Acadêmicas", 150, 780),
        t("Histórico Escolar - Emitido em: 01/01/2026", 40, 740),
        t("Curso:", 40, 680),
        t("MATEMÁTICA/MAT - BACHARELADO - DIURNO", 120, 680),
        t("Currículo:", 40, 660),
        t("1341/2 - 2024.2", 120, 660),
        t("Componentes Curriculares Cursados/Cursando", 180, 560),
        t("Ano/Período", 40, 540),
        t("Componente Curricular", 120, 540),
        t("CH", 380, 540),
        t("Turma", 410, 540),
        t("Freq %", 445, 540),
        t("Nota", 485, 540),
        t("Situação", 520, 540),

        // Linha 1: ENADE (deve ser ignorada)
        t("2026.2", 40, 515),
        t("ENADE", 90, 515),
        t("> INGRESSANTE REGULAR NAO HABILITADO", 130, 520),
        t("0", 385, 515),
        t("--", 525, 515),

        // Linha 2: Obrigatória aprovada com nome acima e docente abaixo
        t("2026.1", 40, 485),
        t("MAT0025", 90, 485),
        t("CÁLCULO 1", 130, 491),
        t("Dr. FULANO DE TAL (30h), Dra. BELTRANA SILVA (60h)", 130, 479),
        t("90", 385, 485),
        t("02", 415, 485),
        t("97,0", 450, 485),
        t("SS", 490, 485),
        t("APR", 525, 485),

        // Linha 3: Optativa (*) aprovada com menção MM
        t("2026.1", 40, 455),
        t("*", 80, 455),
        t("MAT0010", 90, 455),
        t("GEOMETRIA ANALÍTICA PARA MATEMÁTICA", 130, 461),
        t("Dr. CICLANO EXEMPLO (60h)", 130, 449),
        t("60", 385, 455),
        t("01", 415, 455),
        t("96,0", 450, 455),
        t("MM", 490, 455),
        t("APR", 525, 455),

        // Linha 4: Eletiva (#) TRANCADA (deve ser lida como TR)
        t("2026.1", 40, 425),
        t("#", 80, 425),
        t("PAD0028", 90, 425),
        t("ORGANIZAÇÃO DA EDUCAÇÃO BRASILEIRA", 130, 431),
        t("Dra. DOCENTE FICTÍCIA (60h)", 130, 419),
        t("60", 385, 425),
        t("07", 415, 425),
        t("--", 450, 425),
        t("-", 490, 425),
        t("TRANC", 525, 425),

        // Linha 5: Monitoria (#) aprovada com APR e nota "--"
        t("2026.2", 40, 395),
        t("#", 80, 395),
        t("MAT0371", 90, 395),
        t("MONITORIA EM GEOMETRIA ANALÍTICA", 130, 401),
        t("Dr. ORIENTADOR EXEMPLO (0h)", 130, 389),
        t("30", 385, 395),
        t("--", 415, 395),
        t("--", 450, 395),
        t("--", 490, 395),
        t("APR", 525, 395),

        // Linha 6: Matriculada atualmente
        t("2026.2", 40, 365),
        t("MAT0026", 90, 365),
        t("CÁLCULO 2", 130, 371),
        t("Dr. PROFESSOR TESTE (90h)", 130, 359),
        t("90", 385, 365),
        t("09", 415, 365),
        t("100,0", 450, 365),
        t("-", 490, 365),
        t("MATR", 525, 365),

        t("Legenda", 280, 320),
      ],
    };

    const pagina2: PaginaPdf = {
      pagina: 2,
      tokens: [
        t("Componentes Curriculares Obrigatórios Pendentes: 2", 160, 680),
        t("MAT0027", 50, 640),
        t("CÁLCULO 3", 120, 640),
        t("90 h", 480, 640),
      ],
    };

    const res = parsePaginasSigaa([pagina1, pagina2]);
    expect(res.tipoDocumento).toBe("HISTORICO");
    expect(res.cursoDetectado).toBe("MATEMÁTICA/MAT - BACHARELADO - DIURNO");
    expect(res.matrizDetectada).toBe("1341/2");

    // 5 disciplinas válidas (ENADE e pendentes da pág 2 ignorados)
    expect(res.disciplinas).toHaveLength(5);

    const calc1 = res.disciplinas.find((d) => d.codigo === "MAT0025");
    expect(calc1?.nome).toBe("CÁLCULO 1"); // Sem nome do professor
    expect(calc1?.creditos).toBe(6);
    expect(calc1?.mencao).toBe("SS");

    const ga = res.disciplinas.find((d) => d.codigo === "MAT0010");
    expect(ga?.categoriaAlvo).toBe("OPTATIVA");
    expect(ga?.mencao).toBe("MM");

    const trancada = res.disciplinas.find((d) => d.codigo === "PAD0028");
    expect(trancada?.mencao).toBe("TR");
    expect(trancada?.categoriaAlvo).toBe("MODULO_LIVRE");

    const monitoria = res.disciplinas.find((d) => d.codigo === "MAT0371");
    expect(monitoria?.mencao).toBe("APR");
    expect(monitoria?.creditos).toBe(2);
    expect(monitoria?.categoriaAlvo).toBe("MODULO_LIVRE");

    // Deve casar exatamente com Bacharelado (1341/2) e não Licenciatura (1325/2)
    const cursosMock: CursoResumo[] = [
      {
        codigoCurso: "414638",
        nome: "MATEMÁTICA",
        grau: "Licenciatura",
        turno: "DIURNO",
        campus: "Darcy Ribeiro",
        unidade: "MAT",
        modalidade: "Presencial",
        possuiDados: true,
        matrizes: [{ codigoMatriz: "1325/2", anoVigor: 2024, ativa: true }],
      },
      {
        codigoCurso: "414639",
        nome: "MATEMÁTICA",
        grau: "Bacharelado",
        turno: "DIURNO",
        campus: "Darcy Ribeiro",
        unidade: "MAT",
        modalidade: "Presencial",
        possuiDados: true,
        matrizes: [{ codigoMatriz: "1341/2", anoVigor: 2024, ativa: true }],
      },
    ];
    const sugerido = sugerirCursoNoCatalogo(
      res.cursoDetectado,
      cursosMock,
      res.matrizDetectada
    );
    expect(sugerido?.codigoCurso).toBe("414639");
  });

  it("preserva menções numéricas ao mesclar Atestado e atualiza MATR quando chega Histórico novo", () => {
    const historicoInicial = parseLinhasSigaa([
      "HISTÓRICO ESCOLAR",
      "2026.1 MAT0025 CÁLCULO 1 90 SS",
      "2026.1 CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 90 MATR",
    ]);

    usePlanStore.getState().aplicarImportacaoPdf({
      disciplinas: historicoInicial.disciplinas,
      atividadesExtras: [],
      modo: "SUBSTITUIR",
    });

    // Mesclar atestado com MATR não deve sobrescrever SS de MAT0025
    const atestado = parseLinhasSigaa([
      "ATESTADO DE MATRÍCULA",
      "Período Letivo: 2026.1",
      "MAT0025 CÁLCULO 1 02 24M34",
      "CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 01 35T23",
    ]);

    usePlanStore.getState().aplicarImportacaoPdf({
      disciplinas: atestado.disciplinas,
      atividadesExtras: [],
      modo: "MESCLAR",
    });

    let discs = usePlanStore.getState().semestres[0].disciplinas;
    expect(discs.find((d) => d.codigo === "MAT0025")?.mencao).toBe("SS");
    expect(discs.find((d) => d.codigo === "MAT0025")?.horarioSigaa).toBe("24M34");

    // Quando sai a nota final (MS) para CIC0004 no histórico, modo MESCLAR atualiza sem duplicar
    const historicoAtualizado = parseLinhasSigaa([
      "HISTÓRICO ESCOLAR",
      "2026.1 CIC0004 ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES 90 MS",
    ]);

    usePlanStore.getState().aplicarImportacaoPdf({
      disciplinas: historicoAtualizado.disciplinas,
      atividadesExtras: [],
      modo: "MESCLAR",
    });

    discs = usePlanStore.getState().semestres[0].disciplinas;
    expect(discs).toHaveLength(2);
    expect(discs.find((d) => d.codigo === "CIC0004")?.mencao).toBe("MS");
  });
});
