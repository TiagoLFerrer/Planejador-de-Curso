# Planejador de Grade Curricular da UnB — Guia Instrutivo do Projeto

Este documento consolida a visão funcional, a arquitetura técnica, os contratos de dados e o roteiro de implementação para uma ferramenta open-source hospedada no GitHub (**GitHub Pages**) destinada ao planejamento acadêmico de **qualquer curso de graduação da Universidade de Brasília (UnB)**.

---

## 1. Visão Geral e Princípios Fundamentais

### 1.1. Objetivo
Permitir que estudantes de qualquer curso da UnB acompanhem sua integralização curricular, visualizem seu fluxograma desde o 1º semestre até a formatura, simulem a **trajetória ótima** restante considerando pré-requisitos e restrições pessoais, e montem a **grade horária do próximo semestre** com base na oferta real de turmas.

### 1.2. Princípio de Privacidade (*Privacy-by-Design* / 100% Client-Side)
- **Nenhum dado pessoal sai do navegador:** o histórico escolar (PDF), as notas/menções, as disciplinas cursadas, as atividades extracurriculares e o plano de formatura são processados exclusivamente em memória no navegador do usuário.
- **Persistência apenas local:** o estado do usuário é salvo apenas em `localStorage` ou `IndexedDB` do próprio navegador.
- **Sem backend proprietário nem telemetria invasiva:** a aplicação roda como site estático (GitHub Pages). As únicas requisições de rede opcionais são:
  1. Download dos arquivos estáticos públicos de matrizes curriculares (JSONs do próprio repositório).
  2. Consulta pública de oferta de turmas (ex.: API do **Sua Grade UnB** ou *snapshot* estático no repositório), sem envio de matrícula, nome, CPF ou histórico do estudante.
- **Portabilidade e controle total:** oferecer botões visíveis de **Exportar Plano (JSON)**, **Importar Plano (JSON)** e **Apagar Todos os Dados Locais**.

---

## 2. Requisitos Funcionais Detalhados

### 2.1. Base de Cursos e Disciplinas Obrigatórias da UnB
A ferramenta deve cobrir todos os cursos e turnos da UnB (Darcy Ribeiro, FGA/FCTE, FCE, FUP, etc.), incluindo:
- **Múltiplas matrizes curriculares por curso:** na UnB, alunos de ingressos diferentes podem estar vinculados a versões diferentes do currículo (ex.: currículo antigo vs. currículo novo com extensão curricularizada). O sistema deve permitir selecionar o curso e a **versão da matriz curricular** correspondente.
- **Metadados mínimos por disciplina obrigatória:**
  - Código (ex.: `CIC0004`, `MAT0025`) e nome oficial.
  - Créditos e carga horária total (teórica, prática, extensão).
  - Período sugerido no fluxo oficial (`1º`, `2º`, ...).
  - Expressão lógica de **pré-requisitos** (ex.: `(CIC0004 E MAT0025) OU EST0023`).
  - **Correquisitos** (disciplinas que devem ser cursadas juntas ou já terem sido aprovadas).
  - **Equivalências** (crucial para reconhecer disciplinas cursadas com código antigo no histórico).
  - Classificação especial: `isExtensao` (prática/atividade de extensão) e `isEstagio` (estágio supervisionado).

### 2.2. Gestão de Semestres e Entrada de Dados
- Permitir adicionar, remover e reordenar semestres cronológicos a partir do **1º semestre** (`2023.1`, `2023.2`, etc., incluindo períodos de verão se necessário).
- Permitir dois modos complementares de preenchimento:
  1. **Entrada manual:** busca rápida de disciplinas da matriz (ou código avulso) com atribuição de semestre, situação/menção e horário opcional.
  2. **Importação de PDF:** leitura local do Histórico Escolar (ou Atestado de Matrícula) emitido pelo SIGAA-UnB.
- Sempre permitir edição manual após a importação do PDF para corrigir exceções curriculares, equivalências ou quebras de pré-requisito autorizadas pela coordenação.

### 2.3. Análise Local de Histórico Escolar (PDF SIGAA-UnB)
O parser client-side (usando `pdfjs-dist`) deve extrair do PDF carregado:
- Curso e código/versão da matriz curricular (para selecionar automaticamente a matriz certa).
- Semestres cursados (`Ano.Período`, ex.: `2024.1`).
- Código da disciplina, nome, carga horária/créditos e **menção/situação** oficial da UnB:
  - **Aprovadas / Cumpridas:** `SS`, `MS`, `MM`, `APR`, `CC` (Crédito Concedido), `CUMP`, `DISP`.
  - **Não aprovadas / Sem crédito:** `MI`, `II`, `SR`, `TR` (Trancamento), `CANC`.
  - **Em andamento:** `MATR` (Matriculado).
- **Horários das disciplinas (quando disponíveis no documento):**

> [!IMPORTANT]
> **Nota prática sobre os PDFs do SIGAA-UnB:**
> O **Histórico Escolar** oficial do SIGAA normalmente lista ano/período, código, nome, turma, carga horária, frequência e menção, **mas não costuma imprimir os códigos de horário semanal** (como `24M34`). Já o **Atestado de Matrícula** do SIGAA traz explicitamente a coluna de horários das turmas em curso (`24M34`, `35T23`, `6N12`, etc.).
> Portanto, o módulo de análise de PDF deve:
> 1. Ler o **Histórico Escolar** para reconstruir toda a trajetória passada (disciplinas, semestres e menções).
> 2. Ler opcionalmente o **Atestado de Matrícula** (ou reconhecer padrões de horário SIGAA caso apareçam no PDF) para extrair os horários das turmas atuais.
> 3. Sempre abrir uma **tela de revisão/conferência** antes de gravar no estado do aplicativo, permitindo editar horários ou status extraídos.

### 2.4. Omissão de Práticas de Extensão e Estágios Supervisionados
Requisito essencial para estudantes que desejam planejar apenas a carga de disciplinas regulares em sala ou deixar extensão/estágio para momentos específicos:
- **Controles independentes (toggles):**
  - `[ ] Omitir Práticas de Extensão` (ex.: ACE, Extensão Curricularizada, disciplinas marcadas como extensão).
  - `[ ] Omitir Estágios Supervisionados` (ex.: Estágio Obrigatório I/II).
- **Comportamento quando ativados:**
  - O **Motor de Trajetória Ótima** ignora essas disciplinas (e seus pré-requisitos exclusivos) ao calcular os semestres restantes.
  - O **Fluxograma** permite ocultá-las completamente ou exibi-las em modo recolhido/esmaecido ("Omitidas do plano").
  - O painel de progresso mostra separadamente: *"Obrigatórias regulares restantes"* vs. *"Extensão e Estágio (omitidos)"*, para o estudante nunca perder a noção do total exigido para colação de grau.
- Permitir também marcar/desmarcar manualmente qualquer disciplina específica como extensão ou estágio, caso a detecção automática do SIGAA falhe em algum curso.

### 2.5. Créditos Alternativos e Atividades Extracurriculares
Na UnB, parte relevante da carga horária pode ser integralizada fora de disciplinas tradicionais. O sistema deve oferecer um módulo dedicado para registrar:
- **Tipos suportados:** Monitoria (remunerada/voluntária), Tutoria, Iniciação Científica (`PIBIC` / `ProIC`), `PET`, Empresa Júnior, Projetos/Eventos de Extensão, Atividades Complementares, Mobilidade/Intercâmbio e Aproveitamento de Estudos.
- **Campos de cada registro:**
  - Título/descrição (ex.: *"Monitoria de Cálculo 1"*).
  - Semestre de realização (para aparecer na linha do tempo/fluxograma).
  - Quantidade em **créditos** ou **horas** (com conversão padrão UnB: `1 crédito = 15 horas`).
  - **Categoria de integralização onde incide:** `Extensão`, `Atividades Complementares`, `Optativa` ou `Módulo Livre`.
- Esses créditos devem ser abatidos automaticamente das metas restantes do curso.

### 2.6. Motor de Trajetória Ótima
Responsável por distribuir todas as obrigatórias pendentes (e opcionalmente metas futuras) nos próximos semestres, respeitando a estrutura de dependências da UnB:
- **Interpretador de Expressões do SIGAA:** avaliar árvores lógicas completas (`E`, `OU`, parênteses, correquisitos e equivalências), além de pré-requisitos por **carga horária/créditos mínimos acumulados** (comum em TCC e Estágio).
- **Algoritmo de Escalonamento (DAG + Priorização por Caminho Crítico):**
  - Modelar o currículo pendente como um Grafo Acíclico Dirigido (DAG).
  - Calcular o **caminho crítico** (maior cadeia de pré-requisitos restante) para garantir que disciplinas "gargalo" que destravam muitas outras sejam priorizadas o quanto antes.
- **Modos e Restrições Configuráveis pelo Usuário:**
  - **Objetivo:** *Menor tempo de formatura* (minimizar semestres) vs. *Carga equilibrada* (distribuir créditos uniformemente).
  - **Limites por semestre:** mínimo e máximo de créditos (ou quantidade de matérias) por semestre, inclusive limites customizados para um semestre específico (ex.: semestre em que fará intercâmbio ou trabalhará).
  - **Travas manuais:** fixar uma disciplina em um semestre específico ou bloquear um semestre inteiro.
  - **Considerar disciplinas em curso (`MATR`):** opção de tratar as matérias do semestre atual como aprovadas para planejar os próximos semestres.
  - **Simulador "E se...?" (*What-If*):** testar rapidamente o impacto de reprovar/trancar uma matéria atual ou de omitir extensão/estágio.

### 2.7. Fluxograma Interativo (Do 1º Semestre ao Planejado)
- **Linha do tempo contínua:** colunas ordenadas cronologicamente desde o **1º semestre cursado** (incluindo disciplinas puxadas fora do fluxo oficial, reprovações/trancamentos e atividades extracurriculares) até o **último semestre planejado**.
- **Conexões visuais:** setas ligando pré-requisitos e correquisitos entre colunas.
- **Estados visuais distintos por cor/ícone:**
  - `Aprovada / Cumprida` (verde)
  - `Em Curso (MATR)` (azul)
  - `Reprovada / Trancada` (vermelho/cinza tracejado — mantida no histórico sem contar como cumprida)
  - `Planejada (Trajetória)` (roxo/ciano)
  - `Disponível (pré-requisitos atendidos)` (borda destacada)
  - `Bloqueada` (cinza)
  - `Omitida (Extensão/Estágio)` (oculta ou colapsada)
- **Interatividade:** ao clicar ou passar o mouse sobre uma disciplina, destacar em cadeia todos os seus **pré-requisitos anteriores** e todas as **matérias futuras que ela destrava**.

### 2.8. Planejador da Grade do Próximo Semestre e Integração com `suagradeunb`
Módulo focado na montagem prática da matrícula do próximo período letivo:
- **Fonte de dados de oferta:** integração com a API pública do projeto open-source **Sua Grade UnB** (`unb-mds/2023-2-SuaGradeUnB`, endpoint `api.suagradeunb.com.br`), buscando disciplinas ofertadas, turmas, professores, vagas e horários do semestre corrente/próximo.
- **Arquitetura resiliente (Adapter + Fallback):**
  - Isolar a comunicação em um adaptador (`SuaGradeAdapter`) para não acoplar o app ao formato interno de resposta da API.
  - Prever **fallback automático** para um snapshot JSON estático atualizado via GitHub Actions no próprio repositório, garantindo funcionamento mesmo caso a API externa esteja fora do ar ou apresente restrições de **CORS** para chamadas vindas do GitHub Pages.
- **Filtro inteligente por elegibilidade:**
  - Cruzar a oferta de turmas com as matérias já cursadas (e, se habilitado, com as matérias em curso `MATR`) usando o mesmo motor de expressões lógicas do SIGAA.
  - Exibir claramente para cada disciplina ofertada: **Elegível**, **Elegível considerando semestre atual**, **Falta pré-requisito X**, ou **Já cursada**.
- **Grade Horária Semanal e Conflitos:**
  - Decodificador nativo do padrão de horários do SIGAA-UnB (ex.: `24M34` -> Segunda e Quarta, Manhã horários 3 e 4; `35T12` -> Terça e Quinta, Tarde horários 1 e 2; `6N1234` -> Sexta, Noite horários 1 a 4).
  - Detecção imediata de choque de horários entre turmas selecionadas.
  - Opção de gerar combinações válidas sem conflito para um conjunto de matérias desejadas e **enviar a grade escolhida diretamente para o próximo semestre do fluxograma**.

### 2.9. Expansões Futuras Previstas
Deixar a modelagem preparada desde o início para suportar sem refatoração pesada:
1. **Matérias Optativas por Curso:** carregar a lista oficial de optativas da matriz curricular com filtros por área/créditos e contabilização na meta de créditos optativos.
2. **Módulo Livre:** permitir adicionar qualquer disciplina da UnB (fora da lista do curso) para abater a meta de créditos de módulo livre.
3. **Simulador de IRA:** cálculo estimado do Índice de Rendimento Acadêmico com base nas menções passadas e projetadas.
4. **Exportação de Calendário (`.ics`):** exportar os horários da grade do próximo semestre para Google Calendar / Apple Calendar.

---

## 3. Arquitetura Técnica Recomendada

Para cumprir simultaneamente os requisitos de **hospedagem gratuita no GitHub**, **processamento 100% no browser** e **dados atualizados de todos os cursos da UnB**, recomenda-se uma arquitetura dividida em dois blocos: **Pipeline Offline de Dados (GitHub Actions)** + **SPA Estática (Browser)**.

```mermaid
flowchart TD
    SIGAA["SIGAA Publico UnB (Cursos, Matrizes, Pre-requisitos)"] --> Scraper["Scraper Python via GitHub Actions"]
    SuaGrade["API Sua Grade UnB (api.suagradeunb.com.br)"] --> Snapshot["Snapshot Opcional de Oferta (Fallback)"]
    Scraper --> RepoData["JSONs Estaticos no Repositorio (public/data/cursos/)"]
    Snapshot --> RepoData

    subgraph Browser ["Execucao 100% Local no Browser (GitHub Pages)"]
        RepoData --> App["Aplicacao Web (React + TypeScript)"]
        PDF["Historico Escolar / Atestado PDF"] --> PDFParser["Parser Local (pdfjs-dist)"]
        PDFParser --> Store["Estado Local (Zustand + localStorage)"]
        Manual["Entrada Manual, Extensao/Estagio, Extras"] --> Store
        Store --> Engine["Motor de Pre-requisitos e Trajetoria Otima"]
        Engine --> Flow["Fluxograma Interativo (1o Semestre ao Final)"]
        SuaGrade --> Adapter["SuaGradeAdapter (com Fallback Estatico)"]
        Adapter --> Planner["Planejador do Proximo Semestre"]
        Store --> Planner
        Planner --> Flow
    end
```

### Stack Sugerida
| Camada | Tecnologia Recomendada | Justificativa |
| :--- | :--- | :--- |
| **Frontend & Build** | React 19 + TypeScript + Vite | Build estático rápido, excelente suporte para deploy no GitHub Pages e tipagem forte para regras curriculares complexas. |
| **Estilização & UI** | Tailwind CSS + Lucide Icons | Desenvolvimento ágil de interfaces responsivas e temas claro/escuro. |
| **Estado & Persistência** | Zustand (com middleware `persist`) | Estado global simples, reativo e salvo automaticamente no `localStorage` com exportação JSON trivial. |
| **Leitura de PDF** | `pdfjs-dist` (Mozilla PDF.js) | Padrão de mercado para extrair texto com coordenadas `(x, y)` diretamente no navegador, essencial para tabelas do SIGAA. |
| **Fluxograma** | Colunas por semestre + SVG overlay ou `@xyflow/react` | Layout em colunas cronológicas garante leitura natural do 1º semestre em diante; `@xyflow/react` ou SVG customizado desenha as arestas de dependência. |
| **Testes** | Vitest + Testing Library | Fundamental para validar o parser de pré-requisitos, o decodificador de horários SIGAA e o parser de PDF com fixtures anonimizadas. |
| **Coleta de Dados (CI)** | Python (`requests` / `BeautifulSoup` / `Playwright`) + GitHub Actions | Roda periodicamente (ou sob demanda) para atualizar as matrizes curriculares públicas do SIGAA sem precisar de servidor backend 24/7. |
| **Hospedagem** | GitHub Pages (via `actions/deploy-pages`) | Gratuito, versionado junto ao código e sem servidor de dados pessoais. |

### Estratégia de Carregamento dos Dados de Cursos
- Não colocar todos os cursos da UnB em um único JSON gigante.
- Gerar um índice leve `public/data/cursos.json` (~50–150 KB) contendo apenas `idCurso`, `nome`, `turno`, `campus` e `matrizesDisponiveis`.
- Ao selecionar um curso, baixar sob demanda apenas o arquivo daquele curso/matriz: `public/data/cursos/<codigo_curso>.json` (incluindo as definições das disciplinas obrigatórias e futuras optativas).

---

## 4. Modelo de Dados (Contratos TypeScript / JSON)

Estes contratos definem a fronteira entre os dados estáticos gerados pelo scraper, o motor de cálculo e o estado salvo localmente no navegador do usuário.

```ts
// ==========================================
// 1. DADOS ESTÁTICOS DA UNB (public/data/)
// ==========================================

export interface CursoResumo {
  codigoCurso: string;        // Ex.: "1831" ou identificador SIGAA
  nome: string;               // Ex.: "CIÊNCIA DA COMPUTAÇÃO"
  grau: "BACHARELADO" | "LICENCIATURA" | "TECNOLOGO";
  turno: "DIURNO" | "NOTURNO" | "INTEGRAL";
  campus: string;             // Ex.: "DARCY RIBEIRO", "FGA", "FCE", "FUP"
  matrizes: {
    codigoMatriz: string;     // Ex.: "1831/2"
    anoVigor: number;
    ativa: boolean;
  }[];
}

// Árvore booleana para expressões do SIGAA: "(CIC0004 E MAT0025) OU EST0023"
export type ExpressaoLogica =
  | { tipo: "DISCIPLINA"; codigo: string }
  | { tipo: "CARGA_HORARIA_MINIMA"; horas: number }
  | { tipo: "E"; filhos: ExpressaoLogica[] }
  | { tipo: "OU"; filhos: ExpressaoLogica[] };

export interface DisciplinaMatriz {
  codigo: string;             // Ex.: "CIC0004"
  nome: string;
  creditos: number;           // Ex.: 4
  cargaHoraria: number;       // Ex.: 60
  natureza: "OBRIGATORIA" | "OPTATIVA";
  semestreSugerido: number | null; // 1..N; null para optativas sem semestre fixo
  isExtensao: boolean;        // Prática/atividade de extensão curricularizada
  isEstagio: boolean;         // Estágio supervisionado
  preRequisitos: ExpressaoLogica | null;
  coRequisitos: string[];     // Códigos de disciplinas correquisito
  equivalencias: ExpressaoLogica | null;
}

export interface MatrizCurricular {
  codigoCurso: string;
  codigoMatriz: string;
  nomeCurso: string;
  creditosObrigatorios: number;
  creditosOptativosMinimos: number;
  creditosModuloLivreMinimos: number;
  creditosExtensaoMinimos: number;
  maxSemestresFluxo: number;
  disciplinas: Record<string, DisciplinaMatriz>; // Indexado por código
  atualizadoEm: string;       // ISO date
}

// ==========================================
// 2. DADOS LOCAIS DO USUÁRIO (Browser Only)
// ==========================================

export type MencaoUnB =
  | "SS" | "MS" | "MM" | "MI" | "II" | "SR"
  | "APR" | "CC" | "CUMP" | "DISP" | "TR" | "MATR" | "PLANEJADA";

export interface DisciplinaNoSemestre {
  id: string;
  codigo: string;             // Código da disciplina cursada/planejada
  nomeManual?: string;        // Caso seja módulo livre ou disciplina não catalogada
  creditos: number;
  mencao: MencaoUnB;
  horarioSigaa?: string;      // Ex.: "24M34 6M12"
  turma?: string;             // Ex.: "01"
  fixadaNoSemestre?: boolean; // Trava para o otimizador não mover
  categoriaAlvo?: "OBRIGATORIA" | "OPTATIVA" | "MODULO_LIVRE" | "EXTENSAO";
}

export type TipoAtividadeExtra =
  | "MONITORIA"
  | "TUTORIA"
  | "INICIACAO_CIENTIFICA"
  | "PET"
  | "EMPRESA_JUNIOR"
  | "EXTENSAO_EXTRA"
  | "COMPLEMENTAR"
  | "OUTRO";

export interface AtividadeExtracurricular {
  id: string;
  tipo: TipoAtividadeExtra;
  titulo: string;
  semestreId: string;         // Ex.: "2024.2"
  creditos: number;           // Ou derivado de cargaHoraria / 15
  cargaHoraria: number;
  incideEm: "EXTENSAO" | "OPTATIVA" | "MODULO_LIVRE" | "COMPLEMENTAR";
}

export interface SemestreUsuario {
  id: string;                 // Ex.: "2023.1", "2023.2", "2024.0" (verão)
  ordem: number;              // 1, 2, 3...
  status: "CONCLUIDO" | "EM_CURSO" | "PLANEJADO";
  disciplinas: DisciplinaNoSemestre[];
  limiteMaxCreditos?: number; // Override pontual de créditos para este semestre
}

export interface ConfiguracaoOtimizacao {
  omitirExtensao: boolean;
  omitirEstagio: boolean;
  codigosOmitidosManualmente: string[];
  considerarEmCursoComoAprovadas: boolean;
  objetivo: "MINIMIZAR_SEMESTRES" | "EQUILIBRAR_CARGA";
  minCreditosPorSemestre: number;
  maxCreditosPorSemestre: number;
}

export interface EstadoPlanoUsuario {
  versaoSchema: number;
  codigoCurso: string | null;
  codigoMatriz: string | null;
  semestres: SemestreUsuario[];
  atividadesExtras: AtividadeExtracurricular[];
  configuracao: ConfiguracaoOtimizacao;
}

// ==========================================
// 3. OFERTA SEMESTRAL (suagradeunb Adapter)
// ==========================================

export interface TurmaOferta {
  codigoDisciplina: string;
  nomeDisciplina: string;
  turma: string;
  professor: string;
  horarioSigaa: string;       // Ex.: "24M34"
  local?: string;
  vagasTotais?: number;
  vagasOcupadas?: number;
  periodo: string;            // Ex.: "2027.1"
}
```

---

## 5. Estrutura de Pastas Sugerida

```text
projeto-grade-unb/
├── .github/
│   └── workflows/
│       ├── deploy-pages.yml          # Build e deploy automático no GitHub Pages
│       └── update-unb-data.yml       # Executa scraper do SIGAA e atualiza JSONs
├── scraper/
│   ├── requirements.txt
│   ├── scrape_cursos.py              # Coleta lista de cursos e matrizes do SIGAA público
│   ├── scrape_matrizes.py            # Coleta obrigatórias, pré-requisitos e equivalências
│   ├── parse_sigaa_expr.py           # Converte expressões textuais do SIGAA para AST JSON
│   └── scrape_suagrade_fallback.py   # Gera snapshot estático opcional da oferta
├── public/
│   └── data/
│       ├── cursos.json               # Índice leve de cursos da UnB
│       ├── cursos/                   # Um JSON por curso/matriz (carregamento sob demanda)
│       └── oferta_fallback.json      # Cache estático de turmas caso a API falhe/bloqueie CORS
├── src/
│   ├── core/
│   │   ├── prerequisites/            # Avaliador de ExpressaoLogica + equivalências + CH mínima
│   │   ├── optimizer/                # Motor de trajetória ótima (DAG, caminho crítico, limites)
│   │   ├── schedule/                 # Parser e detector de conflitos de horários SIGAA (24M34)
│   │   └── pdf/                      # Parser client-side de Histórico e Atestado (pdfjs-dist)
│   ├── services/
│   │   ├── catalogService.ts         # Carregamento e cache local dos JSONs de cursos
│   │   └── suagrade/
│   │       ├── adapter.ts            # Interface unificada para oferta de turmas
│   │       └── suaGradeClient.ts     # Cliente HTTP para api.suagradeunb.com.br + fallback
│   ├── store/
│   │   └── usePlanStore.ts           # Estado global (Zustand + localStorage + export/import)
│   ├── components/
│   │   ├── CourseSelector/           # Seleção de curso e versão de matriz curricular
│   │   ├── PdfImporter/              # Upload local de PDF + tela de revisão antes de aplicar
│   │   ├── Flowchart/                # Fluxograma interativo (1º semestre -> futuro)
│   │   ├── OptimizerPanel/           # Toggles (extensão/estágio), limites e simulação
│   │   ├── ExtraCreditsPanel/        # Monitoria, tutoria, PIBIC, extensão e extras
│   │   └── NextSemesterPlanner/      # Grade semanal, filtros de elegibilidade e oferta
│   └── App.tsx
├── tests/
│   ├── prerequisites.test.ts
│   ├── sigaaSchedule.test.ts
│   ├── optimizer.test.ts
│   └── pdfParser.test.ts             # Usar apenas textos/PDFs sintéticos anonimizados
├── package.json
└── INSTRUCOES_PROJETO.md
```

---

## 6. Roadmap de Implementação em Fases

### Fase 1 — Pipeline de Dados da UnB e Base do Projeto
- **Entregáveis:**
  - Inicializar repositório Vite + React + TypeScript + Tailwind + Vitest e workflow de deploy no GitHub Pages.
  - Desenvolver os scripts Python em `scraper/` para extrair cursos, matrizes curriculares, obrigatórias, pré-requisitos, correquisitos e equivalências das páginas públicas do SIGAA-UnB (`sigaa.unb.br/sigaa/public/`).
  - Validar e gerar `cursos.json` + JSONs de cursos piloto (ex.: Computação, Engenharias, Direito, Medicina/Saúde) antes de escalar para todos os cursos.
- **Critério de aceite:** seleção de curso e matriz carregando 100% offline/estático a partir de `public/data/`, com expressões de pré-requisito já estruturadas em árvore JSON.

### Fase 2 — Gestão de Semestres, Fluxograma e Regras de Omissão
- **Entregáveis:**
  - Store local (`usePlanStore`) com criação/edição de semestres desde o 1º semestre, adição manual de disciplinas e botões de Exportar/Importar JSON e Limpar Dados.
  - Fluxograma interativo mostrando semestres passados, atual e planejados, com destaque de pré-requisitos e matérias destravadas ao selecionar uma disciplina.
  - Toggles de **Omitir Práticas de Extensão** e **Omitir Estágios Supervisionados** + módulo de **Créditos Alternativos e Atividades Extracurriculares** (monitorias, tutorias, PIBIC, extensão, complementares).
- **Critério de aceite:** usuário consegue montar manualmente sua trajetória desde o 1º semestre, ocultar extensão/estágio e contabilizar créditos de monitoria/tutoria com atualização imediata dos contadores.

### Fase 3 — Analisador Local de Histórico Escolar (PDF)
- **Entregáveis:**
  - Integração do `pdfjs-dist` rodando integralmente no navegador.
  - Extração estruturada do Histórico Escolar do SIGAA-UnB (curso, matriz, semestres, códigos, menções `SS/MS/MM/MI/II/SR/TR/CC/MATR`, créditos) e suporte à leitura de códigos de horário (`24M34`) a partir de Atestado de Matrícula ou linhas com horário.
  - Modal de conferência passo a passo permitindo corrigir qualquer item ou horário antes de aplicar ao plano.
- **Critério de aceite:** upload de um histórico PDF popula automaticamente todos os semestres passados em menos de 2 segundos sem qualquer requisição de rede contendo os dados do arquivo.

### Fase 4 — Motor de Trajetória Ótima
- **Entregáveis:**
  - Implementação do avaliador de expressões booleanas (`E`, `OU`, equivalências, carga horária mínima) e escalonador sobre o DAG de obrigatórias restantes.
  - Suporte a caminho crítico (menor número de semestres), balanceamento de créditos, limites mínimo/máximo por semestre, fixação manual de disciplinas e respeito aos toggles de omissão de extensão/estágio.
- **Critério de aceite:** dados quaisquer semestres já cursados, o motor preenche os semestres futuros no fluxograma sem violar nenhum pré-requisito, correquisito ou teto de créditos.

### Fase 5 — Planejador do Próximo Semestre + Integração `suagradeunb`
- **Entregáveis:**
  - Decodificador completo de horários SIGAA (`24M34`, `35T12`, etc.) e detector de choques de horário.
  - Implementação do `SuaGradeAdapter` consultando a API do **Sua Grade UnB** (com fallback para snapshot estático JSON).
  - Grade horária visual semanal com filtro de elegibilidade baseado nas matérias já cursadas (e opção para considerar matérias `MATR`) e botão *"Aplicar ao próximo semestre do fluxograma"*.
- **Critério de aceite:** estudante vê apenas ou prioritariamente turmas para as quais cumpre pré-requisitos, monta uma grade sem conflito de horário e envia a escolha para o fluxograma.

### Fase 6 — Optativas, Módulo Livre e Recursos Avançados (Expansão)
- **Entregáveis:**
  - Inclusão do catálogo de **matérias optativas** por matriz curricular no scraper e na UI.
  - Suporte completo a **módulo livre** (busca no catálogo geral de disciplinas da UnB).
  - Simulador de IRA e exportação da grade horária em `.ics`.

---

## 7. Armadilhas Conhecidas (SIGAA-UnB) e Boas Práticas

1. **Múltiplas versões de matriz por curso:** um mesmo curso na UnB costuma ter 2 ou 3 matrizes ativas simultaneamente (além de matrizes antigas em extinção). Nunca assumir apenas a "matriz mais recente"; indexar sempre por `codigoCurso + codigoMatriz`.
2. **Equivalências e códigos legados:** históricos de estudantes veteranos trazem códigos de disciplinas que mudaram de código ou se fundiram. O avaliador de pré-requisitos precisa checar `disciplinaCumprida || satisfazEquivalencia(disciplina, historico)`.
3. **Variações de layout nos PDFs do SIGAA:** cabeçalhos de página, quebras de linha em nomes longos de disciplinas e equivalências cursadas podem quebrar parsers baseados apenas em regex linear. Reconstrua as linhas agrupando tokens pela coordenada `y` (com pequena tolerância) e ordenando por `x` via `pdfjs-dist`.
4. **Identificação de Extensão e Estágio:** nem sempre o campo de tipo no SIGAA separa perfeitamente extensão curricularizada. Use uma combinação de: (a) metadado/carga horária de extensão extraída do SIGAA, (b) heurística por palavras-chave no nome (`ESTÁGIO`, `EXTENSÃO`, `ACE`, `PRÁTICA DE EXTENSÃO`) e (c) **override manual na interface**.
5. **CORS e disponibilidade da API `suagradeunb`:** se o servidor de `api.suagradeunb.com.br` não enviar cabeçalhos `Access-Control-Allow-Origin` liberando seu domínio do GitHub Pages (ou mudar endpoints entre semestres), chamadas diretas do browser falharão. Por isso, o **Adapter Pattern + snapshot JSON gerado via GitHub Actions** é indispensável como plano B automático.
6. **Privacidade nos testes automatizados:** **nunca** comite PDFs reais de históricos escolares de alunos no repositório (mesmo em pastas de teste). Crie fixtures sintéticas ou arquivos de texto anonimizados para os testes unitários do parser.
7. **Semestre de Verão e Trancamentos:** trancamentos (`TR`) e reprovações (`MI`, `II`, `SR`) devem permanecer visíveis no histórico daquele semestre no fluxograma, mas **não** podem satisfazer pré-requisitos nem somar créditos integralizados.
