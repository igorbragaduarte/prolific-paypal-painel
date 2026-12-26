# Histórico de mudanças

## 2026-12-21
- Backup criado: `~/.local/share/prolific-painel.backup-20261221-2247` (versão de 03/11).
- `app.py`: tabela `goals` + rota `POST /api/goals`; chave única para estudos RETURNED sem data
  (código|conclusão|valor) com migração automática em `seed()`; séries mensais/semanais ignoram registros sem data.
- `index.html`: nova seção Painel → "Dia a dia e metas" (sequência de dias, painéis hoje/semana/mês com progresso,
  formulário de metas, heatmap 20 semanas, melhores horários, tabela 14 dias, pendentes >14 dias);
  banner de metas no topo do Resumo ("faltam X… ~Y por dia"); URL guarda a aba (`#diario`);
  botão "Salvar metas" com mensagens de erro claras.
- Metas definidas pelo usuário: 12 tarefas/US$ 60 por dia, 60/US$ 300 por semana, 240/US$ 1.200 por mês.
- Servidor reiniciado para carregar o `app.py` novo.
- Criados `AGENTS.md` e `CHANGELOG.md`.

## 2026-12-21 (noite)
- `app.py`: `fetch_official_rates()` + rota `POST /api/fetch-rates` — busca PTAX na API pública do Banco Central
  (olinda.bcb.gov.br) e preenche só o que falta: dólar compra fiscal (último dia útil da 1ª quinzena do mês
  anterior) e GBP→USD (cruzamento GBP/BRL ÷ USD/BRL de fechamento, do dia do crédito ou último útil anterior).
  Única função do app que acessa a internet; só roda ao clicar.
- `index.html`: botão "Buscar cotações oficiais (Banco Central)" em Financeiro → IR estimado e aviso com o mesmo
  botão no Resumo quando há créditos sem cotação.
- Executado para o usuário: dólar fiscal 2026-12 = R$ 5,6512 (PTAX 13/11) e 12 datas GBP preenchidas; pendências 0.

## 2026-12-21 (madrugada 22)
- Backup: `~/.local/share/prolific-painel.backup-20261221-2342`.
- `relatorios.py`: HTML reescrito — status em português com cores, datas dd/mm HH:MM, valores formatados, totais em
  todas as tabelas, nova seção "Dinheiro que virou R$" (conversões PayPal com taxa efetiva), base fiscal com pendências
  marcadas, nota comparando base × convertido, rodapé com fontes reais (Receita/BCB), CSS de impressão (A4, cabeçalho
  de tabela repetido) e dica para tirar URL/data do Firefox. Corrigido rótulo "USD original" em linhas GBP sem cotação.
- `index.html` dividido em `index.html` + `style.css` + `app.js` (servidos pelo `app.py`); título "Prolific + PayPal"; favicon.
- UI: aba Painel → "Hoje" (metas + sequência + painéis hoje/semana/mês + resumo) e "Metas e histórico"; avisos
  explicativos viraram blocos recolhíveis "ⓘ Como ler esta tela" (IR continua visível); datas curtas nas tabelas;
  badge vermelho para devolvidos; ordenação por clique no cabeçalho em todas as tabelas; totais em Estudos,
  Pesquisadores e Últimos 14 dias; Pesquisadores ganhou colunas Devolvidos e Aproveitamento (nome em vermelho <70%).

## 2026-12-22
- Backup: `~/.local/share/prolific-painel.backup-20261221-2351`.
- Tema escuro: segue o sistema; botão "◐ Tema" no cabeçalho força claro/escuro (salvo em localStorage). CSS via `html[data-theme=dark]`.
- Backup automático: `backup_db()` copia `dados.sqlite3` para `backups/dados-AAAAMMDD-HHMMSS-import.sqlite3` antes de
  qualquer importação; mantém as 10 mais recentes. Nome do backup volta na resposta da importação.
- Importação com um clique: `GET /api/downloads` acha em `~/Downloads` o CSV mais recente de cada tipo (pelo cabeçalho)
  e informa se já foi importado; `POST /api/import-latest?source=prolific|paypal` importa. Painel na aba Importar.
- Instalador em `~/Downloads/Prolific_PayPal_Bazzite_Instalador/` sincronizado com esta versão (copia também
  app.js, style.css, relatorios.py, AGENTS.md, CHANGELOG.md; reinicia o servidor se estiver aberto; sem dados.sqlite3).

## 2026-12-22 (repositório)
- `README.md` completo (instalação Linux/Windows/macOS, uso, atualização, backup, cálculos, estrutura, API).
- Lançadores: `Iniciar - Windows.bat`, `Criar atalho - Windows.ps1`, `Iniciar - macOS.command`, `iniciar.sh`.
- `.gitignore` ignora banco, backups, CSVs e caches. CSVs pessoais removidos do instalador; `instalar.sh` só copia o que existir.
- `app.py` executado direto agora escuta só em 127.0.0.1 (antes 0.0.0.0).
- `LEIA-ME.txt` reduzido a instruções rápidas apontando para o README.

## 2026-12-25 (tarde da noite) — revisão de UI/organização
- Backup: `~/.local/share/prolific-painel.backup-20261225-2040`.
- Hoje: bloco único de metas. Os painéis grandes "Hoje/Esta semana/Este mês" (`#periodPanels`) foram removidos; seus
  detalhes (aprovadas, em análise, triagens, devolvidos, horas, USD/h) e a projeção "fecha a semana/mês com ~X" agora
  ficam dentro dos cartões do banner (`block()` ganhou `sub` e `extra`).
- "Dia ativo" passou a exigir ≥ metade da meta diária (`activeMin()`, ex.: ≥6 com meta 12); dias de 1–3 tarefas são
  folga parcial e não puxam a média/mediana nem consomem dias úteis. `activeStats()` centraliza média 30 d (usada pelo
  banner e pela linha de estatísticas). Com isso a mediana real ficou 13 e o mês projeta 7 dias úteis restantes.
- Sequências: cartões de semana/mês mostram "(incl. esta)" quando a atual já bateu, ou "· este: 81%" quando ainda não.
- Linha de estatísticas em grade `auto-fit` (sem cartão órfão). Rótulos dos gráficos: `periodLabel()` → "dez/26", "S51".
- Badge do menu Painel conta só itens acionáveis (pendentes >22 d e câmbio hipotético); lotes sem combinação e
  triagens viraram informativos. Texto da aba Atenção explica.
- IR: painel novo "Rendimento estimado por mês" (`#taxMonthRows`): créditos, USD, GBP, R$ estimado e pendências por mês.
- "Melhores horários" ganhou seletor `#hourStudy` (padrão "AI Images - Evaluation"; AI Videos; qualquer "AI …";
  todos) — filtra por prefixo do título; mostra quantas participações entraram.
- Metas e histórico: "Melhores horários" virou gráfico de 24 colunas compactas (`.hours`, 170 px, 3 melhores horas
  destacadas, aprovação/USD no hover) em vez de 24 barras com rótulo quebrado; heatmap com células de 20 px.
- `app.js` e `style.css` reformatados com Prettier (`--print-width 110 --single-quote --no-bracket-spacing`), sem
  mudança de lógica: 124 → ~1.580 linhas e 45 → ~810 linhas. Agora `grep`/`diff` devolvem trechos curtos.
  Erro de cálculo diário agora aparece em `#streakRow`.

## 2026-12-25 (noite) — dias de trabalho, sequência semanal/mensal, "Subir a meta?"
- Backup: `~/.local/share/prolific-painel.backup-20261225-2001`.
- `app.py`: meta nova `work_days` (1–7, dias de trabalho por semana, quaisquer dias) em `GOAL_NAMES`/validação.
- `index.html`: campo "Dias de trabalho por semana" no formulário de metas + texto explicativo.
- `app.js`: `workInfo()` calcula dias úteis restantes na semana/mês (dias ativos já feitos descontam; dia extra
  trabalhado reduz o que falta) — "faltam X (~Y por dia útil, N restantes)" divide pelos dias úteis, não pelo calendário.
  Sequência diária substituída por **semanas seguidas** e **meses seguidos** batendo a meta (folga não quebra);
  "dias com meta batida nesta semana: a/b" e "no mês: a/b". Projeção "fecha a semana/mês com ~X tarefas e US$ Y"
  usa a média dos dias ativos (30 d) × dias úteis restantes.
  Bloco `goalAdvice()` "Subir a meta?" no banner de Hoje: últimos 28 dias, só dias ativos (≥1 concluída), testa
  meta+1/+2/+3; "dá para subir" se ≥70% dos dias ativos batem N **e** média das 2 últimas semanas ≥ N (botão
  "Aplicar" salva diária/semanal/mensal = N × dias de trabalho); "apertado" entre 50–70%; aviso para manter/reduzir
  se 2 semanas seguidas abaixo da meta semanal. Precisa de ≥5 dias ativos.
- `style.css`: `.mini-btn`.
- Validado com `node --check` e teste das funções em node com dados simulados; servidor reiniciado.

## 2026-12-25
- Backup: `~/.local/share/prolific-painel.backup-20261225-1947`.
- `app.py`: "Importar de Downloads" passa a reconhecer arquivos pelo **conteúdo** (SHA-256, coluna nova `imports.sha256`,
  migração automática) em vez de nome + data. Resolve o caso de apagar `…(1).csv`/`…(2).csv` e o Firefox reutilizar
  os mesmos nomes: arquivo com conteúdo diferente aparece como "novo"; registros antigos sem hash usam a regra anterior.
  `text_hash()` normaliza quebras de linha. Toda importação (upload ou Downloads) grava o hash.
- `app.js`: lista de Downloads mostra "já importado em dd/mm HH:MM" ou "novo, ainda não importado".
