import type {
  AtividadeExtracurricular,
  CursoResumo,
  MatrizCurricular,
  MencaoUnB,
  TipoAtividadeExtra,
} from "../../types/curriculum";
import { extrairHorariosSigaa } from "../schedule/sigaaTime";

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

const MENCOES_EXATAS = new Set<MencaoUnB>([
  "SS",
  "MS",
  "MM",
  "MI",
  "II",
  "SR",
  "TR",
  "CC",
  "DISP",
  "APR",
  "CUMP",
  "MATR",
]);

const CODIGO_DISCIPLINA_RE = /\b([A-Z]{2,6}\d{3,5})\b/;
const SEMESTRE_INICIO_RE = /^(?:[*e&#§]\s*)?(\d{4}[./][0-4]|--)(?=\s|$)/;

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
 * Converte menções curtas ou descrições textuais do SIGAA para MencaoUnB.
 */
export function normalizarMencaoSigaa(tokens: string[]): MencaoUnB | null {
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const up = stripAccentsUpper(tokens[i]).replace(/[.,;:()]/g, "");
    if (MENCOES_EXATAS.has(up as MencaoUnB)) {
      return up as MencaoUnB;
    }
    if (up === "APROVADO" || up === "APROVADA") return "APR";
    if (up === "CUMPRIU" || up === "CUMPRIDA") return "CUMP";
    if (up === "DISPENSADO" || up === "DISPENSADA") return "DISP";
    if (up === "MATRICULADO" || up === "MATRICULADA") return "MATR";
    if (up === "TRANCADO" || up === "TRANCADA" || up === "TRANC") return "TR";
    if (up === "REPROVADO" || up === "REPROVADA" || up === "REPR") return "MI";
  }

  const linhaCompleta = stripAccentsUpper(tokens.join(" "));
  if (linhaCompleta.includes("CREDITO CONCEDIDO")) return "CC";
  if (linhaCompleta.includes("MATRICULADO")) return "MATR";
  if (linhaCompleta.includes("TRANCAMENTO") || linhaCompleta.includes("TRANCADO")) return "TR";
  if (linhaCompleta.includes("DISPENSAD")) return "DISP";
  if (linhaCompleta.includes("APROVAD")) return "APR";
  if (linhaCompleta.includes("CUMPRIU")) return "CUMP";
  if (linhaCompleta.includes("REPROVAD")) return "MI";
  return null;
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

function ehCabecalhoOuRuidoSigaa(linha: string): boolean {
  const norm = stripAccentsUpper(linha);
  return (
    norm.startsWith("UNIVERSIDADE DE BRASILIA") ||
    norm.startsWith("SIGAA") ||
    norm.startsWith("ANO/PERIODO") ||
    norm.startsWith("COMPONENTES CURRICULARES") ||
    norm.startsWith("COMPONENTE CURRICULAR") ||
    norm.startsWith("LEGENDA") ||
    norm.startsWith("PAGINA ") ||
    norm.startsWith("EMITIDO EM") ||
    norm.startsWith("PARA VERIFICAR A AUTENTICIDADE") ||
    norm.startsWith("CODIGO DO COMPONENTE")
  );
}

function extrairCargaHorariaLinha(
  linha: string,
  codigo: string,
  matrizReferencia?: MatrizCurricular | null
): { cargaHoraria: number; creditos: number } {
  // Procura padrões explícitos como "60h" ou "90 h"
  const chExplicita = linha.match(/\b(\d{2,3})\s*h\b/i);
  if (chExplicita) {
    const ch = Number(chExplicita[1]);
    return { cargaHoraria: ch, creditos: Math.max(0, Math.round(ch / 15)) };
  }

  // No histórico do SIGAA a CH costuma ser um múltiplo de 15 (30, 45, 60, 75, 90, 120...) antes da frequência/menção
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
  // Turma típica aparece logo após o nome ou antes da CH/horário como 2 dígitos (01, 02, A, B)
  const aposCodigo = linha.split(codigo)[1] ?? "";
  const m = aposCodigo.match(/\b(?:TURMA\s+)?(\d{2})\b(?=\s+(?:\d{2,3}h?|\d{2,6}[MTN]|\d{1,3}(?:,\d+)?%|[A-Z]{2,4}\b))/i);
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
  // Remove colunas finais típicas: turma, CH, frequência, nota/menção
  parte = parte
    .replace(/\b\d{1,3}(?:[.,]\d+)?\s*%\b/g, " ")
    .replace(/\b\d{2,3}\s*h\b/gi, " ")
    .replace(
      /\b(?:SS|MS|MM|MI|II|SR|TR|CC|DISP|APR|CUMP|MATR|APROVADO|CUMPRIU|MATRICULADO|TRANCADO|DISPENSADO|REPROVADO)\b.*$/i,
      ""
    )
    .replace(/\s+\d{2,3}(?:\s+\d{1,3})*\s*$/, "")
    .replace(/^[\s\-–:]+/, "")
    .replace(/\s+/g, " ")
    .trim();

  return parte;
}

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

  let cursoDetectado: string | null = null;
  let matrizDetectada: string | null = null;
  let periodoCabecalho: string | null = null;

  for (const linha of linhas.slice(0, 45)) {
    const mCurso = linha.match(/(?:^|\b)Curso:\s*([^|]+?)(?:\s+(?:Status|Turno|Modalidade|Grau):|$)/i);
    if (mCurso && !cursoDetectado) {
      cursoDetectado = mCurso[1].trim();
    }
    const mMatriz = linha.match(
      /(?:Curr[ií]culo|Estrutura Curricular|Matriz Curricular):\s*([A-Z0-9./-]+)/i
    );
    if (mMatriz && !matrizDetectada) {
      matrizDetectada = mMatriz[1].trim();
    }
    const mPeriodo = linha.match(/Per[ií]odo\s+Letivo(?:\s+Atual)?:\s*(\d{4}[./][0-4])/i);
    if (mPeriodo && !periodoCabecalho) {
      periodoCabecalho = normalizarPeriodo(mPeriodo[1]);
    }
  }

  const disciplinas: DisciplinaExtraidaPdf[] = [];
  const atividadesExtras: AtividadeExtraidaPdf[] = [];
  const avisos: string[] = [];

  let emSecaoAtividades = false;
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
      continue;
    }

    if (ehCabecalhoOuRuidoSigaa(linha)) {
      continue;
    }

    if (
      emSecaoAtividades &&
      (norm.includes("EQUIVALENCIAS") ||
        norm.includes("OBSERVACOES") ||
        norm.includes("INDICE DE RENDIMENTO"))
    ) {
      emSecaoAtividades = false;
      continue;
    }

    const semMatch = linha.match(SEMESTRE_INICIO_RE);
    const codMatch = linha.match(CODIGO_DISCIPLINA_RE);

    // Captura de atividades extracurriculares (por seção ou palavras-chave explícitas sem código regular)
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

    if (!codMatch) {
      // Se a linha anterior foi uma disciplina e esta linha parece continuação de nome sem menção própria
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

    // Trata quebra de linha no SIGAA quando nome longo e/ou menção ficam nas linhas seguintes
    if (!mencao) {
      let avanco = 0;
      let acumulado = linha;
      for (let j = i + 1; j < Math.min(i + 4, linhas.length); j += 1) {
        const prox = linhas[j];
        if (prox.match(CODIGO_DISCIPLINA_RE) || prox.match(SEMESTRE_INICIO_RE)) {
          break;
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

    // Evita duplicação exata no mesmo semestre e menção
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
      "O Histórico Escolar do SIGAA normalmente não imprime os horários semanais das turmas. Se quiser importar os horários atuais, anexe também o Atestado de Matrícula ou preencha na tabela abaixo."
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
      if (aviso.includes("normalmente não imprime os horários")) {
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
 * Tenta localizar o curso correspondente no catálogo da UnB a partir do texto do cabeçalho.
 */
export function sugerirCursoNoCatalogo(
  cursoDetectado: string | null,
  cursos: CursoResumo[]
): CursoResumo | null {
  if (!cursoDetectado) {
    return null;
  }
  const normDetectado = stripAccentsUpper(cursoDetectado);

  const candidatos = cursos.filter((c) => {
    const normNome = stripAccentsUpper(c.nome);
    return normDetectado.includes(normNome) || normNome.includes(normDetectado);
  });

  if (candidatos.length === 0) {
    return null;
  }

  // Prioriza cursos que já possuem matriz extraída e turno correspondente no texto detectado
  return (
    candidatos.find((c) => c.possuiDados && normDetectado.includes(stripAccentsUpper(c.turno))) ??
    candidatos.find((c) => c.possuiDados) ??
    candidatos[0]
  );
}
