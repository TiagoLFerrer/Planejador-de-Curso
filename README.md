# Planejador de Curso — UnB

Aplicação web open-source e **100% client-side** (hospedada no GitHub Pages) para planejar a integralização curricular, visualizar o fluxograma desde o 1º semestre, calcular a trajetória ótima restante e montar a grade horária de qualquer curso de graduação da **Universidade de Brasília (UnB)**.

- **Acesse online:** https://tiagolferrer.github.io/Planejador-de-Curso/
- **Documentação técnica e arquitetura:** [INSTRUCOES_PROJETO.md](./INSTRUCOES_PROJETO.md)

## Privacidade (*100% no Navegador*)

- O **Histórico Escolar** e o **Atestado de Matrícula** em PDF são lidos localmente via `pdfjs-dist` — seu nome, matrícula e notas nunca saem do dispositivo.
- Todos os semestres, créditos alternativos e configurações ficam salvos apenas no `localStorage` do seu navegador, com opções de **Exportar JSON**, **Importar JSON** e **Limpar Dados**.

## Funcionalidades

1. **Catálogo de Cursos e Matrizes da UnB (`public/data/`)**
   - Seleção por curso, turno, campus e versão da matriz curricular, com expressões booleanas de pré-requisitos (`E`, `OU`, carga horária mínima), correquisitos e equivalências extraídos das páginas públicas do SIGAA-UnB.
2. **Fluxograma Interativo (do 1º Semestre ao Planejado)**
   - Colunas cronológicas com adição/remoção/reordenação de semestres, realce em cadeia de pré-requisitos e matérias destravadas, alertas de pré-requisitos fora de ordem e suporte a omissão de **Práticas de Extensão** e **Estágios Supervisionados**.
3. **Analisador Local de PDF (SIGAA-UnB)**
   - Extração de semestres, códigos, créditos, menções (`SS`, `MS`, `MM`, `MI`, `II`, `SR`, `TR`, `CC`, `DISP`, `APR`, `CUMP`, `MATR`), atividades complementares e horários (`24M34`, etc.), com tela de revisão antes de aplicar e mesclagem entre Histórico + Atestado de Matrícula.
4. **Motor de Trajetória Ótima & Simulador "E se...?"**
   - Escalonamento sobre o grafo curricular com cálculo do **caminho crítico**, modos *Menor tempo de formatura* e *Carga equilibrada*, limites de créditos/matérias, travas manuais e simulação de impacto de reprovações/trancamentos.
5. **Planejador do Próximo Semestre (`Sua Grade UnB`)**
   - Integração com a API pública do projeto [Sua Grade UnB](https://github.com/unb-mds/2023-2-SuaGradeUnB) com fallback automático para snapshot estático (`public/data/oferta_fallback.json`), filtro por elegibilidade de pré-requisitos, grade horária semanal visual, gerador de combinações sem conflito e exportação `.ics`.
6. **Créditos Alternativos, Optativas, Módulo Livre e Simulador de IRA**
   - Registro de monitorias, tutorias, PIBIC, PET, empresa júnior e extensão; catálogo de optativas e módulo livre; cálculo e simulação de IRA oficial da UnB.

## Estrutura do Projeto

```text
├── .github/workflows/       # Deploy automático no GitHub Pages e atualização mensal do SIGAA
├── public/data/             # Catálogo cursos.json, matrizes em cursos/ e oferta_fallback.json
├── scraper/                 # Scripts Python (apenas stdlib) para SIGAA-UnB e Sua Grade UnB
├── src/
│   ├── core/                # Parser PDF, grafo curricular, otimizador, horários SIGAA, .ics, IRA
│   ├── services/            # Carregamento de catálogo e adaptador Sua Grade UnB
│   ├── store/               # Estado persistente local (Zustand)
│   └── components/          # Interface React + Tailwind CSS
└── tests/                   # Testes unitários Vitest
```

## Executando Localmente

### Frontend
```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

### Scraper (Python >= 3.10, zero dependências externas)
```bash
# Atualizar todos os cursos e matrizes públicas do SIGAA-UnB
python scraper/scrape_unb.py --all --workers 6

# Atualizar snapshot de oferta do Sua Grade UnB
python scraper/scrape_suagrade_fallback.py --max-codes 500 --workers 6

# Rodar testes unitários do scraper
python -m unittest discover -s scraper -v
```

## Licença

Distribuído sob a licença [MIT](./LICENSE).
