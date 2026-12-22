# Cria um atalho "Prolific + PayPal" na Area de Trabalho e no Menu Iniciar que abre o painel sem janela de terminal.
# Uso: clique com o botao direito neste arquivo > "Executar com o PowerShell".
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$py = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
if (-not $py) { $py = (Get-Command pyw -ErrorAction SilentlyContinue).Source }
if (-not $py) { Write-Host "Python 3 nao encontrado. Instale em https://www.python.org/downloads/ (marque 'Add python.exe to PATH')."; Read-Host "Enter para sair"; exit 1 }
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'Prolific + PayPal.lnk'))
  $lnk.TargetPath = $py
  $lnk.Arguments = '"' + (Join-Path $here 'abrir.py') + '"'
  $lnk.WorkingDirectory = $here
  $lnk.Description = 'Painel local de estudos Prolific e pagamentos PayPal'
  $lnk.Save()
}
Write-Host "Atalhos criados na Area de Trabalho e no Menu Iniciar. Os dados ficam em: $here\dados.sqlite3"
Read-Host "Enter para sair"
