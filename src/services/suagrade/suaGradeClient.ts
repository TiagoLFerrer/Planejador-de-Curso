import {
  expandirTurmasCompactas,
  normalizarRespostaSuaGrade,
  type OfertaIndexSnapshot,
  type OfertaPeriodoCompacta,
  type OfertaSnapshot,
  type ResultadoOferta,
  type SuaGradeCourseRaw,
} from "./adapter";
import type { TurmaOferta } from "../../types/curriculum";

const SUAGRADE_BASE = "https://api.suagradeunb.com.br";
let indexCache: OfertaIndexSnapshot | null = null;
const turmasPorPeriodoCache = new Map<string, TurmaOferta[]>();
let legacySnapshotCache: OfertaSnapshot | null = null;
let apiIndisponivelNoNavegador = false;

export function normalizarTextoBusca(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

function resolveDataUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL ?? "./";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}data/${relativePath}`;
}

async function fetchWithTimeout(url: string, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function carregarIndiceOferta(): Promise<OfertaIndexSnapshot> {
  if (indexCache) {
    return indexCache;
  }

  try {
    const resp = await fetch(resolveDataUrl("oferta/index.json"));
    if (resp.ok) {
      const data = (await resp.json()) as OfertaIndexSnapshot;
      indexCache = data;
      return data;
    }
  } catch {
    // Tenta fallback legado
  }

  const legacy = await carregarLegacySnapshotOferta();
  return {
    atualizadoEm: legacy.atualizadoEm,
    periodosDisponiveis: legacy.periodosDisponiveis,
    periodoPadrao: legacy.periodoPadrao,
  };
}

async function carregarLegacySnapshotOferta(): Promise<OfertaSnapshot> {
  if (legacySnapshotCache) {
    return legacySnapshotCache;
  }
  try {
    const resp = await fetch(resolveDataUrl("oferta_fallback.json"));
    if (resp.ok) {
      const data = (await resp.json()) as OfertaSnapshot;
      legacySnapshotCache = data;
      return data;
    }
  } catch {
    // Sem snapshot legado disponível
  }
  return {
    atualizadoEm: "",
    periodosDisponiveis: ["2027.1", "2026.2"],
    periodoPadrao: "2027.1",
    turmas: [],
  };
}

export async function carregarTurmasPeriodoSnapshot(
  periodoDot: string
): Promise<{ turmas: TurmaOferta[]; atualizadoEm: string }> {
  const cached = turmasPorPeriodoCache.get(periodoDot);
  if (cached) {
    return { turmas: cached, atualizadoEm: indexCache?.atualizadoEm ?? "" };
  }

  try {
    const resp = await fetch(
      resolveDataUrl(`oferta/${encodeURIComponent(periodoDot)}.json`)
    );
    if (resp.ok) {
      const payload = (await resp.json()) as OfertaPeriodoCompacta;
      const expandidas = expandirTurmasCompactas(payload.turmas ?? [], periodoDot);
      turmasPorPeriodoCache.set(periodoDot, expandidas);
      return { turmas: expandidas, atualizadoEm: payload.atualizadoEm ?? "" };
    }
  } catch {
    // Cai para fallback legado
  }

  const legacy = await carregarLegacySnapshotOferta();
  const filtradas = legacy.turmas.filter((t) => !t.periodo || t.periodo === periodoDot);
  return { turmas: filtradas, atualizadoEm: legacy.atualizadoEm };
}

export function filtrarTurmasPorTermo(
  turmas: TurmaOferta[],
  termo: string,
  periodo?: string
): TurmaOferta[] {
  const periodoDot = periodo ? periodo.replace("/", ".") : undefined;
  const termoNorm = normalizarTextoBusca(termo);

  return turmas.filter((t) => {
    if (periodoDot && t.periodo && t.periodo !== periodoDot) {
      return false;
    }
    if (!termoNorm) {
      return true;
    }
    return (
      normalizarTextoBusca(t.codigoDisciplina).includes(termoNorm) ||
      normalizarTextoBusca(t.nomeDisciplina).includes(termoNorm) ||
      normalizarTextoBusca(t.professor).includes(termoNorm)
    );
  });
}

export async function buscarPeriodosOferta(): Promise<{
  periodos: string[];
  padrao: string;
  origem: "API_SUAGRADE" | "SNAPSHOT_ESTATICO";
}> {
  if (!apiIndisponivelNoNavegador) {
    try {
      const resp = await fetchWithTimeout(`${SUAGRADE_BASE}/courses/year-period/`, 3000);
      if (resp.ok) {
        const data = (await resp.json()) as { "year/period"?: string[] };
        const lista = (data["year/period"] ?? [])
          .map((p) => p.replace("/", "."))
          .sort()
          .reverse();
        if (lista.length > 0) {
          return { periodos: lista, padrao: lista[0], origem: "API_SUAGRADE" };
        }
      } else {
        apiIndisponivelNoNavegador = true;
      }
    } catch {
      apiIndisponivelNoNavegador = true;
    }
  }

  const indice = await carregarIndiceOferta();
  const lista =
    indice.periodosDisponiveis.length > 0
      ? [...indice.periodosDisponiveis].sort().reverse()
      : ["2027.1", "2026.2"];
  return {
    periodos: lista,
    padrao: indice.periodoPadrao || lista[0],
    origem: "SNAPSHOT_ESTATICO",
  };
}

export async function buscarOferta(
  termo: string,
  periodo: string
): Promise<ResultadoOferta> {
  const periodoDot = periodo.replace("/", ".");
  const [year, period] = periodoDot.split(".");
  const termoLimpo = termo.trim();

  // API Sua Grade rejeita buscas < 4 chars (HTTP 400) e não envia headers CORS em browsers
  if (!apiIndisponivelNoNavegador && termoLimpo.length >= 4 && year && period) {
    try {
      const qs = new URLSearchParams({
        search: termoLimpo,
        year,
        period,
      });
      const resp = await fetchWithTimeout(`${SUAGRADE_BASE}/courses/?${qs.toString()}`, 4000);
      if (resp.ok) {
        const raw = (await resp.json()) as SuaGradeCourseRaw[];
        if (Array.isArray(raw)) {
          return {
            turmas: normalizarRespostaSuaGrade(raw, periodoDot),
            origem: "API_SUAGRADE",
          };
        }
      }
    } catch {
      apiIndisponivelNoNavegador = true;
    }
  }

  const { turmas, atualizadoEm } = await carregarTurmasPeriodoSnapshot(periodoDot);
  return {
    turmas: filtrarTurmasPorTermo(turmas, termoLimpo, periodoDot),
    origem: "SNAPSHOT_ESTATICO",
    atualizadoEm,
  };
}
