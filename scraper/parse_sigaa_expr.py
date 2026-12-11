"""Parser de expressões booleanas e utilitários de classificação curricular do SIGAA-UnB."""

from __future__ import annotations

import html
import re
import unicodedata
from typing import Any

COURSE_CODE_RE = re.compile(r"^[A-Z]{2,6}\d{3,5}$")
TOKEN_RE = re.compile(
    r"\(|\)|\bE\b|\bOU\b|[A-Z]{2,6}\d{3,5}|\d+\s*(?:h|hora|horas|cr[eé]dito|cr[eé]ditos)\b",
    re.IGNORECASE,
)


def strip_accents_upper(text: str) -> str:
    """Normaliza texto removendo acentos e convertendo para maiúsculas."""
    normalized = unicodedata.normalize("NFKD", text or "")
    ascii_text = "".join(ch for ch in normalized if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", ascii_text).strip().upper()


TAG_RE = re.compile(r"<(?:[^<>\"']|\"[^\"]*\"|'[^']*')*>")


def clean_sigaa_html_text(raw: str | None) -> str:
    """Remove tags HTML (inclusive com '>' dentro de atributos), decodifica entidades e normaliza espaços."""
    if not raw:
        return ""
    without_tags = TAG_RE.sub(" ", raw)
    unescaped = html.unescape(without_tags)
    return re.sub(r"\s+", " ", unescaped).strip()


def _tokenize_expression(cleaned: str) -> list[str] | None:
    """Tokeniza uma expressão booleana do SIGAA; retorna None se sobrarem caracteres desconhecidos."""
    tokens: list[str] = []
    pos = 0
    length = len(cleaned)
    while pos < length:
        if cleaned[pos].isspace():
            pos += 1
            continue
        match = TOKEN_RE.match(cleaned, pos)
        if not match:
            return None
        tokens.append(match.group(0))
        pos = match.end()
    return tokens


class _RecursiveExprParser:
    """Parser descendente recursivo com precedência OU < E e parênteses."""

    def __init__(self, tokens: list[str]) -> None:
        self.tokens = tokens
        self.index = 0

    def current(self) -> str | None:
        return self.tokens[self.index] if self.index < len(self.tokens) else None

    def consume(self) -> str:
        tok = self.tokens[self.index]
        self.index += 1
        return tok

    def parse(self) -> dict[str, Any]:
        node = self._parse_or()
        if self.current() is not None:
            raise ValueError(f"Token inesperado após fim da expressão: {self.current()}")
        return node

    def _parse_or(self) -> dict[str, Any]:
        children = [self._parse_and()]
        while (tok := self.current()) is not None and tok.upper() == "OU":
            self.consume()
            child = self._parse_and()
            if child.get("tipo") == "OU":
                children.extend(child["filhos"])
            else:
                children.append(child)
        if len(children) == 1:
            return children[0]
        return {"tipo": "OU", "filhos": children}

    def _parse_and(self) -> dict[str, Any]:
        children = [self._parse_primary()]
        while (tok := self.current()) is not None and tok.upper() == "E":
            self.consume()
            child = self._parse_primary()
            if child.get("tipo") == "E":
                children.extend(child["filhos"])
            else:
                children.append(child)
        if len(children) == 1:
            return children[0]
        return {"tipo": "E", "filhos": children}

    def _parse_primary(self) -> dict[str, Any]:
        tok = self.current()
        if tok is None:
            raise ValueError("Fim inesperado da expressão")

        if tok == "(":
            self.consume()
            inner = self._parse_or()
            if self.current() != ")":
                raise ValueError("Parêntese ')' esperado")
            self.consume()
            return inner

        upper_tok = tok.upper()
        if COURSE_CODE_RE.match(upper_tok):
            self.consume()
            return {"tipo": "DISCIPLINA", "codigo": upper_tok}

        ch_match = re.match(r"^(\d+)\s*(?:h|hora|horas)$", tok, re.IGNORECASE)
        if ch_match:
            self.consume()
            return {"tipo": "CARGA_HORARIA_MINIMA", "horas": int(ch_match.group(1))}

        cr_match = re.match(r"^(\d+)\s*(?:cr[eé]dito|cr[eé]ditos)$", tok, re.IGNORECASE)
        if cr_match:
            self.consume()
            return {"tipo": "CARGA_HORARIA_MINIMA", "horas": int(cr_match.group(1)) * 15}

        raise ValueError(f"Token primário inválido: {tok}")


def parse_sigaa_expression(raw: str | None) -> dict[str, Any] | None:
    """Converte uma expressão de pré-requisito ou equivalência do SIGAA em AST JSON."""
    cleaned = clean_sigaa_html_text(raw)
    if not cleaned or cleaned in {"-", "--", "NENHUM", "NÃO POSSUI"}:
        return None

    # Normaliza eventuais operadores por extenso caso apareçam sem espaços ao redor dos parênteses
    normalized = re.sub(r"\s+", " ", cleaned).strip()
    tokens = _tokenize_expression(normalized)
    if not tokens:
        return {"tipo": "TEXTO_BRUTO", "expressao": normalized}

    try:
        return _RecursiveExprParser(tokens).parse()
    except ValueError:
        return {"tipo": "TEXTO_BRUTO", "expressao": normalized}


def extract_corequisites(raw: str | None) -> list[str]:
    """Extrai lista ordenada sem duplicatas de códigos de correquisitos."""
    cleaned = clean_sigaa_html_text(raw)
    if not cleaned or cleaned in {"-", "--"}:
        return []
    codes = re.findall(r"\b[A-Z]{2,6}\d{3,5}\b", cleaned.upper())
    seen: set[str] = set()
    result: list[str] = []
    for code in codes:
        if code not in seen:
            seen.add(code)
            result.append(code)
    return result


def is_extensao(nome: str, tipo_componente: str = "", ch_extensionista: int = 0) -> bool:
    """Identifica se o componente representa prática/atividade de extensão."""
    if ch_extensionista > 0:
        return True
    norm_name = strip_accents_upper(nome)
    norm_type = strip_accents_upper(tipo_componente)
    keywords = (
        "EXTENSAO",
        "EXTENSIONISTA",
        "PRATICA DE EXTENSAO",
        "ACAO EXTENSIONISTA",
        "ATIVIDADES EXTENSIONISTAS",
    )
    if any(kw in norm_name for kw in keywords) or any(kw in norm_type for kw in keywords):
        return True
    return bool(re.search(r"(?:^|\b)ACE(?:\b|[-_/0-9])", norm_name))


def is_estagio(nome: str, tipo_componente: str = "") -> bool:
    """Identifica se o componente representa estágio supervisionado."""
    norm_name = strip_accents_upper(nome)
    norm_type = strip_accents_upper(tipo_componente)
    return "ESTAGIO" in norm_name or "ESTAGIO" in norm_type


def infer_campus(unidade: str, municipio: str) -> str:
    """Infere o campus da UnB a partir da unidade responsável e do município."""
    u = strip_accents_upper(unidade)
    m = strip_accents_upper(municipio)

    if any(k in u for k in ("GAMA", "FGA", "FCTE", "CIENCIAS E TECNOLOGIAS EM ENGENHARIA")) or "GAMA" in m:
        return "FGA/FCTE (Gama)"
    if any(k in u for k in ("CEILANDIA", "FCE")) or "CEILANDIA" in m:
        return "FCE (Ceilândia)"
    if any(k in u for k in ("PLANALTINA", "FUP")) or "PLANALTINA" in m:
        return "FUP (Planaltina)"
    if "BRASILIA" in m or "DARCY" in u or u:
        return "Darcy Ribeiro (Brasília)"
    return municipio.strip() or "UnB"
