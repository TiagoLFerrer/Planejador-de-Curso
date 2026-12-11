import type {
  AtividadeExtracurricular,
  CursoResumo,
  DisciplinaNoSemestre,
  MatrizCurricular,
  MencaoUnB,
  TipoAtividadeExtra,
} from "../../types/curriculum";
import { extrairHorariosSigaa } from "../schedule/sigaaTime";
import { agruparTokensEmLinhas, type PaginaPdf, type TokenPdf } from "./extractLines";

export type TipoDocumentoSigaa = "HISTORICO" | "ATESTADO_MATRICULA" | "DESCONHECIDO";

export interface DisciplinaExtraidaPdf {
  idTemp: string;
  semestreId: string;
  codigo: string;
  nome: string;
  creditos: number;
  cargaHoraria: number;
  mencao: MencaoUnB;
  turma?: string;
  horarioSigaa?: string;
  categoriaAlvo?: DisciplinaNoSemestre["categoriaAlvo"];
  selecionada: boolean;
}

export interface AtividadeExtraidaPdf {
  idTemp: string;
  tipo: TipoAtividadeExtra;
  titulo: string;
  semestreId: string;
  creditos: number;
  cargaHoraria: number;
  incideEm: AtividadeExtracurricular["incideEm"];
  selecionada: boolean;
}

export interface ResultadoParsePdf {
  tipoDocumento: TipoDocumentoSigaa;
  cursoDetectado: string | null;
  matrizDetectada: string | null;
  periodoCabecalho: string | null;
  disciplinas: DisciplinaExtraidaPdf[];
  atividadesExtras: AtividadeExtraidaPdf[];
  avisos: string[];
}

const MENCOES_APROVADAS_EXATAS = new Set<MencaoUnB>([
  "SS",
  "MS",
  "MM",
  "APR",
  "CC",
  "CUMP",
  "DISP",
]);
const MENCOES_REPROVADAS_EXATAS = new Set<MencaoUnB>(["MI", "II", "SR"]);
const CODIGO_DISCIPLINA_RE = /\b([A-Z]{2,6}\d{3,5})\b/;
const PERIODO_ANCHOR_RE = /^(\d{4}[./][0-4]|--)$/;
const SEMESTRE_INICIO_RE = /^(?:[*e&#@§%]\s*)?(\d{4}[./][0-4]|--)(?=\s|$)/;
const DOCENTE_RE =
  /^(?:Dr\.?|Dra\.?|MSc\.?|Me\.?|Ma\.?|Esp\.?|Prof\.?|Grad\.?)\s+[A-ZÀ-Ú]/i;

function stripAccentsUpper(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function normalizarPeriodo(raw: string | null | undefined): string {
  if (!raw) {
    return "2026.1";
  }
  const limpo = raw.trim();
  if (limpo === "--") {
    return "Aproveitamento";
  }
  return limpo.replace("/", ".");
}

/**
 * Converte menções ou situações oficiais do SIGAA-UnB para MencaoUnB.
 * Regras: Passou se menção >= MM (SS, MS, MM) ou APR/CUMP/DISP/CC;
 * Trancada/Cancelada -> TR; Matriculado -> MATR; Reprovada -> MI/II/SR.
 */
export function normalizarMencaoSigaa(tokens: string[]): MencaoUnB | null {
  let notaEncontrada: MencaoUnB | null = null;
  let situacaoEncontrada: MencaoUnB | null = null;

  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const up = stripAccentsUpper(tokens[i]).replace(/[.,;:()]/g, "");
    if (!up || up === "-" || up === "--" || up === "---") continue;

    if (
      up === "TRANC" ||
      up === "TRANCADO" ||
      up === "TRANCADA" ||
      up === "TR" ||
      up === "TJ" ||
      up === "TM" ||
      up === "TP" ||
      up === "DESIST" ||
      up === "DESISTENCIA"
    ) {
      situacaoEncontrada = "TR";
      break;
    }
    if (up === "CANC" || up === "CANCELADO" || up === "CANCELADA") {
      situacaoEncontrada = "TR";
      break;
    }
    if (up === "MATR" || up === "MATRICULADO" || up === "MATRICULADA") {
      situacaoEncontrada = "MATR";
      break;
    }
    if (up === "REP" || up === "REPF" || up === "REPMF" || up === "REPROVADO" || up === "REPROVADA" || up === "REPR") {
      situacaoEncontrada = situacaoEncontrada ?? "MI";
    }
    if (up === "APR" || up === "APRN" || up === "APROVADO" || up === "APROVADA") {
      situacaoEncontrada = situacaoEncontrada ?? "APR";
    }
    if (up === "CUMP" || up === "CUMPRIU" || up === "CUMPRIDA") {
      situacaoEncontrada = situacaoEncontrada ?? "CUMP";
    }
    if (up === "DISP" || up === "DISPENSADO" || up === "DISPENSADA") {
      situacaoEncontrada = situacaoEncontrada ?? "DISP";
    }
    if (up === "CC") {
      situacaoEncontrada = situacaoEncontrada ?? "CC";
    }

    if (MENCOES_APROVADAS_EXATAS.has(up as MencaoUnB) || MENCOES_REPROVADAS_EXATAS.has(up as MencaoUnB)) {
      if (!["APR", "CUMP", "DISP", "CC"].includes(up)) {
        notaEncontrada = notaEncontrada ?? (up as MencaoUnB);
      }
    }
  }

  if (situacaoEncontrada === "TR" || situacaoEncontrada === "MATR") {
    return situacaoEncontrada;
  }
  if (notaEncontrada) {
    return notaEncontrada;
  }
  if (situacaoEncontrada) {
    return situacaoEncontrada;
  }

  const linhaCompleta = stripAccentsUpper(tokens.join(" "));
  if (linhaCompleta.includes("CREDITO CONCEDIDO")) return "CC";
  if (linhaCompleta.includes("TRANCAMENTO") || linhaCompleta.includes("TRANCADO")) return "TR";
  if (linhaCompleta.includes("MATRICULADO")) return "MATR";
  if (linhaCompleta.includes("DISPENSAD")) return "DISP";
  if (linhaCompleta.includes("APROVAD")) return "APR";
  if (linhaCompleta.includes("CUMPRIU")) return "CUMP";
  if (linhaCompleta.includes("REPROVAD")) return "MI";
  return null;
}

function mapearMarcadorCategoria(
  marcador: string | undefined,
  codigo: string,
  matrizReferencia?: MatrizCurricular | null
): DisciplinaNoSemestre["categoriaAlvo"] {
  const discMatriz = matrizReferencia?.disciplinas[codigo];
  if (discMatriz) {
    if (discMatriz.isExtensao) return "EXTENSAO";
    if (discMatriz.natureza === "OPTATIVA") return "OPTATIVA";
    if (discMatriz.natureza === "OBRIGATORIA") return "OBRIGATORIA";
  }

  if (marcador === "*" || marcador === "&" || marcador === "§") {
    return "OPTATIVA";
  }
  if (marcador === "#") {
    return "MODULO_LIVRE";
  }
  return undefined;
}

function ehLinhaDocente(texto: string): boolean {
  const limpo = texto.trim();
  if (!limpo) return false;
  if (DOCENTE_RE.test(limpo)) return true;
  // Linha típica de docente no histórico SIGAA: "Dra. NOME SOBRENOME (60h)" ou "(0h)"
  if (/\(\d{1,3}h\)/i.test(limpo) && /(?:Dr\.|Dra\.|MSc\.|Esp\.|Prof\.)/i.test(limpo)) {
    return true;
  }
  return false;
}

function ehInicioSecaoFimTabelaHistorico(normUpper: string): boolean {
  return (
    normUpper === "LEGENDA" ||
    normUpper.startsWith("LEGENDA ") ||
    normUpper.includes("CARGA HORARIA INTEGRALIZADA/PENDENTE") ||
    normUpper.includes("COMPONENTES CURRICULARES OBRIGATORIOS PENDENTES") ||
    normUpper.includes("ATIVIDADES COMPLEMENTARES") ||
    normUpper.includes("ATIVIDADES AUTONOMAS") ||
    normUpper.includes("COMPONENTES CURRICULARES COMPLEMENTARES") ||
    normUpper.includes("OBSERVACOES:") ||
    normUpper.includes("EQUIVALENCIAS")
  );
}

function ehCabecalhoOuRuidoSigaa(linha: string): boolean {
  const norm = stripAccentsUpper(linha);
  return (
    norm.startsWith("UNIVERSIDADE DE BRASILIA") ||
    norm.startsWith("SIGAA") ||
    norm.startsWith("DEG -") ||
    norm.startsWith("SAA -") ||
    norm.startsWith("CAMPUS DARCY RIBEIRO") ||
    norm.startsWith("CREDENCIADA CONFORME") ||
    norm.startsWith("NA SECAO 01") ||
    norm.startsWith("ANO/PERIODO") ||
    norm.startsWith("LETIVO COMPONENTE CURRICULAR") ||
    norm.startsWith("COMPONENTE CURRICULAR CH") ||
    norm.startsWith("PAGINA ") ||
    norm.startsWith("EMITIDO EM") ||
    norm.startsWith("PARA VERIFICAR A AUTENTICIDADE") ||
    norm.startsWith("E O CODIGO DE VERIFICACAO") ||
    norm.startsWith("CODIGO DO COMPONENTE")
  );
}

function inferirTipoAtividadeExtra(texto: string): {
  tipo: TipoAtividadeExtra;
  incideEm: AtividadeExtracurricular["incideEm"];
} {
  const norm = stripAccentsUpper(texto);
  if (norm.includes("MONITORIA")) {
    return { tipo: "MONITORIA", incideEm: "MODULO_LIVRE" };
  }
  if (norm.includes("TUTORIA")) {
    return { tipo: "TUTORIA", incideEm: "MODULO_LIVRE" };
  }
  if (norm.includes("PIBIC") || norm.includes("PROIC") || norm.includes("INICIACAO CIENTIFICA")) {
    return { tipo: "INICIACAO_CIENTIFICA", incideEm: "OPTATIVA" };
  }
  if (/\bPET\b/.test(norm)) {
    return { tipo: "PET", incideEm: "COMPLEMENTAR" };
  }
  if (norm.includes("EMPRESA JUNIOR")) {
    return { tipo: "EMPRESA_JUNIOR", incideEm: "COMPLEMENTAR" };
  }
  if (norm.includes("EXTENSAO") || norm.includes("EXTENSIONISTA") || /\bACE\b/.test(norm)) {
    return { tipo: "EXTENSAO_EXTRA", incideEm: "EXTENSAO" };
  }
  return { tipo: "COMPLEMENTAR", incideEm: "COMPLEMENTAR" };
}

function extrairCargaHorariaLinha(
  linha: string,
  codigo: string,
  matrizReferencia?: MatrizCurricular | null
): { cargaHoraria: number; creditos: number } {
  const chExplicita = linha.match(/\b(\d{2,3})\s*h\b/i);
  if (chExplicita) {
    const ch = Number(chExplicita[1]);
    return { cargaHoraria: ch, creditos: Math.max(0, Math.round(ch / 15)) };
  }

  const tokens = linha.split(/\s+/);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const m = tokens[i].match(/^(\d{2,3})$/);
    if (m) {
      const val = Number(m[1]);
      if (val >= 15 && val <= 360 && val % 15 === 0) {
        return { cargaHoraria: val, creditos: Math.round(val / 15) };
      }
    }
  }

  const discMatriz = matrizReferencia?.disciplinas[codigo];
  if (discMatriz) {
    return {
      cargaHoraria: discMatriz.cargaHoraria,
      creditos: discMatriz.creditos,
    };
  }

  return { cargaHoraria: 60, creditos: 4 };
}

function extrairTurma(linha: string, codigo: string): string | undefined {
  const aposCodigo = linha.split(codigo)[1] ?? "";
  const m = aposCodigo.match(
    /\b(?:TURMA\s+)?(\d{2})\b(?=\s+(?:\d{2,3}h?|\d{2,6}[MTN]|\d{1,3}(?:[.,]\d+)?%?|--\b|[A-Z]{2,5}\b))/i
  );
  return m ? m[1] : undefined;
}

function limparNomeDisciplina(
  linha: string,
  codigo: string,
  horarioSigaa: string
): string {
  let parte = linha.split(codigo)[1] ?? linha;
  if (horarioSigaa) {
    for (const bloco of horarioSigaa.split(" ")) {
      parte = parte.replace(new RegExp(`\\b${bloco}\\b`, "gi"), " ");
    }
  }
  parte = parte
    .replace(/\b\d{1,3}(?:[.,]\d+)?\s*%\b/g, " ")
    .replace(/\b\d{2,3}\s*h\b/gi, " ")
    .replace(
      /\b(?:SS|MS|MM|MI|II|SR|TRANC|TR|CANC|REP|REPF|REPMF|CC|DISP|APR|CUMP|MATR|APROVADO|CUMPRIU|MATRICULADO|TRANCADO|DISPENSADO|REPROVADO)\b.*$/i,
      ""
    )
    .replace(/\s+\d{2,3}(?:\s+\d{1,3})*\s*$/, "")
    .replace(/^[\s\-–:]+/, "")
    .replace(/\s+/g, " ")
    .trim();

  return parte;
}

function extrairCampoCabecalhoPorTokens(
  tokens: TokenPdf[],
  labelRegex: RegExp
): string | null {
  const labelToken = tokens.find((t) => labelRegex.test(t.text));
  if (!labelToken) return null;

  const mesmosY = tokens
    .filter(
      (t) =>
        t !== labelToken &&
        Math.abs(t.y - labelToken.y) <= 8 &&
        t.x > labelToken.x + 2
    )
    .sort((a, b) => a.x - b.x);

  if (mesmosY.length === 0) return null;

  // Corta caso encontre outro rótulo na mesma linha (ex.: "Status:", "Perfil Inicial:")
  const partes: string[] = [];
  for (const t of mesmosY) {
    if (
      /^(?:Status|Turno|Modalidade|Grau|Perfil\s+Inicial|Prazo|Forma\s+de\s+Ingresso):/i.test(
        t.text
      )
    ) {
      break;
    }
    partes.push(t.text);
  }
  const valor = partes.join(" ").replace(/\s+/g, " ").trim();
  return valor || null;
}

function extrairMetadadosCabecalho(
  linhas: string[],
  tokensPagina1?: TokenPdf[]
): {
  cursoDetectado: string | null;
  matrizDetectada: string | null;
  periodoCabecalho: string | null;
} {
  let cursoDetectado: string | null = null;
  let matrizDetectada: string | null = null;
  let periodoCabecalho: string | null = null;

  if (tokensPagina1 && tokensPagina1.length > 0) {
    cursoDetectado = extrairCampoCabecalhoPorTokens(tokensPagina1, /^Curso:$/i);
    const currBruto = extrairCampoCabecalhoPorTokens(
      tokensPagina1,
      /^(?:Curr[ií]culo|Estrutura\s+Curricular|Matriz\s+Curricular):$/i
    );
    if (currBruto) {
      const m = currBruto.match(/([A-Z0-9]+\/[0-9-]+)/i);
      matrizDetectada = m ? m[1] : currBruto.split(/\s+/)[0];
    }
    const perBruto = extrairCampoCabecalhoPorTokens(
      tokensPagina1,
      /^Per[ií]odo\s+Letivo(?:\s+Atual)?:$/i
    );
    if (perBruto) {
      const m = perBruto.match(/(\d{4}[./][0-4])/);
      if (m) periodoCabecalho = normalizarPeriodo(m[1]);
    }
  }

  for (const linha of linhas.slice(0, 50)) {
    if (!cursoDetectado) {
      const mCurso = linha.match(
        /(?:^|\b)Curso:\s*([^|]+?)(?:\s+(?:Status|Turno|Modalidade|Grau):|$)/i
      );
      if (mCurso && mCurso[1].trim() && mCurso[1].trim() !== "-") {
        cursoDetectado = mCurso[1].trim();
      }
    }
    if (!matrizDetectada) {
      const mMatriz = linha.match(
        /(?:Curr[ií]culo|Estrutura Curricular|Matriz Curricular):\s*([A-Z0-9./-]+)/i
      );
      if (mMatriz) {
        matrizDetectada = mMatriz[1].trim();
      } else {
        const mLinhaSolta = linha.match(/^([A-Z0-9]+\/[0-9-]+)\s*-\s*\d{4}\.\d$/i);
        if (mLinhaSolta) {
          matrizDetectada = mLinhaSolta[1].trim();
        }
      }
    }
    if (!periodoCabecalho) {
      const mPeriodo = linha.match(
        /Per[ií]odo\s+Letivo(?:\s+Atual)?:\s*(\d{4}[./][0-4])/i
      );
      if (mPeriodo) {
        periodoCabecalho = normalizarPeriodo(mPeriodo[1]);
      }
    }
  }

  return { cursoDetectado, matrizDetectada, periodoCabecalho };
}

/**
 * Parser geométrico principal para arquivos PDF do SIGAA-UnB (Histórico Escolar e Atestado).
 * Agrupa células usando âncoras de período e bandas verticais, evitando mistura com docentes,
 * ENADE e a seção final de Obrigatórias Pendentes.
 */
export function parsePaginasSigaa(
  paginas: PaginaPdf[],
  matrizReferencia?: MatrizCurricular | null
): ResultadoParsePdf {
  if (paginas.length === 0) {
    return parseLinhasSigaa([], matrizReferencia);
  }

  const todasLinhas = paginas.flatMap((p) => agruparTokensEmLinhas(p.tokens));
  const textoCompleto = stripAccentsUpper(todasLinhas.join("\n"));

  let tipoDocumento: TipoDocumentoSigaa = "DESCONHECIDO";
  if (textoCompleto.includes("ATESTADO DE MATRICULA")) {
    tipoDocumento = "ATESTADO_MATRICULA";
  } else if (textoCompleto.includes("HISTORICO ESCOLAR")) {
    tipoDocumento = "HISTORICO";
  }

  // Para Atestado de Matrícula, o parser por linhas já funciona com alta precisão
  if (tipoDocumento === "ATESTADO_MATRICULA") {
    return parseLinhasSigaa(todasLinhas, matrizReferencia);
  }

  const { cursoDetectado, matrizDetectada, periodoCabecalho } =
    extrairMetadadosCabecalho(todasLinhas, paginas[0]?.tokens);

  const disciplinas: DisciplinaExtraidaPdf[] = [];
  const avisos: string[] = [];
  let seqDisc = 1;
  let dentroDaTabelaCursados = false;
  let encerrouTabelaCursados = false;

  for (const pagina of paginas) {
    if (encerrouTabelaCursados) break;

    const linhasPagina = agruparTokensEmLinhas(pagina.tokens);

    // Determina limite Y superior (abaixo de "Componentes Curriculares Cursados/Cursando" ou cabeçalho)
    let yInicioTabela = Infinity;
    let yFimTabela = -Infinity;

    // Agrupa tokens por linha aproximada para detectar limites da tabela na página
    const linhasComY = new Map<number, string>();
    for (const tok of pagina.tokens) {
      const yKey = Math.round(tok.y / 3) * 3;
      const atual = linhasComY.get(yKey);
      linhasComY.set(yKey, atual ? `${atual} ${tok.text}` : tok.text);
    }

    const ysOrdenados = Array.from(linhasComY.keys()).sort((a, b) => b - a);
    for (const yKey of ysOrdenados) {
      const textoLinha = linhasComY.get(yKey) ?? "";
      const normLinha = stripAccentsUpper(textoLinha);

      if (
        normLinha.includes("COMPONENTES CURRICULARES CURSADOS") ||
        normLinha.includes("COMPONENTE CURRICULAR CH")
      ) {
        dentroDaTabelaCursados = true;
        yInicioTabela = Math.min(yInicioTabela, yKey - 2);
        continue;
      }

      if (dentroDaTabelaCursados && ehInicioSecaoFimTabelaHistorico(normLinha)) {
        yFimTabela = Math.max(yFimTabela, yKey + 2);
        encerrouTabelaCursados = true;
        break;
      }
    }

    if (!dentroDaTabelaCursados && pagina.pagina === 1) {
      // Fallback caso o título da tabela tenha quebrado diferente
      if (linhasPagina.some((l) => PERIOD_ROW_HINT.test(l))) {
        dentroDaTabelaCursados = true;
      } else {
        continue;
      }
    }

    if (!dentroDaTabelaCursados) continue;

    // Coleta tokens úteis dentro da região da tabela desta página
    const tokensTabela = pagina.tokens.filter(
      (t) => t.y < yInicioTabela && t.y > yFimTabela && !ehCabecalhoOuRuidoSigaa(t.text)
    );
    if (tokensTabela.length === 0) continue;

    // Identifica coluna "CH" no cabeçalho da tabela para delimitar exatamente onde termina o nome da disciplina
    const chHeaderToken = pagina.tokens.find(
      (t) => t.text.trim().toUpperCase() === "CH" && t.y >= yInicioTabela - 5 && t.y <= yInicioTabela + 25
    );
    const xChHeaderLimite = chHeaderToken ? chHeaderToken.x - 8 : null;

    // Identifica âncoras de período na coluna esquerda (menor X dentre tokens de período)
    const candidatosPeriodo = tokensTabela.filter((t) => PERIODO_ANCHOR_RE.test(t.text.trim()));
    if (candidatosPeriodo.length === 0) continue;

    const minXPeriodo = Math.min(...candidatosPeriodo.map((t) => t.x));
    const ancoras = candidatosPeriodo
      .filter((t) => t.x <= minXPeriodo + 25)
      .sort((a, b) => b.y - a.y);

    if (ancoras.length === 0) continue;

    for (let k = 0; k < ancoras.length; k += 1) {
      const ancora = ancoras[k];
      const ySup =
        k === 0
          ? Math.min(yInicioTabela, ancora.y + 24)
          : (ancoras[k - 1].y + ancora.y) / 2;
      const yInf =
        k === ancoras.length - 1
          ? Math.max(yFimTabela, ancora.y - 24)
          : (ancora.y + ancoras[k + 1].y) / 2;

      const tokensLinha = tokensTabela.filter(
        (t) => t.y <= ySup && t.y > yInf && t !== ancora
      );
      if (tokensLinha.length === 0) continue;

      // Ignora linha do ENADE
      if (
        tokensLinha.some(
          (t) =>
            t.text.trim().toUpperCase() === "ENADE" ||
            stripAccentsUpper(t.text).includes("INGRESSANTE REGULAR")
        )
      ) {
        continue;
      }

      // Localiza código da disciplina na faixa central da âncora (|y - ancora.y| <= 10)
      const tokensCentro = tokensLinha
        .filter((t) => Math.abs(t.y - ancora.y) <= 10)
        .sort((a, b) => a.x - b.x);

      let codigoToken = tokensCentro.find((t) => CODIGO_DISCIPLINA_RE.test(t.text));
      if (!codigoToken) {
        codigoToken = tokensLinha.find((t) => CODIGO_DISCIPLINA_RE.test(t.text));
      }
      if (!codigoToken) continue;

      const codMatch = codigoToken.text.match(CODIGO_DISCIPLINA_RE);
      if (!codMatch) continue;
      const codigo = codMatch[1].toUpperCase();

      // Marcador opcional (*, #, e, &, @, §, %) entre o período e o código
      const marcadorToken = tokensCentro.find(
        (t) =>
          t.x > ancora.x &&
          t.x < codigoToken!.x &&
          /^[*e&#@§%]$/.test(t.text.trim())
      );
      const marcador = marcadorToken?.text.trim();

      // Localiza coluna CH (à direita do código) para separar o nome da disciplina das colunas numéricas/situação
      const candidatosDireita = tokensCentro.filter((t) => t.x > codigoToken!.x + 2);
      const chToken = candidatosDireita.find((t) => {
        if (xChHeaderLimite !== null && t.x < xChHeaderLimite) return false;
        const m = t.text.trim().match(/^(\d{1,3})h?$/i);
        if (!m) return false;
        const val = Number(m[1]);
        return val >= 15 && val <= 360 && val % 15 === 0;
      });

      const xLimiteColunasDireita =
        xChHeaderLimite ?? (chToken ? chToken.x - 4 : codigoToken.x + 2);
      const tokensDireita = candidatosDireita.filter(
        (t) => t.x >= xLimiteColunasDireita
      );
      const textoDireita = tokensDireita.map((t) => t.text).join(" ");
      let mencao = normalizarMencaoSigaa(tokensDireita.map((t) => t.text));
      if (!mencao || mencao === "APR" || mencao === "MI") {
        const tokensDireitaBanda = tokensLinha
          .filter((t) => t.x >= xLimiteColunasDireita)
          .sort((a, b) => a.x - b.x);
        const mencaoBanda = normalizarMencaoSigaa(tokensDireitaBanda.map((t) => t.text));
        if (mencaoBanda) {
          mencao = mencaoBanda;
        }
      }
      if (!mencao) continue;

      // Carga horária (primeiro múltiplo de 15 válido na direita, ou da matriz)
      let cargaHoraria = 0;
      let creditos = 0;
      if (chToken) {
        const val = Number(chToken.text.trim().match(/^(\d{1,3})/i)![1]);
        cargaHoraria = val;
        creditos = Math.round(val / 15);
      } else {
        const fallbackCh = extrairCargaHorariaLinha(textoDireita, codigo, matrizReferencia);
        cargaHoraria = fallbackCh.cargaHoraria;
        creditos = fallbackCh.creditos;
      }

      // Turma (segundo número após CH, ex: 06, 01, 14)
      let turma: string | undefined;
      let passouCh = false;
      for (const td of tokensDireita) {
        const txt = td.text.trim();
        if (!passouCh && /^\d{2,3}$/.test(txt)) {
          passouCh = true;
          continue;
        }
        if (passouCh && /^\d{2}$/.test(txt)) {
          turma = txt;
          break;
        }
      }

      // Nome da disciplina: tokens entre ancora.x e a coluna CH (excluindo código, marcador e linhas de docentes)
      const tokensNome = tokensLinha.filter(
        (t) =>
          t !== codigoToken &&
          t !== marcadorToken &&
          t.x > ancora.x + 12 &&
          t.x < xLimiteColunasDireita &&
          !/^[*e&#@§%]$/.test(t.text.trim())
      );
      const subLinhasNome = agruparTokensEmLinhas(tokensNome, 2.5).filter(
        (l) => !ehLinhaDocente(l) && !ehCabecalhoOuRuidoSigaa(l)
      );
      const nomeExtraido = subLinhasNome.join(" ").replace(/\s+/g, " ").trim();
      const nome =
        nomeExtraido || matrizReferencia?.disciplinas[codigo]?.nome || codigo;

      const horarioSigaa = extrairHorariosSigaa(textoDireita);
      const semestreId = normalizarPeriodo(ancora.text);
      const categoriaAlvo = mapearMarcadorCategoria(marcador, codigo, matrizReferencia);

      const jaExiste = disciplinas.some(
        (d) => d.semestreId === semestreId && d.codigo === codigo && d.mencao === mencao
      );
      if (jaExiste) continue;

      disciplinas.push({
        idTemp: `pdf_disc_${seqDisc++}`,
        semestreId,
        codigo,
        nome,
        creditos,
        cargaHoraria,
        mencao,
        turma,
        horarioSigaa: horarioSigaa || undefined,
        categoriaAlvo,
        selecionada: true,
      });
    }
  }

  // Caso o documento tenha formato atípico e o parser geométrico não tenha capturado nada,
  // faz fallback para o parser textual por linhas.
  if (disciplinas.length === 0) {
    return parseLinhasSigaa(todasLinhas, matrizReferencia);
  }

  if (tipoDocumento === "DESCONHECIDO") {
    tipoDocumento = "HISTORICO";
  }

  if (!disciplinas.some((d) => Boolean(d.horarioSigaa))) {
    avisos.push(
      "O Histórico Escolar do SIGAA normalmente não inclui horários semanais das turmas. Caso queira importar os horários atuais, anexe também o Atestado de Matrícula ou preencha na tabela."
    );
  }

  return {
    tipoDocumento,
    cursoDetectado,
    matrizDetectada,
    periodoCabecalho,
    disciplinas,
    atividadesExtras: [],
    avisos,
  };
}

const PERIOD_ROW_HINT = /^(?:[*e&#@§%]\s*)?\d{4}\.[0-4]\b.*\b[A-Z]{2,6}\d{3,5}\b/;

/**
 * Faz parsing de linhas textuais extraídas de um Histórico Escolar ou Atestado de Matrícula do SIGAA-UnB.
 */
export function parseLinhasSigaa(
  linhasBrutas: string[],
  matrizReferencia?: MatrizCurricular | null
): ResultadoParsePdf {
  const linhas = linhasBrutas.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const textoCompleto = stripAccentsUpper(linhas.join("\n"));

  let tipoDocumento: TipoDocumentoSigaa = "DESCONHECIDO";
  if (textoCompleto.includes("ATESTADO DE MATRICULA")) {
    tipoDocumento = "ATESTADO_MATRICULA";
  } else if (textoCompleto.includes("HISTORICO ESCOLAR")) {
    tipoDocumento = "HISTORICO";
  }

  const { cursoDetectado, matrizDetectada, periodoCabecalho } =
    extrairMetadadosCabecalho(linhas);

  const disciplinas: DisciplinaExtraidaPdf[] = [];
  const atividadesExtras: AtividadeExtraidaPdf[] = [];
  const avisos: string[] = [];

  let emSecaoAtividades = false;
  let encerrouTabelaPrincipal = false;
  let seqDisc = 1;
  let seqExtra = 1;

  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i];
    const norm = stripAccentsUpper(linha);

    if (
      norm.includes("ATIVIDADES COMPLEMENTARES") ||
      norm.includes("ATIVIDADES AUTONOMAS") ||
      norm.includes("ATIVIDADES DE EXTENSAO") ||
      norm.includes("COMPONENTES CURRICULARES COMPLEMENTARES")
    ) {
      emSecaoAtividades = true;
      encerrouTabelaPrincipal = true;
      continue;
    }

    if (
      tipoDocumento !== "ATESTADO_MATRICULA" &&
      (norm.includes("COMPONENTES CURRICULARES OBRIGATORIOS PENDENTES") ||
        norm.includes("CARGA HORARIA INTEGRALIZADA/PENDENTE"))
    ) {
      encerrouTabelaPrincipal = true;
      emSecaoAtividades = false;
      continue;
    }

    if (
      norm === "LEGENDA" ||
      norm.startsWith("LEGENDA ") ||
      norm.includes("OBSERVACOES:")
    ) {
      emSecaoAtividades = false;
      if (disciplinas.length > 0 && tipoDocumento !== "ATESTADO_MATRICULA") {
        encerrouTabelaPrincipal = true;
      }
      continue;
    }

    if (ehCabecalhoOuRuidoSigaa(linha) || ehLinhaDocente(linha)) {
      continue;
    }

    if (
      norm.includes("ENADE") ||
      norm.includes("INGRESSANTE REGULAR NAO HABILITADO")
    ) {
      continue;
    }

    const semMatch = linha.match(SEMESTRE_INICIO_RE);
    const codMatch = linha.match(CODIGO_DISCIPLINA_RE);

    const palavraExtra =
      norm.includes("MONITORIA") ||
      norm.includes("TUTORIA") ||
      norm.includes("PIBIC") ||
      norm.includes("PROIC") ||
      /\bPET\b/.test(norm) ||
      norm.includes("EMPRESA JUNIOR") ||
      norm.includes("INICIACAO CIENTIFICA");

    if ((emSecaoAtividades || palavraExtra) && !codMatch) {
      const chMatch = linha.match(/\b(\d{1,3})\s*h\b/i);
      if (chMatch) {
        const ch = Number(chMatch[1]);
        const { tipo, incideEm } = inferirTipoAtividadeExtra(linha);
        const semExtra = semMatch
          ? normalizarPeriodo(semMatch[1])
          : periodoCabecalho ?? "2026.1";
        const tituloLimpo = linha
          .replace(SEMESTRE_INICIO_RE, "")
          .replace(/\b\d{1,3}\s*h\b/gi, "")
          .replace(/\s+/g, " ")
          .trim();

        if (tituloLimpo.length >= 3) {
          atividadesExtras.push({
            idTemp: `pdf_extra_${seqExtra++}`,
            tipo,
            titulo: tituloLimpo,
            semestreId: semExtra,
            cargaHoraria: ch,
            creditos: Math.round((ch / 15) * 10) / 10,
            incideEm,
            selecionada: true,
          });
        }
        continue;
      }
    }

    if (encerrouTabelaPrincipal && tipoDocumento !== "ATESTADO_MATRICULA") {
      continue;
    }

    if (!codMatch) {
      if (
        disciplinas.length > 0 &&
        !semMatch &&
        !norm.includes("TOTAL") &&
        !norm.includes("CARGA HORARIA") &&
        linha.length <= 70
      ) {
        const ultima = disciplinas[disciplinas.length - 1];
        const horarioExtra = extrairHorariosSigaa(linha);
        if (horarioExtra && !ultima.horarioSigaa) {
          ultima.horarioSigaa = horarioExtra;
        } else if (
          /^[A-ZÀ-Ú0-9\s\-:]+$/i.test(linha) &&
          !normalizarMencaoSigaa(linha.split(/\s+/)) &&
          ultima.nome.length < 70
        ) {
          ultima.nome = `${ultima.nome} ${linha}`.replace(/\s+/g, " ").trim();
        }
      }
      continue;
    }

    const codigo = codMatch[1].toUpperCase();
    let linhaCompleta = linha;
    let mencao = normalizarMencaoSigaa(linha.split(/\s+/));

    if (!mencao) {
      let avanco = 0;
      let acumulado = linha;
      for (let j = i + 1; j < Math.min(i + 4, linhas.length); j += 1) {
        const prox = linhas[j];
        if (
          prox.match(CODIGO_DISCIPLINA_RE) ||
          prox.match(SEMESTRE_INICIO_RE) ||
          ehInicioSecaoFimTabelaHistorico(stripAccentsUpper(prox))
        ) {
          break;
        }
        if (ehLinhaDocente(prox)) {
          avanco += 1;
          continue;
        }
        acumulado = `${acumulado} ${prox}`;
        avanco += 1;
        const mencaoProx = normalizarMencaoSigaa(prox.split(/\s+/));
        if (mencaoProx) {
          linhaCompleta = acumulado;
          mencao = mencaoProx;
          i += avanco;
          break;
        }
      }
    }

    const horarioSigaa = extrairHorariosSigaa(linhaCompleta);

    if (tipoDocumento === "ATESTADO_MATRICULA") {
      mencao = mencao ?? "MATR";
    } else if (!mencao) {
      if (horarioSigaa) {
        mencao = "MATR";
      } else {
        continue;
      }
    }

    const marcadorMatch = linhaCompleta.match(/([*e&#@§%])\s+[A-Z]{2,6}\d{3,5}/);
    const marcador = marcadorMatch?.[1];

    const semestreId = semMatch
      ? normalizarPeriodo(semMatch[1])
      : periodoCabecalho ?? "2026.1";

    const { cargaHoraria, creditos } = extrairCargaHorariaLinha(
      linhaCompleta,
      codigo,
      matrizReferencia
    );
    const turma = extrairTurma(linhaCompleta, codigo);
    const nome =
      limparNomeDisciplina(linhaCompleta, codigo, horarioSigaa) ||
      matrizReferencia?.disciplinas[codigo]?.nome ||
      codigo;

    const jaExiste = disciplinas.some(
      (d) => d.semestreId === semestreId && d.codigo === codigo && d.mencao === mencao
    );
    if (jaExiste) {
      continue;
    }

    disciplinas.push({
      idTemp: `pdf_disc_${seqDisc++}`,
      semestreId,
      codigo,
      nome,
      creditos,
      cargaHoraria,
      mencao,
      turma,
      horarioSigaa: horarioSigaa || undefined,
      categoriaAlvo: mapearMarcadorCategoria(marcador, codigo, matrizReferencia),
      selecionada: true,
    });
  }

  if (tipoDocumento === "DESCONHECIDO" && disciplinas.length > 0) {
    const temHorarios = disciplinas.some((d) => Boolean(d.horarioSigaa));
    tipoDocumento = temHorarios ? "ATESTADO_MATRICULA" : "HISTORICO";
  }

  if (disciplinas.length === 0) {
    avisos.push(
      "Nenhuma disciplina foi reconhecida automaticamente. Verifique se o PDF é um Histórico Escolar ou Atestado de Matrícula emitido pelo SIGAA-UnB."
    );
  } else if (!disciplinas.some((d) => Boolean(d.horarioSigaa))) {
    avisos.push(
      "O Histórico Escolar do SIGAA normalmente não imprime os horários semanais das turmas. Se quiser importar os horários atuais, anexe também o Atestado de Matrícula ou preencha na tabela."
    );
  }

  return {
    tipoDocumento,
    cursoDetectado,
    matrizDetectada,
    periodoCabecalho,
    disciplinas,
    atividadesExtras,
    avisos,
  };
}

/**
 * Mescla múltiplos resultados (ex.: Histórico Escolar + Atestado de Matrícula),
 * completando horários e turmas sem duplicar disciplinas no mesmo semestre.
 */
export function mesclarResultadosPdf(resultados: ResultadoParsePdf[]): ResultadoParsePdf {
  if (resultados.length === 0) {
    return {
      tipoDocumento: "DESCONHECIDO",
      cursoDetectado: null,
      matrizDetectada: null,
      periodoCabecalho: null,
      disciplinas: [],
      atividadesExtras: [],
      avisos: [],
    };
  }

  if (resultados.length === 1) {
    return resultados[0];
  }

  const disciplinasMescladas: DisciplinaExtraidaPdf[] = [];
  const extrasMescladas: AtividadeExtraidaPdf[] = [];
  const avisos = new Set<string>();

  let cursoDetectado: string | null = null;
  let matrizDetectada: string | null = null;
  let periodoCabecalho: string | null = null;
  let tipoPrincipal: TipoDocumentoSigaa = "DESCONHECIDO";

  for (const res of resultados) {
    if (res.tipoDocumento === "HISTORICO") {
      tipoPrincipal = "HISTORICO";
    } else if (tipoPrincipal === "DESCONHECIDO" && res.tipoDocumento !== "DESCONHECIDO") {
      tipoPrincipal = res.tipoDocumento;
    }

    cursoDetectado = cursoDetectado ?? res.cursoDetectado;
    matrizDetectada = matrizDetectada ?? res.matrizDetectada;
    periodoCabecalho = periodoCabecalho ?? res.periodoCabecalho;

    for (const disc of res.disciplinas) {
      const existente = disciplinasMescladas.find(
        (d) =>
          d.semestreId === disc.semestreId &&
          d.codigo === disc.codigo &&
          (d.mencao === disc.mencao || disc.mencao === "MATR")
      );
      if (existente) {
        if (!existente.horarioSigaa && disc.horarioSigaa) {
          existente.horarioSigaa = disc.horarioSigaa;
        }
        if (!existente.turma && disc.turma) {
          existente.turma = disc.turma;
        }
      } else {
        disciplinasMescladas.push({ ...disc });
      }
    }

    for (const extra of res.atividadesExtras) {
      const dup = extrasMescladas.some(
        (e) =>
          e.semestreId === extra.semestreId &&
          stripAccentsUpper(e.titulo) === stripAccentsUpper(extra.titulo)
      );
      if (!dup) {
        extrasMescladas.push({ ...extra });
      }
    }

    for (const aviso of res.avisos) {
      avisos.add(aviso);
    }
  }

  if (disciplinasMescladas.some((d) => Boolean(d.horarioSigaa))) {
    for (const aviso of Array.from(avisos)) {
      if (aviso.includes("normalmente não")) {
        avisos.delete(aviso);
      }
    }
  }

  return {
    tipoDocumento: tipoPrincipal,
    cursoDetectado,
    matrizDetectada,
    periodoCabecalho,
    disciplinas: disciplinasMescladas,
    atividadesExtras: extrasMescladas,
    avisos: Array.from(avisos),
  };
}

/**
 * Tenta localizar o curso correspondente no catálogo da UnB,
 * priorizando o código exato da matriz curricular detectada e depois nome/grau/turno.
 */
export function sugerirCursoNoCatalogo(
  cursoDetectado: string | null,
  cursos: CursoResumo[],
  matrizDetectada?: string | null
): CursoResumo | null {
  if (matrizDetectada) {
    const matrizNorm = matrizDetectada.trim().toUpperCase();
    const porMatriz = cursos.find(
      (c) =>
        c.possuiDados &&
        c.matrizes.some((m) => m.codigoMatriz.toUpperCase() === matrizNorm)
    );
    if (porMatriz) {
      return porMatriz;
    }
  }

  if (!cursoDetectado) {
    return null;
  }

  const normDetectado = stripAccentsUpper(cursoDetectado);
  // Remove sufixo de departamento após '/' (ex.: "MATEMÁTICA/MAT - BACHARELADO - DIURNO")
  const parteNome = stripAccentsUpper(cursoDetectado.split("/")[0].split(" - ")[0]);

  const candidatos = cursos.filter((c) => {
    const normNome = stripAccentsUpper(c.nome);
    return (
      normNome === parteNome ||
      normDetectado.includes(normNome) ||
      normNome.includes(parteNome)
    );
  });

  if (candidatos.length === 0) {
    return null;
  }

  const pontuar = (c: CursoResumo): number => {
    let score = 0;
    const normNome = stripAccentsUpper(c.nome);
    if (c.possuiDados) score += 100;
    if (normNome === parteNome) score += 40;
    if (normDetectado.includes(stripAccentsUpper(c.grau))) score += 25;
    if (normDetectado.includes(stripAccentsUpper(c.turno))) score += 20;
    return score;
  };

  return [...candidatos].sort((a, b) => pontuar(b) - pontuar(a))[0];
}
