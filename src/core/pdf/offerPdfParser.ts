import {
  agruparTokensEmLinhas,
  type PaginaPdf,
  type TokenPdf,
} from "./extractLines";
import { normalizarHorarioParaSigaa } from "../schedule/sigaaTime";
import type { DisciplinaMatriz, TurmaOferta } from "../../types/curriculum";

export interface CatalogoDisciplinaSimples {
  codigo: string;
  nome: string;
}

export interface OpcoesParserOfertaPdf {
  disciplinasMatriz?: Record<string, DisciplinaMatriz>;
  catalogoGlobal?: CatalogoDisciplinaSimples[];
  periodoFallback?: string;
  nomeArquivo?: string;
}

export interface ResultadoOfertaPdf {
  periodoDetectado?: string;
  turmas: TurmaOferta[];
  totalTurmas: number;
  avisos: string[];
}

interface LinhaTokensY {
  y: number;
  tokens: TokenPdf[];
  texto: string;
}

const STOPWORDS_TITULO = new Set([
  "A",
  "AS",
  "O",
  "OS",
  "DE",
  "DA",
  "DO",
  "DAS",
  "DOS",
  "E",
  "EM",
  "PARA",
  "COM",
  "NO",
  "NA",
  "NOS",
  "NAS",
  "AO",
  "AOS",
  "TEORIA",
  "EXERCICIO",
  "EXERCICIOS",
  "PRATICA",
  "LABORATORIO",
]);

const ABREVIACOES_NOME: Record<string, string> = {
  MAT: "MATEMATICA",
  TOP: "TOPICOS",
  ANAL: "ANALISE",
  INTRO: "INTRODUCAO",
  CALC: "CALCULO",
  ALG: "ALGEBRA",
  GEOM: "GEOMETRIA",
  PROB: "PROBABILIDADE",
  ESTAT: "ESTATISTICA",
  COMP: "COMPUTACIONAL",
  FIS: "FISICA",
  EXP: "EXPERIMENTAL",
  ENS: "ENSINO",
  EDUC: "EDUCACAO",
  ESPEC: "ESPECIAIS",
  ESPECIAIS: "ESPECIAIS",
};

function removerAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function normalizarNomeChave(texto: string): string {
  return removerAcentos(texto)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function limparQualificadorSubturma(descricao: string): {
  nomeBase: string;
  qualificador?: string;
} {
  const norm = normalizarNomeChave(descricao);
  const match = norm.match(
    /^(.+?)\s+(TEORIA|EXERCICIO|EXERCICIOS|PRATICA|LABORATORIO)$/
  );
  if (!match) {
    return { nomeBase: descricao.trim() };
  }
  const qMap: Record<string, string> = {
    TEORIA: "Teoria",
    EXERCICIO: "Exercício",
    EXERCICIOS: "Exercício",
    PRATICA: "Prática",
    LABORATORIO: "Laboratório",
  };
  return {
    nomeBase: match[1].trim(),
    qualificador: qMap[match[2]] ?? match[2],
  };
}

function agruparEmLinhasComPosicao(
  tokens: TokenPdf[],
  toleranciaY = 3.5
): LinhaTokensY[] {
  const ordenados = [...tokens].sort((a, b) => {
    if (Math.abs(a.y - b.y) > toleranciaY) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const grupos: TokenPdf[][] = [];
  for (const tk of ordenados) {
    const ultimo = grupos[grupos.length - 1];
    if (!ultimo || Math.abs(ultimo[0].y - tk.y) > toleranciaY) {
      grupos.push([tk]);
    } else {
      ultimo.push(tk);
    }
  }

  return grupos.map((g) => {
    const tokensOrdenados = [...g].sort((a, b) => a.x - b.x);
    const yMedio =
      tokensOrdenados.reduce((acc, item) => acc + item.y, 0) /
      tokensOrdenados.length;
    return {
      y: yMedio,
      tokens: tokensOrdenados,
      texto: tokensOrdenados
        .map((t) => t.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    };
  });
}

function detectarPeriodoEOrgao(paginas: PaginaPdf[]): {
  periodo?: string;
  deptoHint?: string;
} {
  let periodo: string | undefined;
  let deptoHint: string | undefined;

  for (const pag of paginas.slice(0, 3)) {
    for (const linha of agruparTokensEmLinhas(pag.tokens)) {
      if (!periodo) {
        const m = linha.match(
          /LISTA\s+DE\s+OFERTA\s*[-–—]?\s*(\d{4}[./]\d)/i
        );
        if (m && !/VER[ÃA]O/i.test(linha)) {
          periodo = m[1].replace("/", ".");
        }
      }
      if (!deptoHint) {
        const md = linha.match(
          /(?:Departamento|Instituto|Faculdade)\s+[^-\n]+-\s*([A-Z]{2,6})\b/i
        );
        if (md) {
          deptoHint = md[1].toUpperCase();
        }
      }
    }
  }
  return { periodo, deptoHint };
}

function extrairNumerosDeSequencia(textoNorm: string): string[] {
  return textoNorm.match(/\b\d+\b/g) ?? [];
}

function tokenizarParaMatch(textoNorm: string): string[] {
  return textoNorm
    .split(" ")
    .filter((t) => t.length > 0 && !STOPWORDS_TITULO.has(t))
    .map((t) => ABREVIACOES_NOME[t] ?? t);
}

interface ResolvedorCodigo {
  resolver: (descricao: string) => {
    codigo: string;
    nomeResolvido: string;
    qualificador?: string;
  };
}

function criarResolvedorCodigo(
  opcoes: OpcoesParserOfertaPdf,
  deptoHint?: string
): ResolvedorCodigo {
  const matriz = opcoes.disciplinasMatriz ?? {};
  const globalList = opcoes.catalogoGlobal ?? [];

  const porNomeExato = new Map<string, CatalogoDisciplinaSimples[]>();
  const candidatosUnicos = new Map<string, CatalogoDisciplinaSimples>();

  const registrar = (codigo: string, nome: string) => {
    const cod = codigo.trim().toUpperCase();
    const nom = nome.trim();
    if (!cod || !nom || candidatosUnicos.has(cod)) return;
    const item = { codigo: cod, nome: nom };
    candidatosUnicos.set(cod, item);

    const chave = normalizarNomeChave(nom);
    const lista = porNomeExato.get(chave) ?? [];
    lista.push(item);
    porNomeExato.set(chave, lista);
  };

  // Matriz atual tem prioridade máxima
  for (const disc of Object.values(matriz)) {
    registrar(disc.codigo, disc.nome);
  }
  for (const item of globalList) {
    registrar(item.codigo, item.nome);
  }

  const todosCandidatos = [...candidatosUnicos.values()].map((c) => {
    const nomeNorm = normalizarNomeChave(c.nome);
    return {
      ...c,
      nomeNorm,
      tokens: tokenizarParaMatch(nomeNorm),
      numeros: extrairNumerosDeSequencia(nomeNorm),
    };
  });

  const escolherMelhorDeLista = (lista: CatalogoDisciplinaSimples[]) => {
    const daMatrizNoDepto = deptoHint
      ? lista.find((x) => Boolean(matriz[x.codigo]) && x.codigo.startsWith(deptoHint))
      : undefined;
    if (daMatrizNoDepto) return daMatrizNoDepto;

    const daMatriz = lista.find((x) => Boolean(matriz[x.codigo]));
    if (daMatriz) return daMatriz;

    if (deptoHint) {
      const doDepto = lista.find((x) => x.codigo.startsWith(deptoHint));
      if (doDepto) return doDepto;
    }
    return lista[0];
  };

  const criarCodigoSintetico = (nomeBase: string): string => {
    const prefixo = deptoHint || "OF";
    const palavras = normalizarNomeChave(nomeBase)
      .split(" ")
      .filter((w) => w.length > 0 && !STOPWORDS_TITULO.has(w));
    const sigla = palavras
      .slice(0, 4)
      .map((w) => (/^\d+$/.test(w) ? w : w.slice(0, 3)))
      .join("")
      .slice(0, 8);
    return `${prefixo}-${sigla || "DISC"}`;
  };

  return {
    resolver(descricao: string) {
      const { nomeBase, qualificador } = limparQualificadorSubturma(descricao);
      const chaveBusca = normalizarNomeChave(nomeBase);

      // 1. Match exato normalizado (inclui matriz + catálogo global)
      const exatos = porNomeExato.get(chaveBusca);
      if (exatos && exatos.length > 0) {
        const escolhido = escolherMelhorDeLista(exatos);
        return {
          codigo: escolhido.codigo,
          nomeResolvido: escolhido.nome,
          qualificador,
        };
      }

      // 2. Match exato incluindo descrições que trazem TEORIA/EXERCICIO no catálogo oficial
      if (qualificador) {
        const exatosCompletos = porNomeExato.get(normalizarNomeChave(descricao));
        if (exatosCompletos && exatosCompletos.length > 0) {
          const escolhido = escolherMelhorDeLista(exatosCompletos);
          return {
            codigo: escolhido.codigo,
            nomeResolvido: escolhido.nome,
            qualificador,
          };
        }
      }

      // 3. Match aproximado por tokens (exigindo correspondência de números de sequência)
      const tokensBusca = tokenizarParaMatch(chaveBusca);
      const numsBusca = extrairNumerosDeSequencia(chaveBusca);

      if (tokensBusca.length > 0) {
        let melhor: (typeof todosCandidatos)[number] | null = null;
        let melhorScore = 0;

        for (const cand of todosCandidatos) {
          if (deptoHint && !cand.codigo.startsWith(deptoHint) && !matriz[cand.codigo]) {
            continue;
          }
          // Nunca confundir níveis numéricos (ex.: Análise 1 vs Análise 3)
          if (
            numsBusca.length !== cand.numeros.length ||
            numsBusca.some((n, idx) => cand.numeros[idx] !== n)
          ) {
            continue;
          }

          let acertos = 0;
          for (const tb of tokensBusca) {
            if (
              cand.tokens.some(
                (tc) =>
                  tc === tb ||
                  (tb.length >= 3 && tc.startsWith(tb)) ||
                  (tc.length >= 3 && tb.startsWith(tc))
              )
            ) {
              acertos += 1;
            }
          }

          if (acertos === 0) continue;
          const coberturaBusca = acertos / tokensBusca.length;
          const coberturaCand = acertos / Math.max(1, cand.tokens.length);
          const score =
            coberturaBusca * 0.65 +
            coberturaCand * 0.35 +
            (deptoHint && cand.codigo.startsWith(deptoHint) ? 0.1 : 0);

          if (coberturaBusca >= 0.75 && coberturaCand >= 0.5 && score > melhorScore) {
            melhorScore = score;
            melhor = cand;
          }
        }

        if (melhor && melhorScore >= 0.72) {
          return {
            codigo: melhor.codigo,
            nomeResolvido: melhor.nome,
            qualificador,
          };
        }
      }

      // 4. Fallback determinístico quando a disciplina não está indexada
      return {
        codigo: criarCodigoSintetico(nomeBase),
        nomeResolvido: nomeBase,
        qualificador,
      };
    },
  };
}

// =========================================================================
// LAYOUT A: Tabela com coluna CÓDIGO (ex.: listas do Instituto de Física)
// =========================================================================

interface ColunasLayoutTabelaCodigo {
  headerY: number;
  headerBottomY: number;
  maxXCodigo: number;
  minXComp: number;
  minXProp: number;
  minXHorario: number;
  minXDocenteAntigo: number;
}

function detectarCabecalhoTabelaCodigo(
  linhas: LinhaTokensY[]
): ColunasLayoutTabelaCodigo | null {
  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i];
    const upper = removerAcentos(linha.texto).toUpperCase();
    if (!upper.includes("CODIGO")) continue;
    if (!upper.includes("COMPONENTE") && !upper.includes("HORARIO")) continue;

    // Coleta tokens do cabeçalho (pode abarcar 1 linha acima e 1 abaixo, ex.: "PROPOSTA / 2027.1")
    const tokensCab = linhas
      .filter((l) => Math.abs(l.y - linha.y) <= 15)
      .flatMap((l) => l.tokens);

    const tkCodigo = tokensCab.find((t) =>
      removerAcentos(t.text).toUpperCase().startsWith("CODIGO")
    );
    const tkComp = tokensCab.find((t) =>
      removerAcentos(t.text).toUpperCase().includes("COMPONENTE")
    );
    const tkProp = tokensCab.find((t) => {
      const u = removerAcentos(t.text).toUpperCase();
      return u.includes("PROPOSTA") || u === "DOCENTE" || u === "PROFESSOR";
    });
    const tkHorario = tokensCab.find((t) =>
      removerAcentos(t.text).toUpperCase().includes("HORARIO")
    );
    const tkDocente2 = tokensCab.find(
      (t) =>
        removerAcentos(t.text).toUpperCase().includes("DOCENTE") &&
        (!tkHorario || t.x > tkHorario.x + 15)
    );

    const xCod = tkCodigo?.x ?? 56;
    const xComp = tkComp?.x ?? xCod + 75;
    const xProp = tkProp?.x ?? xComp + 125;
    const xHor = tkHorario?.x ?? xProp + 90;
    const xDoc2 = tkDocente2?.x ?? xHor + 55;

    const minCabY = Math.min(...tokensCab.map((t) => t.y));
    return {
      headerY: linha.y,
      headerBottomY: minCabY,
      maxXCodigo: Math.max(xCod + 42, xComp - 12),
      minXComp: Math.max(xCod + 42, xComp - 28),
      minXProp: xProp - 18,
      minXHorario: xHor - 20,
      minXDocenteAntigo: Math.max(xHor + 42, xDoc2 - 12),
    };
  }
  return null;
}

function extrairLayoutTabelaCodigo(
  paginas: PaginaPdf[],
  periodoFinal: string,
  nomeArquivo?: string
): TurmaOferta[] {
  const turmas: TurmaOferta[] = [];
  const contagemPorCodigo = new Map<string, number>();
  let modoOrdenacaoInicial: "PROFESSOR" | "DISCIPLINA" | null = null;
  let encerrarLeitura = false;
  let colunasAtuais: ColunasLayoutTabelaCodigo | null = null;

  for (const pag of paginas) {
    if (encerrarLeitura) break;
    const linhas = agruparEmLinhasComPosicao(pag.tokens);

    // Checar marcadores de seção / verão
    let yLimiteInferior = -Infinity;
    for (const l of linhas) {
      const upper = removerAcentos(l.texto).toUpperCase();
      if (upper.includes("ORDENADA POR PROFESSOR")) {
        if (modoOrdenacaoInicial === "DISCIPLINA" && turmas.length > 0) {
          yLimiteInferior = Math.max(yLimiteInferior, l.y);
          encerrarLeitura = true;
          break;
        }
        modoOrdenacaoInicial = modoOrdenacaoInicial ?? "PROFESSOR";
      } else if (upper.includes("ORDENADA POR DISCIPLINA")) {
        if (modoOrdenacaoInicial === "PROFESSOR" && turmas.length > 0) {
          yLimiteInferior = Math.max(yLimiteInferior, l.y);
          encerrarLeitura = true;
          break;
        }
        modoOrdenacaoInicial = modoOrdenacaoInicial ?? "DISCIPLINA";
      } else if (/LISTA\s+DE\s+OFERTA.*VERAO/i.test(upper)) {
        yLimiteInferior = Math.max(yLimiteInferior, l.y);
        encerrarLeitura = true;
        break;
      }
    }

    const cab = detectarCabecalhoTabelaCodigo(linhas);
    if (cab) {
      colunasAtuais = cab;
    } else if (!colunasAtuais) {
      continue;
    }

    const cols = colunasAtuais;
    const yTopo = cab ? cab.headerBottomY - 4 : Infinity;

    // Âncoras são tokens na coluna de CÓDIGO que iniciam com código de disciplina UnB
    const ancoras: {
      codigo: string;
      restoNome?: string;
      y: number;
    }[] = [];

    for (const tk of pag.tokens) {
      if (tk.y >= yTopo || tk.y <= yLimiteInferior) continue;
      if (tk.x > cols.maxXCodigo) continue;
      const m = tk.text.match(/^([A-Z]{2,5}\d{4})(?:\s+(.+))?$/);
      if (m) {
        ancoras.push({
          codigo: m[1].toUpperCase(),
          restoNome: m[2]?.trim(),
          y: tk.y,
        });
      }
    }

    ancoras.sort((a, b) => b.y - a.y);

    for (let i = 0; i < ancoras.length; i += 1) {
      const ancora = ancoras[i];
      const ySup =
        i === 0
          ? Math.min(yTopo, ancora.y + 26)
          : (ancoras[i - 1].y + ancora.y) / 2;
      const yInf =
        i === ancoras.length - 1
          ? Math.max(yLimiteInferior + 1, ancora.y - 26)
          : (ancora.y + ancoras[i + 1].y) / 2;

      const tokensLinha = pag.tokens.filter((t) => t.y < ySup && t.y >= yInf);

      const compTokens: TokenPdf[] = [];
      const propTokens: TokenPdf[] = [];
      const horTokens: TokenPdf[] = [];

      for (const tk of tokensLinha) {
        if (tk.x <= cols.maxXCodigo && tk.text.startsWith(ancora.codigo)) {
          continue;
        }
        if (tk.x < cols.minXProp) {
          compTokens.push(tk);
        } else if (tk.x < cols.minXHorario) {
          propTokens.push(tk);
        } else if (tk.x < cols.minXDocenteAntigo) {
          horTokens.push(tk);
        }
      }

      const compLinhas = agruparTokensEmLinhas(compTokens);
      const nome = [ancora.restoNome, ...compLinhas]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      const propTexto = agruparTokensEmLinhas(propTokens).join(" ").trim();
      const professor =
        propTexto && !/^\(?\s*n[ãa]o\s+ofertar\s*\)?$/i.test(propTexto)
          ? propTexto
          : "A definir";

      const horBruto = agruparTokensEmLinhas(horTokens).join(" ");
      const horarioSigaa = normalizarHorarioParaSigaa(horBruto);
      if (!horarioSigaa) continue;

      const seq = (contagemPorCodigo.get(ancora.codigo) ?? 0) + 1;
      contagemPorCodigo.set(ancora.codigo, seq);

      turmas.push({
        codigoDisciplina: ancora.codigo,
        nomeDisciplina: nome || ancora.codigo,
        turma: String(seq).padStart(2, "0"),
        professor,
        horarioSigaa,
        periodo: periodoFinal,
        origemPdf: nomeArquivo,
      });
    }
  }

  return turmas;
}

// =========================================================================
// LAYOUT B: Tabela agrupada por professor (Atividade | Descrição | Turma | ...)
// =========================================================================

interface CabecalhoMat {
  y: number;
  maxXAtividade: number;
  minXDesc: number;
  minXTurma: number;
  minXTurno: number;
  minXHorarios: number;
  minXCreditos: number;
}

function ehRuidoCabecalhoPaginaMat(texto: string): boolean {
  const norm = removerAcentos(texto).toUpperCase().trim();
  if (!norm) return true;
  if (/^\d{2}\/\d{2}\/\d{4}/.test(norm)) return true;
  if (norm.startsWith("LISTA DE OFERTA")) return true;
  if (norm.startsWith("DEPARTAMENTO DE ")) return true;
  if (norm.startsWith("GERADO EM:")) return true;
  if (/^PAGINA\s+\d+/.test(norm) || /^\d+\/\d+$/.test(norm)) return true;
  return false;
}

function extrairCabecalhosMat(
  linhas: LinhaTokensY[]
): { cab: CabecalhoMat; y: number }[] {
  const encontrados: { cab: CabecalhoMat; y: number }[] = [];

  for (const linha of linhas) {
    const norm = removerAcentos(linha.texto).toUpperCase();
    if (
      !norm.includes("ATIVIDADE") ||
      !norm.includes("DESCRICAO") ||
      !norm.includes("HORARIO")
    ) {
      continue;
    }

    const getX = (kw: string, fallback: number) =>
      linha.tokens.find((t) =>
        removerAcentos(t.text).toUpperCase().includes(kw)
      )?.x ?? fallback;

    const xAtiv = getX("ATIVIDADE", 71);
    const xDesc = getX("DESCRICAO", 197);
    const xTurma = getX("TURMA", 309);
    const xTurno = getX("TURNO", 359);
    const xHor = getX("HORARIO", 414);
    const xCred = getX("CREDITO", 475);

    encontrados.push({
      y: linha.y,
      cab: {
        y: linha.y,
        maxXAtividade: (xAtiv + xDesc) / 2 - 5,
        minXDesc: Math.min(xDesc - 55, (xAtiv + xDesc) / 2 + 5),
        minXTurma: (xDesc + xTurma) / 2 + 12,
        minXTurno: (xTurma + xTurno) / 2,
        minXHorarios: (xTurno + xHor) / 2,
        minXCreditos: (xHor + xCred) / 2,
      },
    });
  }

  return encontrados.sort((a, b) => b.y - a.y);
}

function extrairLayoutAgrupadoProfessor(
  paginas: PaginaPdf[],
  periodoFinal: string,
  resolvedor: ResolvedorCodigo,
  nomeArquivo?: string
): TurmaOferta[] {
  const turmas: TurmaOferta[] = [];
  let professorAtual = "A definir";
  let ultimoCab: CabecalhoMat | null = null;

  for (const pag of paginas) {
    const linhas = agruparEmLinhasComPosicao(pag.tokens);
    const cabecalhos = extrairCabecalhosMat(linhas);

    // Identifica eventuais banners de professor (linhas antes de cada cabeçalho ou acima do bloco)
    const eventos: {
      y: number;
      tipo: "PROF" | "CAB" | "ATIV";
      texto?: string;
      cab?: CabecalhoMat;
    }[] = [];

    for (const c of cabecalhos) {
      eventos.push({ y: c.y, tipo: "CAB", cab: c.cab });
    }

    // Mapeia possíveis banners de professor acima de cada cabeçalho
    for (const c of cabecalhos) {
      const candidatas = linhas.filter(
        (l) =>
          l.y > c.y + 8 &&
          l.y < c.y + 80 &&
          !ehRuidoCabecalhoPaginaMat(l.texto) &&
          l.tokens[0].x < 120 &&
          !/^(GRADUA|POS-GRADUA|ADMINISTRACAO|LICENCA)/i.test(
            removerAcentos(l.texto)
          ) &&
          !removerAcentos(l.texto).toUpperCase().includes("ATIVIDADE")
      );
      if (candidatas.length > 0) {
        // Banner mais próximo acima do cabeçalho
        candidatas.sort((a, b) => a.y - b.y);
        eventos.push({ y: candidatas[0].y, tipo: "PROF", texto: candidatas[0].texto });
      }
    }

    // Fallback de colunas se tabela continuar sem repetir cabeçalho no topo da página
    const cabBase = cabecalhos[0]?.cab ?? ultimoCab;
    if (!cabBase) continue;

    // Âncoras de linha: tokens na coluna Atividade
    for (const tk of pag.tokens) {
      if (tk.x > cabBase.maxXAtividade + 12) continue;
      const u = removerAcentos(tk.text).toUpperCase();
      if (
        /^(GRADUACAO|POS-GRADUACAO|ADMINISTRACAO|LICENCA|AFASTAMENTO|EXTENSAO)/.test(
          u
        )
      ) {
        eventos.push({ y: tk.y, tipo: "ATIV", texto: tk.text });
      }
    }

    eventos.sort((a, b) => b.y - a.y);

    // Coleta âncoras de linha com o contexto do cabeçalho e professor ativos
    interface LinhaMat {
      y: number;
      atividade: string;
      professor: string;
      cab: CabecalhoMat;
      ySupMax: number;
      yInfMin: number;
    }

    const linhasMat: LinhaMat[] = [];
    for (let idx = 0; idx < eventos.length; idx += 1) {
      const ev = eventos[idx];
      if (ev.tipo === "PROF" && ev.texto) {
        professorAtual = ev.texto.trim();
        continue;
      }
      if (ev.tipo === "CAB" && ev.cab) {
        ultimoCab = ev.cab;
        continue;
      }
      if (ev.tipo === "ATIV" && ev.texto) {
        const cabAtiva = ultimoCab ?? cabBase;
        // Limites duros: cabeçalho/professor imediatamente acima e próximo professor/cabeçalho abaixo
        let ySupMax = ev.y + 18;
        let yInfMin = ev.y - 18;
        for (let j = idx - 1; j >= 0; j -= 1) {
          if (eventos[j].tipo !== "ATIV") {
            ySupMax = Math.min(ySupMax, eventos[j].y - 5);
            break;
          }
        }
        for (let j = idx + 1; j < eventos.length; j += 1) {
          if (eventos[j].tipo !== "ATIV") {
            yInfMin = Math.max(yInfMin, eventos[j].y + 5);
            break;
          }
        }
        linhasMat.push({
          y: ev.y,
          atividade: ev.texto,
          professor: professorAtual,
          cab: cabAtiva,
          ySupMax,
          yInfMin,
        });
      }
    }

    for (let i = 0; i < linhasMat.length; i += 1) {
      const item = linhasMat[i];
      if (!/^GRADUA/i.test(removerAcentos(item.atividade))) {
        continue;
      }

      const ySup =
        i === 0
          ? item.ySupMax
          : Math.min(item.ySupMax, (linhasMat[i - 1].y + item.y) / 2);
      const yInf =
        i === linhasMat.length - 1
          ? item.yInfMin
          : Math.max(item.yInfMin, (item.y + linhasMat[i + 1].y) / 2);

      const tokensLinha = pag.tokens.filter((t) => t.y <= ySup && t.y >= yInf);
      const cols = item.cab;

      const descTokens: TokenPdf[] = [];
      const turmaTokens: TokenPdf[] = [];
      const horTokens: TokenPdf[] = [];

      for (const tk of tokensLinha) {
        if (tk.x >= cols.minXDesc && tk.x < cols.minXTurma) {
          descTokens.push(tk);
        } else if (tk.x >= cols.minXTurma && tk.x < cols.minXTurno) {
          turmaTokens.push(tk);
        } else if (tk.x >= cols.minXHorarios && tk.x < cols.minXCreditos) {
          horTokens.push(tk);
        }
      }

      const descricao = agruparTokensEmLinhas(descTokens).join(" ").trim();
      const turmaBruta = agruparTokensEmLinhas(turmaTokens).join(" ").trim() || "01";
      const horBruto = agruparTokensEmLinhas(horTokens).join(" ").trim();

      if (!descricao || !horBruto || horBruto === "-") continue;

      const horarioSigaa = normalizarHorarioParaSigaa(horBruto);
      if (!horarioSigaa) continue;

      const { codigo, nomeResolvido, qualificador } = resolvedor.resolver(descricao);
      const turmaFormatada = qualificador
        ? `${turmaBruta} (${qualificador})`
        : turmaBruta;

      turmas.push({
        codigoDisciplina: codigo,
        nomeDisciplina: nomeResolvido,
        turma: turmaFormatada,
        professor: item.professor || "A definir",
        horarioSigaa,
        periodo: periodoFinal,
        origemPdf: nomeArquivo,
      });
    }
  }

  return turmas;
}

// =========================================================================
// LAYOUT C: Fallback genérico linha a linha
// =========================================================================

function extrairLayoutGenerico(
  paginas: PaginaPdf[],
  periodoFinal: string,
  nomeArquivo?: string
): TurmaOferta[] {
  const turmas: TurmaOferta[] = [];
  const contagem = new Map<string, number>();

  for (const pag of paginas) {
    for (const linha of agruparTokensEmLinhas(pag.tokens)) {
      const m = linha.match(/\b([A-Z]{2,5}\d{4})\b\s+(.+)/);
      if (!m) continue;
      const codigo = m[1].toUpperCase();
      const horarioSigaa = normalizarHorarioParaSigaa(linha);
      if (!horarioSigaa) continue;

      const nomeLimpo = m[2]
        .replace(/\b([2-7]{1,6})([MTN])([1-6]{1,6})\b/gi, "")
        .replace(/\b([2-7])(0[89]|1[0-9]|2[0-2])\b/g, "")
        .replace(/\s+/g, " ")
        .trim();

      const seq = (contagem.get(codigo) ?? 0) + 1;
      contagem.set(codigo, seq);

      turmas.push({
        codigoDisciplina: codigo,
        nomeDisciplina: nomeLimpo || codigo,
        turma: String(seq).padStart(2, "0"),
        professor: "A definir",
        horarioSigaa,
        periodo: periodoFinal,
        origemPdf: nomeArquivo,
      });
    }
  }

  return turmas;
}

/**
 * Extrai turmas de oferta de graduação a partir de qualquer lista de oferta PDF da UnB,
 * detectando silenciosamente a estrutura da tabela e convertendo horários para SIGAA.
 */
export function parseOfertaPdf(
  paginas: PaginaPdf[],
  opcoes: OpcoesParserOfertaPdf = {}
): ResultadoOfertaPdf {
  const { periodo, deptoHint } = detectarPeriodoEOrgao(paginas);
  const periodoFinal = periodo ?? opcoes.periodoFallback ?? "2027.1";
  const avisos: string[] = [];

  const cabecalhosMat = paginas.some((pag) =>
    extrairCabecalhosMat(agruparEmLinhasComPosicao(pag.tokens)).length > 0
  );

  let turmas: TurmaOferta[];

  if (cabecalhosMat) {
    const resolvedor = criarResolvedorCodigo(opcoes, deptoHint);
    turmas = extrairLayoutAgrupadoProfessor(
      paginas,
      periodoFinal,
      resolvedor,
      opcoes.nomeArquivo
    );
  } else {
    const temCabecalhoCodigo = paginas.some(
      (pag) => detectarCabecalhoTabelaCodigo(agruparEmLinhasComPosicao(pag.tokens)) !== null
    );
    if (temCabecalhoCodigo) {
      turmas = extrairLayoutTabelaCodigo(paginas, periodoFinal, opcoes.nomeArquivo);
    } else {
      turmas = extrairLayoutGenerico(paginas, periodoFinal, opcoes.nomeArquivo);
    }
  }

  if (turmas.length === 0) {
    avisos.push("Nenhuma turma de graduação com horário válido foi identificada neste PDF.");
  }

  return {
    periodoDetectado: periodo,
    turmas,
    totalTurmas: turmas.length,
    avisos,
  };
}
