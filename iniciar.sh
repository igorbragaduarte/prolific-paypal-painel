#!/usr/bin/env bash
# Linux: roda o painel direto desta pasta, sem instalar no menu (dados ficam nesta pasta, em dados.sqlite3).
cd "$(dirname "${BASH_SOURCE[0]}")"
command -v python3 >/dev/null 2>&1 || { echo "Python 3 não encontrado (ex.: sudo apt install python3 / sudo dnf install python3)."; exit 1; }
exec python3 abrir.py
