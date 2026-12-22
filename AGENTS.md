# Prolific + PayPal — contexto para quem for mexer no código (pessoas ou assistentes de IA)

## O que é
Painel pessoal e 100% local para acompanhar ganhos no Prolific e o dinheiro que chega no PayPal: estudos
aprovados/pendentes/devolvidos/triagens, ganhos em USD e GBP, créditos, conversões e saques em BRL, estimativa de base
para o Carnê-Leão (PTAX do Banco Central), relatório mensal, estatísticas diárias, metas e melhores horários.
Interface em pt-BR. Servidor só em 127.0.0.1; a única chamada externa é a consulta de cotações, por clique.

## Arquitetura (Python 3.9+ puro + SQLite + HTML/JS/CSS; sem dependências)
- `abrir.py`: inicia o servidor na porta 8765 e abre o navegador. Se a porta já estiver em uso, só abre o navegador.
- `app.py`: servidor HTTP (`http.server`), schema SQLite, importação idempotente dos CSVs do Prolific e do PayPal,
  `dashboard()` (todos os cálculos enviados ao front), backup automático antes de importar (`backup_db`),
  busca de cotações no BCB (`fetch_official_rates`), rotas:
  `GET /`, `/app.js`, `/style.css`, `/icone.svg`, `/api/data`, `/api/report?month=AAAA-MM&format=csv|html`, `/api/downloads`;
  `POST /api/import/prolific`, `/api/import/paypal`, `/api/import-latest?source=prolific|paypal`, `/api/goals`,
  `/api/fx`, `/api/fiscal-rate`, `/api/fetch-rates`.
- `relatorios.py`: relatório mensal HTML (imprimível) e CSV.
- `index.html`: estrutura; `app.js`: toda a lógica de tela (denso, linhas longas — valide com `node --check app.js`);
  `style.css`: estilos, inclusive tema escuro via `html[data-theme=dark]`.
- Front: estado global `state` vem de `/api/data`; `render()` redesenha tudo; abas em `groups` + `activateTab(id)`;
  a URL guarda a aba em `#id`. Filtros globais: moeda, pesquisador, período. Tabelas ordenáveis por clique no
  cabeçalho (`sortState`/`applySorts`; use `data-v` numa célula para definir o valor de ordenação); totais em
  `<tfoot id="...Totals">`.
- Tabelas SQLite: `studies` (chave sha256 de título|início|pesquisador; se início vazio inclui código|conclusão|valor),
  `paypal`, `fx` (GBP→USD por dia), `fiscal_usd` (dólar compra por mês), `imports` (log), `goals` (name,value).
- Metas (`goals`): `daily_tasks, daily_usd, weekly_tasks, weekly_usd, monthly_tasks, monthly_usd`.

## Regras de negócio que não podem ser quebradas
- Reimportar CSV nunca duplica nem apaga; arquivo só com cabeçalho não zera dados.
- "Tarefas concluídas" = APPROVED + AWAITING REVIEW. Valores só contam APPROVED (reward+bonus) + bônus de triagem.
- Nunca somar aprovação Prolific + crédito PayPal + conversão + saque como rendas distintas.
- GBP e USD nunca são somados entre si. IR é estimativa, nunca "DARF".
- Dólar fiscal do mês M = PTAX compra do último dia útil da 1ª quinzena de M-1. Nunca sobrescrever cotação já gravada.
- Datas dos estudos são strings ISO sem fuso; o front usa a hora local do navegador.
- Nada de dependências externas nem de dados saindo da máquina.

## Onde ficam os dados
- Linux instalado pelo `instalar.sh`: `~/.local/share/prolific-painel/` (código + `dados.sqlite3` + `backups/`).
- Rodando da pasta (Windows/macOS/`iniciar.sh`): na própria pasta.
- `dados.sqlite3`, `backups/` e CSVs estão no `.gitignore`: nunca versionar.

## Como alterar e testar
1. Faça backup da pasta do app antes de mudanças grandes.
2. Valide: `python3 -c "import ast;ast.parse(open('app.py').read())"` e `node --check app.js`.
3. Sem servidor: copie `dados.sqlite3` para /tmp, `import app; app.DB=Path('/tmp/x.sqlite3')` e chame `app.seed(c)`,
   `app.dashboard(c)`, `app.import_studies(c,texto)`; para rotas, instancie `app.H` com `rfile/wfile` falsos.
4. `index.html`, `app.js`, `style.css` são lidos a cada requisição (F5 basta). Mudanças em `app.py`/`relatorios.py`
   exigem reiniciar o app.
5. Registre a mudança em `CHANGELOG.md`.
