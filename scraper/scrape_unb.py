"""CLI para extrair cursos e matrizes curriculares da UnB para JSONs estáticos."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from parse_sigaa_expr import is_estagio, is_extensao
from sigaa_client import SigaaClient


def load_json_if_exists(path: Path) -> Any:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return None


def save_json(path: Path, payload: Any, compact: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8")


def build_course_matrices(
    client: SigaaClient,
    course: dict[str, Any],
    component_cache: dict[str, dict[str, Any]],
    cache_lock: threading.Lock | None = None,
    only_active: bool = True,
    fetch_optativas_details: bool = False,
) -> dict[str, Any]:
    """Extrai matrizes curriculares e disciplinas de um curso."""
    course_id = course["codigoCurso"]
    matrizes_meta, form_state = client.fetch_course_curricula_list(course_id)
    if not matrizes_meta:
        return {
            "codigoCurso": course_id,
            "nomeCurso": course["nome"],
            "grau": course["grau"],
            "turno": course["turno"],
            "campus": course["campus"],
            "unidade": course["unidade"],
            "atualizadoEm": datetime.now(timezone.utc).isoformat(),
            "matrizes": [],
        }

    selected_meta = [m for m in matrizes_meta if m["ativa"]] if only_active else list(matrizes_meta)
    if not selected_meta:
        # Se nenhuma matriz estiver marcada como ativa, seleciona a mais recente
        selected_meta = [sorted(matrizes_meta, key=lambda m: m.get("anoVigor", 0), reverse=True)[0]]

    matrizes_output: list[dict[str, Any]] = []

    for idx, meta in enumerate(selected_meta):
        if idx == 0:
            target_meta = meta
            current_form = form_state
        else:
            # Reinicia a sessão de currículos antes dos relatórios subsequentes para garantir ViewState limpo
            refreshed_meta, refreshed_form = client.fetch_course_curricula_list(course_id)
            target_meta = next(
                (m for m in refreshed_meta if m["idMatrizSigaa"] == meta["idMatrizSigaa"]),
                meta,
            )
            current_form = refreshed_form or form_state

        report, report_session = client.fetch_curriculum_report(course_id, target_meta, current_form)

        disciplinas: dict[str, dict[str, Any]] = {}
        extensao_ch_sum = 0
        cache_by_code = {
            v["codigo"].upper(): v
            for v in component_cache.values()
            if isinstance(v, dict) and v.get("codigo")
        }

        for comp in report["componentes"]:
            comp_id = comp["idComponente"]
            should_fetch_detail = comp["natureza"] == "OBRIGATORIA" or fetch_optativas_details

            detail: dict[str, Any] | None = None
            if comp_id:
                if cache_lock:
                    with cache_lock:
                        detail = component_cache.get(comp_id)
                else:
                    detail = component_cache.get(comp_id)

            if detail is None:
                detail = cache_by_code.get(comp["codigo"].upper())

            if should_fetch_detail and comp_id and detail is None:
                try:
                    fetched = client.fetch_component_detail(course_id, comp_id, report_session)
                    if cache_lock:
                        with cache_lock:
                            component_cache[comp_id] = fetched
                    else:
                        component_cache[comp_id] = fetched
                    detail = fetched
                except Exception as exc:
                    print(
                        f"  [aviso] Falha ao detalhar {comp['codigo']} (id={comp_id}): {exc}",
                        file=sys.stderr,
                    )

            ch_ext = detail.get("chExtensionista", 0) if detail else 0
            ext_flag = detail["isExtensao"] if detail else is_extensao(comp["nome"], "", ch_ext)
            est_flag = detail["isEstagio"] if detail else is_estagio(comp["nome"], "")

            if comp["natureza"] == "OBRIGATORIA" and ext_flag:
                extensao_ch_sum += ch_ext or comp["cargaHoraria"]

            codigo = comp["codigo"]
            entry: dict[str, Any] = {
                "codigo": codigo,
                "nome": comp["nome"],
                "creditos": comp["creditos"],
                "cargaHoraria": comp["cargaHoraria"],
                "natureza": comp["natureza"],
                "semestreSugerido": comp["semestreSugerido"],
                "isExtensao": ext_flag,
                "isEstagio": est_flag,
                "chExtensionista": ch_ext,
                "preRequisitos": detail["preRequisitos"] if detail else None,
                "coRequisitos": detail["coRequisitos"] if detail else [],
                "equivalencias": (
                    detail["equivalencias"]
                    if detail and comp["natureza"] == "OBRIGATORIA"
                    else None
                ),
            }
            pre_raw = (detail.get("preRequisitosRaw", "") if detail else "").strip()
            if pre_raw and pre_raw != "-":
                entry["preRequisitosRaw"] = pre_raw
            co_expr = detail.get("coRequisitosExpr") if detail else None
            if co_expr:
                entry["coRequisitosExpr"] = co_expr
            eq_raw = (detail.get("equivalenciasRaw", "") if detail else "").strip()
            if comp["natureza"] == "OBRIGATORIA" and eq_raw and eq_raw != "-":
                entry["equivalenciasRaw"] = eq_raw

            disciplinas[codigo] = entry

        ch_obrig = report["cargaHorariaObrigatoria"]
        ch_opt = report["cargaHorariaOptativaMinima"]
        ch_comp = report["cargaHorariaComplementarMinima"]
        ch_elet = report["cargaHorariaEletivosMaxima"]

        matrizes_output.append(
            {
                "codigoCurso": course_id,
                "codigoMatriz": report["codigoMatriz"] or meta["codigoMatriz"],
                "nomeCurso": course["nome"],
                "matrizDescricao": report["matrizDescricao"],
                "anoVigor": meta["anoVigor"],
                "periodoEntradaVigor": report["periodoEntradaVigor"],
                "ativa": meta["ativa"],
                "cargaHorariaTotalMinima": report["cargaHorariaTotalMinima"],
                "creditosObrigatorios": round(ch_obrig / 15) if ch_obrig else 0,
                "creditosOptativosMinimos": round(ch_opt / 15) if ch_opt else 0,
                "creditosComplementaresMinimos": round(ch_comp / 15) if ch_comp else 0,
                "creditosModuloLivreMinimos": round(ch_elet / 15) if ch_elet else 0,
                "creditosExtensaoMinimos": round(extensao_ch_sum / 15) if extensao_ch_sum else 0,
                "cargaHorariaMinPeriodo": report["cargaHorariaMinPeriodo"],
                "cargaHorariaMaxPeriodo": report["cargaHorariaMaxPeriodo"],
                "prazoMinimo": report["prazoMinimo"],
                "prazoMedio": report["prazoMedio"],
                "prazoMaximo": report["prazoMaximo"],
                "maxSemestresFluxo": report["maxSemestresFluxo"],
                "disciplinas": disciplinas,
                "atualizadoEm": datetime.now(timezone.utc).isoformat(),
            }
        )

    return {
        "codigoCurso": course_id,
        "nomeCurso": course["nome"],
        "grau": course["grau"],
        "turno": course["turno"],
        "campus": course["campus"],
        "unidade": course["unidade"],
        "atualizadoEm": datetime.now(timezone.utc).isoformat(),
        "matrizes": matrizes_output,
    }


def rebuild_courses_index(courses: list[dict[str, Any]], output_dir: Path) -> dict[str, Any]:
    """Reconstrói public/data/cursos.json preservando metadados dos cursos já extraídos."""
    cursos_dir = output_dir / "cursos"
    entries: list[dict[str, Any]] = []

    for course in courses:
        course_file = cursos_dir / f"{course['codigoCurso']}.json"
        existing = load_json_if_exists(course_file)
        matrizes_resumo = []
        possui_dados = False
        if existing and existing.get("matrizes"):
            possui_dados = True
            for m in existing["matrizes"]:
                matrizes_resumo.append(
                    {
                        "codigoMatriz": m["codigoMatriz"],
                        "anoVigor": m.get("anoVigor", 0),
                        "ativa": bool(m.get("ativa", True)),
                    }
                )

        entries.append(
            {
                "codigoCurso": course["codigoCurso"],
                "nome": course["nome"],
                "grau": course["grau"],
                "turno": course["turno"],
                "campus": course["campus"],
                "unidade": course["unidade"],
                "modalidade": course["modalidade"],
                "possuiDados": possui_dados,
                "matrizes": matrizes_resumo,
            }
        )

    entries.sort(key=lambda c: (c["nome"], c["turno"], c["campus"]))
    return {
        "atualizadoEm": datetime.now(timezone.utc).isoformat(),
        "totalCursos": len(entries),
        "totalComMatrizes": sum(1 for e in entries if e["possuiDados"]),
        "cursos": entries,
    }


def build_equivalencias_index(
    output_dir: Path, component_cache: dict[str, dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Constrói mapa compacto global { CODIGO: ExpressaoLogica } de equivalências da UnB."""
    equivalencias: dict[str, Any] = {}
    cursos_dir = output_dir / "cursos"

    if cursos_dir.exists():
        for course_file in sorted(cursos_dir.glob("*.json")):
            payload = load_json_if_exists(course_file)
            if not payload:
                continue
            for matriz in payload.get("matrizes", []):
                for cod, disc in matriz.get("disciplinas", {}).items():
                    eq = disc.get("equivalencias")
                    if eq and cod.upper() not in equivalencias:
                        equivalencias[cod.upper()] = eq

    if component_cache:
        for comp in component_cache.values():
            if not isinstance(comp, dict):
                continue
            cod = str(comp.get("codigo", "")).strip().upper()
            eq = comp.get("equivalencias")
            if cod and eq and cod not in equivalencias:
                equivalencias[cod] = eq

    return dict(sorted(equivalencias.items()))


def main() -> int:
    parser = argparse.ArgumentParser(description="Scraper de cursos e matrizes públicas do SIGAA-UnB.")
    parser.add_argument("--output-dir", default="public/data", help="Diretório de saída dos JSONs.")
    parser.add_argument("--list-only", action="store_true", help="Atualiza apenas cursos.json.")
    parser.add_argument("--cursos", nargs="+", help="IDs dos cursos para extrair matrizes detalhadas.")
    parser.add_argument("--all", action="store_true", help="Extrai matrizes detalhadas de todos os cursos.")
    parser.add_argument("--include-inactive", action="store_true", help="Inclui matrizes inativas.")
    parser.add_argument(
        "--detalhes-optativas",
        action="store_true",
        help="Busca também pré-requisitos/detalhes de disciplinas optativas.",
    )
    parser.add_argument("--delay", type=float, default=0.05, help="Intervalo entre requisições (s).")
    parser.add_argument("--workers", type=int, default=6, help="Número de workers paralelos.")
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Pula cursos que já possuem arquivo JSON válido em public/data/cursos/.",
    )
    args = parser.parse_args()

    output_dir = Path(args.output_dir)
    cache_path = SCRIPT_DIR / ".cache_componentes.json"
    component_cache: dict[str, dict[str, Any]] = load_json_if_exists(cache_path) or {}
    cache_lock = threading.Lock()
    print_lock = threading.Lock()
    thread_local = threading.local()

    def get_worker_client() -> SigaaClient:
        cli = getattr(thread_local, "client", None)
        if cli is None:
            cli = SigaaClient(delay_seconds=args.delay)
            thread_local.client = cli
        return cli

    main_client = SigaaClient(delay_seconds=args.delay)
    print("Consultando catálogo de cursos de graduação do SIGAA-UnB...")
    courses = main_client.fetch_courses_list()
    print(f"Encontrados {len(courses)} cursos no SIGAA-UnB.")

    target_ids: set[str] = set()
    if args.all:
        target_ids = {c["codigoCurso"] for c in courses}
    elif args.cursos:
        target_ids = set(args.cursos)

    stats = {"ok_com_matriz": 0, "sem_matriz": 0, "erros": 0, "pulados": 0}

    if not args.list_only and target_ids:
        courses_by_id = {c["codigoCurso"]: c for c in courses}
        ordered_ids = sorted(target_ids)
        to_process: list[dict[str, Any]] = []

        for cid in ordered_ids:
            course = courses_by_id.get(cid)
            if not course:
                print(f"[aviso] Curso id={cid} não encontrado na listagem do SIGAA.", file=sys.stderr)
                continue
            if args.resume:
                existing_file = output_dir / "cursos" / f"{cid}.json"
                existing_data = load_json_if_exists(existing_file)
                if existing_data and existing_data.get("matrizes"):
                    stats["pulados"] += 1
                    continue
            to_process.append(course)

        total_jobs = len(to_process)
        completed_count = 0

        def process_one(course: dict[str, Any]) -> tuple[str, str, int, int, str | None]:
            cid = course["codigoCurso"]
            try:
                worker_client = get_worker_client()
                course_payload = build_course_matrices(
                    client=worker_client,
                    course=course,
                    component_cache=component_cache,
                    cache_lock=cache_lock,
                    only_active=not args.include_inactive,
                    fetch_optativas_details=args.detalhes_optativas,
                )
                save_json(output_dir / "cursos" / f"{cid}.json", course_payload, compact=True)
                obrig_count = sum(
                    1
                    for m in course_payload["matrizes"]
                    for d in m["disciplinas"].values()
                    if d["natureza"] == "OBRIGATORIA"
                )
                return cid, course["nome"], len(course_payload["matrizes"]), obrig_count, None
            except Exception as exc:
                return cid, course["nome"], 0, 0, str(exc)

        workers = max(1, args.workers)
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
            futures = [executor.submit(process_one, c) for c in to_process]
            for fut in concurrent.futures.as_completed(futures):
                cid, nome, n_mat, n_obrig, err = fut.result()
                completed_count += 1
                with print_lock:
                    if err:
                        stats["erros"] += 1
                        print(
                            f"[{completed_count}/{total_jobs}] [erro] [{cid}] {nome}: {err}",
                            file=sys.stderr,
                        )
                    elif n_mat == 0:
                        stats["sem_matriz"] += 1
                        print(f"[{completed_count}/{total_jobs}] [sem matriz] [{cid}] {nome}")
                    else:
                        stats["ok_com_matriz"] += 1
                        print(
                            f"[{completed_count}/{total_jobs}] [ok] [{cid}] {nome}: "
                            f"{n_mat} matriz(es), {n_obrig} obrigatória(s)"
                        )

                if completed_count % 15 == 0:
                    with cache_lock:
                        save_json(cache_path, component_cache, compact=True)

        with cache_lock:
            save_json(cache_path, component_cache, compact=True)

        print(
            f"Resumo extração -> comMatriz={stats['ok_com_matriz']}, "
            f"semMatriz={stats['sem_matriz']}, erros={stats['erros']}, pulados={stats['pulados']}"
        )

    index_payload = rebuild_courses_index(courses, output_dir)
    save_json(output_dir / "cursos.json", index_payload, compact=True)
    print(
        f"Índice salvo em {output_dir / 'cursos.json'} "
        f"({index_payload['totalComMatrizes']}/{index_payload['totalCursos']} cursos com matrizes)."
    )

    eq_payload = build_equivalencias_index(output_dir, component_cache)
    save_json(output_dir / "equivalencias_unb.json", eq_payload, compact=True)
    print(
        f"Equivalências salvas em {output_dir / 'equivalencias_unb.json'} "
        f"({len(eq_payload)} disciplinas)."
    )
    return 0 if stats["erros"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
