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


def collect_discipline_codes(cursos_dir: Path, max_optativas_per_course: int = 10) -> list[str]:
    """Coleta códigos de obrigatórias e amostra de optativas dos JSONs já extraídos."""
    codes: set[str] = set()
    if not cursos_dir.exists():
        return []

    for course_file in sorted(cursos_dir.glob("*.json")):
        payload = json.loads(course_file.read_text(encoding="utf-8"))
        for matriz in payload.get("matrizes", []):
            opt_count = 0
            for cod, disc in matriz.get("disciplinas", {}).items():
                if disc.get("natureza") == "OBRIGATORIA":
                    codes.add(cod.upper())
                elif opt_count < max_optativas_per_course:
                    codes.add(cod.upper())
                    opt_count += 1
    return sorted(codes)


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
    parser.add_argument("--max-codes", type=int, default=500, help="Limite de códigos consultados.")
    parser.add_argument("--delay", type=float, default=0.03, help="Intervalo entre chamadas (s).")
    parser.add_argument("--workers", type=int, default=6, help="Número de workers paralelos.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    cursos_dir = data_dir / "cursos"
    output_path = data_dir / "oferta_fallback.json"

    try:
        yp_data = fetch_json(f"{SUAGRADE_API_BASE}/courses/year-period/")
        raw_periods = yp_data.get("year/period") or []
    except Exception as exc:
        print(f"[aviso] Falha ao consultar year-period da API Sua Grade UnB: {exc}", file=sys.stderr)
        return 1

    if not raw_periods:
        print("[aviso] Nenhum período retornado por /courses/year-period/.", file=sys.stderr)
        return 1

    periodos_disponiveis = [str(p).replace("/", ".") for p in raw_periods]
    periodo_padrao = periodos_disponiveis[0]
    codes = collect_discipline_codes(cursos_dir)[: args.max_codes]

    todas_turmas: list[dict[str, Any]] = []
    vistos_global: set[tuple[str, str, str, str]] = set()

    def query_code(cod: str, year: str, period: str, periodo_dot: str) -> list[dict[str, Any]]:
        if args.delay > 0:
            time.sleep(args.delay)
        qs = urllib.parse.urlencode({"search": cod, "year": year, "period": period})
        url = f"{SUAGRADE_API_BASE}/courses/?{qs}"
        try:
            resp = fetch_json(url)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            return []
        if not isinstance(resp, list):
            return []
        return normalize_suagrade_courses(resp, periodo_dot)

    for raw_yp in raw_periods:
        if "/" not in str(raw_yp):
            continue
        year, period = str(raw_yp).split("/", 1)
        periodo_dot = f"{year}.{period}"
        print(f"Consultando oferta de {len(codes)} disciplinas para {periodo_dot}...")

        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
            futures = [executor.submit(query_code, cod, year, period, periodo_dot) for cod in codes]
            for fut in concurrent.futures.as_completed(futures):
                for item in fut.result():
                    key = (
                        item["periodo"],
                        item["codigoDisciplina"],
                        item["turma"],
                        item["horarioSigaa"],
                    )
                    if key not in vistos_global:
                        vistos_global.add(key)
                        todas_turmas.append(item)

    todas_turmas.sort(key=lambda t: (t["periodo"], t["codigoDisciplina"], t["turma"]))
    payload = {
        "atualizadoEm": datetime.now(timezone.utc).isoformat(),
        "periodosDisponiveis": periodos_disponiveis,
        "periodoPadrao": periodo_padrao,
        "totalTurmas": len(todas_turmas),
        "turmas": todas_turmas,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Snapshot salvo em {output_path} ({len(todas_turmas)} turmas).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
