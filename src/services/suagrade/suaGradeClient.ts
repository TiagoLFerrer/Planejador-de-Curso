import {
  normalizarRespostaSuaGrade,
  type OfertaSnapshot,
  type ResultadoOferta,
  type SuaGradeCourseRaw,
} from "./adapter";

const SUAGRADE_BASE = "https://api.suagradeunb.com.br";
let snapshotCache: OfertaSnapshot | null = null;

function resolveSnapshotUrl(): string {
  const base = import.meta.env.BASE_URL ?? "./";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}data/oferta_fallback.json`;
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

export async function carregarSnapshotOferta(): Promise<OfertaSnapshot> {
  if (snapshotCache) {
    return snapshotCache;
  }
  const resp = await fetch(resolveSnapshotUrl());
  if (!resp.ok) {
    return {
      atualizadoEm: "",
      periodosDisponiveis: ["2026.2", "2027.1"],
      periodoPadrao: "2026.2",
      turmas: [],
    };
  }
  const data = (await resp.json()) as OfertaSnapshot;
  snapshotCache = data;
  return data;
}

export async function buscarPeriodosOferta(): Promise<{
  periodos: string[];
  padrao: string;
  origem: "API_SUAGRADE" | "SNAPSHOT_ESTATICO";
}> {
  try {
    const resp = await fetchWithTimeout(`${SUAGRADE_BASE}/courses/year-period/`, 3500);
    if (resp.ok) {
      const data = (await resp.json()) as { "year/period"?: string[] };
      const lista = (data["year/period"] ?? []).map((p) => p.replace("/", "."));
      if (lista.length > 0) {
        return { periodos: lista, padrao: lista[0], origem: "API_SUAGRADE" };
      }
    }
  } catch {
    // Fallback silencioso (ex.: bloqueio CORS no GitHub Pages)
  }

  const snap = await carregarSnapshotOferta();
  const lista = snap.periodosDisponiveis.length > 0 ? snap.periodosDisponiveis : ["2026.2"];
  return {
    periodos: lista,
    padrao: snap.periodoPadrao || lista[0],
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

  if (termoLimpo.length >= 2 && year && period) {
    try {
      const qs = new URLSearchParams({
        search: termoLimpo,
        year,
        period,
      });
      const resp = await fetchWithTimeout(`${SUAGRADE_BASE}/courses/?${qs.toString()}`, 4500);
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
      // Cai automaticamente para o snapshot estático local
    }
  }

  const snap = await carregarSnapshotOferta();
  const termoUpper = termoLimpo.toUpperCase();
  const filtradas = snap.turmas.filter((t) => {
    if (t.periodo && t.periodo !== periodoDot) {
      return false;
    }
    if (!termoUpper) {
      return true;
    }
    return (
      t.codigoDisciplina.toUpperCase().includes(termoUpper) ||
      t.nomeDisciplina.toUpperCase().includes(termoUpper) ||
      t.professor.toUpperCase().includes(termoUpper)
    );
  });

  return {
    turmas: filtradas,
    origem: "SNAPSHOT_ESTATICO",
    atualizadoEm: snap.atualizadoEm,
  };
}
