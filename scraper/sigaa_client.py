"""Cliente HTTP/JSF para extração de dados públicos do SIGAA-UnB."""

from __future__ import annotations

import http.cookiejar
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from parse_sigaa_expr import (
    clean_sigaa_html_text,
    extract_corequisites,
    infer_campus,
    is_estagio,
    is_extensao,
    parse_sigaa_expression,
)

SIGAA_BASE = "https://sigaa.unb.br"
COURSES_URL = f"{SIGAA_BASE}/sigaa/public/curso/lista.jsf?nivel=G&aba=p-graduacao"
PORTAL_URL = f"{SIGAA_BASE}/sigaa/public/curso/portal.jsf?id={{course_id}}&lc=pt_BR&nivel=G"
CURRICULA_URL = f"{SIGAA_BASE}/sigaa/public/curso/curriculo.jsf?lc=pt_BR&id={{course_id}}"
CURRICULA_POST_URL = f"{SIGAA_BASE}/sigaa/public/curso/curriculo.jsf"
REPORT_POST_URL = f"{SIGAA_BASE}/sigaa/public/curso/relatorio_curriculo.jsf"


def _parse_int_hours(text: str) -> int:
    match = re.search(r"(\d+)\s*h", text or "", re.IGNORECASE)
    return int(match.group(1)) if match else 0


def _parse_int_value(text: str) -> int:
    match = re.search(r"(\d+)", text or "")
    return int(match.group(1)) if match else 0


def parse_courses_list_html(page_html: str) -> list[dict[str, Any]]:
    """Extrai a lista de cursos de graduação da página pública do SIGAA-UnB."""
    cursos: list[dict[str, Any]] = []
    current_unit = ""

    for tr_match in re.finditer(r"<tr([^>]*)>(.*?)</tr>", page_html, re.S | re.I):
        attrs = tr_match.group(1)
        inner = tr_match.group(2)

        if 'class="subFormulario"' in inner or "class='subFormulario'" in inner:
            unit_text = clean_sigaa_html_text(inner)
            if unit_text:
                current_unit = unit_text
            continue

        if "linhaPar" not in attrs and "linhaImpar" not in attrs:
            continue

        id_match = re.search(r"portal\.jsf\?id=(\d+)", inner)
        if not id_match:
            continue
        course_id = id_match.group(1)

        tds = [
            clean_sigaa_html_text(td)
            for td in re.findall(r"<td[^>]*>(.*?)</td>", inner, re.S | re.I)
        ]
        if len(tds) < 6:
            continue

        nome = tds[0]
        grau = tds[1]
        turno = tds[2]
        municipio = tds[3]
        modalidade = tds[4]
        campus = infer_campus(current_unit, municipio)

        cursos.append(
            {
                "codigoCurso": course_id,
                "nome": nome,
                "grau": grau,
                "turno": turno,
                "municipio": municipio,
                "modalidade": modalidade,
                "unidade": current_unit,
                "campus": campus,
            }
        )

    return cursos


def parse_curricula_list_html(page_html: str) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Extrai as matrizes curriculares disponíveis e o estado do formulário JSF."""
    form_match = re.search(r'<form[^>]+id="formCurriculosCurso"[^>]*>(.*?)</form>', page_html, re.S | re.I)
    if not form_match:
        return [], {}

    form_html = form_match.group(1)
    form_state: dict[str, str] = {}
    for inp in re.findall(r"<input[^>]+>", form_html, re.I):
        nm = re.search(r'name="([^"]+)"', inp)
        vl = re.search(r'value="([^"]*)"', inp)
        if nm:
            form_state[nm.group(1)] = vl.group(1) if vl else ""

    table_match = re.search(r'<table[^>]+id="table_lt"[^>]*>(.*?)</table>', form_html, re.S | re.I)
    if not table_match:
        return [], form_state

    matrizes: list[dict[str, Any]] = []
    current_turno = ""

    for tr_match in re.finditer(r"<tr([^>]*)>(.*?)</tr>", table_match.group(1), re.S | re.I):
        attrs = tr_match.group(1)
        inner = tr_match.group(2)

        if "campos" in attrs:
            current_turno = clean_sigaa_html_text(inner)
            continue

        if "linha_par" not in attrs and "linha_impar" not in attrs:
            continue

        tds = re.findall(r"<td[^>]*>(.*?)</td>", inner, re.S | re.I)
        if len(tds) < 3:
            continue

        desc_text = clean_sigaa_html_text(tds[0])
        status_text = clean_sigaa_html_text(tds[1])

        code_match = re.search(r"Estrutura Curricular\s+([^\s,]+)", desc_text)
        year_match = re.search(r"Criado em\s+(\d{4})", desc_text)
        report_link = re.search(
            r'title="Relat(?:&oacute;|ó)rio da Estrutura Curricular"[^>]*onclick="[^"]*\{([^}]+)\}',
            tds[2],
            re.I,
        )
        if not report_link:
            continue

        jsf_params = dict(re.findall(r"'([^']+)':'([^']+)'", report_link.group(1)))
        codigo_matriz = code_match.group(1) if code_match else jsf_params.get("id", "")
        ano_vigor = int(year_match.group(1)) if year_match else 0
        ativa = status_text.upper() == "ATIVA"

        matrizes.append(
            {
                "codigoMatriz": codigo_matriz,
                "anoVigor": ano_vigor,
                "ativa": ativa,
                "statusTexto": status_text,
                "turnoMatriz": current_turno,
                "idMatrizSigaa": jsf_params.get("id", ""),
                "jsfParams": jsf_params,
            }
        )

    return matrizes, form_state


def parse_curriculum_report_html(report_html: str) -> tuple[dict[str, Any], dict[str, str]]:
    """Faz parse do relatório completo de uma estrutura curricular do SIGAA."""
    vs_match = re.search(r'name="javax\.faces\.ViewState"[^>]*value="([^"]+)"', report_html)
    btn_match = re.search(
        r'title="Visualizar Detalhes do Componente Curricular"[^>]*onclick="[^"]*\{\'([^\']+)\':\'([^\']+)\'',
        report_html,
    )
    report_session = {
        "javax.faces.ViewState": vs_match.group(1) if vs_match else "j_id1",
        "detailBtnName": btn_match.group(1) if btn_match else "",
    }

    def extract_header_field(pattern: str) -> str:
        m = re.search(pattern + r".*?</th>\s*<td>(.*?)</td>", report_html, re.S | re.I)
        return clean_sigaa_html_text(m.group(1)) if m else ""

    codigo_matriz = extract_header_field(r"C(?:&oacute;|ó)digo:")
    matriz_desc = extract_header_field(r"Matriz Curricular:")
    periodo_vigor = extract_header_field(r"Per(?:&iacute;|í)odo Letivo de Entrada em Vigor:")
    ch_total_min = _parse_int_hours(extract_header_field(r"Total M(?:&iacute;|í)nima:"))
    ch_obrig_total = _parse_int_hours(extract_header_field(r"<th>Total:"))
    ch_opt_min = _parse_int_hours(extract_header_field(r"Carga Hor(?:&aacute;|á)ria Optativa M(?:&iacute;|í)nima:"))
    ch_comp_min = _parse_int_hours(extract_header_field(r"Carga Hor(?:&aacute;|á)ria Complementar M(?:&iacute;|í)nima:"))
    ch_eletivos_max = _parse_int_hours(extract_header_field(r"Carga Hor(?:&aacute;|á)ria M(?:&aacute;|á)xima de Componentes Eletivos:"))
    ch_min_periodo = _parse_int_hours(extract_header_field(r"Carga Hor(?:&aacute;|á)ria M(?:&iacute;|í)nima por Per(?:&iacute;|í)odo Letivo:"))
    ch_max_periodo = _parse_int_hours(extract_header_field(r"Carga Hor(?:&aacute;|á)ria M(?:&aacute;|á)xima por Per(?:&iacute;|í)odo Letivo:"))

    prazos_match = re.search(
        r"M(?:&iacute;|í)nimo:\s*</th>\s*<td>\s*(\d+).*?M(?:&eacute;|é)dio:\s*</th>\s*<td>\s*(\d+).*?M(?:&aacute;|á)ximo:\s*</th>\s*<td>\s*(\d+)",
        report_html,
        re.S | re.I,
    )
    prazo_min = int(prazos_match.group(1)) if prazos_match else 0
    prazo_med = int(prazos_match.group(2)) if prazos_match else 0
    prazo_max = int(prazos_match.group(3)) if prazos_match else 0

    # Percorre blocos por seção <tr class="tituloRelatorio">
    sections_iter = list(
        re.finditer(r'<tr class="tituloRelatorio">\s*<td[^>]*>(.*?)</td>\s*</tr>', report_html, re.S | re.I)
    )
    componentes: list[dict[str, Any]] = []
    max_nivel = 0

    for idx, sec_match in enumerate(sections_iter):
        sec_title = clean_sigaa_html_text(sec_match.group(1))
        start = sec_match.end()
        end = sections_iter[idx + 1].start() if idx + 1 < len(sections_iter) else len(report_html)
        chunk = report_html[start:end]

        nivel_match = re.search(r"(\d+)\s*[ºo°]?\s*N[íi]vel", sec_title, re.I)
        if nivel_match:
            semestre_sugerido: int | None = int(nivel_match.group(1))
            max_nivel = max(max_nivel, semestre_sugerido)
            default_natureza = "OBRIGATORIA"
        elif "OPTATIVA" in sec_title.upper():
            semestre_sugerido = None
            default_natureza = "OPTATIVA"
        else:
            semestre_sugerido = None
            default_natureza = "COMPLEMENTAR"

        for row_match in re.finditer(r'<tr class="componentes">(.*?)</tr>', chunk, re.S | re.I):
            row_html = row_match.group(1)
            tds = re.findall(r"<td[^>]*>(.*?)</td>", row_html, re.S | re.I)
            if len(tds) < 3:
                continue

            comp_desc = clean_sigaa_html_text(tds[0])
            nat_text = clean_sigaa_html_text(tds[1]).upper()
            id_match = re.search(r"'id':'(\d+)'", tds[2])
            comp_id = id_match.group(1) if id_match else ""

            # Ex.: "CIC0004 - ALGORITMOS E PROGRAMAÇÃO DE COMPUTADORES - 90h"
            parts_match = re.match(r"^([A-Z0-9]+)\s*-\s*(.+?)\s*-\s*(\d+)\s*h$", comp_desc, re.I)
            if parts_match:
                codigo = parts_match.group(1).upper()
                nome = parts_match.group(2).strip()
                ch = int(parts_match.group(3))
            else:
                codigo = comp_desc.split("-")[0].strip().upper()
                nome = comp_desc
                ch = _parse_int_hours(comp_desc)

            if "OBRIGAT" in nat_text:
                natureza = "OBRIGATORIA"
            elif "OPTATIV" in nat_text:
                natureza = "OPTATIVA"
            else:
                natureza = default_natureza

            componentes.append(
                {
                    "idComponente": comp_id,
                    "codigo": codigo,
                    "nome": nome,
                    "cargaHoraria": ch,
                    "creditos": max(0, round(ch / 15)) if ch else 0,
                    "natureza": natureza,
                    "semestreSugerido": semestre_sugerido,
                }
            )

    parsed_report = {
        "codigoMatriz": codigo_matriz,
        "matrizDescricao": matriz_desc,
        "periodoEntradaVigor": periodo_vigor,
        "cargaHorariaTotalMinima": ch_total_min,
        "cargaHorariaObrigatoria": ch_obrig_total,
        "cargaHorariaOptativaMinima": ch_opt_min,
        "cargaHorariaComplementarMinima": ch_comp_min,
        "cargaHorariaEletivosMaxima": ch_eletivos_max,
        "cargaHorariaMinPeriodo": ch_min_periodo,
        "cargaHorariaMaxPeriodo": ch_max_periodo,
        "prazoMinimo": prazo_min,
        "prazoMedio": prazo_med or max_nivel,
        "prazoMaximo": prazo_max,
        "maxSemestresFluxo": max_nivel or prazo_med or 8,
        "componentes": componentes,
    }
    return parsed_report, report_session


def parse_component_detail_html(detail_html: str) -> dict[str, Any]:
    """Extrai pré-requisitos, correquisitos, equivalências e CH extensionista do componente."""
    def extract_field_raw(label_regex: str) -> str:
        m = re.search(label_regex + r"\s*</th>\s*<td>(.*?)</td>", detail_html, re.S | re.I)
        return m.group(1) if m else ""

    tipo = clean_sigaa_html_text(extract_field_raw(r"Tipo do Componente Curricular:"))
    codigo = clean_sigaa_html_text(extract_field_raw(r"C(?:&oacute;|&#243;|ó)digo:")).upper()
    nome = clean_sigaa_html_text(extract_field_raw(r"Nome:"))
    pre_raw = extract_field_raw(r"Pr(?:&eacute;|&#233;|é)-Requisitos:")
    co_raw = extract_field_raw(r"Co-Requisitos:")
    eq_raw = extract_field_raw(r"Equival(?:&ecirc;|&#234;|ê)ncias:")

    ch_ext_matches = re.findall(
        r"Extensionista[^<]*<.*?<td[^>]*>\s*(\d+)\s*h\s*</td>",
        detail_html,
        re.S | re.I,
    )
    ch_extensionista = sum(int(val) for val in ch_ext_matches)

    return {
        "codigo": codigo,
        "nome": nome,
        "tipoComponente": tipo,
        "preRequisitosRaw": clean_sigaa_html_text(pre_raw),
        "preRequisitos": parse_sigaa_expression(pre_raw),
        "coRequisitosRaw": clean_sigaa_html_text(co_raw),
        "coRequisitos": extract_corequisites(co_raw),
        "coRequisitosExpr": parse_sigaa_expression(co_raw),
        "equivalenciasRaw": clean_sigaa_html_text(eq_raw),
        "equivalencias": parse_sigaa_expression(eq_raw),
        "chExtensionista": ch_extensionista,
        "isExtensao": is_extensao(nome, tipo, ch_extensionista),
        "isEstagio": is_estagio(nome, tipo),
    }


class SigaaClient:
    """Cliente com gerenciamento de cookies JSF e retry para páginas públicas do SIGAA-UnB."""

    def __init__(self, delay_seconds: float = 0.12, timeout_seconds: int = 25, max_retries: int = 3) -> None:
        self.delay_seconds = delay_seconds
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries
        self.cookie_jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookie_jar))
        self.opener.addheaders = [
            ("User-Agent", "Mozilla/5.0 (compatible; UnBGradePlannerBot/1.0; +https://github.com/)"),
            ("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8"),
        ]

    def _request(self, url: str, data: dict[str, str] | None = None, referer: str | None = None) -> str:
        encoded = urllib.parse.urlencode(data).encode("utf-8") if data is not None else None
        last_error: Exception | None = None

        for attempt in range(1, self.max_retries + 1):
            try:
                if self.delay_seconds > 0:
                    time.sleep(self.delay_seconds)
                headers = {"Referer": referer} if referer else {}
                req = urllib.request.Request(url, data=encoded, headers=headers)
                with self.opener.open(req, timeout=self.timeout_seconds) as resp:
                    return resp.read().decode("utf-8", errors="replace")
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_error = exc
                if attempt < self.max_retries:
                    time.sleep(1.0 * attempt)

        raise RuntimeError(f"Falha ao acessar {url} após {self.max_retries} tentativas: {last_error}")

    def fetch_courses_list(self) -> list[dict[str, Any]]:
        html_page = self._request(COURSES_URL)
        return parse_courses_list_html(html_page)

    def fetch_course_curricula_list(self, course_id: str) -> tuple[list[dict[str, Any]], dict[str, str]]:
        # Inicializa a sessão JSF do curso antes de abrir curriculo.jsf
        portal_url = PORTAL_URL.format(course_id=course_id)
        self._request(portal_url)
        curricula_url = CURRICULA_URL.format(course_id=course_id)
        html_page = self._request(curricula_url, referer=portal_url)
        return parse_curricula_list_html(html_page)

    def fetch_curriculum_report(
        self, course_id: str, matrix_info: dict[str, Any], form_state: dict[str, str]
    ) -> tuple[dict[str, Any], dict[str, str]]:
        payload = dict(form_state)
        payload.update(matrix_info["jsfParams"])
        referer = CURRICULA_URL.format(course_id=course_id)
        report_html = self._request(CURRICULA_POST_URL, data=payload, referer=referer)
        return parse_curriculum_report_html(report_html)

    def fetch_component_detail(
        self, course_id: str, component_id: str, report_session: dict[str, str]
    ) -> dict[str, Any]:
        btn = report_session.get("detailBtnName")
        if not btn:
            raise ValueError("Botão de detalhe do componente não encontrado na sessão do relatório")
        payload = {
            "formulario": "formulario",
            "javax.faces.ViewState": report_session.get("javax.faces.ViewState", "j_id1"),
            btn: btn,
            "id": component_id,
            "publico": "public",
        }
        referer = CURRICULA_URL.format(course_id=course_id)
        detail_html = self._request(REPORT_POST_URL, data=payload, referer=referer)
        return parse_component_detail_html(detail_html)
