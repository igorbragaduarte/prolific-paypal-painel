#!/bin/bash
# Inicia o painel no macOS (duplo clique). Requer Python 3: `xcode-select --install` ou https://www.python.org/downloads/
cd "$(dirname "$0")"
command -v python3 >/dev/null 2>&1 || { echo "Python 3 não encontrado. Instale pelo site python.org."; read -r -p "Enter para sair"; exit 1; }
nohup python3 abrir.py >/dev/null 2>&1 &
