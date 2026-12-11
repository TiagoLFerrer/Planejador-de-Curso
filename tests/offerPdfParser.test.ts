import { describe, expect, it } from "vitest";
import type { PaginaPdf, TokenPdf } from "../src/core/pdf/extractLines";
import { parseOfertaPdf } from "../src/core/pdf/offerPdfParser";
import {
  converterHorarioNumericoParaSigaa,
  decodificarHorarioSigaa,
  normalizarHorarioParaSigaa,
} from "../src/core/schedule/sigaaTime";
import type { DisciplinaMatriz } from "../src/types/curriculum";

function tk(text: string, x: number, y: number): TokenPdf {
  return { text, x, y, width: text.length * 5 };
}

function makeDisc(codigo: string, nome: string): DisciplinaMatriz {
  return {
    codigo,
    nome,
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
  };
}

describe("Conversor de horários DHH e Parser de PDFs de Oferta", () => {
  it("converte formato numérico DHH para SIGAA-UnB mantendo horários exatos", () => {
    expect(converterHorarioNumericoParaSigaa("208")).toBe("2M12");
    expect(converterHorarioNumericoParaSigaa("516")).toBe("5T45");
    expect(converterHorarioNumericoParaSigaa("308-508-608")).toBe("356M12");
    expect(converterHorarioNumericoParaSigaa("219-321-521")).toBe("2N12 35N34");
    expect(converterHorarioNumericoParaSigaa("312-512")).toBe("35M5 35T1");
    expect(converterHorarioNumericoParaSigaa("314-316-708")).toBe("7M12 3T23 3T45");

    // Todos os resultados são decodificados normalmente pelo motor de conflitos
    const slotsTarde = decodificarHorarioSigaa(converterHorarioNumericoParaSigaa("214"));
    expect(slotsTarde.map((s) => `${s.chave}:${s.inicio}-${s.fim}`)).toEqual([
      "2T2:14:00-14:55",
      "2T3:14:55-15:50",
    ]);
  });

  it("normalizarHorarioParaSigaa reconhece silenciosamente SIGAA e numérico DHH", () => {
    expect(normalizarHorarioParaSigaa("2T2345")).toBe("2T2345");
    expect(normalizarHorarioParaSigaa("2345M5 3N12")).toBe("2345M5 3N12");
    expect(normalizarHorarioParaSigaa("208-408")).toBe("24M12");
  });

  it("extrai tabela departamental com coluna CÓDIGO sem duplicar seções nem incluir verão", () => {
    const pagina1: PaginaPdf = {
      pagina: 1,
      tokens: [
        tk("LISTA DE OFERTA 2027.1", 57, 774),
        tk("Ordenada por professor", 57, 732),
        tk("PROPOSTA", 270, 701),
        tk("CÓDIGO", 56, 694),
        tk("COMPONENTE", 138, 694),
        tk("HORÁRIO", 364, 694),
        tk("DOCENTE 2026.2", 438, 694),
        tk("2027.1", 285, 687),
        // Linha 1 com código e componente colados + professor quebrado em 2 linhas
        tk("(S) Alexandre", 267, 666),
        tk("(S) Alexandre", 451, 666),
        tk("IFD0173 FISICA 1 EXPERIMENTAL", 58, 659),
        tk("4T23", 379, 659),
        tk("Costa", 288, 652),
        // Linha 2 com dois horários em linhas diferentes e professor diferente da proposta
        tk("Fábio Ferreira", 291, 532),
        tk("Antigo Prof", 452, 532),
        tk("IFD0432", 58, 520),
        tk("ESTÁGIO CURRICULAR", 140, 527),
        tk("SUPERVISIONADO", 144, 513),
        tk("23M5", 378, 525),
        tk("3N12", 378, 512),
      ],
    };

    const pagina2: PaginaPdf = {
      pagina: 2,
      tokens: [
        tk("Ordenada por disciplina", 57, 612),
        tk("CÓDIGO", 71, 560),
        tk("COMPONENTE", 165, 560),
        tk("PROPOSTA", 295, 567),
        tk("HORÁRIO DOCENTE 2026.2", 380, 560),
        // Duplicata da seção "Ordenada por disciplina" — deve ser ignorada!
        tk("IFD0173", 72, 525),
        tk("FISICA 1 EXPERIMENTAL", 143, 525),
        tk("(S) Alexandre Costa", 291, 525),
        tk("4T23", 386, 525),
        tk("LISTA DE OFERTA 2026.4 (VERÃO)", 57, 385),
        tk("IFD0171", 72, 343),
        tk("FISICA 1", 140, 343),
        tk("246M12", 386, 343),
      ],
    };

    const res = parseOfertaPdf([pagina1, pagina2], { nomeArquivo: "ifd_2027.1.pdf" });
    expect(res.periodoDetectado).toBe("2027.1");
    expect(res.turmas).toHaveLength(2);
    expect(res.turmas[0]).toMatchObject({
      codigoDisciplina: "IFD0173",
      nomeDisciplina: "FISICA 1 EXPERIMENTAL",
      professor: "(S) Alexandre Costa",
      horarioSigaa: "4T23",
      turma: "01",
      periodo: "2027.1",
      origemPdf: "ifd_2027.1.pdf",
    });
    expect(res.turmas[1]).toMatchObject({
      codigoDisciplina: "IFD0432",
      nomeDisciplina: "ESTÁGIO CURRICULAR SUPERVISIONADO",
      professor: "Fábio Ferreira",
      horarioSigaa: "23M5 3N12",
      turma: "01",
    });
  });

  it("extrai lista agrupada por professor com horários DHH, filtra Pós-Graduação e resolve códigos MAT", () => {
    const matrizDisciplinas: Record<string, DisciplinaMatriz> = {
      MAT0025: makeDisc("MAT0025", "CÁLCULO 1"),
      MAT0045: makeDisc("MAT0045", "ANÁLISE 1"),
      MAT0046: makeDisc("MAT0046", "ANÁLISE 2"),
      MAT0047: makeDisc("MAT0047", "ANÁLISE 3"),
      MAT0119: makeDisc("MAT0119", "LÓGICA MATEMÁTICA E COMPUTACIONAL"),
    };

    const pagina: PaginaPdf = {
      pagina: 1,
      tokens: [
        tk("LISTA DE OFERTA - 2027.1", 184, 779),
        tk("Departamento de Matemática - MAT", 189, 751),
        tk("ADAIL DE CASTRO CAVALHEIRO", 51, 640),
        tk("Atividade", 71, 594),
        tk("Descrição", 197, 594),
        tk("Turma", 309, 594),
        tk("Turno", 359, 594),
        tk("Horários", 414, 594),
        tk("Créditos", 475, 594),
        tk("Total", 525, 594),
        tk("Graduação", 49, 569),
        tk("CALCULO 1 TEORIA", 143, 569),
        tk("19", 317, 569),
        tk("Diurno", 358, 569),
        tk("214", 425, 569),
        tk("2", 491, 569),
        tk("Graduação", 49, 545),
        tk("ANALISE 1", 143, 545),
        tk("01", 317, 545),
        tk("Diurno", 358, 545),
        tk("208-408", 414, 545),
        tk("4", 491, 545),
        tk("ALBERTO MASAYOSHI FARIA OHASHI", 51, 451),
        tk("Atividade", 70, 405),
        tk("Descrição", 196, 405),
        tk("Turma", 309, 405),
        tk("Turno", 360, 405),
        tk("Horários", 414, 405),
        tk("Créditos", 475, 405),
        tk("Graduação", 49, 380),
        tk("LOGICA MAT E", 142, 384),
        tk("COMPUTACIONAL", 142, 374),
        tk("02", 320, 380),
        tk("Noturno", 356, 380),
        tk("321-521", 416, 380),
        tk("Pós-Graduação", 49, 355),
        tk("TOPICOS EM PROBABILIDADE", 142, 355),
        tk("-", 321, 355),
        tk("208-408", 416, 355),
      ],
    };

    const res = parseOfertaPdf([pagina], {
      disciplinasMatriz: matrizDisciplinas,
      nomeArquivo: "mat_2027.1.pdf",
    });

    expect(res.periodoDetectado).toBe("2027.1");
    expect(res.turmas).toHaveLength(3);
    expect(res.turmas[0]).toMatchObject({
      codigoDisciplina: "MAT0025",
      turma: "19 (Teoria)",
      professor: "ADAIL DE CASTRO CAVALHEIRO",
      horarioSigaa: "2T23",
    });
    expect(res.turmas[1]).toMatchObject({
      codigoDisciplina: "MAT0045",
      turma: "01",
      professor: "ADAIL DE CASTRO CAVALHEIRO",
      horarioSigaa: "24M12",
    });
    expect(res.turmas[2]).toMatchObject({
      codigoDisciplina: "MAT0119",
      turma: "02",
      professor: "ALBERTO MASAYOSHI FARIA OHASHI",
      horarioSigaa: "35N34",
    });
  });
});
