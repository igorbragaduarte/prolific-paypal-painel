#!/usr/bin/env python3
"""Painel local Prolific + PayPal. Sem dependências externas para executar."""
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlparse,parse_qs
from pathlib import Path
import sqlite3,csv,io,json,hashlib,datetime,os,sys,urllib.request,urllib.parse
from relatorios import csv_report,html_report
ROOT=Path(__file__).resolve().parent;DB=ROOT/'dados.sqlite3';PORT=int(os.environ.get('PORT','8765'))
def conn():
 c=sqlite3.connect(DB);c.row_factory=sqlite3.Row
 c.executescript('''CREATE TABLE IF NOT EXISTS studies (key TEXT PRIMARY KEY,title TEXT,researcher TEXT,started TEXT,completed TEXT,status TEXT,currency TEXT,reward REAL,bonus REAL,code TEXT);
 CREATE TABLE IF NOT EXISTS paypal (key TEXT PRIMARY KEY,dt TEXT,type TEXT,status TEXT,currency TEXT,amount REAL,fees REAL,total REAL,fx REAL,name TEXT,transaction_id TEXT,receipt_id TEXT,balance REAL,item_title TEXT);
 CREATE TABLE IF NOT EXISTS fx (day TEXT PRIMARY KEY,gbpusd REAL,source TEXT,notes TEXT);
 CREATE TABLE IF NOT EXISTS fiscal_usd (month TEXT PRIMARY KEY,rate REAL,source TEXT);
 CREATE TABLE IF NOT EXISTS goals (name TEXT PRIMARY KEY,value REAL);
CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS imports (id INTEGER PRIMARY KEY AUTOINCREMENT, imported_at TEXT, source TEXT, filename TEXT, rows INTEGER, added INTEGER, updated INTEGER, skipped INTEGER, note TEXT);''')
 if 'sha256' not in [r[1] for r in c.execute('PRAGMA table_info(imports)')]:c.execute('ALTER TABLE imports ADD COLUMN sha256 TEXT')
 return c
def text_hash(text):return hashlib.sha256(text.replace('\r\n','\n').strip().encode('utf-8')).hexdigest()
def amt(v):return float((v or '0').replace(',',''))
def utc_local(s):
 # O CSV do Prolific vem em UTC; guardamos em hora local (fuso do sistema) para os cortes por dia baterem com o relógio do usuário.
 s=(s or '')[:19].replace(' ','T')
 if not s:return ''
 return datetime.datetime.fromisoformat(s).replace(tzinfo=datetime.timezone.utc).astimezone().replace(tzinfo=None).isoformat(timespec='seconds')
def meta_get(c,name):
 row=c.execute('SELECT value FROM meta WHERE name=?',(name,)).fetchone();return row[0] if row else None
def meta_set(c,name,value):c.execute('INSERT INTO meta VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',(name,str(value)))
def migrate_tz(c):
 # Uma vez só: linhas antigas foram gravadas em UTC; converte para hora local e marca em meta.
 if c.execute("SELECT 1 FROM goals WHERE name='studies_tz_local'").fetchone():
  c.execute("DELETE FROM goals WHERE name='studies_tz_local'");meta_set(c,'studies_tz_local','1')
 if meta_get(c,'studies_tz_local'):return
 for row in c.execute('SELECT key,started,completed FROM studies').fetchall():
  c.execute('UPDATE studies SET started=?,completed=? WHERE key=?',(utc_local(row['started']),utc_local(row['completed']),row['key']))
 meta_set(c,'studies_tz_local','1')
def st_key(title,start,researcher,extra=()):return hashlib.sha256('|'.join([title.strip(),start[:19],researcher.strip()]+([str(e).strip() for e in extra] if not start.strip() else [])).encode()).hexdigest()
def pp_key(x):return hashlib.sha256('|'.join(x.get(k,'') for k in ['Date','Time','Type','Status','Currency','Amount','Transaction ID']).encode()).hexdigest()
def import_studies(c,text):
 r=csv.DictReader(io.StringIO(text));req={'Study','Reward','Bonus','Started At','Completed At','Completion Code','Status','Published By'}
 if not req.issubset(r.fieldnames or []):raise ValueError('CSV Prolific: cabeçalhos inesperados.')
 new=updates=rows=0
 for x in r:
  rows+=1
  key=st_key(x['Study'],x['Started At'],x['Published By'],(x['Completion Code'],x['Completed At'][:19],x['Reward'][1:]));old=c.execute('SELECT * FROM studies WHERE key=?',(key,)).fetchone()
  reward=x['Reward'];currency='GBP' if reward.startswith('£') else 'USD' if reward.startswith('$') else None
  if currency is None:raise ValueError('Moeda não reconhecida no CSV Prolific')
  data=(key,x['Study'],x['Published By'],utc_local(x['Started At']),utc_local(x['Completed At']),x['Status'],currency,amt(reward[1:]),amt(x['Bonus'][1:]),x['Completion Code'])
  if not old:new+=1
  elif any(old[k]!=v for k,v in zip(['title','researcher','started','completed','status','currency','reward','bonus','code'],data[1:])):updates+=1
  c.execute('INSERT INTO studies VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET title=excluded.title,researcher=excluded.researcher,started=excluded.started,completed=excluded.completed,status=excluded.status,currency=excluded.currency,reward=excluded.reward,bonus=excluded.bonus,code=excluded.code',data)
 return {'novos':new,'atualizados':updates,'linhas':rows,'ignorados':rows-new-updates}
def import_paypal(c,text):
 r=csv.DictReader(io.StringIO(text));req={'Date','Time','TimeZone','Name','Type','Status','Currency','Amount','Fees','Total','Exchange Rate','Receipt ID','Balance','Transaction ID','Item Title'}
 if not req.issubset(r.fieldnames or []):raise ValueError('CSV PayPal: cabeçalhos inesperados.')
 new=rows=0;tz_seen=set()
 for x in r:
  rows+=1
  key=pp_key(x)
  dt=datetime.datetime.strptime(x['Date']+' '+x['Time'],'%d/%m/%Y %H:%M:%S').isoformat()
  # O extrato PayPal traz o fuso da conta (coluna TimeZone). BRT já é hora local; UTC/GMT converte; outros ficam como estão, com aviso.
  tz=(x.get('TimeZone') or '').strip().upper();tz_seen.add(tz)
  if tz in ('UTC','GMT'):dt=utc_local(dt)
  # Re-exportações podem mudar 59.90 para 59.9 sem mudar a transação.
  # Use identificador, instante, tipo, status, moeda e valor numérico para confirmar.
  existing=c.execute('SELECT 1 FROM paypal WHERE transaction_id=? AND dt=? AND type=? AND status=? AND currency=? AND ABS(total-?)<0.000001 LIMIT 1',(x['Transaction ID'],dt,x['Type'],x['Status'],x['Currency'],amt(x['Total']))).fetchone()
  if existing or c.execute('SELECT 1 FROM paypal WHERE key=?',(key,)).fetchone():continue
  c.execute('INSERT INTO paypal VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(key,dt,x['Type'],x['Status'],x['Currency'],amt(x['Amount']),amt(x['Fees']),amt(x['Total']),amt(x['Exchange Rate']) if x['Exchange Rate'] else None,x['Name'],x['Transaction ID'],x['Receipt ID'],amt(x['Balance']) if x['Balance'] else None,x['Item Title']))
  new+=1
 out={'novos':new,'linhas':rows,'ignorados':rows-new,'aviso':'O arquivo só tinha cabeçalho; transações anteriores foram preservadas.' if new==0 and not c.execute('SELECT 1 FROM paypal LIMIT 1').fetchone() else ('Nenhuma transação nova; dados anteriores preservados.' if new==0 else '')}
 strange=tz_seen-{'BRT','BRST','UTC','GMT',''}
 if strange:out['aviso']=(out.get('aviso') or '')+f" Fuso {', '.join(sorted(strange))} no extrato: horários gravados como vieram (o app assume horário de Brasília)."
 return out
def restore_db(body):
 """Substitui dados.sqlite3 por um backup enviado pelo usuário, depois de validar e guardar o banco atual em backups/."""
 if not body.startswith(b'SQLite format 3\x00'):raise ValueError('O arquivo não é um banco SQLite do painel (esperado dados.sqlite3).')
 probe=sqlite3.connect(':memory:');probe.deserialize(body)
 tables={r[0] for r in probe.execute("SELECT name FROM sqlite_master WHERE type='table'")}
 if not {'studies','paypal'}<=tables:raise ValueError('Banco sem as tabelas do painel (studies/paypal); arquivo errado?')
 if probe.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise ValueError('Banco corrompido (integrity_check falhou).')
 counts={t:probe.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0] for t in ('studies','paypal')};probe.close()
 saved=backup_db('antes-restaurar')
 tmp=DB.with_suffix('.sqlite3.novo');tmp.write_bytes(body);os.replace(tmp,DB)
 for extra in (DB.with_name(DB.name+'-wal'),DB.with_name(DB.name+'-journal')):
  if extra.exists():extra.unlink()
 with conn() as c:seed(c)
 return {'restaurado':True,'estudos':counts['studies'],'paypal':counts['paypal'],'backup_anterior':saved}
BACKUPS=ROOT/'backups'
def backup_db(tag='import'):
 """Copia dados.sqlite3 para backups/ antes de alterações em massa; mantém as 10 mais recentes."""
 import shutil
 BACKUPS.mkdir(exist_ok=True);name=f"dados-{datetime.datetime.now():%Y%m%d-%H%M%S}-{tag}.sqlite3"
 shutil.copy2(DB,BACKUPS/name)
 for old in sorted(BACKUPS.glob('dados-*.sqlite3'))[:-10]:old.unlink()
 return name
DOWNLOADS=Path(os.environ.get('XDG_DOWNLOAD_DIR') or Path.home()/'Downloads')
PROLIFIC_HEAD={'Study','Reward','Bonus','Started At','Completed At','Completion Code','Status','Published By'}
PAYPAL_HEAD={'Date','Time','TimeZone','Name','Type','Status','Currency','Amount','Fees','Total','Exchange Rate','Receipt ID','Balance','Transaction ID','Item Title'}
def latest_downloads(c):
 """Arquivo CSV mais recente de cada tipo em ~/Downloads, identificado pelo cabeçalho."""
 found={'prolific':None,'paypal':None}
 if not DOWNLOADS.is_dir():return found
 files=sorted([p for p in DOWNLOADS.iterdir() if p.is_file() and p.suffix.lower()=='.csv' and p.stat().st_size<12_000_000],key=lambda p:p.stat().st_mtime,reverse=True)
 for p in files:
  try:
   with open(p,encoding='utf-8-sig',errors='replace') as f:head=set(next(csv.reader(f),[]));text=None
  except Exception:continue
  kind='prolific' if PROLIFIC_HEAD<=head else 'paypal' if PAYPAL_HEAD<=head else None
  if kind and not found[kind]:
   content=p.read_text(encoding='utf-8-sig',errors='replace');rows=max(0,len(content.splitlines())-1);mtime=datetime.datetime.fromtimestamp(p.stat().st_mtime)
   prev=c.execute('SELECT imported_at FROM imports WHERE sha256=? AND source=? ORDER BY id DESC LIMIT 1',(text_hash(content),kind)).fetchone()
   if not prev:prev=c.execute('SELECT imported_at FROM imports WHERE sha256 IS NULL AND filename=? AND source=? AND imported_at>=? ORDER BY id DESC LIMIT 1',(p.name,kind,mtime.isoformat(timespec='seconds'))).fetchone()
   found[kind]={'name':p.name,'path':str(p),'modified':mtime.strftime('%d/%m/%Y %H:%M'),'rows':rows,'imported':bool(prev),'imported_at':datetime.datetime.fromisoformat(prev[0]).strftime('%d/%m/%Y %H:%M') if prev else None}
  if all(found.values()):break
 return found
def seed(c):
 migrate_tz(c)
 # Históricos originais do usuário, copiados para a pasta do app; nenhuma rede externa.
 for name,fn in [('prolific.csv',import_studies),('paypal.csv',import_paypal)]:
  path=ROOT/name
  if path.exists() and not c.execute('SELECT 1 FROM '+('studies' if name=='prolific.csv' else 'paypal')+' LIMIT 1').fetchone():fn(c,path.read_text(encoding='utf-8-sig'))
 for day,rate,note in [('2026-10-15',1.3253,'BoE: taxa de referência'),('2026-10-18',1.3353,'Domingo: referência de 16/10, hipótese a validar'),('2026-10-22',1.3363,'BoE: taxa de referência')]:
  c.execute('INSERT OR IGNORE INTO fx VALUES (?,?,?,?)',(day,rate,'Bank of England',note))
 for month,rate in [('2026-01',5.3923),('2026-02',5.3840),('2026-03',5.2282),('2026-04',5.2535),('2026-05',4.9922),('2026-06',5.0648),('2026-07',5.0424),('2026-08',5.0721),('2026-09',5.2230),('2026-10',5.1484),('2026-11',5.0515)]:
  c.execute('INSERT OR IGNORE INTO fiscal_usd VALUES (?,?,?)',(month,rate,'Receita Federal — tabela de conversão USD compra 2026'))
 for row in c.execute("SELECT key,title,researcher,code,completed,reward FROM studies WHERE started='' OR started IS NULL").fetchall():
  newkey=st_key(row['title'],'',row['researcher'],(row['code'] or '',(row['completed'] or '').replace('T',' '),f"{row['reward']:.2f}"))
  if newkey!=row['key']:
   if c.execute('SELECT 1 FROM studies WHERE key=?',(newkey,)).fetchone():c.execute('DELETE FROM studies WHERE key=?',(row['key'],))
   else:c.execute('UPDATE studies SET key=? WHERE key=?',(newkey,row['key']))
 c.commit()
BCB='https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/'
def bcb_get(path,params):
 url=BCB+path+'?'+urllib.parse.urlencode(params,quote_via=urllib.parse.quote)
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'prolific-painel/1.0'}),timeout=25) as r:return json.load(r)['value']
def bcb_usd(d1,d2):
 f=lambda d:d.strftime('%m-%d-%Y')
 return sorted(bcb_get('CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)',{'@dataInicial':f"'{f(d1)}'",'@dataFinalCotacao':f"'{f(d2)}'",'$format':'json'}),key=lambda x:x['dataHoraCotacao'])
def bcb_moeda(moeda,d1,d2):
 f=lambda d:d.strftime('%m-%d-%Y')
 rows=bcb_get('CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)',{'@moeda':f"'{moeda}'",'@dataInicial':f"'{f(d1)}'",'@dataFinalCotacao':f"'{f(d2)}'",'$format':'json'})
 return sorted([x for x in rows if x.get('tipoBoletim')=='Fechamento'],key=lambda x:x['dataHoraCotacao'])
def fetch_official_rates(c):
 """Preenche dólar fiscal (meses pendentes) e GBP→USD (dias de crédito em GBP pendentes) com PTAX do Banco Central. Nunca sobrescreve o que já existe."""
 credits=[dict(x) for x in c.execute("SELECT dt,currency FROM paypal WHERE type='Mass Pay Payment' AND status='Completed' AND currency IN ('GBP','USD')")]
 have_fiscal={x['month'] for x in c.execute('SELECT month FROM fiscal_usd')};have_fx={x['day'] for x in c.execute('SELECT day FROM fx')}
 today=datetime.date.today();out={'fiscal':[],'fx':[],'erros':[]}
 for month in sorted({x['dt'][:7] for x in credits}-have_fiscal):
  try:
   y,m=map(int,month.split('-'));prev=datetime.date(y,m,1)-datetime.timedelta(days=1);first=prev.replace(day=1);mid=prev.replace(day=15)
   if mid>today:out['erros'].append(f'{month}: PTAX de {mid:%d/%m/%Y} ainda não existe');continue
   rows=bcb_usd(first,mid)
   if not rows:out['erros'].append(f'{month}: Banco Central não retornou PTAX para {first:%m/%Y}');continue
   last=rows[-1];day=last['dataHoraCotacao'][:10];rate=round(float(last['cotacaoCompra']),4)
   src=f'BCB PTAX compra de {datetime.date.fromisoformat(day):%d/%m/%Y} (último dia útil da 1ª quinzena do mês anterior) — conferir tabela da Receita'
   if c.execute('INSERT OR IGNORE INTO fiscal_usd VALUES (?,?,?)',(month,rate,src)).rowcount:out['fiscal'].append({'month':month,'rate':rate,'day':day})
  except Exception as e:out['erros'].append(f'{month}: {e}')
 for day in sorted({x['dt'][:10] for x in credits if x['currency']=='GBP'}-have_fx):
  try:
   d=datetime.date.fromisoformat(day);usd=bcb_usd(d-datetime.timedelta(days=8),d);gbp=bcb_moeda('GBP',d-datetime.timedelta(days=8),d)
   if not usd or not gbp:out['erros'].append(f'{day}: sem PTAX GBP/USD até essa data');continue
   u=usd[-1];g=gbp[-1];uday=u['dataHoraCotacao'][:10];gday=g['dataHoraCotacao'][:10];ref=min(uday,gday)
   u=[x for x in usd if x['dataHoraCotacao'][:10]<=ref][-1];g=[x for x in gbp if x['dataHoraCotacao'][:10]<=ref][-1]
   rate=round(float(g['cotacaoVenda'])/float(u['cotacaoVenda']),4)
   note=('PTAX do dia do crédito' if ref==day else f'crédito em {d:%d/%m} sem PTAX (fim de semana/feriado); usada a de {datetime.date.fromisoformat(ref):%d/%m}')+'; cruzamento GBP/BRL ÷ USD/BRL (fechamento)'
   if c.execute('INSERT OR IGNORE INTO fx VALUES (?,?,?,?)',(day,rate,'Banco Central (PTAX)',note)).rowcount:out['fx'].append({'day':day,'rate':rate,'ref':ref})
  except Exception as e:out['erros'].append(f'{day}: {e}')
 return out
GOAL_NAMES=('daily_tasks','daily_usd','weekly_tasks','weekly_usd','monthly_tasks','monthly_usd','work_days')
def paypal_forecast(paypal):
 # Taxa efetiva historica PayPal para planejamento de caixa, nao para imposto.
 completed=[x for x in paypal if x['type']=='General Currency Conversion' and x['status']=='Completed']
 grouped={}
 for x in completed:grouped.setdefault(x['dt'],[]).append(x)
 rates={'GBP':[],'USD':[]}
 for dt,items in grouped.items():
  brl=[x for x in items if x['currency']=='BRL' and x['total']>0]
  foreign=[x for x in items if x['currency'] in rates and x['total']<0]
  if len(brl)!=1 or len(foreign)!=1:continue
  x=foreign[0];value=-x['total']
  if value<=0:continue
  rate=brl[0]['total']/value
  if 0<rate<100:rates[x['currency']].append({'dt':dt,'currency':x['currency'],'foreign':value,'brl':brl[0]['total'],'rate':rate,'paypal_rate':x['fx'],'rounding_brl':round(brl[0]['total']-value*x['fx'],6) if x['fx'] else None})
 result={}
 for currency,entries in rates.items():
  latest=sorted(entries,key=lambda x:x['dt'],reverse=True)[:5]
  if latest:
   weighted=sum(x['brl'] for x in latest)/sum(x['foreign'] for x in latest)
   result[currency]={'rate':round(weighted,6),'min':round(min(x['rate'] for x in latest),6),'max':round(max(x['rate'] for x in latest),6),'samples':len(latest),'last_date':latest[0]['dt'][:10],'examples':latest,'all_conversions':sorted(entries,key=lambda x:x['dt'],reverse=True)}
  else:result[currency]=None
 return result

def reconcile_lots(approved,credits):
 """Combinações possíveis por moeda; nunca representam vínculo comprovado."""
 groups={}
 for x in credits:
  k=(x['dt'][:10],x['currency']);g=groups.setdefault(k,{'day':k[0],'currency':k[1],'amount':0,'transactions':0});g['amount']+=x['total'];g['transactions']+=1
 result=[]
 for (day,currency),lot in sorted(groups.items(),reverse=True):
  at=datetime.datetime.fromisoformat(day+'T23:59:59');before=at-datetime.timedelta(days=30)
  candidates=[x for x in approved if x['currency']==currency and x['started'] and before<=datetime.datetime.fromisoformat(x['started'])<=at]
  candidates.sort(key=lambda x:x['started'],reverse=True)
  target=round(lot['amount']*100);lot['amount']=round(lot['amount'],2);lot['candidates']=len(candidates);lot['matches']=[]
  if len(candidates)>18:lot['status']='Muitos estudos possíveis; análise manual';result.append(lot);continue
  options={0:[()]}
  for x in candidates:
   value=round((x['reward']+x['bonus'])*100)
   if value<=0:continue
   for total,paths in list(options.items()):
    nxt=total+value
    if nxt>target:continue
    found=options.setdefault(nxt,[])
    for path in paths:
     if len(found)<2:found.append(path+(x['key'],))
  for match in options.get(target,[])[:2]:
   lot['matches'].append([{'title':x['title'],'started':x['started'],'amount':round(x['reward']+x['bonus'],2)} for x in candidates if x['key'] in match])
  lot['status']='Possível combinação, NÃO confirmada' if lot['matches'] else 'Sem combinação exata; não significa falta de pagamento'
  result.append(lot)
 return result

def dashboard(c):
 studies=[dict(x) for x in c.execute('SELECT * FROM studies ORDER BY started DESC')]
 paypal=[dict(x) for x in c.execute('SELECT * FROM paypal ORDER BY dt DESC')]
 rates={x['day']:dict(x) for x in c.execute('SELECT * FROM fx')};fiscal={x['month']:dict(x) for x in c.execute('SELECT * FROM fiscal_usd')}
 # Séries, totais por pesquisador e métricas por filtro são calculados no front (app.js); aqui só o que depende de câmbio.
 approved=[x for x in studies if x['status']=='APPROVED']
 credits=[x for x in paypal if x['type']=='Mass Pay Payment' and x['status']=='Completed' and x['currency'] in ('GBP','USD')]
 tax=[]
 for x in credits:
  day=x['dt'][:10];rate=rates.get(day);usd=x['total'] if x['currency']=='USD' else x['total']*rate['gbpusd'] if rate else None
  fiscal_rate=fiscal.get(day[:7]);brl=round(usd*fiscal_rate['rate'],2) if usd is not None and fiscal_rate else None
  tax.append({'day':day,'currency':x['currency'],'amount':x['total'],'gbpusd':rate['gbpusd'] if rate and x['currency']=='GBP' else None,'fx_note':rate['notes'] if rate and x['currency']=='GBP' else '', 'usd_tax':usd,'usd_buy':fiscal_rate['rate'] if fiscal_rate else None,'brl_tax':brl,'id':x['transaction_id']})
 logs=[dict(x) for x in c.execute('SELECT * FROM imports ORDER BY id DESC LIMIT 50')]
 metrics={'tax_brl_complete':round(sum(x['brl_tax'] or 0 for x in tax),2),'tax_missing':sum(x['brl_tax'] is None for x in tax)}
 return {
  'studies':studies,'paypal':paypal,
  'tax':tax,'fiscal_usd':list(fiscal.values()),'paypal_forecast':paypal_forecast(paypal),
  'lots':reconcile_lots(approved,credits),'fx':list(rates.values()),'imports':logs,
  'goals':{x['name']:x['value'] for x in c.execute('SELECT * FROM goals')},
  'metrics':metrics}

class H(BaseHTTPRequestHandler):
 def respond(self,obj,status=200):
  b=json.dumps(obj,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
 def do_GET(self):
  path=urlparse(self.path).path
  if path=='/api/data':
   with conn() as c:self.respond(dashboard(c))
  elif path=='/api/downloads':
   with conn() as c:self.respond(latest_downloads(c))
  elif path=='/api/backup':
   # Cópia consistente do banco inteiro (estudos, PayPal, cotações, metas, histórico) para levar a outro computador.
   with conn() as c:b=c.serialize()
   name=f"prolific-painel-dados-{datetime.datetime.now():%Y%m%d-%H%M}.sqlite3"
   self.send_response(200);self.send_header('Content-Type','application/vnd.sqlite3');self.send_header('Content-Length',str(len(b)));self.send_header('Content-Disposition',f'attachment; filename={name}');self.end_headers();self.wfile.write(b)
  elif path=='/api/report':
   q=parse_qs(urlparse(self.path).query);month=q.get('month',[''])[0];fmt=q.get('format',['csv'])[0]
   try:
    with conn() as c:
     if fmt=='csv':b=csv_report(c,month).encode('utf-8');mime='text/csv; charset=utf-8';download=True
     elif fmt=='html':b=html_report(c,month).encode('utf-8');mime='text/html; charset=utf-8';download=False
     else:raise ValueError('Formato inválido')
    self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(b)));self.send_header('X-Content-Type-Options','nosniff')
    if download:self.send_header('Content-Disposition',f'attachment; filename=relatorio_prolific_paypal_{month}.csv')
    self.end_headers();self.wfile.write(b)
   except ValueError as exc:self.respond({'erro':str(exc)},400)
  elif path in ('/','/app.js','/style.css','/icone.svg'):
   name={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/icone.svg':'icone.svg'}[path];mime={'/':'text/html','/app.js':'application/javascript','/style.css':'text/css','/icone.svg':'image/svg+xml'}[path]
   b=(ROOT/name).read_bytes();self.send_response(200);self.send_header('Content-Type',mime+'; charset=utf-8');self.send_header('Cache-Control','no-cache');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
  else:self.send_error(404)
 def do_POST(self):
  try:
   n=int(self.headers.get('Content-Length','0'))
   if n>12_000_000:raise ValueError('Arquivo muito grande (limite 12 MB).')
   body=self.rfile.read(n);parsed=urlparse(self.path);path=parsed.path;text='' if path=='/api/restore' else body.decode('utf-8-sig');filename=parse_qs(parsed.query).get('filename',['arquivo.csv'])[0][:180]
   backup=None
   if path=='/api/restore':
    result=restore_db(body);self.respond(result);return
   with conn() as c:
    if path.startswith('/api/import'):
     if path=='/api/import-latest':
      source=parse_qs(parsed.query).get('source',[''])[0];found=latest_downloads(c).get(source)
      if not found:raise ValueError('Nenhum arquivo CSV desse tipo encontrado em Downloads.')
      text=Path(found['path']).read_text(encoding='utf-8-sig');filename=found['name']
     else:source=path.rsplit('/',1)[-1]
     if source not in ('prolific','paypal'):raise ValueError('Fonte de importação desconhecida.')
     path='/api/import/'+source
     prev=c.execute('SELECT imported_at FROM imports WHERE sha256=? AND source=? ORDER BY id DESC LIMIT 1',(text_hash(text),source)).fetchone()
     if prev:
      # Arquivo byte a byte igual a um já importado: não há o que mudar; evita backup e linha de log repetidos (clique duplo).
      rows=max(0,len(text.splitlines())-1);when=datetime.datetime.fromisoformat(prev[0]).strftime('%d/%m/%Y %H:%M')
      result={'novos':0,'linhas':rows,'ignorados':rows,'arquivo':filename,'ja_importado':True,'aviso':f'Este arquivo já foi importado em {when}; nada foi alterado.'}
      if source=='prolific':result['atualizados']=0
      path=''
     else:
      backup=backup_db('import');result=(import_studies if source=='prolific' else import_paypal)(c,text);result['arquivo']=filename
    elif path=='/api/fetch-rates':result=fetch_official_rates(c)
    elif path=='/api/goals':
     v=json.loads(text)
     for name in GOAL_NAMES:
      raw=v.get(name)
      if raw in (None,''):c.execute('DELETE FROM goals WHERE name=?',(name,));continue
      val=float(raw)
      if not 0<=val<100000 or (name=='work_days' and not 1<=val<=7):raise ValueError('Meta inválida: '+name)
      c.execute('INSERT INTO goals VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',(name,val))
     result={'salvo':True}
    elif path=='/api/fiscal-rate':
     v=json.loads(text);month=v['month'];rate=float(v['rate']);source=str(v.get('source','')).strip()
     import re
     if not re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])',month) or not 0.1<rate<20 or not source:raise ValueError('Informe mês, dólar compra fiscal e fonte verificável.')
     c.execute('INSERT INTO fiscal_usd VALUES (?,?,?) ON CONFLICT(month) DO UPDATE SET rate=excluded.rate,source=excluded.source',(month,rate,source));result={'salvo':True}
    elif path=='/api/fx':
     v=json.loads(text);day=datetime.date.fromisoformat(v['day']);rate=float(v['rate']);
     if not 0.1<rate<5:raise ValueError('Taxa GBP→USD inválida')
     c.execute('INSERT INTO fx VALUES (?,?,?,?) ON CONFLICT(day) DO UPDATE SET gbpusd=excluded.gbpusd,source=excluded.source,notes=excluded.notes',(str(day),rate,v.get('source','Informada pelo usuário'),v.get('notes','')));result={'salvo':True}
    else:self.send_error(404);return
    if path.startswith('/api/import/'):
     result['backup']=backup
     c.execute('INSERT INTO imports (imported_at,source,filename,rows,added,updated,skipped,note,sha256) VALUES (?,?,?,?,?,?,?,?,?)',(datetime.datetime.now().isoformat(timespec='seconds'),path.rsplit('/',1)[-1],filename,result.get('linhas',0),result.get('novos',0),result.get('atualizados',0),result.get('ignorados',0),result.get('aviso',''),text_hash(text)))
    c.commit()
   self.respond(result)
  except Exception as e:self.respond({'erro':str(e)},400)
if __name__=='__main__':
 with conn() as c:seed(c)
 print(f'Abra http://localhost:{PORT} no navegador. Dados em {DB}',flush=True)
 ThreadingHTTPServer(('127.0.0.1',PORT),H).serve_forever()
