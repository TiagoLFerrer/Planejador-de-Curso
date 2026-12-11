"""Gera índice global compacto de todas as disciplinas optativas dos cursos da UnB."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def build_optativas_index(data_dir: Path) -> dict[str, Any]:
    """Agrega todas as disciplinas com natureza OPTATIVA de public/data/cursos/*.json."""
    cursos_dir = data_dir / "cursos"
    optativas_map: dict[str, dict[str, Any]] = {}

    if cursos_dir.exists():
        for course_file in sorted(cursos_dir.glob("*.json")):
            payload = json.loads(course_file.read_text(encoding="utf-8"))
            course_id = str(payload.get("codigoCurso", "")).strip()
            if not course_id:
                continue

            for matriz in payload.get("matrizes", []):
                for cod, disc in matriz.get("disciplinas", {}).items():
                    if disc.get("natureza") != "OPTATIVA":
                        continue
                    cod_upper = str(cod).strip().upper()
                    entry = optativas_map.get(cod_upper)
                    if entry is None:
                        optativas_map[cod_upper] = {
                            "c": cod_upper,
                            "n": str(disc.get("nome", cod_upper)).strip(),
                            "cr": int(disc.get("creditos", 0) or 0),
                            "ch": int(disc.get("cargaHoraria", 0) or 0),
                            "ext": bool(disc.get("isExtensao", False)),
                            "est": bool(disc.get("isEstagio", False)),
                            "cs": {course_id},
                        }
                    else:
                        entry["cs"].add(course_id)

    lista = []
    for cod in sorted(optativas_map.keys()):
        item = optativas_map[cod]
        lista.append(
            {
                "c": item["c"],
                "n": item["n"],
                "cr": item["cr"],
                "ch": item["ch"],
                "ext": item["ext"],
                "est": item["est"],
                "cs": sorted(item["cs"]),
            }
        )

    return {
        "atualizadoEm": datetime.now(timezone.utc).isoformat(),
        "totalOptativas": len(lista),
        "optativas": lista,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Gera public/data/optativas_unb.json.")
    parser.add_argument("--data-dir", default="public/data", help="Diretório base de dados.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    payload = build_optativas_index(data_dir)
    out_path = data_dir / "optativas_unb.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Índice de optativas salvo em {out_path} ({payload['totalOptativas']} optativas).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
