import { useState, type FormEvent } from "react";
import { Award, Plus, Trash2 } from "lucide-react";
import { usePlanStore } from "../store/usePlanStore";
import { SectionHelpButton } from "./HelpModal";
import type { AtividadeExtracurricular, TipoAtividadeExtra } from "../types/curriculum";

const TIPOS_ATIVIDADE: { value: TipoAtividadeExtra; label: string }[] = [
  { value: "MONITORIA", label: "Monitoria (Remunerada/Voluntária)" },
  { value: "TUTORIA", label: "Tutoria" },
  { value: "INICIACAO_CIENTIFICA", label: "Iniciação Científica (PIBIC / ProIC)" },
  { value: "PET", label: "Programa de Educação Tutorial (PET)" },
  { value: "EMPRESA_JUNIOR", label: "Empresa Júnior" },
  { value: "EXTENSAO_EXTRA", label: "Projeto/Evento de Extensão" },
  { value: "COMPLEMENTAR", label: "Atividade Complementar" },
  { value: "OUTRO", label: "Outro Aproveitamento" },
];

const CATEGORIAS_INCIDENCIA: {
  value: AtividadeExtracurricular["incideEm"];
  label: string;
}[] = [
  { value: "MODULO_LIVRE", label: "Módulo Livre" },
  { value: "OPTATIVA", label: "Optativa" },
  { value: "EXTENSAO", label: "Extensão" },
  { value: "COMPLEMENTAR", label: "Complementar" },
];

export function ExtraCreditsPanel() {
  const semestres = usePlanStore((s) => s.semestres);
  const atividadesExtras = usePlanStore((s) => s.atividadesExtras);
  const adicionarAtividadeExtra = usePlanStore((s) => s.adicionarAtividadeExtra);
  const removerAtividadeExtra = usePlanStore((s) => s.removerAtividadeExtra);

  const [tipo, setTipo] = useState<TipoAtividadeExtra>("MONITORIA");
  const [titulo, setTitulo] = useState("");
  const [semestreId, setSemestreId] = useState(semestres[0]?.id ?? "2026.1");
  const [creditos, setCreditos] = useState(2);
  const [cargaHoraria, setCargaHoraria] = useState(30);
  const [incideEm, setIncideEm] =
    useState<AtividadeExtracurricular["incideEm"]>("MODULO_LIVRE");

  const handleCreditosChange = (novoCred: number) => {
    const seguro = Math.max(0, novoCred);
    setCreditos(seguro);
    setCargaHoraria(seguro * 15);
  };

  const handleHorasChange = (novasHoras: number) => {
    const seguro = Math.max(0, novasHoras);
    setCargaHoraria(seguro);
    setCreditos(Math.round((seguro / 15) * 10) / 10);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!titulo.trim()) {
      return;
    }
    adicionarAtividadeExtra({
      tipo,
      titulo: titulo.trim(),
      semestreId: semestreId.trim() || "2026.1",
      creditos,
      cargaHoraria,
      incideEm,
    });
    setTitulo("");
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-sky-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Créditos Alternativos e Atividades Extracurriculares
            </h2>
            <p className="text-xs text-slate-400">
              Monitorias, tutorias, PIBIC, PET, empresa júnior e extensão (1 crédito = 15h UnB)
            </p>
          </div>
        </div>
        <SectionHelpButton secao="EXTRAS" />
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 md:grid-cols-6">
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs text-slate-400">Tipo de atividade</label>
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoAtividadeExtra)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {TIPOS_ATIVIDADE.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-xs text-slate-400">Descrição</label>
          <input
            type="text"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Monitoria de Cálculo 1"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Semestre</label>
          <input
            type="text"
            list="semestres-extras-list"
            value={semestreId}
            onChange={(e) => setSemestreId(e.target.value)}
            placeholder="2026.1"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
          <datalist id="semestres-extras-list">
            {semestres.map((s) => (
              <option key={s.id} value={s.id} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Incide em</label>
          <select
            value={incideEm}
            onChange={(e) =>
              setIncideEm(e.target.value as AtividadeExtracurricular["incideEm"])
            }
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {CATEGORIAS_INCIDENCIA.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Créditos</label>
          <input
            type="number"
            min={0}
            step={0.5}
            value={creditos}
            onChange={(e) => handleCreditosChange(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">Carga Horária (h)</label>
          <input
            type="number"
            min={0}
            step={5}
            value={cargaHoraria}
            onChange={(e) => handleHorasChange(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex items-end md:col-span-4">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar Atividade
          </button>
        </div>
      </form>

      {atividadesExtras.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">
          Nenhuma atividade extracurricular registrada ainda.
        </p>
      ) : (
        <div className="mt-3 grid gap-2 md:grid-cols-2 lg:grid-cols-3">
          {atividadesExtras.map((extra) => (
            <div
              key={extra.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                    {extra.tipo.replace(/_/g, " ")}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {extra.semestreId}
                  </span>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    {extra.incideEm.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="mt-1.5 font-medium text-slate-100">{extra.titulo}</p>
                <p className="mt-0.5 text-slate-400">
                  {extra.creditos} créditos ({extra.cargaHoraria}h)
                </p>
              </div>
              <button
                type="button"
                onClick={() => removerAtividadeExtra(extra.id)}
                title="Remover atividade"
                className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
