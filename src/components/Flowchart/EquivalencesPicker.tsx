import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import type { MatrizCurricular } from "../../types/curriculum";

interface EquivalencesPickerProps {
  matriz: MatrizCurricular;
  value: string[];
  onChange: (codigos: string[]) => void;
  codigoProprio?: string;
}

function stripAccentsLower(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function EquivalencesPicker({
  matriz,
  value,
  onChange,
  codigoProprio,
}: EquivalencesPickerProps) {
  const [busca, setBusca] = useState("");

  const selecionadosSet = useMemo(
    () => new Set(value.map((c) => c.trim().toUpperCase())),
    [value]
  );
  const proprioUpper = codigoProprio?.trim().toUpperCase() || "";

  const sugestoes = useMemo(() => {
    const termo = stripAccentsLower(busca.trim());
    return Object.values(matriz.disciplinas)
      .filter((disc) => {
        const cod = disc.codigo.toUpperCase();
        if (selecionadosSet.has(cod) || (proprioUpper && cod === proprioUpper)) {
          return false;
        }
        if (!termo) {
          return disc.natureza === "OBRIGATORIA";
        }
        return (
          cod.toLowerCase().includes(termo) ||
          stripAccentsLower(disc.nome).includes(termo)
        );
      })
      .sort((a, b) => {
        const rankA = a.natureza === "OBRIGATORIA" ? 0 : 1;
        const rankB = b.natureza === "OBRIGATORIA" ? 0 : 1;
        if (rankA !== rankB) return rankA - rankB;
        const semA = a.semestreSugerido ?? 99;
        const semB = b.semestreSugerido ?? 99;
        if (semA !== semB) return semA - semB;
        return a.codigo.localeCompare(b.codigo);
      })
      .slice(0, 6);
  }, [matriz, busca, selecionadosSet, proprioUpper]);

  const adicionarCodigo = (codigo: string) => {
    const norm = codigo.trim().toUpperCase();
    if (!norm || selecionadosSet.has(norm) || (proprioUpper && norm === proprioUpper)) {
      return;
    }
    onChange([...value, norm]);
    setBusca("");
  };

  const removerCodigo = (codigo: string) => {
    const norm = codigo.trim().toUpperCase();
    onChange(value.filter((c) => c.trim().toUpperCase() !== norm));
  };

  const codigoManualCandidato = busca.trim().toUpperCase();
  const podeAdicionarManual =
    /^[A-Z]{2,6}\d{3,5}$/.test(codigoManualCandidato) &&
    !selecionadosSet.has(codigoManualCandidato) &&
    !matriz.disciplinas[codigoManualCandidato] &&
    codigoManualCandidato !== proprioUpper;

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div>
        <label className="block text-xs font-medium text-slate-300">
          Equivalências (opcional)
        </label>
        <p className="text-[11px] text-slate-400">
          Informe quais matérias da matriz esta disciplina substitui/cumpre (para destravar
          pré-requisitos e contar integralização).
        </p>
      </div>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((cod) => {
            const upper = cod.toUpperCase();
            const disc = matriz.disciplinas[upper];
            return (
              <span
                key={upper}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] text-cyan-200"
              >
                <span className="font-mono font-semibold">{upper}</span>
                {disc && (
                  <span className="max-w-[160px] truncate text-cyan-100/80">
                    — {disc.nome}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removerCodigo(upper)}
                  aria-label={`Remover equivalência ${upper}`}
                  className="rounded p-0.5 text-cyan-300 hover:bg-cyan-500/20 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar disciplina equivalente na matriz (código ou nome)..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
        {podeAdicionarManual && (
          <button
            type="button"
            onClick={() => adicionarCodigo(codigoManualCandidato)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar {codigoManualCandidato}
          </button>
        )}
      </div>

      {sugestoes.length > 0 && (
        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
          {sugestoes.map((disc) => (
            <button
              key={disc.codigo}
              type="button"
              onClick={() => adicionarCodigo(disc.codigo)}
              className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5 text-left text-[11px] transition hover:border-cyan-500/50 hover:bg-slate-900"
            >
              <div className="min-w-0 flex-1">
                <span className="font-mono font-semibold text-slate-100">
                  {disc.codigo}
                </span>{" "}
                <span className="truncate text-slate-300">{disc.nome}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    disc.natureza === "OBRIGATORIA"
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-sky-500/15 text-sky-300"
                  }`}
                >
                  {disc.natureza === "OBRIGATORIA" ? "Obrigatória" : "Optativa"}
                </span>
                <Plus className="h-3.5 w-3.5 text-cyan-400" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
