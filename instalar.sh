#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APPDIR="${XDG_DATA_HOME:-$HOME/.local/share}/prolific-painel"
BIN="$HOME/.local/bin"
DESKTOP="$HOME/.local/share/applications"
mkdir -p "$APPDIR" "$BIN" "$DESKTOP"
for f in app.py abrir.py index.html app.js style.css relatorios.py icone.svg AGENTS.md CHANGELOG.md README.md prolific.csv paypal.csv; do
  [ -f "$ROOT/$f" ] && cp "$ROOT/$f" "$APPDIR/$f"
done
# Nunca substituir banco do usuário. Copiar somente na primeira instalação.
if [ ! -e "$APPDIR/dados.sqlite3" ] && [ -f "$ROOT/dados.sqlite3" ]; then
  cp "$ROOT/dados.sqlite3" "$APPDIR/dados.sqlite3"
fi
cat > "$BIN/prolific-painel" <<EOF
#!/usr/bin/env bash
exec python3 "$APPDIR/abrir.py"
EOF
chmod +x "$BIN/prolific-painel"
cat > "$DESKTOP/prolific-painel.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Prolific + PayPal
Comment=Painel local de estudos, pagamentos e IR estimado
Exec=$BIN/prolific-painel
Icon=$APPDIR/icone.svg
Terminal=false
Categories=Office;Finance;
StartupNotify=true
EOF
chmod +x "$DESKTOP/prolific-painel.desktop"
# Se o app estiver aberto, reinicia para carregar o código novo (o banco não é tocado).
if pgrep -f "python3 .*prolific-painel/abrir[.]py" >/dev/null 2>&1; then pkill -f "python3 .*prolific-painel/abrir[.]py"; sleep 1; (setsid nohup python3 "$APPDIR/abrir.py" >/dev/null 2>&1 < /dev/null &); fi
if command -v kdialog >/dev/null 2>&1; then
  kdialog --msgbox "Instalado! Abra 'Prolific + PayPal' no menu de aplicativos. Seus dados ficam em $APPDIR/dados.sqlite3"
elif command -v zenity >/dev/null 2>&1; then
  zenity --info --text="Instalado! Procure 'Prolific + PayPal' no menu de aplicativos."
else
  echo "Instalado! Abra Prolific + PayPal no menu de aplicativos."
fi
