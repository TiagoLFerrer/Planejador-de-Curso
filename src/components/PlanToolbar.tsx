import { useRef, useState, type ChangeEvent } from "react";
import { Download, FileUp, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { usePlanStore } from "../store/usePlanStore";

interface PlanToolbarProps {
  onOpenPdfImporter: () => void;
}

export function PlanToolbar({ onOpenPdfImporter }: PlanToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const configuracao = usePlanStore((s) => s.configuracao);
  const atualizarConfiguracao = usePlanStore((s) => s.atualizarConfiguracao);
  const exportarPlanoJson = usePlanStore((s) => s.exportarPlanoJson);
  const importarPlanoJson = usePlanStore((s) => s.importarPlanoJson);
  const limparTodosOsDados = usePlanStore((s) => s.limparTodosOsDados);

  const handleExport = () => {
    const json = exportarPlanoJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `plano-grade-unb-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback({ tipo: "ok", texto: "Plano exportado em JSON." });
  };

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      const result = importarPlanoJson(content);
      if (result.ok) {
        setFeedback({ tipo: "ok", texto: "Plano importado com sucesso!" });
      } else {
        setFeedback({ tipo: "erro", texto: result.erro });
      }
    };
    reader.onerror = () => {
      setFeedback({ tipo: "erro", texto: "Não foi possível ler o arquivo selecionado." });
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  };

  const handleClear = () => {
    const confirmado = window.confirm(
      "Apagar todos os semestres, atividades extras e configurações salvas localmente no navegador?"
    );
    if (!confirmado) {
      return;
    }
    limparTodosOsDados();
    setFeedback({ tipo: "ok", texto: "Dados locais apagados." });
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <SlidersHorizontal className="h-4 w-4 text-sky-400" />
            Regras do Plano
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-700">
            <input
              type="checkbox"
              checked={configuracao.omitirExtensao}
              onChange={(e) => atualizarConfiguracao({ omitirExtensao: e.target.checked })}
              className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
            />
            Omitir Práticas de Extensão
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-700">
            <input
              type="checkbox"
              checked={configuracao.omitirEstagio}
              onChange={(e) => atualizarConfiguracao({ omitirEstagio: e.target.checked })}
              className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
            />
            Omitir Estágios Supervisionados
          </label>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-700">
            <input
              type="checkbox"
              checked={configuracao.considerarEmCursoComoAprovadas}
              onChange={(e) =>
                atualizarConfiguracao({ considerarEmCursoComoAprovadas: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-700 bg-slate-800 text-sky-500"
            />
            Considerar em curso (MATR) para pré-requisitos
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPdfImporter}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            <FileUp className="h-3.5 w-3.5" />
            Importar Histórico / Atestado (PDF)
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-sky-300"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Limpar Dados
          </button>
        </div>
      </div>

      {feedback && (
        <p
          className={`mt-2 text-xs ${
            feedback.tipo === "ok" ? "text-emerald-400" : "text-rose-400"
          }`}
        >
          {feedback.texto}
        </p>
      )}
    </section>
  );
}
