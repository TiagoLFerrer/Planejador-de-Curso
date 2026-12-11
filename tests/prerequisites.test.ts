import { describe, expect, it } from "vitest";
import {
  avaliarExpressao,
  coRequisitosSatisfeitos,
  disciplinaCumprida,
  formatarCoRequisitos,
  formatarExpressao,
  preRequisitosSatisfeitos,
} from "../src/core/prerequisites/evaluator";
import type { DisciplinaMatriz } from "../src/types/curriculum";

function makeDisciplina(partial: Partial<DisciplinaMatriz> & { codigo: string }): DisciplinaMatriz {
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

describe("Avaliador de pré-requisitos e equivalências do SIGAA", () => {
  it("aprova disciplina sem pré-requisitos", () => {
    const mat1 = makeDisciplina({ codigo: "MAT0025" });
    expect(preRequisitosSatisfeitos(mat1, { codigosCumpridos: new Set() })).toBe(true);
  });

  it("avalia expressões E e OU aninhadas", () => {
    const disc = makeDisciplina({
      codigo: "CIC0199",
      preRequisitos: {
        tipo: "E",
        filhos: [
          {
            tipo: "OU",
            filhos: [
              { tipo: "DISCIPLINA", codigo: "CIC0090" },
              { tipo: "DISCIPLINA", codigo: "CIC0015" },
            ],
          },
          { tipo: "DISCIPLINA", codigo: "MAT0025" },
        ],
      },
    });

    expect(
      preRequisitosSatisfeitos(disc, { codigosCumpridos: new Set(["CIC0090"]) })
    ).toBe(false);

    expect(
      preRequisitosSatisfeitos(disc, { codigosCumpridos: new Set(["CIC0015", "MAT0025"]) })
    ).toBe(true);
  });

  it("reconhece cumprimento por equivalência cadastrada", () => {
    const cic0090 = makeDisciplina({
      codigo: "CIC0090",
      equivalencias: { tipo: "DISCIPLINA", codigo: "CIC0089" },
    });
    const contexto = {
      codigosCumpridos: new Set(["CIC0089"]),
      disciplinasMatriz: { CIC0090: cic0090 },
    };

    expect(disciplinaCumprida(cic0090, contexto)).toBe(true);
    expect(
      avaliarExpressao({ tipo: "DISCIPLINA", codigo: "CIC0090" }, contexto)
    ).toBe(true);
  });

  it("avalia pré-requisito por carga horária mínima", () => {
    const estagio = makeDisciplina({
      codigo: "EST0100",
      isEstagio: true,
      preRequisitos: { tipo: "CARGA_HORARIA_MINIMA", horas: 1800 },
    });

    expect(
      preRequisitosSatisfeitos(estagio, {
        codigosCumpridos: new Set(),
        cargaHorariaAcumulada: 1500,
      })
    ).toBe(false);

    expect(
      preRequisitosSatisfeitos(estagio, {
        codigosCumpridos: new Set(),
        cargaHorariaAcumulada: 1920,
      })
    ).toBe(true);
  });

  it("formata árvore lógica para leitura humana", () => {
    const texto = formatarExpressao({
      tipo: "OU",
      filhos: [
        {
          tipo: "E",
          filhos: [
            { tipo: "DISCIPLINA", codigo: "CIC0004" },
            { tipo: "DISCIPLINA", codigo: "MAT0025" },
          ],
        },
        { tipo: "DISCIPLINA", codigo: "EST0023" },
      ],
    });
    expect(texto).toBe("(CIC0004 E MAT0025) OU EST0023");
  });

  it("reconhece equivalências globais fora da matriz e correquisitos com OU", () => {
    const fis3Exp = makeDisciplina({
      codigo: "IFD0181",
      coRequisitos: ["IFD0179", "IFD0055"],
      coRequisitosExpr: {
        tipo: "OU",
        filhos: [
          { tipo: "DISCIPLINA", codigo: "IFD0179" },
          { tipo: "DISCIPLINA", codigo: "IFD0055" },
        ],
      },
    });
    expect(formatarCoRequisitos(fis3Exp)).toBe("IFD0179 OU IFD0055");
    expect(
      coRequisitosSatisfeitos(fis3Exp, { codigosCumpridos: new Set(["IFD0179"]) })
    ).toBe(true);
    expect(
      coRequisitosSatisfeitos(fis3Exp, { codigosCumpridos: new Set(["IFD0055"]) })
    ).toBe(true);
    expect(coRequisitosSatisfeitos(fis3Exp, { codigosCumpridos: new Set() })).toBe(false);

    // Equivalência vinda do índice global (quando IFD0175 não está na matriz)
    const fis2Exp = makeDisciplina({
      codigo: "IFD0177",
      coRequisitos: ["IFD0175"],
      coRequisitosExpr: { tipo: "DISCIPLINA", codigo: "IFD0175" },
    });
    expect(
      coRequisitosSatisfeitos(fis2Exp, {
        codigosCumpridos: new Set(["IFD0013"]),
        disciplinasMatriz: { IFD0177: fis2Exp },
        equivalenciasGlobais: {
          IFD0175: {
            tipo: "OU",
            filhos: [
              { tipo: "DISCIPLINA", codigo: "IFD0013" },
              { tipo: "DISCIPLINA", codigo: "IFD0217" },
            ],
          },
        },
      })
    ).toBe(true);
  });
});
