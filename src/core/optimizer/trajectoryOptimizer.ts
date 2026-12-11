import { proximoIdSemestre } from "../../store/usePlanStore";
import type {
  AtividadeExtracurricular,
  ConfiguracaoOtimizacao,
  DisciplinaMatriz,
  DisciplinaNoSemestre,
  ExpressaoLogica,
  MatrizCurricular,
  SemestreUsuario,
} from "../../types/curriculum";
import {
  chaveDeduplicacaoItem,
  construirGrafoDependencias,
  estaOmitida,
  extrairCodigosDaExpressao,
  MENCOES_APROVADAS,
  obterCodigosCumpridosPeloItem,
  registrarCodigosDoItem,
} from "../curriculum/graph";
import { ofertaCompativelComSemestre } from "../curriculum/seasonalOfferings";
import {
  avaliarExpressao,
  disciplinaCumprida,
  formatarExpressao,
  obterExpressaoCoRequisitos,
  preRequisitosSatisfeitos,
  type ContextoAvaliacao,
} from "../prerequisites/evaluator";

export interface OpcoesOtimizacao {
  objetivo?: "MINIMIZAR_SEMESTRES" | "EQUILIBRAR_CARGA";
  minCreditosPorSemestre?: number;
  maxCreditosPorSemestre?: number;
  maxDisciplinasPorSemestre?: number | null;
  codigosReprovadosSimulados?: string[];
  equivalenciasGlobais?: Record<string, ExpressaoLogica>;
}

export interface DisciplinaNaoAlocada {
  codigo: string;
  nome: string;
  motivo: string;
}

export interface ResultadoTrajetoria {
  semestresFuturos: SemestreUsuario[];
  semestresCombinados: SemestreUsuario[];
  totalSemestresRestantes: number;
  caminhoCritico: string[];
  mediaCreditosPorSemestre: number;
  totalCreditosAlocados: number;
  naoAlocadas: DisciplinaNaoAlocada[];
}

interface CandidatoGrupo {
  disciplinas: DisciplinaMatriz[];
  creditos: number;
  maxProfundidade: number;
  maxDestravados: number;
  minSemestreSugerido: number;
}

function makeTempId(prefix: string, seed: string): string {
  return `${prefix}_${seed}`;
}

/**
 * Calcula a trajetória ótima para as obrigatórias restantes de uma matriz curricular,
 * respeitando pré-requisitos booleanos, correquisitos, equivalências, travas manuais,
 * omissões de extensão/estágio e limites de créditos.
 */
export function calcularTrajetoriaOtima(
  matriz: MatrizCurricular,
  semestresAtuais: SemestreUsuario[],
  atividadesExtras: AtividadeExtracurricular[],
  configuracao: ConfiguracaoOtimizacao,
  opcoes: OpcoesOtimizacao = {}
): ResultadoTrajetoria {
  const objetivo = opcoes.objetivo ?? configuracao.objetivo;
  const maxCreditosPadrao = Math.max(
    4,
    opcoes.maxCreditosPorSemestre ?? configuracao.maxCreditosPorSemestre
  );
  const minCreditosPadrao = Math.max(
    0,
    Math.min(
      maxCreditosPadrao,
      opcoes.minCreditosPorSemestre ?? configuracao.minCreditosPorSemestre
    )
  );
  const maxDisciplinas = opcoes.maxDisciplinasPorSemestre ?? null;
  const reprovadosSimulados = new Set(
    (opcoes.codigosReprovadosSimulados ?? []).map((c) => c.toUpperCase())
  );

  // Separa semestres já cursados/em curso ou bloqueados manualmente dos planejados editáveis
  const semestresBase = semestresAtuais
    .filter((s) => s.status !== "PLANEJADO" || s.bloqueado)
    .map((s) => ({
      ...s,
      disciplinas: s.disciplinas.map((d) => ({ ...d })),
    }));

  const semestresPlanejadosAntigos = semestresAtuais.filter(
    (s) => s.status === "PLANEJADO" && !s.bloqueado
  );

  const codigosCumpridos = new Set<string>();
  const chavesCumpridasCh = new Set<string>();
  let cargaHorariaAcumulada = atividadesExtras.reduce(
    (acc, item) => acc + item.cargaHoraria,
    0
  );

  for (const sem of semestresBase) {
    for (const item of sem.disciplinas) {
      const codigosItem = obterCodigosCumpridosPeloItem(item);
      const chaveCh = chaveDeduplicacaoItem(item);
      const algumaReprovada = codigosItem.some((c) => reprovadosSimulados.has(c));

      if (MENCOES_APROVADAS.has(item.mencao)) {
        registrarCodigosDoItem(codigosCumpridos, item);
        if (!chavesCumpridasCh.has(chaveCh)) {
          chavesCumpridasCh.add(chaveCh);
          cargaHorariaAcumulada += item.creditos * 15;
        }
      } else if (
        item.mencao === "MATR" &&
        configuracao.considerarEmCursoComoAprovadas &&
        !algumaReprovada
      ) {
        registrarCodigosDoItem(codigosCumpridos, item);
        if (!chavesCumpridasCh.has(chaveCh)) {
          chavesCumpridasCh.add(chaveCh);
          cargaHorariaAcumulada += item.creditos * 15;
        }
      } else if (item.mencao === "PLANEJADA" && sem.bloqueado) {
        registrarCodigosDoItem(codigosCumpridos, item);
        if (!chavesCumpridasCh.has(chaveCh)) {
          chavesCumpridasCh.add(chaveCh);
          cargaHorariaAcumulada += item.creditos * 15;
        }
      }
    }
  }

  const contextoInicial: ContextoAvaliacao = {
    codigosCumpridos,
    cargaHorariaAcumulada,
    disciplinasMatriz: matriz.disciplinas,
    equivalenciasGlobais: opcoes.equivalenciasGlobais,
  };

  // Seleciona obrigatórias pendentes não omitidas
  const pendentesMap = new Map<string, DisciplinaMatriz>();
  for (const disc of Object.values(matriz.disciplinas)) {
    if (disc.natureza !== "OBRIGATORIA") {
      continue;
    }
    if (estaOmitida(disc, configuracao)) {
      continue;
    }
    if (disciplinaCumprida(disc, contextoInicial)) {
      continue;
    }
    pendentesMap.set(disc.codigo.toUpperCase(), disc);
  }

  // Travas manuais em semestres planejados existentes (índice 0-based do futuro)
  const travasPorIndice = new Map<number, string[]>();
  const indiceTravaPorCodigo = new Map<string, number>();

  semestresPlanejadosAntigos.forEach((sem, idx) => {
    for (const item of sem.disciplinas) {
      const cod = item.codigo.toUpperCase();
      if (item.fixadaNoSemestre && pendentesMap.has(cod) && !indiceTravaPorCodigo.has(cod)) {
        const arr = travasPorIndice.get(idx) ?? [];
        arr.push(cod);
        travasPorIndice.set(idx, arr);
        indiceTravaPorCodigo.set(cod, idx);
      }
    }
  });

  // Calcula profundidade no caminho crítico e dependentes transitivos no DAG pendente
  const grafo = construirGrafoDependencias(matriz);
  const memoProf = new Map<string, { comprimento: number; proximo: string | null }>();

  const calcularProfundidade = (
    cod: string,
    visitando: Set<string>
  ): { comprimento: number; proximo: string | null } => {
    const cached = memoProf.get(cod);
    if (cached) {
      return cached;
    }
    if (visitando.has(cod)) {
      return { comprimento: 1, proximo: null };
    }
    visitando.add(cod);

    let melhorComp = 1;
    let melhorProx: string | null = null;
    for (const dest of grafo.destravaPorCodigo.get(cod) ?? []) {
      if (!pendentesMap.has(dest)) {
        continue;
      }
      const sub = calcularProfundidade(dest, visitando);
      if (sub.comprimento + 1 > melhorComp) {
        melhorComp = sub.comprimento + 1;
        melhorProx = dest;
      }
    }

    visitando.delete(cod);
    const res = { comprimento: melhorComp, proximo: melhorProx };
    memoProf.set(cod, res);
    return res;
  };

  for (const cod of pendentesMap.keys()) {
    calcularProfundidade(cod, new Set());
  }

  // Reconstroi o caminho crítico global entre as pendentes
  let inicioCritico: string | null = null;
  let maiorComprimento = 0;
  for (const cod of pendentesMap.keys()) {
    const comp = memoProf.get(cod)?.comprimento ?? 1;
    if (comp > maiorComprimento) {
      maiorComprimento = comp;
      inicioCritico = cod;
    }
  }
  const caminhoCritico: string[] = [];
  const visitadosCaminho = new Set<string>();
  let cursor = inicioCritico;
  while (cursor && !visitadosCaminho.has(cursor)) {
    visitadosCaminho.add(cursor);
    caminhoCritico.push(cursor);
    cursor = memoProf.get(cursor)?.proximo ?? null;
  }

  // Conta dependentes transitivos pendentes
  const totalDestravados = new Map<string, number>();
  for (const cod of pendentesMap.keys()) {
    const visit = new Set<string>();
    const fila = Array.from(grafo.destravaPorCodigo.get(cod) ?? []);
    while (fila.length > 0) {
      const atual = fila.shift()!;
      if (!pendentesMap.has(atual) || visit.has(atual)) continue;
      visit.add(atual);
      for (const prox of grafo.destravaPorCodigo.get(atual) ?? []) {
        if (pendentesMap.has(prox) && !visit.has(prox)) {
          fila.push(prox);
        }
      }
    }
    totalDestravados.set(cod, visit.size);
  }

  const executarEscalonamento = (tetoCreditosDesejado: number): SemestreUsuario[] => {
    const cumpridosSim = new Set(codigosCumpridos);
    let chSim = cargaHorariaAcumulada;
    const restantes = new Map(pendentesMap);
    const futuros: SemestreUsuario[] = [];
    const historicoRotulos = [...semestresBase];

    const MAX_SEMESTRES_FUTUROS = 24;
    let pulosConsecutivosSazonalidade = 0;

    for (let semIdx = 0; semIdx < MAX_SEMESTRES_FUTUROS && restantes.size > 0; semIdx += 1) {
      const limiteSemestreExistente = semestresPlanejadosAntigos[semIdx]?.limiteMaxCreditos;
      const tetoEsteSemestre = limiteSemestreExistente ?? tetoCreditosDesejado;

      const rotuloExistente = semestresPlanejadosAntigos[semIdx]?.id;
      const rotuloSemestre =
        rotuloExistente && !historicoRotulos.some((s) => s.id === rotuloExistente)
          ? rotuloExistente
          : proximoIdSemestre(historicoRotulos);

      const escolhidas = new Map<string, DisciplinaMatriz>();
      let creditosUsados = 0;
      let adiadasPorSazonalidade = 0;

      const contextoAtual: ContextoAvaliacao = {
        codigosCumpridos: cumpridosSim,
        cargaHorariaAcumulada: chSim,
        disciplinasMatriz: matriz.disciplinas,
        equivalenciasGlobais: opcoes.equivalenciasGlobais,
      };

      const podeAdicionarGrupo = (grupo: DisciplinaMatriz[], forcarTrava = false) => {
        const novas = grupo.filter((d) => !escolhidas.has(d.codigo.toUpperCase()));
        if (novas.length === 0) return false;
        const somaCred = novas.reduce((acc, d) => acc + d.creditos, 0);
        if (!forcarTrava) {
          if (creditosUsados + somaCred > tetoEsteSemestre && escolhidas.size > 0) {
            return false;
          }
          if (creditosUsados + somaCred > maxCreditosPadrao && escolhidas.size > 0) {
            return false;
          }
          if (
            maxDisciplinas !== null &&
            escolhidas.size + novas.length > maxDisciplinas &&
            escolhidas.size > 0
          ) {
            return false;
          }
        }
        return true;
      };

      const montarGrupoComCorrequisitos = (
        raiz: DisciplinaMatriz,
        ignorarSazonalidade = false
      ): DisciplinaMatriz[] | null => {
        const grupo = new Map<string, DisciplinaMatriz>();
        const fila = [raiz];

        const resolverExpressaoCorrequisito = (
          expr: ExpressaoLogica,
          visitadosEq: Set<string>
        ): DisciplinaMatriz[] | null => {
          const codigosComGrupo = new Set<string>(cumpridosSim);
          for (const codEsc of escolhidas.keys()) {
            codigosComGrupo.add(codEsc);
          }
          for (const codGrp of grupo.keys()) {
            codigosComGrupo.add(codGrp);
          }
          const ctxComGrupo: ContextoAvaliacao = {
            codigosCumpridos: codigosComGrupo,
            cargaHorariaAcumulada: chSim,
            disciplinasMatriz: matriz.disciplinas,
            equivalenciasGlobais: opcoes.equivalenciasGlobais,
          };

          if (avaliarExpressao(expr, ctxComGrupo)) {
            return [];
          }

          if (expr.tipo === "DISCIPLINA") {
            const coUpper = expr.codigo.toUpperCase();
            const travaCo = indiceTravaPorCodigo.get(coUpper);
            const coDisc = restantes.get(coUpper);
            if (
              coDisc &&
              !(travaCo !== undefined && travaCo > semIdx) &&
              preRequisitosSatisfeitos(coDisc, contextoAtual) &&
              (ignorarSazonalidade || ofertaCompativelComSemestre(coUpper, rotuloSemestre))
            ) {
              return [coDisc];
            }

            // Fallback por equivalências (ex.: IFD0175 satisfeito por IFD0013)
            const eq =
              matriz.disciplinas[coUpper]?.equivalencias ??
              opcoes.equivalenciasGlobais?.[coUpper];
            if (eq && !visitadosEq.has(coUpper)) {
              const proxVisitados = new Set(visitadosEq);
              proxVisitados.add(coUpper);
              return resolverExpressaoCorrequisito(eq, proxVisitados);
            }
            return null;
          }

          if (expr.tipo === "E") {
            const acumulado = new Map<string, DisciplinaMatriz>();
            for (const filho of expr.filhos) {
              const res = resolverExpressaoCorrequisito(filho, visitadosEq);
              if (!res) {
                return null;
              }
              for (const d of res) {
                acumulado.set(d.codigo.toUpperCase(), d);
              }
            }
            return Array.from(acumulado.values());
          }

          if (expr.tipo === "OU") {
            let melhorRamo: DisciplinaMatriz[] | null = null;
            let melhorCreditos = Infinity;
            for (const filho of expr.filhos) {
              const res = resolverExpressaoCorrequisito(filho, visitadosEq);
              if (!res) continue;
              if (res.length === 0) {
                return [];
              }
              const cred = res.reduce((acc, d) => acc + d.creditos, 0);
              if (cred < melhorCreditos) {
                melhorRamo = res;
                melhorCreditos = cred;
              }
            }
            return melhorRamo;
          }

          return null;
        };

        while (fila.length > 0) {
          const atual = fila.shift()!;
          const cod = atual.codigo.toUpperCase();
          if (grupo.has(cod)) continue;
          if (!preRequisitosSatisfeitos(atual, contextoAtual)) {
            return null;
          }
          if (!ignorarSazonalidade && !ofertaCompativelComSemestre(cod, rotuloSemestre)) {
            adiadasPorSazonalidade += 1;
            return null;
          }
          grupo.set(cod, atual);

          const coExpr = obterExpressaoCoRequisitos(atual);
          if (coExpr) {
            const coNecessarias = resolverExpressaoCorrequisito(coExpr, new Set([cod]));
            if (!coNecessarias) {
              return null;
            }
            for (const coDisc of coNecessarias) {
              if (!grupo.has(coDisc.codigo.toUpperCase())) {
                fila.push(coDisc);
              }
            }
          }
        }
        return Array.from(grupo.values());
      };

      // 1) Aplica disciplinas fixadas manualmente neste semestre (se pré-requisitos atendidos)
      for (const codTravado of travasPorIndice.get(semIdx) ?? []) {
        const disc = restantes.get(codTravado);
        if (!disc) continue;
        const grupo = montarGrupoComCorrequisitos(disc, true);
        if (grupo && podeAdicionarGrupo(grupo, true)) {
          for (const g of grupo) {
            const gCod = g.codigo.toUpperCase();
            if (!escolhidas.has(gCod)) {
              escolhidas.set(gCod, g);
              creditosUsados += g.creditos;
            }
          }
        }
      }

      // 2) Lista grupos candidatos disponíveis neste semestre
      const candidatos: CandidatoGrupo[] = [];
      for (const disc of restantes.values()) {
        const cod = disc.codigo.toUpperCase();
        if (escolhidas.has(cod)) continue;
        // Se tem trava em um semestre futuro posterior, respeita a trava
        const travaFutura = indiceTravaPorCodigo.get(cod);
        if (travaFutura !== undefined && travaFutura > semIdx) {
          continue;
        }
        const grupo = montarGrupoComCorrequisitos(disc, false);
        if (!grupo) continue;

        const credGrupo = grupo.reduce((acc, d) => acc + d.creditos, 0);
        const maxProf = Math.max(
          ...grupo.map((d) => memoProf.get(d.codigo.toUpperCase())?.comprimento ?? 1)
        );
        const maxDest = Math.max(
          ...grupo.map((d) => totalDestravados.get(d.codigo.toUpperCase()) ?? 0)
        );
        const minSem = Math.min(...grupo.map((d) => d.semestreSugerido ?? 99));

        candidatos.push({
          disciplinas: grupo,
          creditos: credGrupo,
          maxProfundidade: maxProf,
          maxDestravados: maxDest,
          minSemestreSugerido: minSem,
        });
      }

      candidatos.sort((a, b) => {
        if (b.maxProfundidade !== a.maxProfundidade) {
          return b.maxProfundidade - a.maxProfundidade;
        }
        if (b.maxDestravados !== a.maxDestravados) {
          return b.maxDestravados - a.maxDestravados;
        }
        if (a.minSemestreSugerido !== b.minSemestreSugerido) {
          return a.minSemestreSugerido - b.minSemestreSugerido;
        }
        return b.creditos - a.creditos;
      });

      for (const cand of candidatos) {
        if (podeAdicionarGrupo(cand.disciplinas, false)) {
          for (const d of cand.disciplinas) {
            const dCod = d.codigo.toUpperCase();
            if (!escolhidas.has(dCod)) {
              escolhidas.set(dCod, d);
              creditosUsados += d.creditos;
            }
          }
        }
      }

      // Se nenhuma disciplina coube (ex.: disciplina única excede teto equilibrado), força a mais prioritária
      if (escolhidas.size === 0 && candidatos.length > 0) {
        for (const d of candidatos[0].disciplinas) {
          escolhidas.set(d.codigo.toUpperCase(), d);
          creditosUsados += d.creditos;
        }
      }

      if (escolhidas.size === 0) {
        if (adiadasPorSazonalidade > 0 && pulosConsecutivosSazonalidade < 2) {
          pulosConsecutivosSazonalidade += 1;
          historicoRotulos.push({
            id: rotuloSemestre,
            ordem: semestresBase.length + futuros.length + 1,
            status: "PLANEJADO",
            disciplinas: [],
          });
          continue;
        }
        break;
      }

      pulosConsecutivosSazonalidade = 0;

      const disciplinasSemestre: DisciplinaNoSemestre[] = Array.from(escolhidas.values())
        .sort((a, b) => a.codigo.localeCompare(b.codigo))
        .map((d) => ({
          id: makeTempId("opt", `${semIdx}_${d.codigo}`),
          codigo: d.codigo,
          creditos: d.creditos,
          mencao: "PLANEJADA",
          fixadaNoSemestre: indiceTravaPorCodigo.get(d.codigo.toUpperCase()) === semIdx,
          categoriaAlvo: d.isExtensao ? "EXTENSAO" : "OBRIGATORIA",
        }));

      const novoSemestre: SemestreUsuario = {
        id: rotuloSemestre,
        ordem: semestresBase.length + futuros.length + 1,
        status: "PLANEJADO",
        disciplinas: disciplinasSemestre,
        limiteMaxCreditos: limiteSemestreExistente,
      };

      futuros.push(novoSemestre);
      historicoRotulos.push(novoSemestre);

      for (const d of escolhidas.values()) {
        const dCod = d.codigo.toUpperCase();
        restantes.delete(dCod);
        cumpridosSim.add(dCod);
        chSim += d.creditos * 15;
      }
    }

    return futuros;
  };

  let semestresFuturos = executarEscalonamento(maxCreditosPadrao);

  if (objetivo === "EQUILIBRAR_CARGA" && semestresFuturos.length > 1) {
    const sMin = semestresFuturos.length;
    const totalCredPendentes = Array.from(pendentesMap.values()).reduce(
      (acc, d) => acc + d.creditos,
      0
    );
    const tetoEquilibrado = Math.min(
      maxCreditosPadrao,
      Math.max(minCreditosPadrao, Math.ceil(totalCredPendentes / sMin) + 2)
    );
    const tentativaEquilibrada = executarEscalonamento(tetoEquilibrado);
    if (
      tentativaEquilibrada.length <= sMin &&
      tentativaEquilibrada.reduce((a, s) => a + s.disciplinas.length, 0) ===
        semestresFuturos.reduce((a, s) => a + s.disciplinas.length, 0)
    ) {
      semestresFuturos = tentativaEquilibrada;
    }
  }

  const alocadasSet = new Set(
    semestresFuturos.flatMap((s) => s.disciplinas.map((d) => d.codigo.toUpperCase()))
  );

  const naoAlocadas: DisciplinaNaoAlocada[] = [];
  for (const [cod, disc] of pendentesMap.entries()) {
    if (!alocadasSet.has(cod)) {
      const refs = extrairCodigosDaExpressao(disc.preRequisitos).filter(
        (r) => !codigosCumpridos.has(r) && !alocadasSet.has(r)
      );
      const motivo =
        refs.length > 0
          ? `Pré-requisito bloqueado ou fora da matriz: ${refs.join(", ")}`
          : disc.preRequisitos
            ? `Expressão não satisfeita: ${formatarExpressao(disc.preRequisitos)}`
            : "Dependência circular ou correquisito indisponível";
      naoAlocadas.push({ codigo: disc.codigo, nome: disc.nome, motivo });
    }
  }

  const totalCreditosAlocados = semestresFuturos.reduce(
    (acc, sem) => acc + sem.disciplinas.reduce((s, d) => s + d.creditos, 0),
    0
  );
  const mediaCreditosPorSemestre =
    semestresFuturos.length > 0
      ? Math.round((totalCreditosAlocados / semestresFuturos.length) * 10) / 10
      : 0;

  const semestresCombinados = [...semestresBase, ...semestresFuturos].map((s, idx) => ({
    ...s,
    ordem: idx + 1,
  }));

  return {
    semestresFuturos,
    semestresCombinados,
    totalSemestresRestantes: semestresFuturos.length,
    caminhoCritico,
    mediaCreditosPorSemestre,
    totalCreditosAlocados,
    naoAlocadas,
  };
}
