import { beforeEach, describe, expect, it } from "vitest";
import {
  mesclarResultadosPdf,
  parseLinhasSigaa,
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
});
