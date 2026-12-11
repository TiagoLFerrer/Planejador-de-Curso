"""Gera snapshot estático de oferta de turmas a partir da API pública Sua Grade UnB."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SUAGRADE_API_BASE = "https://api.suagradeunb.com.br"


def fetch_json(url: str, timeout: int = 20) -> Any:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; UnBGradePlannerBot/1.0)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def collect_discipline_codes(
    cursos_dir: Path, include_optativas: bool = True
) -> list[str]:
    """Coleta todos os códigos únicos das matrizes da UnB (obrigatórias e, por padrão, optativas)."""
    codes: set[str] = set()
    if not cursos_dir.exists():
        return []

    for course_file in sorted(cursos_dir.glob("*.json")):
        payload = json.loads(course_file.read_text(encoding="utf-8"))
        for matriz in payload.get("matrizes", []):
            for cod, disc in matriz.get("disciplinas", {}).items():
                if include_optativas or disc.get("natureza") == "OBRIGATORIA":
                    codes.add(cod.upper())
    return sorted(codes)


def sort_periods_desc(raw_periods: list[str]) -> list[str]:
    """Normaliza 'YYYY/P' -> 'YYYY.P' e ordena do período mais recente para o mais antigo."""
    normalizados = sorted(
        {str(p).strip().replace("/", ".") for p in raw_periods if str(p).strip()},
        reverse=True,
    )
    return normalizados


def to_compact_rows(turmas: list[dict[str, Any]]) -> list[list[str]]:
    """Converte TurmaOferta[] para tuplas compactas [codigo, nome, turma, professor, horario, local]."""
    return [
        [
            t["codigoDisciplina"],
            t["nomeDisciplina"],
            t["turma"],
            t["professor"],
            t["horarioSigaa"],
            t.get("local") or "",
        ]
        for t in turmas
    ]


def fetch_json_with_retry(url: str, timeout: int = 20, retries: int = 1) -> Any:
    """Executa GET JSON com retry simples para falhas transitórias."""
    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        try:
            return fetch_json(url, timeout=timeout)
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code == 429 or (500 <= exc.code < 600 and attempt < retries):
                time.sleep(0.6 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(0.4 * (attempt + 1))
                continue
            raise
    if last_exc is not None:
        raise last_exc
    return None


def write_oferta_snapshots(
    oferta_dir: Path,
    turmas_por_periodo: dict[str, list[dict[str, Any]]],
    periodos_disponiveis: list[str],
    atualizado_em: str | None = None,
) -> dict[str, Any]:
    """Salva index.json e um arquivo compacto por período em public/data/oferta/."""
    timestamp = atualizado_em or datetime.now(timezone.utc).isoformat()
    oferta_dir.mkdir(parents=True, exist_ok=True)
    totais_por_periodo: dict[str, int] = {}

    for periodo_dot in periodos_disponiveis:
        turmas = sorted(
            turmas_por_periodo.get(periodo_dot, []),
            key=lambda t: (t["codigoDisciplina"], t["turma"], t["horarioSigaa"]),
        )
        totais_por_periodo[periodo_dot] = len(turmas)
        period_payload = {
            "atualizadoEm": timestamp,
            "periodo": periodo_dot,
            "turmas": to_compact_rows(turmas),
        }
        (oferta_dir / f"{periodo_dot}.json").write_text(
            json.dumps(period_payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    index_payload = {
        "atualizadoEm": timestamp,
        "periodosDisponiveis": periodos_disponiveis,
        "periodoPadrao": periodos_disponiveis[0] if periodos_disponiveis else "",
        "totaisPorPeriodo": totais_por_periodo,
    }
    (oferta_dir / "index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return index_payload


def normalize_suagrade_courses(raw_courses: list[dict[str, Any]], periodo: str) -> list[dict[str, Any]]:
    """Normaliza resposta /courses/ da API Sua Grade UnB para lista de TurmaOferta."""
    turmas: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str]] = set()

    for course in raw_courses:
        cod = str(course.get("code", "")).strip().upper()
        nome = str(course.get("name", "")).strip()
        if not cod:
            continue

        for cls in course.get("classes", []):
            turma_num = str(cls.get("_class", "")).strip() or "01"
            horario = str(cls.get("schedule", "")).strip()
            teachers = cls.get("teachers") or []
            professor = ", ".join(str(t).strip() for t in teachers if str(t).strip()) or "A definir"
            local = str(cls.get("classroom", "")).strip() or None

            key = (periodo, cod, turma_num, horario)
            if key in seen:
                continue
            seen.add(key)

            turmas.append(
                {
                    "codigoDisciplina": cod,
                    "nomeDisciplina": nome,
                    "turma": turma_num,
                    "professor": professor,
                    "horarioSigaa": horario,
                    "local": local,
                    "periodo": periodo,
                }
            )

    return turmas


def main() -> int:
    parser = argparse.ArgumentParser(description="Gera fallback estático da oferta via Sua Grade UnB.")
    parser.add_argument("--data-dir", default="public/data", help="Diretório base de dados.")
    parser.add_argument(
        "--max-codes",
        type=int,
        default=0,
        help="Limite de códigos consultados (0 = todas as disciplinas da UnB).",
    )
    parser.add_argument(
        "--mandatory-only",
        action="store_true",
        help="Coleta apenas disciplinas obrigatórias (omite optativas/complementares).",
    )
    parser.add_argument("--delay", type=float, default=0.0, help="Intervalo entre chamadas (s).")
    parser.add_argument("--workers", type=int, default=16, help="Número de workers paralelos.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    cursos_dir = data_dir / "cursos"
    oferta_dir = data_dir / "oferta"

    try:
        yp_data = fetch_json_with_retry(f"{SUAGRADE_API_BASE}/courses/year-period/")
        raw_periods = yp_data.get("year/period") or []
    except Exception as exc:
        print(f"[aviso] Falha ao consultar year-period da API Sua Grade UnB: {exc}", file=sys.stderr)
        return 1

    if not raw_periods:
        print("[aviso] Nenhum período retornado por /courses/year-period/.", file=sys.stderr)
        return 1

    periodos_disponiveis = sort_periods_desc(raw_periods)
    codes = collect_discipline_codes(cursos_dir, include_optativas=not args.mandatory_only)
    if args.max_codes and args.max_codes > 0:
        codes = codes[: args.max_codes]

    turmas_por_periodo: dict[str, list[dict[str, Any]]] = {p: [] for p in periodos_disponiveis}
    vistos_global: set[tuple[str, str, str, str]] = set()
    rate_limit_hits = 0

    def query_code(cod: str, year: str, period: str, periodo_dot: str) -> tuple[list[dict[str, Any]], bool]:
        if args.delay > 0:
            time.sleep(args.delay)
        qs = urllib.parse.urlencode({"search": cod, "year": year, "period": period})
        url = f"{SUAGRADE_API_BASE}/courses/?{qs}"
        try:
            resp = fetch_json_with_retry(url)
        except urllib.error.HTTPError as exc:
            return [], exc.code == 429
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            return [], False
        if not isinstance(resp, list):
            return [], False
        return normalize_suagrade_courses(resp, periodo_dot), False

    for periodo_dot in periodos_disponiveis:
        if "." not in periodo_dot:
            continue
        year, period = periodo_dot.split(".", 1)
        print(f"Consultando oferta de {len(codes)} disciplinas para {periodo_dot}...")

        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
            futures = [executor.submit(query_code, cod, year, period, periodo_dot) for cod in codes]
            for fut in concurrent.futures.as_completed(futures):
                items, was_429 = fut.result()
                if was_429:
                    rate_limit_hits += 1
                for item in items:
                    key = (
                        item["periodo"],
                        item["codigoDisciplina"],
                        item["turma"],
                        item["horarioSigaa"],
                    )
                    if key not in vistos_global:
                        vistos_global.add(key)
                        turmas_por_periodo.setdefault(periodo_dot, []).append(item)

        print(f"  -> {len(turmas_por_periodo.get(periodo_dot, []))} turmas em {periodo_dot}")

    if rate_limit_hits > 0:
        print(f"[aviso] API retornou HTTP 429 em {rate_limit_hits} requisições.", file=sys.stderr)

    index_payload = write_oferta_snapshots(oferta_dir, turmas_por_periodo, periodos_disponiveis)
    print(f"Snapshots salvos em {oferta_dir} (totais: {index_payload['totaisPorPeriodo']}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
