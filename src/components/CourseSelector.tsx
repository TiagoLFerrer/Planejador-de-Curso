import { useMemo, useState } from "react";
import { Building2, CheckCircle2, Search } from "lucide-react";
import type { CursoResumo, MatrizResumo } from "../types/curriculum";

interface CourseSelectorProps {
  cursos: CursoResumo[];
  selectedCourseId: string | null;
  selectedMatrixCode: string | null;
  matrizesDisponiveis: MatrizResumo[];
  onSelectCourse: (codigoCurso: string) => void;
  onSelectMatrix: (codigoMatriz: string) => void;
}

export function CourseSelector({
  cursos,
  selectedCourseId,
  selectedMatrixCode,
  matrizesDisponiveis,
  onSelectCourse,
  onSelectMatrix,
}: CourseSelectorProps) {
  const [busca, setBusca] = useState("");
  const [campusFiltro, setCampusFiltro] = useState("TODOS");
  const [apenasComDados, setApenasComDados] = useState(true);

  const campi = useMemo(() => {
    const set = new Set(cursos.map((c) => c.campus).filter(Boolean));
    return ["TODOS", ...Array.from(set).sort()];
  }, [cursos]);

  const cursosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return cursos.filter((curso) => {
      if (apenasComDados && !curso.possuiDados) {
        return false;
      }
      if (campusFiltro !== "TODOS" && curso.campus !== campusFiltro) {
        return false;
      }
      if (!termo) {
        return true;
      }
      return (
        curso.nome.toLowerCase().includes(termo) ||
        curso.codigoCurso.includes(termo) ||
        curso.turno.toLowerCase().includes(termo)
      );
    });
  }, [cursos, busca, campusFiltro, apenasComDados]);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-100">1. Selecione seu Curso e Matriz Curricular</h2>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={apenasComDados}
            onChange={(e) => setApenasComDados(e.target.checked)}
            className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
          />
          Mostrar apenas cursos já extraídos ({cursos.filter((c) => c.possuiDados).length}/{cursos.length})
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar curso (ex.: Ciência da Computação, Direito, Software...)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <select
            value={campusFiltro}
            onChange={(e) => setCampusFiltro(e.target.value)}
            aria-label="Filtrar por campus"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {campi.map((campus) => (
              <option key={campus} value={campus}>
                {campus === "TODOS" ? "Todos os campi" : campus}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-400">
            Curso ({cursosFiltrados.length} encontrados)
          </label>
          <select
            value={selectedCourseId ?? ""}
            onChange={(e) => e.target.value && onSelectCourse(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            <option value="">-- Escolha um curso --</option>
            {cursosFiltrados.map((curso) => (
              <option key={curso.codigoCurso} value={curso.codigoCurso} disabled={!curso.possuiDados}>
                {curso.nome} • {curso.grau} • {curso.turno} ({curso.campus})
                {!curso.possuiDados ? " [Pendente de extração]" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-400">
            Versão da Matriz Curricular
          </label>
          <select
            value={selectedMatrixCode ?? ""}
            onChange={(e) => e.target.value && onSelectMatrix(e.target.value)}
            disabled={matrizesDisponiveis.length === 0}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-50 focus:border-sky-500 focus:outline-none"
          >
            {matrizesDisponiveis.length === 0 ? (
              <option value="">Selecione um curso primeiro</option>
            ) : (
              matrizesDisponiveis.map((m) => (
                <option key={m.codigoMatriz} value={m.codigoMatriz}>
                  {m.codigoMatriz} ({m.anoVigor}) {m.ativa ? "• Ativa" : "• Inativa"}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {selectedCourseId && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Catálogo carregado localmente sem envio de dados pessoais.
        </p>
      )}
    </section>
  );
}
