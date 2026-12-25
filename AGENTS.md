# Prolific + PayPal — painel local (contexto para agentes)

## O que é
App pessoal do usuário (igao) para acompanhar ganhos no Prolific (estudos pagos) e o dinheiro que chega no PayPal:
estudos aprovados/pendentes/devolvidos/triagens, ganhos em USD e GBP, créditos PayPal, conversões e saques em BRL,
base estimada de IR (câmbio BoE + dólar fiscal da Receita), conciliação de lotes, relatório mensal exportável,
estatísticas diárias, metas (tarefas e USD por dia/semana/mês) e melhores horários.
Interface em português do Brasil. Nada sai da máquina: servidor só em 127.0.0.1.

## Onde fica (USE SEMPRE ESTES CAMINHOS)
- App instalado e EM USO: `/var/home/igao/.local/share/prolific-painel/` (é esta pasta).
- No Bazzite `/home` é um link para `/var/home`. Caminhos com `/home/igao/...` caem FORA do espaço de trabalho do
  agente e pedem aprovação/falham. Prefira `/var/home/igao/...` ou `~/...`.
- Lançador do menu: `~/.local/bin/prolific-painel` -> `python3 abrir.py` (abre http://127.0.0.1:8765).
- Banco do usuário: `dados.sqlite3` nesta pasta. NUNCA apagar nem recriar. Faça backup antes de mexer:
  `cp -a ~/.local/share/prolific-painel ~/.local/share/prolific-painel.backup-$(date +%Y%m%d-%H%M)`.
- Backups de versão: `~/.local/share/prolific-painel.backup-*`. Backups automáticos do banco (antes de cada import): `backups/`.
- Instalador: `~/prolific-paypal-painel/ (repositório git)` (sincronizado em 22/12/2026; ao alterar o app, copie os
  arquivos para lá também — `instalar.sh` lista quais). Rodar `INSTALAR.desktop` atualiza o código e preserva o banco.
- CSV mais recente do Prolific costuma estar em `~/Downloads/my_prolific_submission_history.csv`.

## Arquitetura (Python 3 puro + SQLite + 1 HTML; sem dependências externas)
- `app.py`: servidor HTTP (`http.server`), schema SQLite, importação de CSV (Prolific e PayPal, idempotente),
  cálculo do dashboard (`dashboard()`), rotas:
  `GET /`, `GET /api/data`, `GET /api/report?month=AAAA-MM&format=csv|html`,
  `POST /api/import/prolific`, `POST /api/import/paypal`, `POST /api/fx`, `POST /api/fiscal-rate`, `POST /api/goals`,
  `POST /api/fetch-rates` (PTAX do Banco Central; única chamada externa, só por clique),
  `GET /api/downloads` + `POST /api/import-latest?source=` (CSV mais recente de ~/Downloads), `GET /app.js|/style.css|/icone.svg`.
- `relatorios.py`: relatório mensal CSV/HTML (status em pt-BR, totais, seção de conversões em R$, base fiscal).
- `index.html`: só a estrutura HTML. `style.css` e `app.js` são servidos por `app.py` (`/style.css`, `/app.js`, `/icone.svg`).
  `app.js` é denso (linhas longas); valide com `node --check app.js`. Estado global `state` vem de
  `/api/data`; `render()` redesenha tudo; abas em `groups` (painel/estudos/financeiro/relatorios/importar) e
  `activateTab(id)`; a URL guarda a aba em `#id`. Filtros globais: moeda, pesquisador, período.
- `abrir.py`: inicia o servidor em 8765 e abre o navegador (sem terminal).
- Tabelas: `studies` (chave sha256 de título|início|pesquisador; se início vazio inclui código|conclusão|valor),
  `paypal`, `fx` (GBP→USD por dia), `fiscal_usd` (dólar compra por mês), `imports` (log), `goals` (name,value).
- Metas (`goals`): `daily_tasks, daily_usd, weekly_tasks, weekly_usd, monthly_tasks, monthly_usd, work_days`
  "Dia ativo" = ≥ metade da meta diária (`activeMin()` em app.js); abaixo disso é folga parcial.
  (`work_days` = dias de trabalho por semana, quaisquer dias; usuário tira folgas, por isso a sequência que vale é
  a semanal/mensal, não a diária — não reintroduzir streak diária como destaque).
  "Tarefas concluídas" = APPROVED + AWAITING REVIEW. Valores só contam APPROVED (reward+bonus) + bônus de triagem.

## Regras de negócio que não podem ser quebradas
- Reimportar CSV nunca duplica nem apaga; arquivo só com cabeçalho não zera dados.
- Nunca somar aprovação Prolific + crédito PayPal + conversão + saque como se fossem rendas distintas.
- GBP e USD nunca são somados entre si. IR é estimativa, nunca "DARF".
- Datas dos estudos são strings ISO sem fuso; o front usa hora local do navegador.

## Como alterar e testar
1. Backup (comando acima). 2. Editar. 3. Validar:
   - Python: `python3 -c "import ast;ast.parse(open('app.py').read())"`
   - JS: `node --check app.js`
   - Lógica sem servidor: copiar `dados.sqlite3` para /tmp, `import app; app.DB=Path('/tmp/x.sqlite3')` e chamar
     `app.seed(c)`, `app.dashboard(c)`, `app.import_studies(c,texto)`. O sandbox não abre sockets nem acessa localhost.
4. `index.html`, `app.js` e `style.css` são lidos a cada requisição (F5 basta). Mudanças em `app.py` exigem REINICIAR o servidor:
   `pkill -f prolific-painel/abrir.py; setsid nohup python3 ~/.local/share/prolific-painel/abrir.py >/dev/null 2>&1 &`
   (requer rodar fora do sandbox). Verifique com `ss -ltnp | grep 8765`.
   ATENÇÃO: rode o `pkill` em um comando SEPARADO do `setsid`. Se ficarem na mesma linha `bash -lc`, o `pkill -f`
   mata o próprio shell (o padrão aparece na linha de comando) e o servidor não sobe (exit 143).
5. Registrar a mudança em `CHANGELOG.md` (data, o que mudou, arquivos).
6. Copiar para `~/prolific-paypal-painel/` e publicar: `publicar-painel "mensagem"`.

### Se a conversa anterior crashou no meio (API 403, travamento, sessão perdida)
O trabalho em disco NÃO se perde — só o que vinha depois. Antes de refazer qualquer coisa, descubra onde parou:
1. `ls -d ~/.local/share/prolific-painel.backup-* | tail -3` → o backup mais novo é o "antes" da sessão crashada.
2. `diff <backup>/app.js app.js` (idem `app.py`, `index.html`, `style.css`) → mostra o que já foi feito. Nunca
   reaplicar a mesma mudança por cima; completar o que falta.
3. Checar o que ficou pendente, nesta ordem: sintaxe (`ast.parse` / `node --check`) → teste da lógica → servidor
   reiniciado (se `app.py` mudou) → `CHANGELOG.md` tem entrada do dia? → `diff -q` contra `~/prolific-paypal-painel/`
   → `git log -1` lá mostra o commit publicado?
4. Terminar os passos pendentes e registrar no `CHANGELOG.md` que a sessão foi retomada.
Para reduzir o risco de travar: saídas curtas (`| head`, `cut -c1-200`, nunca `cat` de arquivos inteiros), um arquivo
por vez, e validar sintaxe antes de testar no navegador. `app.js` e `style.css` estão formatados com Prettier
(`npx prettier@3 --print-width 110 --single-quote --no-bracket-spacing`); mantenha esse estilo (linhas curtas).
`index.html` ainda tem linhas de milhares de caracteres: edite com Python (`str.replace` + `assert count==1`).

## Preferências do usuário
- Respostas e textos da interface em pt-BR, linguagem simples.
- Gosta de métricas diárias, metas e incentivo ("faltam X para bater a meta").
- Quer poder voltar atrás: sempre criar backup antes e dizer como restaurar.
- Tabelas: cabeçalhos são clicáveis para ordenar (`sortState`/`applySorts` em app.js); use `data-v` numa célula para
  definir o valor de ordenação. Totais ficam em `<tfoot id="...Totals">`.
- Aba Painel: 'visao' = "Hoje" (banner de metas, aviso de cotações, sequência, painéis hoje/semana/mês, resumo);
  'diario' = "Metas e histórico" (formulário de metas, heatmap, horários, 14 dias, pendentes >14 dias).

## Publicar no GitHub
`publicar-painel "mensagem"` (em `~/.local/bin`) copia os arquivos do app instalado para `~/prolific-paypal-painel`,
remove qualquer dado pessoal, valida sintaxe, faz commit e push. `AGENTS.md`/`CHANGELOG.md` do repositório são versões
neutras e não são sobrescritos — atualize o CHANGELOG do repo à mão quando a mudança for relevante.
