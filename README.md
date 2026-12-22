# Prolific + PayPal — painel local de ganhos

Painel pessoal, 100% local, para quem faz estudos no [Prolific](https://www.prolific.com) e recebe pelo PayPal.
Você importa os CSVs que as duas plataformas exportam e o app mostra, em português:

- **Hoje / semana / mês** com metas de tarefas e de valor ("faltam 3 tarefas e US$ 12 para bater a meta de hoje"),
  sequência de dias, calendário de atividade, melhores horários do dia e histórico dos últimos 14 dias;
- **Estudos**: aprovados, em análise, triagens e devolvidos, ganho por hora, pesquisadores com melhor aproveitamento;
- **PayPal**: créditos, conversões para R$ (taxa efetiva que o PayPal aplicou), saques — sem contar o mesmo dinheiro duas vezes;
- **Estimativa para o Carnê-Leão**: base em R$ por crédito usando a regra da Receita (dólar compra do Banco Central),
  com um botão que baixa as cotações oficiais (PTAX) automaticamente;
- **Relatório mensal** em HTML (para salvar em PDF) e CSV, com totais e fontes;
- tema claro/escuro, ordenação em todas as tabelas, backup automático antes de cada importação.

Tudo roda num servidor Python no seu computador (`127.0.0.1:8765`). Nenhum dado sai da máquina; a única chamada
externa é a consulta de cotações ao Banco Central, e só quando você clica no botão.

> **Aviso**: os valores fiscais são estimativas de rendimento para conferência, não cálculo de imposto nem DARF.
> Converse com um contador.

## Requisitos

- **Python 3.9 ou mais novo**. Nada mais: sem `pip install`, sem dependências.
- Um navegador (Firefox, Chrome, Edge…).

## Instalação

### Linux (Bazzite, Fedora, Ubuntu, Mint…)

**Opção A — instalar no menu de aplicativos (recomendado)**
1. Baixe e extraia este repositório (`Code → Download ZIP`) ou `git clone`.
2. Dê dois cliques em `INSTALAR.desktop` (ou rode `bash instalar.sh`). Se o sistema perguntar, escolha "Executar"/"Confiar".
3. Procure **Prolific + PayPal** no menu. O app copia os arquivos para `~/.local/share/prolific-painel/` e cria o
   atalho; o navegador abre sozinho.

**Opção B — rodar direto da pasta**: `./iniciar.sh` (os dados ficam na própria pasta).

### Windows 10/11

1. Instale o Python em <https://www.python.org/downloads/> e **marque "Add python.exe to PATH"** no instalador.
2. Baixe e extraia este repositório numa pasta fixa (ex.: `Documentos\ProlificPayPal`).
3. Dê dois cliques em **`Iniciar - Windows.bat`**. O navegador abre em `http://127.0.0.1:8765`.
4. Opcional: botão direito em **`Criar atalho - Windows.ps1` → "Executar com o PowerShell"** para ter o atalho
   "Prolific + PayPal" na Área de Trabalho e no Menu Iniciar (abre sem janela preta).

Os dados ficam em `dados.sqlite3` dentro da pasta onde você extraiu.

### macOS

1. Tenha o Python 3 (`xcode-select --install` no Terminal ou pelo site python.org).
2. Dê dois cliques em **`Iniciar - macOS.command`**. Na primeira vez o macOS pode pedir para autorizar em
   *Ajustes → Privacidade e Segurança → Abrir mesmo assim*.

## Como usar

1. **Exporte seus dados**
   - Prolific: *Submissions* (histórico de estudos) → **Export** → gera `my_prolific_submission_history.csv`.
   - PayPal: *Atividade → Extratos → Personalizado*, tipo **Saldos e transações**, formato **CSV**, período desejado
     → gera `Download.CSV`. Exporte sempre o extrato completo; reimportar não duplica nada.
2. **Importe**: aba *Importar*. Se os arquivos estiverem na pasta *Downloads*, use **"Importar da pasta Downloads com
   um clique"** — o app acha o CSV mais recente de cada tipo sozinho. Senão, use o seletor de arquivos.
3. **Defina metas** em *Painel → Metas e histórico* (tarefas e USD por dia, semana e mês). A aba *Hoje* passa a
   mostrar quanto falta.
4. **Cotações para IR**: em *Financeiro → IR estimado* clique **Buscar cotações oficiais (Banco Central)**. Só
   preenche o que está faltando.
5. **Relatório mensal**: *Relatórios → Exportar*. No botão "Imprimir / Salvar em PDF", desmarque "Imprimir cabeçalhos
   e rodapés" nas opções do navegador para o PDF sair sem URL/data nas bordas.

## Atualizar

- **Linux instalado pelo menu**: baixe a versão nova e rode `INSTALAR.desktop` de novo. O código é substituído e o banco
  (`dados.sqlite3`) é preservado; se o app estiver aberto ele é reiniciado.
- **Windows/macOS/pasta**: substitua os arquivos da pasta pelos novos **sem apagar `dados.sqlite3` nem `backups/`**,
  feche e abra o app.

## Seus dados e backup

| O quê | Onde |
|---|---|
| Banco de dados (tudo que você importou + metas + cotações) | `dados.sqlite3` na pasta do app (Linux instalado: `~/.local/share/prolific-painel/`) |
| Backups automáticos (antes de cada importação, 10 mais recentes) | `backups/` na pasta do app |
| Histórico de importações | aba *Importar → Histórico de importações* |

Para restaurar um backup: feche o app, copie o arquivo de `backups/` por cima de `dados.sqlite3`, abra de novo.
**Não compartilhe `dados.sqlite3`**: ele contém seus estudos, valores e IDs de transação. O `.gitignore` deste
repositório já ignora o banco, os backups e CSVs.

## Como os números são calculados

- **Tarefas concluídas** = estudos aprovados + aguardando análise (trabalho entregue). Triagens e devoluções não contam.
- **Total ganho** = recompensa + bônus dos aprovados, mais o bônus pago em triagens. Em análise aparece como "a confirmar".
- **GBP e USD nunca são somados**; R$ só aparece a partir das conversões reais do PayPal ou da base fiscal.
- **Base fiscal (Carnê-Leão)**: crédito em GBP → USD pela cotação do dia do crédito; USD → R$ pelo **dólar compra
  do Banco Central do último dia útil da 1ª quinzena do mês anterior** ao recebimento. As cotações vêm da API pública
  PTAX do Banco Central (`olinda.bcb.gov.br`) e ficam gravadas com fonte e data.
- **Conversões PayPal**: taxa efetiva = R$ recebidos ÷ moeda convertida (já inclui o spread do PayPal). É dinheiro de
  caixa, não base fiscal.

## Estrutura do projeto

```
abrir.py          inicia o servidor em 127.0.0.1:8765 e abre o navegador
app.py            servidor HTTP, banco SQLite, importação dos CSVs, cálculos e API
relatorios.py     relatório mensal (HTML/CSV)
index.html        interface
app.js / style.css
icone.svg
instalar.sh / INSTALAR.desktop     instalação no menu (Linux)
iniciar.sh                          rodar da pasta (Linux)
Iniciar - Windows.bat / Criar atalho - Windows.ps1
Iniciar - macOS.command
AGENTS.md         contexto para quem (ou qual assistente de IA) for mexer no código
CHANGELOG.md      histórico de mudanças
```

API local (todas em `127.0.0.1:8765`): `GET /api/data`, `GET /api/report?month=AAAA-MM&format=csv|html`,
`GET /api/downloads`, `POST /api/import/prolific`, `POST /api/import/paypal`, `POST /api/import-latest?source=`,
`POST /api/goals`, `POST /api/fx`, `POST /api/fiscal-rate`, `POST /api/fetch-rates`.

## Contribuir / mexer no código

Sem build, sem dependências: edite e recarregue a página (`index.html`, `app.js`, `style.css` são lidos a cada
requisição; mudanças em `app.py`/`relatorios.py` pedem reiniciar o app). Checagens rápidas:

```bash
python3 -c "import ast;ast.parse(open('app.py').read())"
node --check app.js
```

Leia `AGENTS.md` antes: ele descreve as regras de negócio que não podem quebrar (reimportar nunca duplica, GBP e USD
não se somam, IR é estimativa) e como testar sem subir o servidor.

## Licença

[MIT](LICENSE).
