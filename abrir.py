#!/usr/bin/env python3
"""Abre o navegador e inicia o servidor local sem janela de terminal."""
import os,sys,time,threading,webbrowser
from pathlib import Path
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
import app
PORT=8765
os.environ['PORT']=str(PORT)
with app.conn() as c:app.seed(c)
def launch():
 time.sleep(1)
 webbrowser.open(f'http://127.0.0.1:{PORT}')
threading.Thread(target=launch,daemon=True).start()
from http.server import ThreadingHTTPServer
try:ThreadingHTTPServer(('127.0.0.1',PORT),app.H).serve_forever()
except OSError:
 # Se já estiver aberto, apenas trazer o navegador à frente.
 webbrowser.open(f'http://127.0.0.1:{PORT}')
