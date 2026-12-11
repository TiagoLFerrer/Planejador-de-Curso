# Planejador de Curso (UnB)

Ferramenta web para planejar a graduação em qualquer curso da Universidade de Brasília (UnB), rodando direto no navegador em **https://tiagolferrer.github.io/Planejador-de-Curso/**.

## O que dá para fazer

- **Escolher qualquer curso e matriz da UnB:** o catálogo traz 156 cursos (433 matrizes curriculares) coletados das páginas públicas do SIGAA, com pré-requisitos, correquisitos e equivalências.
- **Importar o histórico escolar em PDF:** lê o Histórico Escolar (e opcionalmente o Atestado de Matrícula) do SIGAA para preencher semestres cursados, aprovações (`>= MM`), reprovações, matérias em curso e trancamentos (que ficam acinzentados e fora das contas).
- **Visualizar o fluxograma desde o 1º semestre:** edite períodos passados e futuros, veja alertas de pré-requisitos fora de ordem e clique em qualquer matéria para destacar o que ela exige e o que ela destrava.
- **Omitir extensão e estágios:** esconda práticas de extensão e estágios supervisionados do fluxograma e do cálculo de trajetória quando quiser focar só nas disciplinas regulares.
- **Contabilizar créditos extras:** lance monitorias, tutorias, PIBIC, PET, empresa júnior e outras atividades extracurriculares abatendo das categorias do curso.
- **Calcular a trajetória restante:** gera os próximos semestres pelo caminho crítico (menor tempo até formar ou carga equilibrada entre períodos) e permite simular o impacto de trancar ou reprovar matérias atuais.
- **Pesquisar optativas de toda a UnB:** busca unificada entre ~8,5 mil optativas de todos os cursos — optativas de outros cursos entram automaticamente como módulo livre.
- **Montar a grade do próximo semestre:** consulta turmas ofertadas via [Sua Grade UnB](https://github.com/unb-mds/2023-2-SuaGradeUnB) (com fallback estático local), filtra pelo que você já tem pré-requisito, gera combinações sem choque de horário e exporta para `.ics`.

## Privacidade

Todo o site é estático. A leitura dos PDFs acontece localmente no seu navegador (`pdfjs-dist`) e os dados do seu plano ficam salvos apenas no `localStorage`, com opção de exportar/importar backup em JSON ou apagar tudo a qualquer momento.

## Como rodar localmente

### Interface web (Node.js 20+)

```bash
npm install
npm run dev
npm test
npm run build
```

### Atualização dos dados (Python 3.10+, sem dependências externas)

```bash
# Extrai cursos, matrizes e pré-requisitos das páginas públicas do SIGAA-UnB
python scraper/scrape_unb.py --all --workers 6

# Gera o índice global de optativas
python scraper/build_optativas_index.py

# Atualiza o snapshot estático de oferta de turmas via Sua Grade UnB
python scraper/scrape_suagrade_fallback.py --max-codes 500 --workers 6

# Testes do scraper
python -m unittest discover -s scraper -v
```

## Dados e licença

As matrizes curriculares ficam em `public/data/cursos/` e são atualizadas automaticamente via GitHub Actions a partir do SIGAA público; a oferta de turmas usa a API pública do projeto [Sua Grade UnB](https://github.com/unb-mds/2023-2-SuaGradeUnB).

Distribuído sob a licença [MIT](./LICENSE).
