// ==========================================
// 1. DADOS ESTÁTICOS DA UNB (public/data/)
// ==========================================

export interface MatrizResumo {
  codigoMatriz: string;
  anoVigor: number;
  ativa: boolean;
}

export interface CursoResumo {
  codigoCurso: string;
  nome: string;
  grau: string;
  turno: string;
  campus: string;
  unidade: string;
  modalidade: string;
  possuiDados: boolean;
  matrizes: MatrizResumo[];
}

export interface CatalogoCursos {
  atualizadoEm: string;
  totalCursos: number;
  totalComMatrizes: number;
  cursos: CursoResumo[];
}

export type ExpressaoLogica =
  | { tipo: "DISCIPLINA"; codigo: string }
  | { tipo: "CARGA_HORARIA_MINIMA"; horas: number }
  | { tipo: "E"; filhos: ExpressaoLogica[] }
  | { tipo: "OU"; filhos: ExpressaoLogica[] }
  | { tipo: "TEXTO_BRUTO"; expressao: string };

export interface DisciplinaMatriz {
  codigo: string;
  nome: string;
  creditos: number;
  cargaHoraria: number;
  natureza: "OBRIGATORIA" | "OPTATIVA" | "COMPLEMENTAR";
  semestreSugerido: number | null;
  isExtensao: boolean;
  isEstagio: boolean;
  chExtensionista: number;
  preRequisitos: ExpressaoLogica | null;
  preRequisitosRaw?: string;
  coRequisitos: string[];
  coRequisitosExpr?: ExpressaoLogica | null;
  coRequisitosRaw?: string;
  equivalencias: ExpressaoLogica | null;
  equivalenciasRaw?: string;
}

export interface MatrizCurricular {
  codigoCurso: string;
  codigoMatriz: string;
  nomeCurso: string;
  matrizDescricao: string;
  anoVigor: number;
  periodoEntradaVigor: string;
  ativa: boolean;
  cargaHorariaTotalMinima: number;
  creditosObrigatorios: number;
  creditosOptativosMinimos: number;
  creditosComplementaresMinimos: number;
  creditosModuloLivreMinimos: number;
  creditosExtensaoMinimos: number;
  cargaHorariaMinPeriodo: number;
  cargaHorariaMaxPeriodo: number;
  prazoMinimo: number;
  prazoMedio: number;
  prazoMaximo: number;
  maxSemestresFluxo: number;
  disciplinas: Record<string, DisciplinaMatriz>;
  atualizadoEm: string;
}

export interface ArquivoCurso {
  codigoCurso: string;
  nomeCurso: string;
  grau: string;
  turno: string;
  campus: string;
  unidade: string;
  atualizadoEm: string;
  matrizes: MatrizCurricular[];
}

// ==========================================
// 2. DADOS LOCAIS DO USUÁRIO (Browser Only)
// ==========================================

export type MencaoUnB =
  | "SS"
  | "MS"
  | "MM"
  | "MI"
  | "II"
  | "SR"
  | "APR"
  | "CC"
  | "CUMP"
  | "DISP"
  | "TR"
  | "MATR"
  | "PLANEJADA";

export interface DisciplinaNoSemestre {
  id: string;
  /** Código da disciplina (pode ser string vazia "" para matérias avulsas sem código). */
  codigo: string;
  nomeManual?: string;
  creditos: number;
  mencao: MencaoUnB;
  horarioSigaa?: string;
  turma?: string;
  fixadaNoSemestre?: boolean;
  categoriaAlvo?: "OBRIGATORIA" | "OPTATIVA" | "MODULO_LIVRE" | "EXTENSAO";
  /** Códigos de disciplinas da matriz/UnB equivalentes definidos manualmente pelo estudante. */
  equivalenciasManuais?: string[];
}

export type TipoAtividadeExtra =
  | "MONITORIA"
  | "TUTORIA"
  | "INICIACAO_CIENTIFICA"
  | "PET"
  | "EMPRESA_JUNIOR"
  | "EXTENSAO_EXTRA"
  | "COMPLEMENTAR"
  | "OUTRO";

export interface AtividadeExtracurricular {
  id: string;
  tipo: TipoAtividadeExtra;
  titulo: string;
  semestreId: string;
  creditos: number;
  cargaHoraria: number;
  incideEm: "EXTENSAO" | "OPTATIVA" | "MODULO_LIVRE" | "COMPLEMENTAR";
}

export interface SemestreUsuario {
  id: string;
  ordem: number;
  status: "CONCLUIDO" | "EM_CURSO" | "PLANEJADO";
  disciplinas: DisciplinaNoSemestre[];
  limiteMaxCreditos?: number;
  bloqueado?: boolean;
}

export interface ConfiguracaoOtimizacao {
  omitirExtensao: boolean;
  omitirEstagio: boolean;
  codigosOmitidosManualmente: string[];
  considerarEmCursoComoAprovadas: boolean;
  mostrarMencoes?: boolean;
  objetivo: "MINIMIZAR_SEMESTRES" | "EQUILIBRAR_CARGA";
  minCreditosPorSemestre: number;
  maxCreditosPorSemestre: number;
}

export interface CenarioFluxograma {
  id: string;
  nome: string;
  semestres: SemestreUsuario[];
  atividadesExtras: AtividadeExtracurricular[];
}

export interface EstadoPlanoUsuario {
  versaoSchema: number;
  codigoCurso: string | null;
  codigoMatriz: string | null;
  semestres: SemestreUsuario[];
  atividadesExtras: AtividadeExtracurricular[];
  configuracao: ConfiguracaoOtimizacao;
  cenarios?: CenarioFluxograma[];
  cenarioAtivoId?: string;
}

// ==========================================
// 3. OFERTA SEMESTRAL (suagradeunb Adapter)
// ==========================================

export interface TurmaOferta {
  codigoDisciplina: string;
  nomeDisciplina: string;
  turma: string;
  professor: string;
  horarioSigaa: string;
  local?: string;
  vagasTotais?: number;
  vagasOcupadas?: number;
  periodo: string;
  origemPdf?: string;
}

// ==========================================
// 4. ÍNDICE GLOBAL DE OPTATIVAS DA UNB
// ==========================================

export interface OptativaGlobalCompacta {
  c: string;
  n: string;
  cr: number;
  ch: number;
  ext: boolean;
  est: boolean;
  cs: string[];
}

export interface OptativaGlobal {
  codigo: string;
  nome: string;
  creditos: number;
  cargaHoraria: number;
  isExtensao: boolean;
  isEstagio: boolean;
  cursos: string[];
}

export interface CatalogoOptativas {
  atualizadoEm: string;
  totalOptativas: number;
  optativas: OptativaGlobal[];
}
