import { useEffect, useState } from "react";
import { HelpCircle, Lightbulb, Target, X } from "lucide-react";

export type SecaoAjuda =
  | "FLUXOGRAMA"
  | "MODULO_LIVRE"
  | "OTIMIZADOR"
  | "PROXIMO_SEMESTRE"
  | "IRA"
  | "EXTRAS"
  | "MATRIZ";

interface GuiaSecao {
  titulo: string;
  subtitulo: string;
  objetivo: string;
  passos: string[];
  dicas: string[];
}

export const SECTION_GUIDES: Record<SecaoAjuda, GuiaSecao> = {
  FLUXOGRAMA: {
    titulo: "Fluxograma Interativo",
    subtitulo: "Organização completa do curso semestre a semestre",
    objetivo:
      "Visualizar todas as disciplinas já cursadas, em andamento e planejadas até a formatura, verificando pré-requisitos, integralização acumulada e múltiplas simulações de caminho.",
    passos: [
      "Crie ou alterne entre cenários no seletor superior (Duplicar atual ou Novo em branco) para testar planejamentos diferentes sem perder seu plano principal.",
      "Arraste horizontalmente com o mouse (ou com o dedo no celular) para navegar pelos semestres sem depender da barra de rolagem.",
      "Clique em um semestre desbloqueado ('Selecionar / Alocando') para ver abaixo quais obrigatórias estão liberadas ou bloqueadas considerando tudo o que foi alocado até o semestre anterior.",
      "Use o ícone de cadeado no cabeçalho do semestre para bloquear semestres já fechados contra edições acidentais.",
      "Arraste qualquer card pelo ícone lateral (⋮⋮) entre semestres desbloqueados para reorganizá-los sem precisar apagar a matéria.",
      "Em '+ Adicionar disciplina' → 'Matéria Avulsa', cadastre disciplinas apenas pelo nome (sem precisar de código) e defina equivalências manuais. Nos cards avulsos, use o botão 'Editar matéria e equivalências' para alterar nome, código opcional, créditos ou equivalências.",
      "Ative o botão 'Mostrar menções' se quiser visualizar e editar suas notas do histórico (SS, MS, MM...) diretamente nos cards.",
    ],
    dicas: [
      "Clicar em uma disciplina fixa o destaque de seus pré-requisitos (âmbar), correquisitos (magenta) e matérias que ela destrava (ciano).",
      "As disciplinas optativas da sua matriz ficam na tabela abaixo do fluxograma; disciplinas de outros cursos ficam na sub-aba Módulo Livre.",
    ],
  },
  MODULO_LIVRE: {
    titulo: "Módulo Livre",
    subtitulo: "Disciplinas eletivas de outros cursos da UnB",
    objetivo:
      "Explorar disciplinas ofertadas em outros cursos da UnB fora da sua matriz curricular para cumprir os créditos mínimos de módulo livre.",
    passos: [
      "Escolha no topo para qual semestre planejado do seu fluxograma a disciplina será enviada.",
      "Busque por código ou nome, ou filtre pelo curso de origem.",
      "Caso a matéria desejada não apareça na lista, utilize o formulário manual logo abaixo informando código, nome e créditos.",
    ],
    dicas: [
      "Como cada semestre tem ofertas diferentes, monte o seu planejamento principal em torno das obrigatórias e use o módulo livre para completar a carga horária.",
    ],
  },
  OTIMIZADOR: {
    titulo: "Trajetória Ótima",
    subtitulo: "Sugestão automática dos semestres restantes",
    objetivo:
      "Calcular quantos semestres faltam para concluir as obrigatórias pendentes respeitando pré-requisitos, correquisitos, oferta sazonal e limites de créditos.",
    passos: [
      "Ajuste o objetivo ('Menor tempo de formatura' ou 'Equilibrar créditos') e defina os limites mínimo/máximo de créditos e matérias por semestre.",
      "Se estiver cursando disciplinas agora, teste no simulador 'E se...?' o impacto de uma eventual reprovação ou trancamento.",
      "Revise a prévia gerada com o caminho crítico em destaque e clique em 'Aplicar Trajetória ao Fluxograma' quando quiser preencher os semestres futuros.",
    ],
    dicas: [
      "No início do curso o cálculo ainda tem muitas variáveis em aberto; ele se torna mais preciso após os primeiros semestres concluídos.",
    ],
  },
  PROXIMO_SEMESTRE: {
    titulo: "Planejador do Próximo Semestre",
    subtitulo: "Grade visual, comparador de conflitos, prioridades e grades salvas",
    objetivo:
      "Consultar turmas ofertadas (via Sua Grade UnB e/ou PDFs departamentais), visualizar horários proporcionalmente na semana, resolver choques lado a lado, otimizar por prioridades de matérias × professores e comparar grades salvas.",
    passos: [
      "Na aba Catálogo, pesquise por nome, código, professor ou horário (ex.: 'fisica 2', '516', '35M12', 'noturno'). Passe o mouse em qualquer turma para pré-visualizar na grade semanal.",
      "Use 'Na Grade' ou clique nos blocos da grade visual para abrir o Comparador de Conflitos e trocar por turmas alternativas sem choque em 1 clique.",
      "Na aba 'Prioridades' (ou no botão 'Prioridades & Grade Ótima'), ordene suas matérias, marque os professores aceitos com notas de 1 a 5 estrelas e clique em 'Montar Grade Ótima'.",
      "Use 'Salvar Grade' e 'Grades Salvas' para ver opções sozinhas ou comparar até 3 grades lado a lado com destaque das diferenças, além de exportar para .ics ou aplicar no Fluxograma.",
    ],
    dicas: [
      "Arraste a lista de matérias para cima/baixo ou a grade semanal para os lados com o mouse ou com o dedo no celular.",
      "Os cards vêm recolhidos por padrão (com sub-agrupamento quando um professor tem 2+ horários) e há filtro 'Sem conflito com a grade'.",
      "Quando o período ainda está em ajuste, os dados do Sua Grade UnB podem estar incompletos; anexar o PDF oficial do departamento resolve lacunas na hora.",
    ],
  },
  IRA: {
    titulo: "Calculadora e Simulador de IRA e MP",
    subtitulo: "Cálculo oficial da UnB (Resolução CEG nº 0001/2020) com recorte de semestres",
    objetivo:
      "Calcular o seu IRA (rendimento global) e a sua MP (Média Ponderada no curso), além de simular menções em semestres em curso ou planejados usando um fluxograma somente-leitura.",
    passos: [
      "Alterne no topo entre as sub-abas 'Calculadora de IRA' e 'Calculadora de MP'.",
      "Selecione quais semestres devem entrar no cálculo (por exemplo, seu 1º e 2º semestres quando as notas finais ainda não foram lançadas no SIGAA).",
      "No fluxograma somente-leitura abaixo, atribua ou altere as menções desejadas (SS, MS, MM, MI, II, SR) em cada disciplina e clique em 'Calcular IRA' ou 'Calcular MP'.",
      "Acompanhe o índice do histórico, o índice calculado, a variação e a tabela de evolução por semestre.",
    ],
    dicas: [
      "IRA: pondera cada disciplina por (Valor da Menção × Créditos × Peso do Semestre até 6), considerando todas as disciplinas.",
      "MP (Média Ponderada): pondera cada disciplina por (Valor da Menção × Créditos), sem peso do semestre, incluindo apenas obrigatórias e optativas do curso (Módulo Livre não entra).",
      "Disciplinas trancadas (TR), dispensas (DISP) e créditos concedidos (CC) não entram no denominador. As simulações feitas aqui não modificam o fluxograma principal.",
    ],
  },
  EXTRAS: {
    titulo: "Atividades Extras e Créditos Alternativos",
    subtitulo: "Monitorias, tutorias, PIBIC, PET, empresa júnior e extensão",
    objetivo:
      "Registrar atividades extracurriculares aprovadas ou previstas para que suas horas e créditos sejam somados corretamente na integralização do curso.",
    passos: [
      "Escolha o tipo de atividade, preencha uma descrição curta e selecione o semestre correspondente.",
      "Defina em qual categoria ela incide (Módulo Livre, Optativa, Extensão ou Complementar) e informe os créditos ou horas (1 crédito = 15h na UnB).",
      "Se você importou o Histórico em PDF, atividades extras reconhecidas na seção complementar também podem ser incluídas automaticamente.",
    ],
    dicas: [
      "Confira no regulamento do seu curso o limite máximo de créditos aproveitáveis por atividade extracurricular antes de contabilizar tudo na formatura.",
    ],
  },
  MATRIZ: {
    titulo: "Matriz Curricular Oficial",
    subtitulo: "Estrutura recomendada e pré-requisitos do curso no SIGAA",
    objetivo:
      "Consultar rapidamente a sequência sugerida pelo departamento, a carga horária de cada disciplina e as expressões oficiais de pré-requisitos e correquisitos.",
    passos: [
      "Navegue pelas colunas de semestres recomendados para conferir onde cada disciplina obrigatória costuma aparecer.",
      "Veja as etiquetas de Extensão e Estágio, além dos códigos exatos exigidos como pré-requisito ou correquisito.",
    ],
    dicas: [
      "Se o seu curso passou por atualização curricular recente, verifique no seletor de matriz no topo da página se você está visualizando o código de currículo correto do seu histórico.",
    ],
  },
};

interface HelpModalProps {
  secao: SecaoAjuda;
  onClose: () => void;
}

export function HelpModal({ secao, onClose }: HelpModalProps) {
  const guia = SECTION_GUIDES[secao];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
              <HelpCircle className="h-4 w-4" />
            </div>
            <div>
              <h3 id="help-modal-title" className="text-base font-semibold text-slate-100">
                {guia.titulo}
              </h3>
              <p className="text-xs text-slate-400">{guia.subtitulo}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar ajuda"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3.5">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-sky-300">
              <Target className="h-3.5 w-3.5" />
              Objetivo da seção
            </div>
            <p className="leading-relaxed text-slate-200">{guia.objetivo}</p>
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-300">
              Como usar
            </h4>
            <ol className="space-y-2">
              {guia.passos.map((passo, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-slate-200"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-sky-300">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{passo}</span>
                </li>
              ))}
            </ol>
          </div>

          {guia.dicas.length > 0 && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-300">
                <Lightbulb className="h-3.5 w-3.5" />
                Detalhes importantes
              </div>
              <ul className="list-disc space-y-1.5 pl-4 text-amber-100/90">
                {guia.dicas.map((dica, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {dica}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}

export function SectionHelpButton({ secao }: { secao: SecaoAjuda }) {
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/60 hover:text-sky-300"
      >
        <HelpCircle className="h-3.5 w-3.5 text-sky-400" />
        Como funciona
      </button>
      {aberto && <HelpModal secao={secao} onClose={() => setAberto(false)} />}
    </>
  );
}
