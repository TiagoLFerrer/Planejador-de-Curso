import { beforeEach, describe, expect, it } from "vitest";
import { proximoIdSemestre, usePlanStore } from "../src/store/usePlanStore";
import type { MatrizCurricular } from "../src/types/curriculum";

describe("Store do Plano Curricular (usePlanStore)", () => {
  beforeEach(() => {
    usePlanStore.getState().limparTodosOsDados();
  });

  it("gera próximos rótulos de semestre cronologicamente", () => {
    expect(proximoIdSemestre([])).toBe("2026.1");
    expect(
      proximoIdSemestre([
        { id: "2025.1", ordem: 1, status: "CONCLUIDO", disciplinas: [] },
      ])
    ).toBe("2025.2");
    expect(
      proximoIdSemestre([
        { id: "2025.2", ordem: 1, status: "CONCLUIDO", disciplinas: [] },
      ])
    ).toBe("2026.1");
  });

  it("adiciona, reordena, move disciplinas e remove semestres mantendo ordem consistente", () => {
    const store = usePlanStore.getState();
    const s1 = store.adicionarSemestre({ id: "2025.1", status: "CONCLUIDO" });
    const s2 = store.adicionarSemestre({ id: "2025.2", status: "EM_CURSO" });

    store.adicionarDisciplinaNoSemestre(s1, {
      codigo: "cic0004",
      creditos: 6,
      mencao: "SS",
    });

    let semestres = usePlanStore.getState().semestres;
    expect(semestres).toHaveLength(2);
    expect(semestres[0].disciplinas[0].codigo).toBe("CIC0004");

    const itemId = semestres[0].disciplinas[0].id;
    store.moverDisciplinaEntreSemestres(s1, s2, itemId);
    semestres = usePlanStore.getState().semestres;
    expect(semestres[0].disciplinas).toHaveLength(0);
    expect(semestres[1].disciplinas).toHaveLength(1);

    store.reordenarSemestres(1, 0);
    semestres = usePlanStore.getState().semestres;
    expect(semestres[0].id).toBe("2025.2");
    expect(semestres[0].ordem).toBe(1);
    expect(semestres[1].ordem).toBe(2);

    store.removerSemestre("2025.1");
    semestres = usePlanStore.getState().semestres;
    expect(semestres).toHaveLength(1);
    expect(semestres[0].ordem).toBe(1);
  });

  it("preenche com fluxo oficial respeitando omissão de extensão e estágio", () => {
    const matrizMock: MatrizCurricular = {
      codigoCurso: "414599",
      codigoMatriz: "1856/4",
      nomeCurso: "CIÊNCIA DA COMPUTAÇÃO",
      matrizDescricao: "Teste",
      anoVigor: 2026,
      periodoEntradaVigor: "2026.2",
      ativa: true,
      cargaHorariaTotalMinima: 3210,
      creditosObrigatorios: 10,
      creditosOptativosMinimos: 0,
      creditosComplementaresMinimos: 0,
      creditosModuloLivreMinimos: 0,
      creditosExtensaoMinimos: 4,
      cargaHorariaMinPeriodo: 240,
      cargaHorariaMaxPeriodo: 450,
      prazoMinimo: 8,
      prazoMedio: 9,
      prazoMaximo: 16,
      maxSemestresFluxo: 2,
      disciplinas: {
        CIC0004: {
          codigo: "CIC0004",
          nome: "APC",
          creditos: 6,
          cargaHoraria: 90,
          natureza: "OBRIGATORIA",
          semestreSugerido: 1,
          isExtensao: false,
          isEstagio: false,
          chExtensionista: 0,
          preRequisitos: null,
          coRequisitos: [],
          equivalencias: null,
        },
        CIC0256: {
          codigo: "CIC0256",
          nome: "EXTENSÃO A",
          creditos: 4,
          cargaHoraria: 60,
          natureza: "OBRIGATORIA",
          semestreSugerido: 2,
          isExtensao: true,
          isEstagio: false,
          chExtensionista: 60,
          preRequisitos: null,
          coRequisitos: [],
          equivalencias: null,
        },
      },
      atualizadoEm: "2026-12-10T00:00:00Z",
    };

    const store = usePlanStore.getState();
    store.atualizarConfiguracao({ omitirExtensao: true });
    store.preencherComFluxoOficial(matrizMock, 2026, 1);

    const semestres = usePlanStore.getState().semestres;
    expect(semestres).toHaveLength(1);
    expect(semestres[0].disciplinas.map((d) => d.codigo)).toEqual(["CIC0004"]);
  });

  it("exporta e importa JSON válido e rejeita payload corrompido", () => {
    const store = usePlanStore.getState();
    store.selecionarCurso("414599");
    store.adicionarSemestre({ id: "2026.1", status: "EM_CURSO" });
    store.adicionarAtividadeExtra({
      tipo: "MONITORIA",
      titulo: "Monitoria ED",
      semestreId: "2026.1",
      creditos: 2,
      cargaHoraria: 30,
      incideEm: "MODULO_LIVRE",
    });

    const exported = usePlanStore.getState().exportarPlanoJson();
    usePlanStore.getState().limparTodosOsDados();
    expect(usePlanStore.getState().semestres).toHaveLength(0);

    const resOk = usePlanStore.getState().importarPlanoJson(exported);
    expect(resOk).toEqual({ ok: true });
    expect(usePlanStore.getState().codigoCurso).toBe("414599");
    expect(usePlanStore.getState().atividadesExtras).toHaveLength(1);

    const resErr = usePlanStore.getState().importarPlanoJson("{invalido");
    expect(resErr.ok).toBe(false);
  });

  it("bloqueia edições em semestres travados e trava semestres concluídos após importar histórico", () => {
    const store = usePlanStore.getState();
    store.aplicarImportacaoPdf({
      disciplinas: [
        {
          idTemp: "tmp1",
          semestreId: "2025.1",
          codigo: "CIC0004",
          nome: "APC",
          creditos: 6,
          cargaHoraria: 90,
          mencao: "SS",
          categoriaAlvo: "OBRIGATORIA",
          selecionada: true,
        },
        {
          idTemp: "tmp2",
          semestreId: "2026.1",
          codigo: "CIC0090",
          nome: "ED",
          creditos: 4,
          cargaHoraria: 60,
          mencao: "MATR",
          categoriaAlvo: "OBRIGATORIA",
          selecionada: true,
        },
      ],
      atividadesExtras: [],
      modo: "SUBSTITUIR",
    });

    let semestres = usePlanStore.getState().semestres;
    expect(semestres[0].id).toBe("2025.1");
    expect(semestres[0].status).toBe("CONCLUIDO");
    expect(semestres[0].bloqueado).toBe(true);
    expect(semestres[1].id).toBe("2026.1");
    expect(semestres[1].status).toBe("EM_CURSO");
    expect(semestres[1].bloqueado).toBe(false);

    // Tentativas de edição no semestre bloqueado devem ser ignoradas
    const discId = semestres[0].disciplinas[0].id;
    store.adicionarDisciplinaNoSemestre("2025.1", {
      codigo: "MAT0025",
      creditos: 6,
      mencao: "APR",
    });
    store.removerDisciplinaDoSemestre("2025.1", discId);
    store.moverDisciplinaEntreSemestres("2025.1", "2026.1", discId);
    store.removerSemestre("2025.1");

    semestres = usePlanStore.getState().semestres;
    expect(semestres[0].disciplinas).toHaveLength(1);
    expect(semestres[0].disciplinas[0].codigo).toBe("CIC0004");

    // Após desbloquear, a remoção passa a funcionar
    store.alternarBloqueioSemestre("2025.1");
    expect(usePlanStore.getState().semestres[0].bloqueado).toBe(false);
    store.removerDisciplinaDoSemestre("2025.1", discId);
    expect(usePlanStore.getState().semestres[0].disciplinas).toHaveLength(0);
  });

  it("gerencia múltiplos cenários de fluxograma com isolamento e exportação/importação", () => {
    const store = usePlanStore.getState();
    store.limparTodosOsDados();

    expect(usePlanStore.getState().cenarioAtivoId).toBe("principal");
    expect(usePlanStore.getState().cenarios).toHaveLength(1);
    expect(usePlanStore.getState().cenarios?.[0]?.nome).toBe("Plano Principal");

    // Cria semestre no plano principal
    store.adicionarSemestre({ id: "2025.1" });
    expect(usePlanStore.getState().semestres).toHaveLength(1);

    // Duplica o cenário atual
    const idDuplicado = store.criarCenario("Plano B", { duplicarAtual: true });
    expect(usePlanStore.getState().cenarioAtivoId).toBe(idDuplicado);
    expect(usePlanStore.getState().cenarios).toHaveLength(2);
    expect(usePlanStore.getState().semestres).toHaveLength(1);

    // Altera apenas o cenário duplicado e verifica isolamento ao voltar ao principal
    store.adicionarSemestre({ id: "2025.2" });
    expect(usePlanStore.getState().semestres).toHaveLength(2);

    store.selecionarCenario("principal");
    expect(usePlanStore.getState().cenarioAtivoId).toBe("principal");
    expect(usePlanStore.getState().semestres).toHaveLength(1);

    // Cria cenário em branco
    const idBranco = store.criarCenario("Do Zero", { duplicarAtual: false });
    expect(usePlanStore.getState().cenarioAtivoId).toBe(idBranco);
    expect(usePlanStore.getState().semestres).toHaveLength(0);

    // Renomeia cenário
    store.renomearCenario(idBranco, "Plano Alternativo");
    expect(
      usePlanStore.getState().cenarios?.find((c) => c.id === idBranco)?.nome
    ).toBe("Plano Alternativo");

    // Exporta e reimporta preservando múltiplos cenários
    const jsonExportado = store.exportarPlanoJson();
    store.limparTodosOsDados();
    expect(usePlanStore.getState().cenarios).toHaveLength(1);

    store.importarPlanoJson(jsonExportado);
    expect(usePlanStore.getState().cenarios).toHaveLength(3);

    // Remove cenários até sobrar 1; o último não pode ser removido
    store.removerCenario(idBranco);
    store.removerCenario(idDuplicado);
    expect(usePlanStore.getState().cenarios).toHaveLength(1);
    store.removerCenario("principal");
    expect(usePlanStore.getState().cenarios).toHaveLength(1);
  });

  it("permite adicionar matéria avulsa sem código e atualizar/limpar equivalências manuais", () => {
    const store = usePlanStore.getState();
    store.limparTodosOsDados();

    const semId = store.adicionarSemestre({ id: "2026.1", status: "CONCLUIDO" });
    store.adicionarDisciplinaNoSemestre(semId, {
      codigo: "",
      nomeManual: "Disciplina Externa de Aproveitamento",
      creditos: 4,
      mencao: "APR",
      categoriaAlvo: "OBRIGATORIA",
      equivalenciasManuais: [" mat0025 ", "MAT0025", "cic0004"],
    });

    let item = usePlanStore.getState().semestres[0].disciplinas[0];
    expect(item.codigo).toBe("");
    expect(item.nomeManual).toBe("Disciplina Externa de Aproveitamento");
    expect(item.equivalenciasManuais).toEqual(["MAT0025", "CIC0004"]);

    store.atualizarDisciplinaNoSemestre(semId, item.id, {
      codigo: "EXT0001",
      equivalenciasManuais: ["mat0026"],
    });
    item = usePlanStore.getState().semestres[0].disciplinas[0];
    expect(item.codigo).toBe("EXT0001");
    expect(item.equivalenciasManuais).toEqual(["MAT0026"]);

    // Limpar código e remover equivalências
    store.atualizarDisciplinaNoSemestre(semId, item.id, {
      codigo: "",
      equivalenciasManuais: [],
    });
    item = usePlanStore.getState().semestres[0].disciplinas[0];
    expect(item.codigo).toBe("");
    expect(item.equivalenciasManuais).toBeUndefined();
  });
});
