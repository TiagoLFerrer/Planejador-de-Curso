import type {
  ArquivoCurso,
  CatalogoCursos,
  CatalogoOptativas,
  ExpressaoLogica,
  OptativaGlobalCompacta,
} from "../types/curriculum";

let catalogoCache: CatalogoCursos | null = null;
let optativasCache: CatalogoOptativas | null = null;
let equivalenciasCache: Record<string, ExpressaoLogica> | null = null;
const cursoCache = new Map<string, ArquivoCurso>();

function resolveDataUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL ?? "./";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}data/${relativePath}`;
}

export async function carregarCatalogoCursos(): Promise<CatalogoCursos> {
  if (catalogoCache) {
    return catalogoCache;
  }
  const response = await fetch(resolveDataUrl("cursos.json"));
  if (!response.ok) {
    throw new Error(`Não foi possível carregar o catálogo de cursos (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as CatalogoCursos;
  catalogoCache = data;
  return data;
}

export async function carregarCurso(codigoCurso: string): Promise<ArquivoCurso> {
  const cached = cursoCache.get(codigoCurso);
  if (cached) {
    return cached;
  }
  const response = await fetch(resolveDataUrl(`cursos/${encodeURIComponent(codigoCurso)}.json`));
  if (!response.ok) {
    throw new Error(
      `Dados curriculares do curso ${codigoCurso} ainda não foram extraídos (HTTP ${response.status}).`
    );
  }
  const data = (await response.json()) as ArquivoCurso;
  cursoCache.set(codigoCurso, data);
  return data;
}

export async function carregarCatalogoOptativas(): Promise<CatalogoOptativas> {
  if (optativasCache) {
    return optativasCache;
  }
  const response = await fetch(resolveDataUrl("optativas_unb.json"));
  if (!response.ok) {
    throw new Error(
      `Não foi possível carregar o índice global de optativas (HTTP ${response.status}).`
    );
  }
  const raw = (await response.json()) as {
    atualizadoEm: string;
    totalOptativas: number;
    optativas: OptativaGlobalCompacta[];
  };
  const normalizado: CatalogoOptativas = {
    atualizadoEm: raw.atualizadoEm,
    totalOptativas: raw.totalOptativas,
    optativas: (raw.optativas ?? []).map((item) => ({
      codigo: item.c,
      nome: item.n,
      creditos: item.cr,
      cargaHoraria: item.ch,
      isExtensao: item.ext,
      isEstagio: item.est,
      cursos: item.cs,
    })),
  };
  optativasCache = normalizado;
  return normalizado;
}

export async function carregarEquivalenciasGlobais(): Promise<
  Record<string, ExpressaoLogica>
> {
  if (equivalenciasCache) {
    return equivalenciasCache;
  }
  try {
    const response = await fetch(resolveDataUrl("equivalencias_unb.json"));
    if (!response.ok) {
      return {};
    }
    const data = (await response.json()) as Record<string, ExpressaoLogica>;
    equivalenciasCache = data ?? {};
    return equivalenciasCache;
  } catch {
    return {};
  }
}

export function limparCacheCatalogo(): void {
  catalogoCache = null;
  optativasCache = null;
  equivalenciasCache = null;
  cursoCache.clear();
}
