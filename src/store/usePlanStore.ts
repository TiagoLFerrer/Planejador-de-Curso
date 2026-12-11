import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { estaOmitida } from "../core/curriculum/graph";
import type {
  AtividadeExtraidaPdf,
  DisciplinaExtraidaPdf,
} from "../core/pdf/sigaaPdfParser";
import type {
  AtividadeExtracurricular,
  CenarioFluxograma,
  ConfiguracaoOtimizacao,
  DisciplinaNoSemestre,
  EstadoPlanoUsuario,
  MatrizCurricular,
  SemestreUsuario,
} from "../types/curriculum";

export const PLAN_STORAGE_KEY = "unb-grade-planner:v1";

export const DEFAULT_CONFIGURACAO: ConfiguracaoOtimizacao = {
  omitirExtensao: false,
  omitirEstagio: false,
  codigosOmitidosManualmente: [],
  considerarEmCursoComoAprovadas: true,
  mostrarMencoes: false,
  objetivo: "MINIMIZAR_SEMESTRES",
  minCreditosPorSemestre: 12,
  maxCreditosPorSemestre: 24,
};

function createSafeStorage(): StateStorage {
  const memoryFallback = new Map<string, string>();
  return {
    getItem: (name) => {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(name);
      }
      return memoryFallback.get(name) ?? null;
    },
    setItem: (name, value) => {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(name, value);
        return;
      }
      memoryFallback.set(name, value);
    },
    removeItem: (name) => {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(name);
        return;
      }
      memoryFallback.delete(name);
    },
  };
}

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizarEquivalenciasManuais(lista?: string[]): string[] | undefined {
  if (!lista || lista.length === 0) {
    return undefined;
  }
  const unicas = Array.from(
    new Set(lista.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  return unicas.length > 0 ? unicas : undefined;
}

/**
 * Sugere o próximo rótulo de semestre letivo da UnB (`YYYY.1` -> `YYYY.2` -> `(YYYY+1).1`).
 */
export function proximoIdSemestre(semestres: SemestreUsuario[]): string {
  if (semestres.length === 0) {
    return "2026.1";
  }
  const ultimo = semestres[semestres.length - 1].id;
  const match = ultimo.match(/^(\d{4})\.(\d+)$/);
  if (!match) {
    return `Semestre ${semestres.length + 1}`;
  }
  const ano = Number(match[1]);
  const periodo = Number(match[2]);
  if (periodo === 1) {
    return `${ano}.2`;
  }
  return `${ano + 1}.1`;
}

function reindexarSemestres(semestres: SemestreUsuario[]): SemestreUsuario[] {
  return semestres.map((sem, index) => ({
    ...sem,
    ordem: index + 1,
  }));
}

function chaveCronologicaSemestre(id: string): [number, number, string] {
  const m = id.match(/^(\d{4})[./](\d+)/);
  if (m) {
    return [Number(m[1]), Number(m[2]), id];
  }
  if (id.toLowerCase().includes("aproveitamento")) {
    return [0, 0, id];
  }
  return [9999, 0, id];
}

function ordenarSemestresCronologicamente(semestres: SemestreUsuario[]): SemestreUsuario[] {
  const copia = [...semestres].sort((a, b) => {
    const [anoA, perA, strA] = chaveCronologicaSemestre(a.id);
    const [anoB, perB, strB] = chaveCronologicaSemestre(b.id);
    if (anoA !== anoB) return anoA - anoB;
    if (perA !== perB) return perA - perB;
    return strA.localeCompare(strB);
  });
  return reindexarSemestres(copia);
}

function inferirStatusSemestre(disciplinas: DisciplinaNoSemestre[]): SemestreUsuario["status"] {
  if (disciplinas.length === 0) {
    return "PLANEJADO";
  }
  if (disciplinas.some((d) => d.mencao === "MATR")) {
    return "EM_CURSO";
  }
  if (disciplinas.every((d) => d.mencao === "PLANEJADA")) {
    return "PLANEJADO";
  }
  return "CONCLUIDO";
}

export interface PlanActions {
  selecionarCurso: (codigoCurso: string | null) => void;
  selecionarMatriz: (codigoMatriz: string | null) => void;
  adicionarSemestre: (dados?: { id?: string; status?: SemestreUsuario["status"] }) => string;
  atualizarSemestre: (
    semestreId: string,
    patch: Partial<
      Pick<SemestreUsuario, "id" | "status" | "limiteMaxCreditos" | "bloqueado">
    >
  ) => void;
  alternarBloqueioSemestre: (semestreId: string) => void;
  removerSemestre: (semestreId: string) => void;
  reordenarSemestres: (fromIndex: number, toIndex: number) => void;
  adicionarDisciplinaNoSemestre: (
    semestreId: string,
    entrada: Omit<DisciplinaNoSemestre, "id">
  ) => void;
  atualizarDisciplinaNoSemestre: (
    semestreId: string,
    itemId: string,
    patch: Partial<DisciplinaNoSemestre>
  ) => void;
  moverDisciplinaEntreSemestres: (
    origemSemestreId: string,
    destinoSemestreId: string,
    itemId: string
  ) => void;
  removerDisciplinaDoSemestre: (semestreId: string, itemId: string) => void;
  preencherComFluxoOficial: (
    matriz: MatrizCurricular,
    anoInicial?: number,
    periodoInicial?: 1 | 2
  ) => void;
  atualizarConfiguracao: (patch: Partial<ConfiguracaoOtimizacao>) => void;
  alternarOmissaoManual: (codigo: string) => void;
  adicionarAtividadeExtra: (entrada: Omit<AtividadeExtracurricular, "id">) => void;
  removerAtividadeExtra: (id: string) => void;
  aplicarImportacaoPdf: (payload: {
    codigoCurso?: string | null;
    codigoMatriz?: string | null;
    disciplinas: DisciplinaExtraidaPdf[];
    atividadesExtras: AtividadeExtraidaPdf[];
    modo: "SUBSTITUIR" | "MESCLAR";
  }) => void;
  aplicarTrajetoriaOtimizada: (semestresFuturos: SemestreUsuario[]) => void;
  aplicarGradeProximoSemestre: (
    periodo: string,
    disciplinas: Omit<DisciplinaNoSemestre, "id">[]
  ) => string;
  selecionarCenario: (cenarioId: string) => void;
  criarCenario: (nome?: string, opcoes?: { duplicarAtual?: boolean }) => string;
  renomearCenario: (cenarioId: string, novoNome: string) => void;
  removerCenario: (cenarioId: string) => void;
  exportarPlanoJson: () => string;
  importarPlanoJson: (rawJson: string) => { ok: true } | { ok: false; erro: string };
  limparTodosOsDados: () => void;
}

export type PlanStore = EstadoPlanoUsuario & PlanActions;

const CENARIO_PRINCIPAL_ID = "principal";

function clonarCenarioDados(
  semestres: SemestreUsuario[],
  atividadesExtras: AtividadeExtracurricular[]
): { semestres: SemestreUsuario[]; atividadesExtras: AtividadeExtracurricular[] } {
  return {
    semestres: semestres.map((s) => ({
      ...s,
      disciplinas: s.disciplinas.map((d) => ({ ...d })),
    })),
    atividadesExtras: atividadesExtras.map((a) => ({ ...a })),
  };
}

function garantirCenariosSincronizados(state: Pick<
  EstadoPlanoUsuario,
  "semestres" | "atividadesExtras" | "cenarios" | "cenarioAtivoId"
>): { cenarios: CenarioFluxograma[]; cenarioAtivoId: string } {
  const baseCenarios =
    state.cenarios && state.cenarios.length > 0
      ? state.cenarios
      : [
          {
            id: CENARIO_PRINCIPAL_ID,
            nome: "Plano Principal",
            ...clonarCenarioDados(state.semestres, state.atividadesExtras),
          },
        ];

  const ativoExiste =
    state.cenarioAtivoId && baseCenarios.some((c) => c.id === state.cenarioAtivoId);
  const cenarioAtivoId = ativoExiste ? state.cenarioAtivoId! : baseCenarios[0].id;

  const sincronizados = baseCenarios.map((cen) =>
    cen.id === cenarioAtivoId
      ? {
          ...cen,
          ...clonarCenarioDados(state.semestres, state.atividadesExtras),
        }
      : cen
  );

  return { cenarios: sincronizados, cenarioAtivoId };
}

const INITIAL_DATA: EstadoPlanoUsuario = {
  versaoSchema: 1,
  codigoCurso: null,
  codigoMatriz: null,
  semestres: [],
  atividadesExtras: [],
  configuracao: { ...DEFAULT_CONFIGURACAO },
  cenarioAtivoId: CENARIO_PRINCIPAL_ID,
  cenarios: [
    {
      id: CENARIO_PRINCIPAL_ID,
      nome: "Plano Principal",
      semestres: [],
      atividadesExtras: [],
    },
  ],
};

export const usePlanStore = create<PlanStore>()(
  persist(
    (set, get) => ({
      ...INITIAL_DATA,

      selecionarCurso: (codigoCurso) =>
        set((state) => ({
          codigoCurso,
          codigoMatriz: state.codigoCurso === codigoCurso ? state.codigoMatriz : null,
        })),

      selecionarMatriz: (codigoMatriz) => set({ codigoMatriz }),

      adicionarSemestre: (dados) => {
        const atual = get().semestres;
        let novoId = dados?.id?.trim() || proximoIdSemestre(atual);
        if (atual.some((s) => s.id === novoId)) {
          let sufixo = 2;
          while (atual.some((s) => s.id === `${novoId} (${sufixo})`)) {
            sufixo += 1;
          }
          novoId = `${novoId} (${sufixo})`;
        }

        const novo: SemestreUsuario = {
          id: novoId,
          ordem: atual.length + 1,
          status: dados?.status ?? (atual.length === 0 ? "EM_CURSO" : "PLANEJADO"),
          disciplinas: [],
        };

        set({ semestres: reindexarSemestres([...atual, novo]) });
        return novoId;
      },

      atualizarSemestre: (semestreId, patch) =>
        set((state) => {
          const alvo = state.semestres.find((s) => s.id === semestreId);
          if (!alvo) {
            return state;
          }
          const somenteBloqueio =
            patch.bloqueado !== undefined &&
            patch.id === undefined &&
            patch.status === undefined &&
            patch.limiteMaxCreditos === undefined;

          if (alvo.bloqueado && !somenteBloqueio && patch.bloqueado !== false) {
            return state;
          }

          const proximoId = patch.id?.trim();
          if (
            proximoId &&
            proximoId !== semestreId &&
            state.semestres.some((s) => s.id === proximoId)
          ) {
            return state;
          }
          return {
            semestres: state.semestres.map((sem) =>
              sem.id === semestreId
                ? {
                    ...sem,
                    ...patch,
                    id: proximoId || sem.id,
                  }
                : sem
            ),
            atividadesExtras:
              proximoId && proximoId !== semestreId
                ? state.atividadesExtras.map((extra) =>
                    extra.semestreId === semestreId ? { ...extra, semestreId: proximoId } : extra
                  )
                : state.atividadesExtras,
          };
        }),

      alternarBloqueioSemestre: (semestreId) =>
        set((state) => ({
          semestres: state.semestres.map((sem) =>
            sem.id === semestreId ? { ...sem, bloqueado: !sem.bloqueado } : sem
          ),
        })),

      removerSemestre: (semestreId) =>
        set((state) => {
          const alvo = state.semestres.find((s) => s.id === semestreId);
          if (alvo?.bloqueado) {
            return state;
          }
          return {
            semestres: reindexarSemestres(state.semestres.filter((s) => s.id !== semestreId)),
          };
        }),

      reordenarSemestres: (fromIndex, toIndex) =>
        set((state) => {
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= state.semestres.length ||
            toIndex >= state.semestres.length ||
            fromIndex === toIndex
          ) {
            return state;
          }
          const copia = [...state.semestres];
          const [movido] = copia.splice(fromIndex, 1);
          copia.splice(toIndex, 0, movido);
          return { semestres: reindexarSemestres(copia) };
        }),

      adicionarDisciplinaNoSemestre: (semestreId, entrada) =>
        set((state) => {
          const alvo = state.semestres.find((s) => s.id === semestreId);
          if (!alvo || alvo.bloqueado) {
            return state;
          }
          return {
            semestres: state.semestres.map((sem) =>
              sem.id === semestreId
                ? {
                    ...sem,
                    disciplinas: [
                      ...sem.disciplinas,
                      {
                        ...entrada,
                        codigo: (entrada.codigo ?? "").toUpperCase().trim(),
                        equivalenciasManuais: normalizarEquivalenciasManuais(
                          entrada.equivalenciasManuais
                        ),
                        id: generateId("disc"),
                      },
                    ],
                  }
                : sem
            ),
          };
        }),

      atualizarDisciplinaNoSemestre: (semestreId, itemId, patch) =>
        set((state) => {
          const alvo = state.semestres.find((s) => s.id === semestreId);
          if (!alvo || alvo.bloqueado) {
            return state;
          }
          return {
            semestres: state.semestres.map((sem) =>
              sem.id === semestreId
                ? {
                    ...sem,
                    disciplinas: sem.disciplinas.map((item) =>
                      item.id === itemId
                        ? {
                            ...item,
                            ...patch,
                            codigo:
                              patch.codigo !== undefined
                                ? patch.codigo.toUpperCase().trim()
                                : item.codigo,
                            equivalenciasManuais:
                              patch.equivalenciasManuais !== undefined
                                ? normalizarEquivalenciasManuais(
                                    patch.equivalenciasManuais
                                  )
                                : item.equivalenciasManuais,
                          }
                        : item
                    ),
                  }
                : sem
            ),
          };
        }),

      moverDisciplinaEntreSemestres: (origemSemestreId, destinoSemestreId, itemId) =>
        set((state) => {
          if (origemSemestreId === destinoSemestreId) {
            return state;
          }
          const origem = state.semestres.find((s) => s.id === origemSemestreId);
          const destino = state.semestres.find((s) => s.id === destinoSemestreId);
          if (!origem || !destino || origem.bloqueado || destino.bloqueado) {
            return state;
          }
          const item = origem.disciplinas.find((d) => d.id === itemId);
          if (!item) {
            return state;
          }
          return {
            semestres: state.semestres.map((sem) => {
              if (sem.id === origemSemestreId) {
                return {
                  ...sem,
                  disciplinas: sem.disciplinas.filter((d) => d.id !== itemId),
                };
              }
              if (sem.id === destinoSemestreId) {
                return {
                  ...sem,
                  disciplinas: [...sem.disciplinas, item],
                };
              }
              return sem;
            }),
          };
        }),

      removerDisciplinaDoSemestre: (semestreId, itemId) =>
        set((state) => {
          const alvo = state.semestres.find((s) => s.id === semestreId);
          if (!alvo || alvo.bloqueado) {
            return state;
          }
          return {
            semestres: state.semestres.map((sem) =>
              sem.id === semestreId
                ? {
                    ...sem,
                    disciplinas: sem.disciplinas.filter((item) => item.id !== itemId),
                  }
                : sem
            ),
          };
        }),

      preencherComFluxoOficial: (matriz, anoInicial = 2026, periodoInicial = 1) =>
        set((state) => {
          const porNivel = new Map<number, DisciplinaNoSemestre[]>();
          for (const disc of Object.values(matriz.disciplinas)) {
            if (disc.natureza !== "OBRIGATORIA") {
              continue;
            }
            if (estaOmitida(disc, state.configuracao)) {
              continue;
            }
            const nivel = disc.semestreSugerido ?? 1;
            const lista = porNivel.get(nivel) ?? [];
            lista.push({
              id: generateId("disc"),
              codigo: disc.codigo,
              creditos: disc.creditos,
              mencao: "PLANEJADA",
              categoriaAlvo: disc.isExtensao ? "EXTENSAO" : "OBRIGATORIA",
            });
            porNivel.set(nivel, lista);
          }

          const niveis = Array.from(porNivel.keys()).sort((a, b) => a - b);
          let ano = anoInicial;
          let periodo = periodoInicial;
          const novosSemestres: SemestreUsuario[] = niveis.map((nivel, idx) => {
            const id = `${ano}.${periodo}`;
            if (periodo === 1) {
              periodo = 2;
            } else {
              periodo = 1;
              ano += 1;
            }
            return {
              id,
              ordem: idx + 1,
              status: "PLANEJADO",
              disciplinas: (porNivel.get(nivel) ?? []).sort((a, b) =>
                a.codigo.localeCompare(b.codigo)
              ),
            };
          });

          return {
            codigoCurso: matriz.codigoCurso,
            codigoMatriz: matriz.codigoMatriz,
            semestres: novosSemestres,
          };
        }),

      atualizarConfiguracao: (patch) =>
        set((state) => ({
          configuracao: {
            ...state.configuracao,
            ...patch,
          },
        })),

      alternarOmissaoManual: (codigo) =>
        set((state) => {
          const upper = codigo.toUpperCase();
          const atual = state.configuracao.codigosOmitidosManualmente.map((c) => c.toUpperCase());
          const existe = atual.includes(upper);
          return {
            configuracao: {
              ...state.configuracao,
              codigosOmitidosManualmente: existe
                ? atual.filter((c) => c !== upper)
                : [...atual, upper],
            },
          };
        }),

      adicionarAtividadeExtra: (entrada) =>
        set((state) => ({
          atividadesExtras: [
            ...state.atividadesExtras,
            {
              ...entrada,
              id: generateId("extra"),
            },
          ],
        })),

      removerAtividadeExtra: (id) =>
        set((state) => ({
          atividadesExtras: state.atividadesExtras.filter((a) => a.id !== id),
        })),

      aplicarImportacaoPdf: ({
        codigoCurso,
        codigoMatriz,
        disciplinas,
        atividadesExtras,
        modo,
      }) =>
        set((state) => {
          const selecionadas = disciplinas.filter((d) => d.selecionada);
          const extrasSelecionadas = atividadesExtras.filter((e) => e.selecionada);

          const agrupadas = new Map<string, DisciplinaNoSemestre[]>();
          for (const d of selecionadas) {
            const lista = agrupadas.get(d.semestreId) ?? [];
            lista.push({
              id: generateId("disc"),
              codigo: d.codigo.toUpperCase().trim(),
              nomeManual: d.nome || undefined,
              creditos: d.creditos,
              mencao: d.mencao,
              horarioSigaa: d.horarioSigaa?.trim() || undefined,
              turma: d.turma?.trim() || undefined,
              categoriaAlvo: d.categoriaAlvo,
            });
            agrupadas.set(d.semestreId, lista);
          }

          let proximosSemestres: SemestreUsuario[];

          if (modo === "SUBSTITUIR") {
            proximosSemestres = Array.from(agrupadas.entries()).map(([semId, itens]) => {
              const statusInferido = inferirStatusSemestre(itens);
              return {
                id: semId,
                ordem: 1,
                status: statusInferido,
                bloqueado: statusInferido === "CONCLUIDO",
                disciplinas: itens,
              };
            });
          } else {
            const mapaAtual = new Map<string, SemestreUsuario>(
              state.semestres.map((s) => [
                s.id,
                { ...s, disciplinas: s.disciplinas.map((d) => ({ ...d })) },
              ])
            );

            for (const [semId, novas] of agrupadas.entries()) {
              const existente = mapaAtual.get(semId);
              if (!existente) {
                const statusInferido = inferirStatusSemestre(novas);
                mapaAtual.set(semId, {
                  id: semId,
                  ordem: 1,
                  status: statusInferido,
                  bloqueado: statusInferido === "CONCLUIDO",
                  disciplinas: novas,
                });
                continue;
              }

              for (const nova of novas) {
                const alvo = existente.disciplinas.find(
                  (d) =>
                    d.codigo.toUpperCase() === nova.codigo.toUpperCase() &&
                    (d.mencao === nova.mencao ||
                      nova.mencao === "MATR" ||
                      d.mencao === "MATR" ||
                      d.mencao === "PLANEJADA" ||
                      d.mencao === "APR")
                );
                if (alvo) {
                  alvo.horarioSigaa = nova.horarioSigaa ?? alvo.horarioSigaa;
                  alvo.turma = nova.turma ?? alvo.turma;
                  const ehStatusProvisorio =
                    alvo.mencao === "MATR" ||
                    alvo.mencao === "PLANEJADA" ||
                    alvo.mencao === "APR";
                  if (nova.mencao !== "MATR" || ehStatusProvisorio) {
                    alvo.mencao = nova.mencao;
                  }
                  if (nova.creditos > 0) {
                    alvo.creditos = nova.creditos;
                  }
                } else {
                  existente.disciplinas.push(nova);
                }
              }
              existente.status = inferirStatusSemestre(existente.disciplinas);
              if (existente.status === "CONCLUIDO" && existente.bloqueado === undefined) {
                existente.bloqueado = true;
              }
            }

            proximosSemestres = Array.from(mapaAtual.values());
          }

          const extrasAtuais = [...state.atividadesExtras];
          for (const extra of extrasSelecionadas) {
            const jaExiste = extrasAtuais.some(
              (e) =>
                e.semestreId === extra.semestreId &&
                e.titulo.toLowerCase() === extra.titulo.toLowerCase()
            );
            if (!jaExiste) {
              extrasAtuais.push({
                id: generateId("extra"),
                tipo: extra.tipo,
                titulo: extra.titulo,
                semestreId: extra.semestreId,
                creditos: extra.creditos,
                cargaHoraria: extra.cargaHoraria,
                incideEm: extra.incideEm,
              });
            }
          }

          return {
            codigoCurso: codigoCurso !== undefined ? codigoCurso : state.codigoCurso,
            codigoMatriz:
              codigoMatriz !== undefined
                ? codigoMatriz
                : codigoCurso && codigoCurso !== state.codigoCurso
                  ? null
                  : state.codigoMatriz,
            semestres: ordenarSemestresCronologicamente(proximosSemestres),
            atividadesExtras: extrasAtuais,
          };
        }),

      aplicarTrajetoriaOtimizada: (semestresFuturos) =>
        set((state) => {
          const base = state.semestres.filter((s) => s.status !== "PLANEJADO" || s.bloqueado);
          const futuros = semestresFuturos.map((s) => ({
            ...s,
            status: "PLANEJADO" as const,
            bloqueado: false,
            disciplinas: s.disciplinas.map((d) => ({
              ...d,
              id: generateId("disc"),
            })),
          }));
          return {
            semestres: ordenarSemestresCronologicamente([...base, ...futuros]),
          };
        }),

      aplicarGradeProximoSemestre: (periodo, disciplinas) => {
        const periodoLimpo = periodo.trim().replace("/", ".") || proximoIdSemestre(get().semestres);
        const itens: DisciplinaNoSemestre[] = disciplinas.map((d) => ({
          ...d,
          codigo: d.codigo.toUpperCase().trim(),
          id: generateId("disc"),
        }));

        set((state) => {
          const idxExistente = state.semestres.findIndex((s) => s.id === periodoLimpo);
          let proximos: SemestreUsuario[];

          if (idxExistente >= 0) {
            proximos = state.semestres.map((sem, idx) =>
              idx === idxExistente
                ? {
                    ...sem,
                    status: sem.status === "CONCLUIDO" ? "PLANEJADO" : sem.status,
                    disciplinas: itens,
                  }
                : sem
            );
          } else {
            proximos = [
              ...state.semestres,
              {
                id: periodoLimpo,
                ordem: state.semestres.length + 1,
                status: "PLANEJADO",
                disciplinas: itens,
              },
            ];
          }

          return {
            semestres: ordenarSemestresCronologicamente(proximos),
          };
        });

        return periodoLimpo;
      },

      selecionarCenario: (cenarioId) =>
        set((state) => {
          const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados(state);
          if (cenarioId === cenarioAtivoId) {
            return { cenarios, cenarioAtivoId };
          }
          const destino = cenarios.find((c) => c.id === cenarioId);
          if (!destino) {
            return { cenarios, cenarioAtivoId };
          }
          const dadosDestino = clonarCenarioDados(
            destino.semestres,
            destino.atividadesExtras
          );
          return {
            cenarios,
            cenarioAtivoId: destino.id,
            semestres: reindexarSemestres(dadosDestino.semestres),
            atividadesExtras: dadosDestino.atividadesExtras,
          };
        }),

      criarCenario: (nome, opcoes) => {
        const state = get();
        const { cenarios } = garantirCenariosSincronizados(state);
        const novoId = generateId("flux");
        const nomeLimpo =
          nome?.trim() || `Alternativo ${cenarios.length}`;
        const duplicar = opcoes?.duplicarAtual ?? false;

        const novosSemestres: SemestreUsuario[] = duplicar
          ? state.semestres.map((s) => ({
              ...s,
              disciplinas: s.disciplinas.map((d) => ({
                ...d,
                id: generateId("disc"),
              })),
            }))
          : [];

        const novasExtras: AtividadeExtracurricular[] = duplicar
          ? state.atividadesExtras.map((e) => ({
              ...e,
              id: generateId("extra"),
            }))
          : [];

        const novoCenario: CenarioFluxograma = {
          id: novoId,
          nome: nomeLimpo,
          ...clonarCenarioDados(novosSemestres, novasExtras),
        };

        set({
          cenarios: [...cenarios, novoCenario],
          cenarioAtivoId: novoId,
          semestres: reindexarSemestres(novosSemestres),
          atividadesExtras: novasExtras,
        });
        return novoId;
      },

      renomearCenario: (cenarioId, novoNome) =>
        set((state) => {
          const limpo = novoNome.trim();
          if (!limpo) return state;
          const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados(state);
          return {
            cenarioAtivoId,
            cenarios: cenarios.map((c) =>
              c.id === cenarioId ? { ...c, nome: limpo } : c
            ),
          };
        }),

      removerCenario: (cenarioId) =>
        set((state) => {
          const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados(state);
          if (cenarios.length <= 1) {
            return state;
          }
          const restantes = cenarios.filter((c) => c.id !== cenarioId);
          if (restantes.length === cenarios.length) {
            return state;
          }
          if (cenarioId !== cenarioAtivoId) {
            return { cenarios: restantes, cenarioAtivoId };
          }
          const proximo = restantes[0];
          const dadosProximo = clonarCenarioDados(
            proximo.semestres,
            proximo.atividadesExtras
          );
          return {
            cenarios: restantes,
            cenarioAtivoId: proximo.id,
            semestres: reindexarSemestres(dadosProximo.semestres),
            atividadesExtras: dadosProximo.atividadesExtras,
          };
        }),

      exportarPlanoJson: () => {
        const s = get();
        const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados(s);
        const snapshot: EstadoPlanoUsuario = {
          versaoSchema: s.versaoSchema,
          codigoCurso: s.codigoCurso,
          codigoMatriz: s.codigoMatriz,
          semestres: s.semestres,
          atividadesExtras: s.atividadesExtras,
          configuracao: s.configuracao,
          cenarios,
          cenarioAtivoId,
        };
        return JSON.stringify(snapshot, null, 2);
      },

      importarPlanoJson: (rawJson) => {
        try {
          const parsed = JSON.parse(rawJson) as Partial<EstadoPlanoUsuario>;
          if (!parsed || typeof parsed !== "object") {
            return { ok: false, erro: "O arquivo JSON não contém um objeto de plano válido." };
          }
          if (!Array.isArray(parsed.semestres)) {
            return { ok: false, erro: "Campo obrigatório 'semestres' ausente ou inválido." };
          }
          if (!parsed.configuracao || typeof parsed.configuracao !== "object") {
            return { ok: false, erro: "Campo obrigatório 'configuracao' ausente ou inválido." };
          }

          const semestresLimpos = reindexarSemestres(parsed.semestres);
          const extrasLimpos = Array.isArray(parsed.atividadesExtras)
            ? parsed.atividadesExtras
            : [];
          const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados({
            semestres: semestresLimpos,
            atividadesExtras: extrasLimpos,
            cenarios: Array.isArray(parsed.cenarios) ? parsed.cenarios : undefined,
            cenarioAtivoId: parsed.cenarioAtivoId,
          });

          set({
            versaoSchema: typeof parsed.versaoSchema === "number" ? parsed.versaoSchema : 1,
            codigoCurso: parsed.codigoCurso ?? null,
            codigoMatriz: parsed.codigoMatriz ?? null,
            semestres: semestresLimpos,
            atividadesExtras: extrasLimpos,
            cenarios,
            cenarioAtivoId,
            configuracao: {
              ...DEFAULT_CONFIGURACAO,
              ...parsed.configuracao,
            },
          });
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            erro: err instanceof Error ? err.message : "Erro ao interpretar o arquivo JSON.",
          };
        }
      },

      limparTodosOsDados: () =>
        set({
          ...INITIAL_DATA,
          configuracao: { ...DEFAULT_CONFIGURACAO },
          cenarioAtivoId: CENARIO_PRINCIPAL_ID,
          cenarios: [
            {
              id: CENARIO_PRINCIPAL_ID,
              nome: "Plano Principal",
              semestres: [],
              atividadesExtras: [],
            },
          ],
        }),
    }),
    {
      name: PLAN_STORAGE_KEY,
      storage: createJSONStorage(createSafeStorage),
      partialize: (state) => {
        const { cenarios, cenarioAtivoId } = garantirCenariosSincronizados(state);
        return {
          versaoSchema: state.versaoSchema,
          codigoCurso: state.codigoCurso,
          codigoMatriz: state.codigoMatriz,
          semestres: state.semestres,
          atividadesExtras: state.atividadesExtras,
          configuracao: state.configuracao,
          cenarios,
          cenarioAtivoId,
        };
      },
    }
  )
);
