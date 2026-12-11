"""Testes unitários para o parser de expressões e extração HTML do SIGAA-UnB."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRAPER_DIR = Path(__file__).resolve().parent
if str(SCRAPER_DIR) not in sys.path:
    sys.path.insert(0, str(SCRAPER_DIR))

from build_optativas_index import build_optativas_index
from scrape_suagrade_fallback import (
    collect_discipline_codes,
    sort_periods_desc,
    write_oferta_snapshots,
)

from parse_sigaa_expr import (
    extract_corequisites,
    infer_campus,
    is_estagio,
    is_extensao,
    parse_sigaa_expression,
)
from sigaa_client import (
    parse_component_detail_html,
    parse_courses_list_html,
    parse_curriculum_report_html,
)


class TestSigaaExprParser(unittest.TestCase):
    def test_empty_or_dash_returns_none(self) -> None:
        self.assertIsNone(parse_sigaa_expression("-"))
        self.assertIsNone(parse_sigaa_expression("  "))
        self.assertIsNone(parse_sigaa_expression(None))

    def test_single_discipline_with_redundant_parens(self) -> None:
        raw = "( ( <ACRONYM title='ALGORITMOS'>CIC0004</ACRONYM> ) )"
        self.assertEqual(
            parse_sigaa_expression(raw),
            {"tipo": "DISCIPLINA", "codigo": "CIC0004"},
        )

    def test_acronym_with_gt_inside_title_attribute(self) -> None:
        raw = "( ( <ACRONYM title='LET0818 - TRADUCAO ES>PT'>LET0818</ACRONYM> ) OU ( <ACRONYM title='LET0416'>LET0416</ACRONYM> ) )"
        self.assertEqual(
            parse_sigaa_expression(raw),
            {
                "tipo": "OU",
                "filhos": [
                    {"tipo": "DISCIPLINA", "codigo": "LET0818"},
                    {"tipo": "DISCIPLINA", "codigo": "LET0416"},
                ],
            },
        )

    def test_or_expression_flattened(self) -> None:
        raw = "( ( CIC0004 ) OU ( CIC0088 ) OU ( CIC0175 ) )"
        self.assertEqual(
            parse_sigaa_expression(raw),
            {
                "tipo": "OU",
                "filhos": [
                    {"tipo": "DISCIPLINA", "codigo": "CIC0004"},
                    {"tipo": "DISCIPLINA", "codigo": "CIC0088"},
                    {"tipo": "DISCIPLINA", "codigo": "CIC0175"},
                ],
            },
        )

    def test_precedence_and_over_or(self) -> None:
        raw = "CIC0004 E MAT0025 OU EST0023"
        self.assertEqual(
            parse_sigaa_expression(raw),
            {
                "tipo": "OU",
                "filhos": [
                    {
                        "tipo": "E",
                        "filhos": [
                            {"tipo": "DISCIPLINA", "codigo": "CIC0004"},
                            {"tipo": "DISCIPLINA", "codigo": "MAT0025"},
                        ],
                    },
                    {"tipo": "DISCIPLINA", "codigo": "EST0023"},
                ],
            },
        )

    def test_carga_horaria_minima(self) -> None:
        raw = "( 1800h E CIC0200 )"
        self.assertEqual(
            parse_sigaa_expression(raw),
            {
                "tipo": "E",
                "filhos": [
                    {"tipo": "CARGA_HORARIA_MINIMA", "horas": 1800},
                    {"tipo": "DISCIPLINA", "codigo": "CIC0200"},
                ],
            },
        )

    def test_corequisites_extraction(self) -> None:
        self.assertEqual(extract_corequisites("-"), [])
        self.assertEqual(
            extract_corequisites("( <ACRONYM>CIC0229</ACRONYM> E MAT0025 )"),
            ["CIC0229", "MAT0025"],
        )

    def test_extension_and_internship_detection(self) -> None:
        self.assertTrue(is_extensao("PRÁTICA EXTENSIONISTA EM COMPUTAÇÃO A", "DISCIPLINA", 60))
        self.assertTrue(is_extensao("ACE - ATIVIDADE CURRICULAR DE EXTENSÃO", "ATIVIDADE", 0))
        self.assertFalse(is_extensao("CÁLCULO 1", "DISCIPLINA", 0))
        self.assertTrue(is_estagio("ESTÁGIO SUPERVISIONADO OBRIGATÓRIO", "ATIVIDADE"))
        self.assertFalse(is_estagio("ENGENHARIA DE SOFTWARE", "DISCIPLINA"))

    def test_infer_campus(self) -> None:
        self.assertIn("FGA", infer_campus("FACULDADE DE CIÊNCIAS E TECNOLOGIAS EM ENGENHARIA", "BRASÍLIA"))
        self.assertIn("FCE", infer_campus("FACULDADE DE CEILÂNDIA", "BRASÍLIA"))
        self.assertIn("FUP", infer_campus("FACULDADE DE PLANALTINA", "BRASÍLIA"))
        self.assertIn("Darcy", infer_campus("DEPTO CIÊNCIAS DA COMPUTAÇÃO", "BRASÍLIA"))


class TestSigaaHtmlParsers(unittest.TestCase):
    def test_parse_courses_list_html(self) -> None:
        html_sample = """
        <table>
          <tr><td colspan="7" class="subFormulario">CIC - DEPTO CIÊNCIAS DA COMPUTAÇÃO</td></tr>
          <tr class="linhaImpar">
            <td>CIÊNCIA DA COMPUTAÇÃO</td><td>Bacharelado</td><td>DIURNO</td>
            <td>BRASÍLIA</td><td>Presencial</td><td>Bacharelado</td><td>COORD</td>
            <td><a href="portal.jsf?id=414599&lc=pt_BR&nivel=G">Ver</a></td>
          </tr>
        </table>
        """
        courses = parse_courses_list_html(html_sample)
        self.assertEqual(len(courses), 1)
        self.assertEqual(courses[0]["codigoCurso"], "414599")
        self.assertEqual(courses[0]["nome"], "CIÊNCIA DA COMPUTAÇÃO")
        self.assertIn("Darcy", courses[0]["campus"])

    def test_parse_curriculum_report_and_detail(self) -> None:
        report_sample = """
        <input type="hidden" name="javax.faces.ViewState" value="j_id2" />
        <table class="formulario">
          <tr><th>C&oacute;digo: </th><td>1856/4</td></tr>
          <tr><th>Matriz Curricular: </th><td>CI&Ecirc;NCIA DA COMPUTA&Ccedil;&Atilde;O/CIC</td></tr>
          <tr><th>Per&iacute;odo Letivo de Entrada em Vigor: </th><td>2026.2</td></tr>
          <tr><th>Total M&iacute;nima: </th><td>3210h</td></tr>
          <tr><th>Total:</th><td>2430h</td></tr>
          <tr><th>Carga Hor&aacute;ria Optativa M&iacute;nima: </th><td>780h</td></tr>
          <tr><th>Carga Hor&aacute;ria Complementar M&iacute;nima: </th><td>0h</td></tr>
          <tr><th>Carga Hor&aacute;ria M&aacute;xima de Componentes Eletivos: </th><td>360h</td></tr>
          <tr><th>Carga Hor&aacute;ria M&aacute;xima por Per&iacute;odo Letivo: </th><td>450h</td></tr>
          <tr><th>Carga Hor&aacute;ria M&iacute;nima por Per&iacute;odo Letivo: </th><td>240h</td></tr>
          <tr><th>M&iacute;nimo: </th><td>8</td><th>M&eacute;dio: </th><td>9</td><th>M&aacute;ximo: </th><td>16</td></tr>
          <tr class="tituloRelatorio"><td>1&#186; N&iacute;vel</td></tr>
          <tr class="componentes">
            <td>CIC0004 - ALGORITMOS E PROGRAMA&Ccedil;&Atilde;O DE COMPUTADORES - 90h</td>
            <td><i>Obrigat&#243;ria</i></td>
            <td><a href="#" title="Visualizar Detalhes do Componente Curricular" onclick="jsfcljs(f,{'formulario:btn':'formulario:btn','id':'177944','publico':'public'},'')"></a></td>
          </tr>
        </table>
        """
        report, session = parse_curriculum_report_html(report_sample)
        self.assertEqual(report["codigoMatriz"], "1856/4")
        self.assertEqual(report["cargaHorariaObrigatoria"], 2430)
        self.assertEqual(len(report["componentes"]), 1)
        self.assertEqual(report["componentes"][0]["codigo"], "CIC0004")
        self.assertEqual(report["componentes"][0]["creditos"], 6)
        self.assertEqual(report["componentes"][0]["semestreSugerido"], 1)
        self.assertEqual(session["detailBtnName"], "formulario:btn")

        detail_sample = """
        <table class="visualizacao">
          <tr><th>Tipo do Componente Curricular: </th><td>DISCIPLINA</td></tr>
          <tr><th>C&#243;digo:</th><td>CIC0090</td></tr>
          <tr><th>Nome:</th><td>ESTRUTURAS DE DADOS</td></tr>
          <tr><th>Pr&#233;-Requisitos:</th><td>( ( <ACRONYM>CIC0004</ACRONYM> ) )</td></tr>
          <tr><th>Co-Requisitos:</th><td>( <ACRONYM>IFD0179</ACRONYM> OU <ACRONYM>IFD0055</ACRONYM> )</td></tr>
          <tr><th>Equival&#234;ncias:</th><td>( <ACRONYM>CIC0015</ACRONYM> )</td></tr>
          <tr><td>Carga Hor&#225;ria de Aula Extensionista - Presencial</td><td>0h</td></tr>
        </table>
        """
        detail = parse_component_detail_html(detail_sample)
        self.assertEqual(detail["preRequisitos"], {"tipo": "DISCIPLINA", "codigo": "CIC0004"})
        self.assertEqual(
            detail["coRequisitosExpr"],
            {
                "tipo": "OU",
                "filhos": [
                    {"tipo": "DISCIPLINA", "codigo": "IFD0179"},
                    {"tipo": "DISCIPLINA", "codigo": "IFD0055"},
                ],
            },
        )
        self.assertEqual(detail["equivalencias"], {"tipo": "DISCIPLINA", "codigo": "CIC0015"})
        self.assertFalse(detail["isExtensao"])

        detail_and = """
        <table class="visualizacao">
          <tr><th>Tipo do Componente Curricular: </th><td>DISCIPLINA</td></tr>
          <tr><th>C&#243;digo:</th><td>ENF0058</td></tr>
          <tr><th>Nome:</th><td>ESTAGIO</td></tr>
          <tr><th>Pr&#233;-Requisitos:</th><td>-</td></tr>
          <tr><th>Co-Requisitos:</th><td>( ENF0054 E ENF0057 )</td></tr>
          <tr><th>Equival&#234;ncias:</th><td>-</td></tr>
        </table>
        """
        parsed_and = parse_component_detail_html(detail_and)
        self.assertEqual(
            parsed_and["coRequisitosExpr"],
            {
                "tipo": "E",
                "filhos": [
                    {"tipo": "DISCIPLINA", "codigo": "ENF0054"},
                    {"tipo": "DISCIPLINA", "codigo": "ENF0057"},
                ],
            },
        )

    def test_build_optativas_index(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cursos_dir = Path(tmp) / "cursos"
            cursos_dir.mkdir(parents=True)
            (cursos_dir / "100.json").write_text(
                json.dumps(
                    {
                        "codigoCurso": "100",
                        "matrizes": [
                            {
                                "disciplinas": {
                                    "MAT0080": {
                                        "codigo": "MAT0080",
                                        "nome": "GRAFOS",
                                        "creditos": 4,
                                        "cargaHoraria": 60,
                                        "natureza": "OPTATIVA",
                                        "isExtensao": False,
                                        "isEstagio": False,
                                    },
                                    "MAT0025": {
                                        "codigo": "MAT0025",
                                        "nome": "CALCULO 1",
                                        "creditos": 6,
                                        "cargaHoraria": 90,
                                        "natureza": "OBRIGATORIA",
                                    },
                                }
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            (cursos_dir / "200.json").write_text(
                json.dumps(
                    {
                        "codigoCurso": "200",
                        "matrizes": [
                            {
                                "disciplinas": {
                                    "MAT0080": {
                                        "codigo": "MAT0080",
                                        "nome": "GRAFOS",
                                        "creditos": 4,
                                        "cargaHoraria": 60,
                                        "natureza": "OPTATIVA",
                                    }
                                }
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )

            res = build_optativas_index(Path(tmp))
            self.assertEqual(res["totalOptativas"], 1)
            self.assertEqual(res["optativas"][0]["c"], "MAT0080")
            self.assertEqual(res["optativas"][0]["cs"], ["100", "200"])

    def test_sort_periods_desc_and_write_oferta_snapshots(self) -> None:
        self.assertEqual(sort_periods_desc(["2026/2", "2027/1"]), ["2027.1", "2026.2"])

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            cursos_dir = tmp_path / "cursos"
            cursos_dir.mkdir(parents=True)
            (cursos_dir / "100.json").write_text(
                json.dumps(
                    {
                        "codigoCurso": "100",
                        "matrizes": [
                            {
                                "disciplinas": {
                                    "MAT0045": {"natureza": "OBRIGATORIA"},
                                    "CIC0100": {"natureza": "OPTATIVA"},
                                }
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            self.assertEqual(
                collect_discipline_codes(cursos_dir, include_optativas=False),
                ["MAT0045"],
            )
            self.assertEqual(
                collect_discipline_codes(cursos_dir, include_optativas=True),
                ["CIC0100", "MAT0045"],
            )

            oferta_dir = tmp_path / "oferta"
            idx = write_oferta_snapshots(
                oferta_dir,
                {
                    "2027.1": [
                        {
                            "codigoDisciplina": "MAT0045",
                            "nomeDisciplina": "ANALISE 1",
                            "turma": "01",
                            "professor": "Prof A",
                            "horarioSigaa": "24M12",
                            "local": "BSA",
                            "periodo": "2027.1",
                        }
                    ]
                },
                ["2027.1", "2026.2"],
                atualizado_em="2026-12-10T00:00:00Z",
            )
            self.assertEqual(idx["periodoPadrao"], "2027.1")
            self.assertEqual(idx["totaisPorPeriodo"]["2027.1"], 1)
            self.assertEqual(idx["totaisPorPeriodo"]["2026.2"], 0)
            p2027 = json.loads((oferta_dir / "2027.1.json").read_text(encoding="utf-8"))
            self.assertEqual(
                p2027["turmas"],
                [["MAT0045", "ANALISE 1", "01", "Prof A", "24M12", "BSA"]],
            )


if __name__ == "__main__":
    unittest.main()
