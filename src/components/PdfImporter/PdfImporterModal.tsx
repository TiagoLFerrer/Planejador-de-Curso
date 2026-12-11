import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { extrairPaginasDoPdf } from "../../core/pdf/extractLines";
import {
  mesclarResultadosPdf,
  parseLinhasSigaa,
  parsePaginasSigaa,
  sugerirCursoNoCatalogo,
  type AtividadeExtraidaPdf,
  type DisciplinaExtraidaPdf,
  type ResultadoParsePdf,
} from "../../core/pdf/sigaaPdfParser";
import {
  mencaoParaSituacao,
  OPCOES_MENCAO_COMPLETAS,
  OPCOES_SITUACAO_SIMPLES,
  situacaoParaMencao,
  type SituacaoSimples,
} from "../../core/curriculum/statusHelpers";
import { usePlanStore } from "../../store/usePlanStore";
import type {
  CatalogoCursos,
  CursoResumo,
  MatrizCurricular,
  MencaoUnB,
} from "../../types/curriculum";

interface PdfImporterModalProps {
  catalogo: CatalogoCursos | null;
  matrizAtual: MatrizCurricular | null;
  onClose: () => void;
}

export function PdfImporterModal({
  catalogo,
  matrizAtual,
  onClose,
}: PdfImporterModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const semestresExistentes = usePlanStore((s) => s.semestres);
  const mostrarMencoes = Boolean(
    usePlanStore((s) => s.configuracao.mostrarMencoes)
  );
  const atualizarConfiguracao = usePlanStore((s) => s.atualizarConfiguracao);
  const aplicarImportacaoPdf = usePlanStore((s) => s.aplicarImportacaoPdf);

  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [arquivosLidos, setArquivosLidos] = useState<string[]>([]);
  const [textoManual, setTextoManual] = useState("");
  const [mostrarTextoManual, setMostrarTextoManual] = useState(false);

  const [resultado, setResultado] = useState<ResultadoParsePdf | null>(null);
  const [disciplinasEditadas, setDisciplinasEditadas] = useState<DisciplinaExtraidaPdf[]>([]);
  const [extrasEditadas, setExtrasEditadas] = useState<AtividadeExtraidaPdf[]>([]);
  const [modoAplicacao, setModoAplicacao] = useState<"SUBSTITUIR" | "MESCLAR">(
    semestresExistentes.length > 0 ? "MESCLAR" : "SUBSTITUIR"
  );
  const [aplicarCursoDetectado, setAplicarCursoDetectado] = useState(true);

  const cursoSugerido: CursoResumo | null = useMemo(() => {
    if (!resultado || !catalogo) {
      return null;
    }
    return sugerirCursoNoCatalogo(
      resultado.cursoDetectado,
      catalogo.cursos,
      resultado.matrizDetectada
    );
  }, [resultado, catalogo]);

  const processarArquivos = async (files: FileList | File[]) => {
    const lista = Array.from(files);
    if (lista.length === 0) {
      return;
    }

    setProcessando(true);
    setErro(null);

    try {
      const resultadosIndividuais: ResultadoParsePdf[] = [];
      const nomes: string[] = [];

      for (const file of lista) {
        const paginas = await extrairPaginasDoPdf(file);
        const parsed = parsePaginasSigaa(paginas, matrizAtual);
        resultadosIndividuais.push(parsed);
        nomes.push(file.name);
      }

      const mesclado = mesclarResultadosPdf(resultadosIndividuais);
      setArquivosLidos(nomes);
      setResultado(mesclado);
      setDisciplinasEditadas(mesclado.disciplinas);
      setExtrasEditadas(mesclado.atividadesExtras);

      if (mesclado.tipoDocumento === "ATESTADO_MATRICULA" && semestresExistentes.length > 0) {
        setModoAplicacao("MESCLAR");
      }
    } catch (err) {
      setErro(
        err instanceof Error
          ? `Não foi possível ler o PDF: ${err.message}`
          : "Erro desconhecido ao processar o PDF."
      );
    } finally {
      setProcessando(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      void processarArquivos(event.target.files);
      event.target.value = "";
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer.files) {
      void processarArquivos(event.dataTransfer.files);
    }
  };

  const handleAnalisarTextoManual = () => {
    if (!textoManual.trim()) {
      return;
    }
    setErro(null);
    const linhas = textoManual.split(/\r?\n/);
    const parsed = parseLinhasSigaa(linhas, matrizAtual);
    setArquivosLidos(["Texto colado manualmente"]);
    setResultado(parsed);
    setDisciplinasEditadas(parsed.disciplinas);
    setExtrasEditadas(parsed.atividadesExtras);
  };

  const atualizarDisciplina = (
    idTemp: string,
    patch: Partial<DisciplinaExtraidaPdf>
  ) => {
    setDisciplinasEditadas((prev) =>
      prev.map((d) => (d.idTemp === idTemp ? { ...d, ...patch } : d))
    );
  };

  const atualizarExtra = (idTemp: string, patch: Partial<AtividadeExtraidaPdf>) => {
    setExtrasEditadas((prev) =>
      prev.map((e) => (e.idTemp === idTemp ? { ...e, ...patch } : e))
    );
  };

  const disciplinasPorSemestre = useMemo(() => {
    const grupos = new Map<string, DisciplinaExtraidaPdf[]>();
    for (const d of disciplinasEditadas) {
      const lista = grupos.get(d.semestreId) ?? [];
      lista.push(d);
      grupos.set(d.semestreId, lista);
    }
    return Array.from(grupos.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [disciplinasEditadas]);

  const totalSelecionadas = disciplinasEditadas.filter((d) => d.selecionada).length;
  const totalComHorario = disciplinasEditadas.filter(
    (d) => d.selecionada && Boolean(d.horarioSigaa?.trim())
  ).length;

  const handleConfirmarAplicacao = () => {
    const usarCurso =
      aplicarCursoDetectado && cursoSugerido?.possuiDados ? cursoSugerido : null;

    const matrizCompat =
      usarCurso && resultado?.matrizDetectada
        ? usarCurso.matrizes.find(
            (m) => m.codigoMatriz === resultado.matrizDetectada
          )?.codigoMatriz
        : undefined;

    aplicarImportacaoPdf({
      codigoCurso: usarCurso ? usarCurso.codigoCurso : undefined,
      codigoMatriz: matrizCompat,
      disciplinas: disciplinasEditadas,
      atividadesExtras: extrasEditadas,
      modo: modoAplicacao,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Analisador Local de Histórico Escolar e Atestado de Matrícula (PDF)
              </h2>
              <p className="text-xs text-slate-400">
                Anexe o Histórico Escolar (e opcionalmente o Atestado de Matrícula) do SIGAA-UnB.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              Processamento 100% no seu navegador via PDF.js: seu nome, matrícula e notas nunca
              são enviados a nenhum servidor.
            </span>
          </div>

          {erro && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{erro}</span>
            </div>
          )}

          {!resultado ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950/70 p-8 text-center transition hover:border-sky-500/70"
              >
                <UploadCloud className="h-10 w-10 text-sky-400" />
                <p className="mt-3 text-sm font-medium text-slate-100">
                  Arraste os PDFs do SIGAA-UnB aqui ou clique para selecionar
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Você pode selecionar o Histórico Escolar e o Atestado de Matrícula juntos para
                  importar notas e horários de uma só vez.
                </p>

                <button
                  type="button"
                  disabled={processando}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
                >
                  {processando ? "Analisando PDF localmente..." : "Selecionar arquivo(s) PDF"}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setMostrarTextoManual((v) => !v)}
                  className="text-xs font-medium text-sky-400 hover:underline"
                >
                  {mostrarTextoManual
                    ? "Ocultar colagem manual de texto"
                    : "Alternativa: colar texto copiado do Histórico/Atestado"}
                </button>

                {mostrarTextoManual && (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={6}
                      value={textoManual}
                      onChange={(e) => setTextoManual(e.target.value)}
                      placeholder="Cole aqui as linhas copiadas do Histórico Escolar ou Atestado de Matrícula..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAnalisarTextoManual}
                      className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
                    >
                      Analisar texto colado
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 md:grid-cols-4">
                <div>
                  <p className="text-[11px] text-slate-400">Arquivo(s) analisado(s)</p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-slate-100">
                    {arquivosLidos.join(", ")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-sky-300">
                    Tipo: {resultado.tipoDocumento.replace("_", " ")}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] text-slate-400">Disciplinas identificadas</p>
                  <p className="mt-0.5 text-base font-bold text-slate-100">
                    {totalSelecionadas} selecionada(s)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {disciplinasPorSemestre.length} semestre(s) • {totalComHorario} com horário
                  </p>
                </div>

                <div>
                  <p className="text-[11px] text-slate-400">Atividades extras</p>
                  <p className="mt-0.5 text-base font-bold text-slate-100">
                    {extrasEditadas.filter((e) => e.selecionada).length} detectada(s)
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Modo de importação
                  </label>
                  <select
                    value={modoAplicacao}
                    onChange={(e) =>
                      setModoAplicacao(e.target.value as "SUBSTITUIR" | "MESCLAR")
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="SUBSTITUIR">Substituir semestres atuais</option>
                    <option value="MESCLAR">Mesclar com o plano atual</option>
                  </select>
                </div>
              </div>

              {resultado.cursoDetectado && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs">
                  <div>
                    <span className="text-slate-400">Curso detectado no PDF: </span>
                    <span className="font-semibold text-slate-100">
                      {resultado.cursoDetectado}
                    </span>
                    {resultado.matrizDetectada && (
                      <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300">
                        Matriz {resultado.matrizDetectada}
                      </span>
                    )}
                  </div>

                  {cursoSugerido && (
                    <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={aplicarCursoDetectado && cursoSugerido.possuiDados}
                        disabled={!cursoSugerido.possuiDados}
                        onChange={(e) => setAplicarCursoDetectado(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
                      />
                      {cursoSugerido.possuiDados
                        ? `Selecionar ${cursoSugerido.nome} (${cursoSugerido.turno})`
                        : `Curso encontrado (${cursoSugerido.nome}), mas matriz ainda não extraída`}
                    </label>
                  )}
                </div>
              )}

              {resultado.avisos.map((aviso, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
                >
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{aviso}</span>
                </div>
              ))}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Conferência das Disciplinas Extraídas
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        atualizarConfiguracao({ mostrarMencoes: !mostrarMencoes })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        mostrarMencoes
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {mostrarMencoes
                        ? "Exibindo menções (SS/MS/MM)"
                        : "Mostrar menções no fluxograma"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResultado(null);
                        setDisciplinasEditadas([]);
                        setExtrasEditadas([]);
                      }}
                      className="text-xs text-sky-400 hover:underline"
                    >
                      Carregar outro PDF
                    </button>
                  </div>
                </div>

                {!mostrarMencoes && (
                  <p className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
                    As menções reais do histórico (SS, MS, MM, etc.) foram reconhecidas e serão
                    usadas na aba <strong className="text-slate-200">Calculadora de IRA</strong>,
                    mas ficam ocultas no fluxograma enquanto a opção &quot;Mostrar menções&quot;
                    estiver desativada.
                  </p>
                )}

                {disciplinasPorSemestre.map(([semId, itens]) => (
                  <div
                    key={semId}
                    className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                      <span className="font-semibold text-sky-300">Semestre {semId}</span>
                      <span className="text-slate-400">{itens.length} disciplina(s)</span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                          <tr>
                            <th className="px-3 py-2">Usar</th>
                            <th className="px-3 py-2">Código</th>
                            <th className="px-3 py-2">Disciplina</th>
                            <th className="px-3 py-2">Créd.</th>
                            <th className="px-3 py-2">
                              {mostrarMencoes ? "Menção" : "Situação"}
                            </th>
                            <th className="px-3 py-2">Horário SIGAA</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {itens.map((item) => {
                            const situacao = mencaoParaSituacao(item.mencao);
                            const ehTrancada = situacao === "TRANCADA";
                            return (
                              <tr
                                key={item.idTemp}
                                className={
                                  ehTrancada
                                    ? "bg-slate-900/50 text-slate-500 opacity-65"
                                    : "hover:bg-slate-900/40"
                                }
                              >
                                <td className="px-3 py-2">
                                  <input
                                    type="checkbox"
                                    checked={item.selecionada}
                                    onChange={(e) =>
                                      atualizarDisciplina(item.idTemp, {
                                        selecionada: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
                                  />
                                </td>
                                <td className="px-3 py-2">
                                  <input
                                    type="text"
                                    value={item.codigo}
                                    onChange={(e) =>
                                      atualizarDisciplina(item.idTemp, {
                                        codigo: e.target.value.toUpperCase(),
                                      })
                                    }
                                    className={`w-24 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs ${
                                      ehTrancada ? "text-slate-400" : "text-slate-100"
                                    }`}
                                  />
                                </td>
                                <td
                                  className={`px-3 py-2 ${
                                    ehTrancada ? "text-slate-400 line-through" : "text-slate-200"
                                  }`}
                                >
                                  <span>{item.nome}</span>
                                  {ehTrancada && (
                                    <span className="ml-2 inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] no-underline text-slate-400">
                                      Trancada (não contabilizada)
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  <input
                                    type="number"
                                    min={0}
                                    max={24}
                                    value={item.creditos}
                                    onChange={(e) =>
                                      atualizarDisciplina(item.idTemp, {
                                        creditos: Number(e.target.value),
                                      })
                                    }
                                    className="w-14 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                                  />
                                </td>
                                <td className="px-3 py-2">
                                  {mostrarMencoes ? (
                                    <select
                                      value={item.mencao}
                                      onChange={(e) =>
                                        atualizarDisciplina(item.idTemp, {
                                          mencao: e.target.value as MencaoUnB,
                                        })
                                      }
                                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                                    >
                                      {OPCOES_MENCAO_COMPLETAS.map((op) => (
                                        <option key={op.value} value={op.value}>
                                          {op.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <select
                                      value={situacao}
                                      onChange={(e) =>
                                        atualizarDisciplina(item.idTemp, {
                                          mencao: situacaoParaMencao(
                                            e.target.value as SituacaoSimples
                                          ),
                                        })
                                      }
                                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                                    >
                                      {OPCOES_SITUACAO_SIMPLES.map((op) => (
                                        <option key={op.value} value={op.value}>
                                          {op.label}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  <input
                                    type="text"
                                    value={item.horarioSigaa ?? ""}
                                    onChange={(e) =>
                                      atualizarDisciplina(item.idTemp, {
                                        horarioSigaa: e.target.value.toUpperCase(),
                                      })
                                    }
                                    placeholder="Ex: 24M34"
                                    className="w-28 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-600"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>

              {extrasEditadas.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Atividades Extras / Complementares Detectadas
                  </h4>
                  {extrasEditadas.map((extra) => (
                    <label
                      key={extra.idTemp}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-200">
                        <input
                          type="checkbox"
                          checked={extra.selecionada}
                          onChange={(e) =>
                            atualizarExtra(extra.idTemp, { selecionada: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
                        />
                        <span>{extra.titulo}</span>
                      </span>
                      <span className="text-slate-400">
                        {extra.semestreId} • {extra.creditos} cr ({extra.cargaHoraria}h) •{" "}
                        {extra.incideEm}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Cancelar
          </button>
          {resultado && (
            <button
              type="button"
              disabled={totalSelecionadas === 0 && extrasEditadas.filter((e) => e.selecionada).length === 0}
              onClick={handleConfirmarAplicacao}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirmar e Aplicar ao Fluxograma
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
