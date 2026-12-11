import { Award, BookCheck, EyeOff, Layers } from "lucide-react";
import type { ResumoProgresso } from "../core/curriculum/progress";

interface ProgressSummaryProps {
  resumo: ResumoProgresso;
  prazoMedio: number;
}

export function ProgressSummary({ resumo, prazoMedio }: ProgressSummaryProps) {
  const { regulares, omitidas, extras, integralizacao } = resumo;

  return (
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">Obrigatórias Regulares</p>
          <BookCheck className="h-4 w-4 text-emerald-400" />
        </div>
        <p className="mt-1 text-2xl font-bold text-slate-100">
          {regulares.aprovadas}
          <span className="ml-1 text-sm font-normal text-slate-400">
            / {regulares.totalDisciplinas} ({integralizacao.percentualRegulares}%)
          </span>
        </p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${integralizacao.percentualRegulares}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Em curso: {regulares.emCurso} • Planejadas: {regulares.planejadas} • Faltam:{" "}
          {regulares.pendentes} ({regulares.creditosRestantes} cr)
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">Extensão e Estágios Omitidos</p>
          <EyeOff className="h-4 w-4 text-amber-400" />
        </div>
        <p className="mt-1 text-2xl font-bold text-slate-100">
          {omitidas.totalDisciplinas}
          <span className="ml-1 text-sm font-normal text-slate-400">disciplinas</span>
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Extensão: {omitidas.extensaoOmitidas} • Estágio: {omitidas.estagioOmitidos}
        </p>
        <p className="mt-1 text-xs text-amber-300/90">
          {omitidas.totalDisciplinas > 0
            ? `${omitidas.creditosRestantes} créditos pendentes fora do plano principal`
            : "Nenhuma obrigatória omitida no momento"}
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">Créditos Alternativos / Extras</p>
          <Award className="h-4 w-4 text-sky-400" />
        </div>
        <p className="mt-1 text-2xl font-bold text-slate-100">
          {extras.totalCreditos} cr
          <span className="ml-1 text-sm font-normal text-slate-400">({extras.totalHoras}h)</span>
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Ext: {extras.porCategoria.EXTENSAO}cr • Opt: {extras.porCategoria.OPTATIVA}cr
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Mód. Livre: {extras.porCategoria.MODULO_LIVRE}cr • Compl.:{" "}
          {extras.porCategoria.COMPLEMENTAR}cr
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">Integralização Geral</p>
          <Layers className="h-4 w-4 text-purple-400" />
        </div>
        <p className="mt-1 text-2xl font-bold text-slate-100">
          {integralizacao.cargaHorariaAprovada}h
          <span className="ml-1 text-sm font-normal text-slate-400">
            / {integralizacao.cargaHorariaTotalMinima}h
          </span>
        </p>
        <p className="mt-2 text-xs text-slate-400">
          Prazo sugerido: {prazoMedio || "-"} semestres
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Optativas: {integralizacao.creditosOptativosAprovados}cr • Livre:{" "}
          {integralizacao.creditosModuloLivreAprovados}cr
        </p>
      </div>
    </section>
  );
}
