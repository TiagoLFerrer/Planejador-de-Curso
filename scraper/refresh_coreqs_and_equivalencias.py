"""Atualiza coRequisitosExpr a partir do SIGAA-UnB e propaga de forma compacta aos JSONs dos cursos."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from scrape_unb import build_equivalencias_index, load_json_if_exists, save_json
from sigaa_client import SigaaClient


def propagate_details_to_courses(
    output_dir: Path, component_cache: dict[str, dict]
) -> dict[str, int]:
    """Propaga preRequisitos e coRequisitosExpr do cache para todos os JSONs com compactação."""
    by_code: dict[str, dict] = {}
    for comp in component_cache.values():
        if not isinstance(comp, dict) or not comp.get("codigo"):
            continue
        cod = comp["codigo"].upper()
        atual = by_code.get(cod)
        if atual is None or (
            not atual.get("preRequisitos") and comp.get("preRequisitos")
        ):
            by_code[cod] = comp

    cursos_dir = output_dir / "cursos"
    files_updated = 0
    disciplines_enriched = 0
    texto_bruto_coreq = 0

    for course_file in sorted(cursos_dir.glob("*.json")):
        payload = load_json_if_exists(course_file)
        if not payload:
            continue

        changed = False
        for matriz in payload.get("matrizes", []):
            disciplinas = matriz.get("disciplinas", {})
            for cod, disc in disciplinas.items():
                cached = by_code.get(cod.upper())

                # 1. Propaga preRequisitos para obrigatórias e optativas presentes no cache
                if cached and not disc.get("preRequisitos") and cached.get("preRequisitos"):
                    disc["preRequisitos"] = cached["preRequisitos"]
                    pre_raw = (cached.get("preRequisitosRaw") or "").strip()
                    if pre_raw and pre_raw != "-":
                        disc["preRequisitosRaw"] = pre_raw
                    changed = True

                # 2. Equivalências globais ficam centralizadas em equivalencias_unb.json para optativas
                if disc.get("natureza") != "OBRIGATORIA":
                    if disc.get("equivalencias") is not None:
                        disc["equivalencias"] = None
                        changed = True
                    if "equivalenciasRaw" in disc:
                        disc.pop("equivalenciasRaw", None)
                        changed = True
                elif cached and not disc.get("equivalencias") and cached.get("equivalencias"):
                    disc["equivalencias"] = cached["equivalencias"]
                    eq_raw = (cached.get("equivalenciasRaw") or "").strip()
                    if eq_raw and eq_raw != "-":
                        disc["equivalenciasRaw"] = eq_raw
                    changed = True

                # 3. Propaga coRequisitos e coRequisitosExpr (somente quando não nulo)
                if cached and cached.get("coRequisitos") and not disc.get("coRequisitos"):
                    disc["coRequisitos"] = cached["coRequisitos"]
                    changed = True

                co_expr = cached.get("coRequisitosExpr") if cached else disc.get("coRequisitosExpr")
                if co_expr is None and disc.get("coRequisitos"):
                    co_list = disc["coRequisitos"]
                    if len(co_list) == 1:
                        co_expr = {"tipo": "DISCIPLINA", "codigo": co_list[0].upper()}
                    else:
                        co_expr = {
                            "tipo": "E",
                            "filhos": [
                                {"tipo": "DISCIPLINA", "codigo": c.upper()}
                                for c in co_list
                            ],
                        }

                if co_expr and co_expr.get("tipo") == "TEXTO_BRUTO":
                    texto_bruto_coreq += 1

                if co_expr:
                    if disc.get("coRequisitosExpr") != co_expr:
                        disc["coRequisitosExpr"] = co_expr
                        disciplines_enriched += 1
                        changed = True
                elif "coRequisitosExpr" in disc:
                    disc.pop("coRequisitosExpr", None)
                    changed = True

                # 4. Remove campos *Raw redundantes/vazios para manter JSONs enxutos
                if "coRequisitosRaw" in disc:
                    disc.pop("coRequisitosRaw", None)
                    changed = True
                if not disc.get("preRequisitosRaw") or disc.get("preRequisitosRaw") == "-":
                    if "preRequisitosRaw" in disc:
                        disc.pop("preRequisitosRaw", None)
                        changed = True
                if not disc.get("equivalenciasRaw") or disc.get("equivalenciasRaw") == "-":
                    if "equivalenciasRaw" in disc:
                        disc.pop("equivalenciasRaw", None)
                        changed = True

        if changed:
            save_json(course_file, payload, compact=True)
            files_updated += 1

    return {
        "files_updated": files_updated,
        "disciplines_enriched": disciplines_enriched,
        "texto_bruto_coreq": texto_bruto_coreq,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Atualiza coRequisitosExpr e gera equivalencias_unb.json."
    )
    parser.add_argument(
        "--from-cache-only",
        action="store_true",
        help="Propaga apenas usando o cache local, sem consultar o SIGAA.",
    )
    args = parser.parse_args()

    output_dir = Path("public/data")
    cache_path = SCRIPT_DIR / ".cache_componentes.json"
    component_cache: dict[str, dict] = load_json_if_exists(cache_path) or {}
    if not component_cache:
        print("Cache de componentes não encontrado; rode scrape_unb.py primeiro.", file=sys.stderr)
        return 1

    if not args.from_cache_only:
        alvos_coreq = [
            (cid, comp)
            for cid, comp in component_cache.items()
            if isinstance(comp, dict) and comp.get("coRequisitos")
        ]
        print(f"Atualizando coRequisitosExpr de {len(alvos_coreq)} componentes com correquisitos no SIGAA...")

        cli = SigaaClient(delay_seconds=0.05, timeout_seconds=45, max_retries=4)
        meta, form = cli.fetch_course_curricula_list("414599")
        if not meta:
            print("Falha ao abrir sessão no SIGAA.", file=sys.stderr)
            return 1
        _, report_session = cli.fetch_curriculum_report("414599", meta[0], form)

        atualizados = 0
        for idx, (cid, comp) in enumerate(alvos_coreq, start=1):
            try:
                detail = cli.fetch_component_detail("414599", cid, report_session)
                comp["coRequisitosRaw"] = detail["coRequisitosRaw"]
                comp["coRequisitos"] = detail["coRequisitos"]
                comp["coRequisitosExpr"] = detail["coRequisitosExpr"]
                if detail.get("equivalencias"):
                    comp["equivalencias"] = detail["equivalencias"]
                    comp["equivalenciasRaw"] = detail["equivalenciasRaw"]
                atualizados += 1
            except Exception as exc:
                print(f"  [aviso] ({idx}/{len(alvos_coreq)}) {comp.get('codigo')}: {exc}", file=sys.stderr)

        for comp in component_cache.values():
            if isinstance(comp, dict) and not comp.get("coRequisitos"):
                comp.setdefault("coRequisitosRaw", "-")
                comp.setdefault("coRequisitosExpr", None)

        save_json(cache_path, component_cache, compact=True)
        print(f"Cache atualizado ({atualizados}/{len(alvos_coreq)} componentes com correquisitos).")

    stats = propagate_details_to_courses(output_dir, component_cache)
    print(f"Cursos atualizados: {stats}")

    eq_payload = build_equivalencias_index(output_dir, component_cache)
    save_json(output_dir / "equivalencias_unb.json", eq_payload, compact=True)
    print(f"Salvo {output_dir / 'equivalencias_unb.json'} com {len(eq_payload)} equivalências.")
    return 0 if stats["texto_bruto_coreq"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
