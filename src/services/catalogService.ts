import type { ArquivoCurso, CatalogoCursos } from "../types/curriculum";

let catalogoCache: CatalogoCursos | null = null;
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

export function limparCacheCatalogo(): void {
  catalogoCache = null;
  cursoCache.clear();
}
