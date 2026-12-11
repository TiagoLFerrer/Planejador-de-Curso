import { useMemo, useState, type FormEvent } from "react";
import { Plus, Search, X } from "lucide-react";
import type { StatusDisciplinaFluxo } from "../../core/curriculum/graph";
import {
  formatarRegraOfertaSazonal,
  ofertaCompativelComSemestre,
} from "../../core/curriculum/seasonalOfferings";
import {
  OPCOES_MENCAO_COMPLETAS,
  OPCOES_SITUACAO_SIMPLES,
  situacaoParaMencao,
  type SituacaoSimples,
} from "../../core/curriculum/statusHelpers";
import { usePlanStore } from "../../store/usePlanStore";
import type {
  DisciplinaNoSemestre,
  MatrizCurricular,
  MencaoUnB,
  SemestreUsuario,
} from "../../types/curriculum";
import { EquivalencesPicker } from "./EquivalencesPicker";

interface AddCourseModalProps {
  semestre: SemestreUsuario;
  matriz: MatrizCurricular;
  statusPorCodigo: Map<string, StatusDisciplinaFluxo>;
  onAdd: (entrada: Omit<DisciplinaNoSemestre, "id">) => void;
  onClose: () => void;
}

export function AddCourseModal({
  semestre,
  matriz,
  statusPorCodigo,
  onAdd,
  onClose,
}: AddCourseModalProps) {
  const mostrarMencoes = Boolean(
    usePlanStore((s) => s.configuracao.mostrarMencoes)
  );
  const [modo, setModo] = useState<"CATALOGO" | "AVULSA">("CATALOGO");
  const [busca, setBusca] = useState("");
  const [apenasObrigatorias, setApenasObrigatorias] = useState(true);
  const [situacao, setSituacao] = useState<SituacaoSimples>(
    semestre.status === "CONCLUIDO"
      ? "APROVADA"
      : semestre.status === "EM_CURSO"
        ? "EM_CURSO"
        : "PLANEJADA"
  );
  const [mencaoManual, setMencaoManual] = useState<MencaoUnB>(
    semestre.status === "CONCLUIDO"
      ? "MM"
      : semestre.status === "EM_CURSO"
        ? "MATR"
        : "PLANEJADA"
  );
  const [horarioSigaa, setHorarioSigaa] = useState("");

  // Campos para disciplina avulsa / módulo livre
  const [codigoAvulso, setCodigoAvulso] = useState("");
  const [nomeAvulso, setNomeAvulso] = useState("");
  const [creditosAvulso, setCreditosAvulso] = useState(4);
  const [categoriaAvulsa, setCategoriaAvulsa] =
    useState<NonNullable<DisciplinaNoSemestre["categoriaAlvo"]>>("MODULO_LIVRE");
  const [categoriaAlteradaManualmente, setCategoriaAlteradaManualmente] = useState(false);
  const [equivalenciasAvulsa, setEquivalenciasAvulsa] = useState<string[]>([]);

  const handleChangeEquivalenciasAvulsa = (codigos: string[]) => {
    setEquivalenciasAvulsa(codigos);
    if (
      !categoriaAlteradaManualmente &&
      codigos.some((c) => matriz.disciplinas[c]?.natureza === "OBRIGATORIA")
    ) {
      setCategoriaAvulsa("OBRIGATORIA");
    }
  };

  const disciplinasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return Object.values(matriz.disciplinas)
      .filter((d) => {
        if (apenasObrigatorias && d.natureza !== "OBRIGATORIA") {
          return false;
        }
        if (!termo) {
          return true;
        }
        return (
          d.codigo.toLowerCase().includes(termo) || d.nome.toLowerCase().includes(termo)
        );
      })
      .sort((a, b) => {
        const semA = a.semestreSugerido ?? 99;
        const semB = b.semestreSugerido ?? 99;
        if (semA !== semB) return semA - semB;
        return a.codigo.localeCompare(b.codigo);
      })
      .slice(0, 80);
  }, [matriz, busca, apenasObrigatorias]);

  const handleAddCatalogo = (codigo: string, creditos: number, natureza: string, isExt: boolean) => {
    onAdd({
      codigo,
      creditos,
      mencao: mostrarMencoes ? mencaoManual : situacaoParaMencao(situacao),
      horarioSigaa: horarioSigaa.trim() || undefined,
      categoriaAlvo: isExt
        ? "EXTENSAO"
        : natureza === "OPTATIVA"
          ? "OPTATIVA"
          : "OBRIGATORIA",
    });
    onClose();
  };

  const handleAddAvulsa = (event: FormEvent) => {
    event.preventDefault();
    if (!nomeAvulso.trim() && !codigoAvulso.trim()) {
      return;
    }
    onAdd({
      codigo: codigoAvulso.toUpperCase().trim(),
      nomeManual: nomeAvulso.trim() || undefined,
      creditos: Math.max(0, creditosAvulso),
      mencao: mostrarMencoes ? mencaoManual : situacaoParaMencao(situacao),
      horarioSigaa: horarioSigaa.trim() || undefined,
      categoriaAlvo: categoriaAvulsa,
      equivalenciasManuais:
        equivalenciasAvulsa.length > 0 ? equivalenciasAvulsa : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Adicionar disciplina em {semestre.id}
            </h3>
            <p className="text-xs text-slate-400">
              Escolha da matriz curricular ou cadastre uma matéria avulsa (com ou sem código)
              e defina suas equivalências.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-800 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setModo("CATALOGO")}
                className={`rounded-md px-3 py-1 font-medium ${
                  modo === "CATALOGO"
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Da Matriz ({Object.keys(matriz.disciplinas).length})
              </button>
              <button
                type="button"
                onClick={() => setModo("AVULSA")}
                className={`rounded-md px-3 py-1 font-medium ${
                  modo === "AVULSA"
                    ? "bg-sky-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Matéria Avulsa
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {mostrarMencoes ? (
                <>
                  <label className="text-slate-400">Menção:</label>
                  <select
                    value={mencaoManual}
                    onChange={(e) => setMencaoManual(e.target.value as MencaoUnB)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
                  >
                    {OPCOES_MENCAO_COMPLETAS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label className="text-slate-400">Situação:</label>
                  <select
                    value={situacao}
                    onChange={(e) => setSituacao(e.target.value as SituacaoSimples)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
                  >
                    {OPCOES_SITUACAO_SIMPLES.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <input
                type="text"
                value={horarioSigaa}
                onChange={(e) => setHorarioSigaa(e.target.value.toUpperCase())}
                placeholder="Horário (ex: 24M34)"
                className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        {modo === "CATALOGO" ? (
          <div className="flex flex-1 flex-col overflow-hidden p-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Filtrar por código ou nome da matéria..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={apenasObrigatorias}
                  onChange={(e) => setApenasObrigatorias(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
                />
                Apenas obrigatórias
              </label>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {disciplinasFiltradas.map((disc) => {
                const status = statusPorCodigo.get(disc.codigo.toUpperCase());
                const regraSazonal = formatarRegraOfertaSazonal(disc.codigo);
                const compativelSazonal = ofertaCompativelComSemestre(
                  disc.codigo,
                  semestre.id
                );
                return (
                  <div
                    key={disc.codigo}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-100">
                          {disc.codigo}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {disc.creditos} cr
                        </span>
                        {disc.semestreSugerido && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {disc.semestreSugerido}º nível
                          </span>
                        )}
                        {disc.natureza === "OPTATIVA" && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                            Optativa
                          </span>
                        )}
                        {disc.isExtensao && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Extensão
                          </span>
                        )}
                        {disc.isEstagio && (
                          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300">
                            Estágio
                          </span>
                        )}
                        {regraSazonal && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              compativelSazonal
                                ? "bg-sky-500/15 text-sky-300"
                                : "bg-amber-500/20 text-amber-300"
                            }`}
                          >
                            {regraSazonal}
                          </span>
                        )}
                        {status && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              status === "DISPONIVEL"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : status === "BLOQUEADA"
                                  ? "bg-rose-500/15 text-rose-300"
                                  : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {status}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-slate-300">{disc.nome}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleAddCatalogo(
                          disc.codigo,
                          disc.creditos,
                          disc.natureza,
                          disc.isExtensao
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleAddAvulsa}
            className="flex-1 space-y-4 overflow-y-auto p-5 text-xs"
          >
            <div>
              <label className="mb-1 block text-slate-300">
                Nome da matéria <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required={!codigoAvulso.trim()}
                value={nomeAvulso}
                onChange={(e) => setNomeAvulso(e.target.value)}
                placeholder="Ex.: Cálculo I (Aproveitamento) ou Tópicos Especiais"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-slate-400">Código (opcional)</label>
                <input
                  type="text"
                  value={codigoAvulso}
                  onChange={(e) => setCodigoAvulso(e.target.value.toUpperCase())}
                  placeholder="Opcional (ex.: FGA0158)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-slate-400">Créditos</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={creditosAvulso}
                  onChange={(e) => setCreditosAvulso(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-slate-400">Categoria no curso</label>
                <select
                  value={categoriaAvulsa}
                  onChange={(e) => {
                    setCategoriaAlteradaManualmente(true);
                    setCategoriaAvulsa(
                      e.target.value as NonNullable<DisciplinaNoSemestre["categoriaAlvo"]>
                    );
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  <option value="MODULO_LIVRE">Módulo Livre</option>
                  <option value="OPTATIVA">Optativa</option>
                  <option value="OBRIGATORIA">Obrigatória / Equivalência</option>
                  <option value="EXTENSAO">Extensão</option>
                </select>
              </div>
            </div>

            <EquivalencesPicker
              matriz={matriz}
              value={equivalenciasAvulsa}
              onChange={handleChangeEquivalenciasAvulsa}
              codigoProprio={codigoAvulso}
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Inserir no Semestre
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
