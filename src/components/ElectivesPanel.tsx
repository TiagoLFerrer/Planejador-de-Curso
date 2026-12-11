import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, BookMarked, Compass, Plus, Search } from "lucide-react";
import type { ResumoProgresso } from "../core/curriculum/progress";
import { formatarRegraOfertaSazonal } from "../core/curriculum/seasonalOfferings";
import {
  OPCOES_SITUACAO_SIMPLES,
  situacaoParaMencao,
  type SituacaoSimples,
} from "../core/curriculum/statusHelpers";
import { carregarCatalogoOptativas } from "../services/catalogService";
import { usePlanStore } from "../store/usePlanStore";
import type {
  CatalogoCursos,
  CatalogoOptativas,
  DisciplinaNoSemestre,
  MatrizCurricular,
  OptativaGlobal,
} from "../types/curriculum";

interface ElectivesPanelProps {
  matriz: MatrizCurricular;
  resumo: ResumoProgresso;
  catalogoCursos: CatalogoCursos | null;
  semestreAlvoInicial?: string;
  onChangeSemestreAlvo?: (semestreId: string) => void;
}

type EscopoBuscaOptativa = "TODAS_UNB" | "MEU_CURSO" | "MODULO_LIVRE";

function stripAccentsLower(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function ElectivesPanel({
  matriz,
  resumo,
  catalogoCursos,
  semestreAlvoInicial,
  onChangeSemestreAlvo,
}: ElectivesPanelProps) {
  const semestres = usePlanStore((s) => s.semestres);
  const adicionarSemestre = usePlanStore((s) => s.adicionarSemestre);
  const adicionarDisciplinaNoSemestre = usePlanStore(
    (s) => s.adicionarDisciplinaNoSemestre
  );

  const [catalogoOptativas, setCatalogoOptativas] = useState<CatalogoOptativas | null>(
    null
  );
  const [carregandoOptativas, setCarregandoOptativas] = useState(true);
  const [erroOptativas, setErroOptativas] = useState<string | null>(null);

  const [busca, setBusca] = useState("");
  const [escopo, setEscopo] = useState<EscopoBuscaOptativa>("TODAS_UNB");
  const [cursoOrigemFiltro, setCursoOrigemFiltro] = useState("TODOS");
  const [limiteExibicao, setLimiteExibicao] = useState(60);

  const [semestreAlvo, setSemestreAlvo] = useState(() => {
    const inicialValido =
      semestreAlvoInicial &&
      semestres.some((s) => s.id === semestreAlvoInicial && !s.bloqueado);
    if (inicialValido) return semestreAlvoInicial;
    const planejado = semestres.find((s) => s.status === "PLANEJADO" && !s.bloqueado);
    const desbloqueado = semestres.find((s) => !s.bloqueado);
    return planejado?.id ?? desbloqueado?.id ?? "";
  });
  const [situacaoInicial, setSituacaoInicial] = useState<SituacaoSimples>("PLANEJADA");

  // Adição manual fora do catálogo
  const [codManual, setCodManual] = useState("");
  const [nomeManual, setNomeManual] = useState("");
  const [credManual, setCredManual] = useState(4);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setCarregandoOptativas(true);
    carregarCatalogoOptativas()
      .then((dados) => {
        if (ativo) {
          setCatalogoOptativas(dados);
        }
      })
      .catch((err: unknown) => {
        if (ativo) {
          setErroOptativas(
            err instanceof Error ? err.message : "Erro ao carregar optativas da UnB."
          );
        }
      })
      .finally(() => {
        if (ativo) setCarregandoOptativas(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  useEffect(() => {
    if (
      semestreAlvoInicial &&
      semestres.some((s) => s.id === semestreAlvoInicial && !s.bloqueado)
    ) {
      setSemestreAlvo(semestreAlvoInicial);
      return;
    }
    if (semestreAlvo && semestres.some((s) => s.id === semestreAlvo && !s.bloqueado)) {
      return;
    }
    const planejado = semestres.find((s) => s.status === "PLANEJADO" && !s.bloqueado);
    const desbloqueado = semestres.find((s) => !s.bloqueado);
    setSemestreAlvo(planejado?.id ?? desbloqueado?.id ?? "");
  }, [semestres, semestreAlvo, semestreAlvoInicial]);

  const nomesCursosPorId = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of catalogoCursos?.cursos ?? []) {
      map.set(c.codigoCurso, `${c.nome} (${c.turno})`);
    }
    return map;
  }, [catalogoCursos]);

  // Junta optativas do índice global + eventuais optativas da matriz atual
  const todasOptativasUnificadas = useMemo(() => {
    const mapa = new Map<string, OptativaGlobal>();

    for (const item of catalogoOptativas?.optativas ?? []) {
      mapa.set(item.codigo.toUpperCase(), item);
    }

    for (const disc of Object.values(matriz.disciplinas)) {
      if (disc.natureza !== "OPTATIVA") continue;
      const cod = disc.codigo.toUpperCase();
      const existente = mapa.get(cod);
      if (existente) {
        if (!existente.cursos.includes(matriz.codigoCurso)) {
          mapa.set(cod, {
            ...existente,
            cursos: [...existente.cursos, matriz.codigoCurso],
          });
        }
      } else {
        mapa.set(cod, {
          codigo: cod,
          nome: disc.nome,
          creditos: disc.creditos,
          cargaHoraria: disc.cargaHoraria,
          isExtensao: disc.isExtensao,
          isEstagio: disc.isEstagio,
          cursos: [matriz.codigoCurso],
        });
      }
    }

    return Array.from(mapa.values()).sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [catalogoOptativas, matriz]);

  const resultadosFiltrados = useMemo(() => {
    const termo = stripAccentsLower(busca.trim());

    return todasOptativasUnificadas.filter((item) => {
      const discMatriz = matriz.disciplinas[item.codigo];
      const ehOptativaDoCurso = discMatriz?.natureza === "OPTATIVA";
      const ehObrigatoriaDoCurso = discMatriz?.natureza === "OBRIGATORIA";
      const ehModuloLivre = !ehOptativaDoCurso && !ehObrigatoriaDoCurso;

      if (escopo === "MEU_CURSO" && !ehOptativaDoCurso) {
        return false;
      }
      if (escopo === "MODULO_LIVRE" && !ehModuloLivre) {
        return false;
      }
      if (cursoOrigemFiltro !== "TODOS" && !item.cursos.includes(cursoOrigemFiltro)) {
        return false;
      }
      if (!termo) {
        return true;
      }
      return (
        item.codigo.toLowerCase().includes(termo) ||
        stripAccentsLower(item.nome).includes(termo)
      );
    });
  }, [todasOptativasUnificadas, busca, escopo, cursoOrigemFiltro, matriz]);

  useEffect(() => {
    setLimiteExibicao(60);
  }, [busca, escopo, cursoOrigemFiltro]);

  const garantirSemestreDestino = (): string => {
    const alvo = semestres.find((s) => s.id === semestreAlvo);
    if (alvo && !alvo.bloqueado) {
      return alvo.id;
    }
    const criado = adicionarSemestre({ status: "PLANEJADO" });
    setSemestreAlvo(criado);
    onChangeSemestreAlvo?.(criado);
    return criado;
  };

  const handleAdicionarOptativaGlobal = (item: OptativaGlobal) => {
    const destino = garantirSemestreDestino();
    const discMatriz = matriz.disciplinas[item.codigo];
    let categoriaAlvo: NonNullable<DisciplinaNoSemestre["categoriaAlvo"]> = "MODULO_LIVRE";

    if (discMatriz?.natureza === "OPTATIVA") {
      categoriaAlvo = "OPTATIVA";
    } else if (discMatriz?.natureza === "OBRIGATORIA") {
      categoriaAlvo = discMatriz.isExtensao ? "EXTENSAO" : "OBRIGATORIA";
    }

    adicionarDisciplinaNoSemestre(destino, {
      codigo: item.codigo,
      nomeManual: discMatriz ? undefined : item.nome,
      creditos: discMatriz?.creditos ?? item.creditos,
      mencao: situacaoParaMencao(situacaoInicial),
      categoriaAlvo,
    });

    const rotuloCat =
      categoriaAlvo === "OPTATIVA"
        ? "Optativa"
        : categoriaAlvo === "MODULO_LIVRE"
          ? "Módulo Livre"
          : "Obrigatória";
    setFeedback(`${item.codigo} adicionada em ${destino} como ${rotuloCat}.`);
  };

  const handleAdicionarLivreManual = (e: FormEvent) => {
    e.preventDefault();
    if (!codManual.trim()) return;
    const destino = garantirSemestreDestino();
    adicionarDisciplinaNoSemestre(destino, {
      codigo: codManual.toUpperCase().trim(),
      nomeManual: nomeManual.trim() || undefined,
      creditos: Math.max(0, credManual),
      mencao: situacaoParaMencao(situacaoInicial),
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

  const cursosDisponiveisParaFiltro = useMemo(
    () => (catalogoCursos?.cursos ?? []).filter((c) => c.possuiDados),
    [catalogoCursos]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200/90">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p>
          Aviso: devido às variações nas ofertas semestrais, nem sempre será possível cursar
          todas as matérias optativas e de módulo livre exatamente como planejadas. Monte seu
          planejamento majoritariamente em volta das disciplinas obrigatórias.
        </p>
      </div>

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
            <span>Módulo Livre / Eletivos (inclui Optativas de Outros Cursos)</span>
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
            onChange={(e) => {
              setSemestreAlvo(e.target.value);
              onChangeSemestreAlvo?.(e.target.value);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
          >
            {semestres.filter((s) => !s.bloqueado).length === 0 ? (
              <option value="">Novo semestre planejado automático</option>
            ) : (
              semestres.map((s) => (
                <option key={s.id} value={s.id} disabled={Boolean(s.bloqueado)}>
                  {s.id} ({s.status}){s.bloqueado ? " — Bloqueado" : ""}
                </option>
              ))
            )}
          </select>

          <select
            value={situacaoInicial}
            onChange={(e) => setSituacaoInicial(e.target.value as SituacaoSimples)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
          >
            {OPCOES_SITUACAO_SIMPLES.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </select>
        </div>

        {feedback && <span className="font-medium text-emerald-400">{feedback}</span>}
      </section>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookMarked className="h-5 w-5 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Pesquisa Global de Matérias Optativas da UnB (
                {todasOptativasUnificadas.length.toLocaleString("pt-BR")} disponíveis)
              </h3>
              <p className="text-xs text-slate-400">
                Optativas da sua matriz contam como <strong>Optativa</strong>; optativas de
                outros cursos da UnB são adicionadas automaticamente como{" "}
                <strong>Módulo Livre</strong>.
              </p>
            </div>
          </div>
        </div>

        {erroOptativas && (
          <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {erroOptativas}
          </p>
        )}

        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar em todos os cursos por código ou nome (ex: MAT0080, IA, Direito)..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={escopo}
              onChange={(e) => setEscopo(e.target.value as EscopoBuscaOptativa)}
              aria-label="Escopo das optativas"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="TODAS_UNB">Todas as optativas da UnB</option>
              <option value="MEU_CURSO">Apenas optativas do meu curso</option>
              <option value="MODULO_LIVRE">Apenas Módulo Livre (outros cursos)</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              value={cursoOrigemFiltro}
              onChange={(e) => setCursoOrigemFiltro(e.target.value)}
              aria-label="Filtrar por curso de origem"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="TODOS">Todos os cursos da UnB ({cursosDisponiveisParaFiltro.length})</option>
              {cursosDisponiveisParaFiltro.map((c) => (
                <option key={c.codigoCurso} value={c.codigoCurso}>
                  {c.nome} • {c.grau} • {c.turno}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>
            {carregandoOptativas
              ? "Carregando catálogo global de optativas..."
              : `${resultadosFiltrados.length.toLocaleString("pt-BR")} matéria(s) encontrada(s)`}
          </span>
        </div>

        <div className="grid max-h-[460px] gap-2.5 overflow-y-auto pr-1 md:grid-cols-2">
          {resultadosFiltrados.slice(0, limiteExibicao).map((item) => {
            const discMatriz = matriz.disciplinas[item.codigo];
            const ehOptativaDoCurso = discMatriz?.natureza === "OPTATIVA";
            const ehObrigatoriaDoCurso = discMatriz?.natureza === "OBRIGATORIA";
            const primeirosCursos = item.cursos
              .slice(0, 2)
              .map((cid) => nomesCursosPorId.get(cid) ?? cid);
            const restantes = Math.max(0, item.cursos.length - 2);

            return (
              <div
                key={item.codigo}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-100">
                      {item.codigo}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {item.creditos} cr ({item.cargaHoraria}h)
                    </span>
                    {ehOptativaDoCurso && (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                        Optativa do curso
                      </span>
                    )}
                    {ehObrigatoriaDoCurso && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Obrigatória do curso
                      </span>
                    )}
                    {!ehOptativaDoCurso && !ehObrigatoriaDoCurso && (
                      <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-300">
                        Módulo Livre
                      </span>
                    )}
                    {formatarRegraOfertaSazonal(item.codigo) && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                        {formatarRegraOfertaSazonal(item.codigo)}
                      </span>
                    )}
                  </div>
                  <p className="truncate font-medium text-slate-200">{item.nome}</p>
                  {primeirosCursos.length > 0 && (
                    <p className="truncate text-[10px] text-slate-400">
                      Optativa em: {primeirosCursos.join(", ")}
                      {restantes > 0 ? ` +${restantes} curso(s)` : ""}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleAdicionarOptativaGlobal(item)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white ${
                    ehOptativaDoCurso
                      ? "bg-sky-600 hover:bg-sky-500"
                      : ehObrigatoriaDoCurso
                        ? "bg-emerald-600 hover:bg-emerald-500"
                        : "bg-purple-600 hover:bg-purple-500"
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {ehOptativaDoCurso
                    ? "Optativa"
                    : ehObrigatoriaDoCurso
                      ? "Obrig."
                      : "Mód. Livre"}
                </button>
              </div>
            );
          })}
        </div>

        {resultadosFiltrados.length > limiteExibicao && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setLimiteExibicao((n) => n + 60)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500"
            >
              Mostrar mais ({resultadosFiltrados.length - limiteExibicao} restantes)
            </button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Compass className="h-4 w-4 text-purple-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Adicionar Código Avulso (Módulo Livre)
          </h3>
        </div>

        <form
          onSubmit={handleAdicionarLivreManual}
          className="grid gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs sm:grid-cols-5"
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
            placeholder="Nome da disciplina (opcional)"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 sm:col-span-2"
          />
          <input
            type="number"
            min={1}
            max={16}
            value={credManual}
            onChange={(e) => setCredManual(Number(e.target.value))}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
          />
          <button
            type="submit"
            className="rounded bg-purple-600 px-3 py-1.5 font-semibold text-white hover:bg-purple-500"
          >
            + Módulo Livre
          </button>
        </form>
      </section>
    </div>
  );
}
