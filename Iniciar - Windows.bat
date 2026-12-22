@echo off
rem Inicia o painel Prolific + PayPal (sem instalar nada). Requer Python 3.9+ em https://www.python.org/downloads/
rem Na instalacao do Python marque "Add python.exe to PATH".
cd /d "%~dp0"
where py >nul 2>nul && (start "" /min py -3 abrir.py & exit /b)
where python >nul 2>nul && (start "" /min python abrir.py & exit /b)
echo Python 3 nao foi encontrado. Instale em https://www.python.org/downloads/ e marque "Add python.exe to PATH".
pause
