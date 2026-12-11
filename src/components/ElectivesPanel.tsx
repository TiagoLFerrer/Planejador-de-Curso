import { useEffect, useMemo, useState, type FormEvent } from "react";
import { BookMarked, Compass, Plus, Search } from "lucide-react";
import type { ResumoProgresso } from "../core/curriculum/progress";
import { buscarOferta } from "../services/suagrade/suaGradeClient";
import { usePlanStore } from "../store/usePlanStore";
import type {
  DisciplinaMatriz,
  MatrizCurricular,
  MencaoUnB,
  TurmaOferta,
} from "../types/curriculum";

interface ElectivesPanelProps {
  matriz: MatrizCurricular;
  resumo: ResumoProgresso;
}

export function ElectivesPanel({ matriz, resumo }: ElectivesPanelProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const adicionarSemestre = usePlanStore((s) => s.adicionarSemestre);
  const adicionarDisciplinaNoSemestre = usePlanStore(
    (s) => s.adicionarDisciplinaNoSemestre
  );

  const [buscaOpt, setBuscaOpt] = useState("");
  const [semestreAlvo, setSemestreAlvo] = useState(
    semestres.find((s) => s.status === "PLANEJADO")?.id ?? semestres[0]?.id ?? ""
  );
  const [mencaoInicial, setMencaoInicial] = useState<MencaoUnB>("PLANEJADA");

  // Módulo livre (catálogo Sua Grade + entrada livre)
  const [buscaLivre, setBuscaLivre] = useState("");
  const [ofertasLivres, setOfertasLivres] = useState<TurmaOferta[]>([]);
  const [codManual, setCodManual] = useState("");
  const [nomeManual, setNomeManual] = useState("");
  const [credManual, setCredManual] = useState(4);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (semestreAlvo && semestres.some((s) => s.id === semestreAlvo)) {
      return;
    }
    const alvo =
      semestres.find((s) => s.status === "PLANEJADO")?.id ??
      semestres[semestres.length - 1]?.id ??
      "";
    setSemestreAlvo(alvo);
  }, [semestres, semestreAlvo]);

  useEffect(() => {
    let ativo = true;
    buscarOferta(buscaLivre, "2026.2").then((res) => {
      if (!ativo) return;
      const vistos = new Set<string>();
      const unicas: TurmaOferta[] = [];
      for (const t of res.turmas) {
        if (!vistos.has(t.codigoDisciplina)) {
          vistos.add(t.codigoDisciplina);
          unicas.push(t);
        }
      }
      setOfertasLivres(unicas.slice(0, 30));
    });
    return () => {
      ativo = false;
    };
  }, [buscaLivre]);

  const optativasMatriz = useMemo(() => {
    const termo = buscaOpt.trim().toLowerCase();
    return Object.values(matriz.disciplinas)
      .filter((d) => d.natureza === "OPTATIVA")
      .filter((d) => {
        if (!termo) return true;
        return (
          d.codigo.toLowerCase().includes(termo) || d.nome.toLowerCase().includes(termo)
        );
      })
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [matriz, buscaOpt]);

  const garantirSemestreDestino = (): string => {
    if (semestreAlvo && semestres.some((s) => s.id === semestreAlvo)) {
      return semestreAlvo;
    }
    const criado = adicionarSemestre({ status: "PLANEJADO" });
    setSemestreAlvo(criado);
    return criado;
  };

  const handleAdicionarOptativa = (disc: DisciplinaMatriz) => {
    const destino = garantirSemestreDestino();
    adicionarDisciplinaNoSemestre(destino, {
      codigo: disc.codigo,
      creditos: disc.creditos,
      mencao: mencaoInicial,
      categoriaAlvo: "OPTATIVA",
    });
    setFeedback(`Optativa ${disc.codigo} adicionada em ${destino}.`);
  };

  const handleAdicionarLivreCatalogo = (turma: TurmaOferta) => {
    const destino = garantirSemestreDestino();
    adicionarDisciplinaNoSemestre(destino, {
      codigo: turma.codigoDisciplina,
      nomeManual: turma.nomeDisciplina,
      creditos: 4,
      mencao: mencaoInicial,
      horarioSigaa: turma.horarioSigaa || undefined,
      turma: turma.turma,
      categoriaAlvo: "MODULO_LIVRE",
    });
    setFeedback(`Módulo livre ${turma.codigoDisciplina} adicionado em ${destino}.`);
  };

  const handleAdicionarLivreManual = (e: FormEvent) => {
    e.preventDefault();
    if (!codManual.trim()) return;
    const destino = garantirSemestreDestino();
    adicionarDisciplinaNoSemestre(destino, {
      codigo: codManual.toUpperCase().trim(),
      nomeManual: nomeManual.trim() || undefined,
      creditos: Math.max(0, credManual),
      mencao: mencaoInicial,
      categoriaAlvo: "MODULO_LIVRE",
    });
    setFeedback(`Módulo livre ${codManual.toUpperCase()} adicionado em ${destino}.`);
    setCodManual("");
    setNomeManual("");
  };

  const pctOpt =
    matriz.creditosOptativosMinimos > 0
      ? Math.min(
          100,
          Math.round(
            (resumo.integralizacao.creditosOptativosAprovados /
              matriz.creditosOptativosMinimos) *
              100
          )
        )
      : 100;

  const pctLivre =
    matriz.creditosModuloLivreMinimos > 0
      ? Math.min(
          100,
          Math.round(
            (resumo.integralizacao.creditosModuloLivreAprovados /
              matriz.creditosModuloLivreMinimos) *
              100
          )
        )
      : 100;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Meta de Optativas da Matriz</span>
            <span className="font-semibold text-sky-300">{pctOpt}%</span>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-100">
            {resumo.integralizacao.creditosOptativosAprovados}
            <span className="ml-1 text-sm font-normal text-slate-400">
              / {matriz.creditosOptativosMinimos} créditos mínimos (
              {matriz.creditosOptativosMinimos * 15}h)
            </span>
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-sky-500" style={{ width: `${pctOpt}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Módulo Livre / Eletivos (inclui Monitorias/Extras)</span>
            <span className="font-semibold text-purple-300">{pctLivre}%</span>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-100">
            {resumo.integralizacao.creditosModuloLivreAprovados}
            <span className="ml-1 text-sm font-normal text-slate-400">
              / {matriz.creditosModuloLivreMinimos} créditos (máx. eletivos{" "}
              {matriz.creditosModuloLivreMinimos * 15}h)
            </span>
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-purple-500" style={{ width: `${pctLivre}%` }} />
          </div>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-300">Destino ao adicionar:</span>
          <select
            value={semestreAlvo}
            onChange={(e) => setSemestreAlvo(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
          >
            {semestres.length === 0 ? (
              <option value="">Novo semestre automático</option>
            ) : (
              semestres.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} ({s.status})
                </option>
              ))
            )}
          </select>

          <select
            value={mencaoInicial}
            onChange={(e) => setMencaoInicial(e.target.value as MencaoUnB)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
          >
            <option value="PLANEJADA">PLANEJADA</option>
            <option value="MATR">MATR (Em Curso)</option>
            <option value="SS">SS</option>
            <option value="MS">MS</option>
            <option value="MM">MM</option>
          </select>
        </div>

        {feedback && <span className="font-medium text-emerald-400">{feedback}</span>}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Catálogo de Optativas da Matriz */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Optativas da Matriz ({optativasMatriz.length})
            </h3>
          </div>

          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={buscaOpt}
              onChange={(e) => setBuscaOpt(e.target.value)}
              placeholder="Filtrar optativas por código ou nome..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100"
            />
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {optativasMatriz.slice(0, 80).map((disc) => (
              <div
                key={disc.codigo}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-100">
                      {disc.codigo}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {disc.creditos} cr ({disc.cargaHoraria}h)
                    </span>
                  </div>
                  <p className="truncate text-slate-300">{disc.nome}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAdicionarOptativa(disc)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Módulo Livre */}
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-purple-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Módulo Livre (Qualquer Disciplina da UnB)
            </h3>
          </div>

          <form
            onSubmit={handleAdicionarLivreManual}
            className="grid gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={codManual}
              onChange={(e) => setCodManual(e.target.value.toUpperCase())}
              placeholder="Código (ex: MUS0001)"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-slate-100"
            />
            <input
              type="text"
              value={nomeManual}
              onChange={(e) => setNomeManual(e.target.value)}
              placeholder="Nome (opcional)"
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 sm:col-span-2"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={16}
                value={credManual}
                onChange={(e) => setCredManual(Number(e.target.value))}
                className="w-14 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
              />
              <button
                type="submit"
                className="flex-1 rounded bg-purple-600 px-2.5 py-1.5 font-semibold text-white hover:bg-purple-500"
              >
                + Livre
              </button>
            </div>
          </form>

          <div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={buscaLivre}
                onChange={(e) => setBuscaLivre(e.target.value)}
                placeholder="Pesquisar disciplina da UnB (via Sua Grade UnB / snapshot)..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100"
              />
            </div>

            <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
              {ofertasLivres.map((t) => (
                <div
                  key={`${t.codigoDisciplina}_${t.turma}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-100">
                      {t.codigoDisciplina}
                    </span>
                    <p className="truncate text-slate-300">{t.nomeDisciplina}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAdicionarLivreCatalogo(t)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Mód. Livre
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
