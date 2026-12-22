"""Exportação mensal auditável, sem dependências externas."""
from datetime import datetime
from html import escape
import csv,io,re

def report_data(c,month):
 if not re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])',month):raise ValueError('Mês inválido (use AAAA-MM).')
 studies=[dict(x) for x in c.execute('SELECT * FROM studies WHERE substr(started,1,7)=? ORDER BY started,key',(month,))]
 paypal=[dict(x) for x in c.execute('SELECT * FROM paypal WHERE substr(dt,1,7)=? ORDER BY dt,key',(month,))]
 rates={x['day']:dict(x) for x in c.execute('SELECT * FROM fx')};fiscal=c.execute('SELECT * FROM fiscal_usd WHERE month=?',(month,)).fetchone()
 approved=[x for x in studies if x['status']=='APPROVED'];screen_comp=[x for x in studies if x['status']=='SCREENED OUT' and x['bonus']>0]
 credit=[x for x in paypal if x['type']=='Mass Pay Payment' and x['status']=='Completed' and x['currency'] in ('GBP','USD')]
 withdrawn=[x for x in paypal if x['type']=='User Initiated Withdrawal' and x['status']=='Completed' and x['currency']=='BRL']
 converted=[x for x in paypal if x['type']=='General Currency Conversion' and x['status']=='Completed' and x['currency']=='BRL']
 def sumcur(rows,cur,study=False):return round(sum((x['reward']+x['bonus']) if study else x['total'] for x in rows if x['currency']==cur),2)
 def hours(x):
  try:return max(0,(datetime.fromisoformat(x['completed'])-datetime.fromisoformat(x['started'])).total_seconds()/3600)
  except:return 0
 summary={'month':month,'studies':len(studies),'approved':len(approved),'pending':sum(x['status']=='AWAITING REVIEW' for x in studies),'screened':sum(x['status']=='SCREENED OUT' for x in studies),'paid_submissions':len(approved)+len(screen_comp),'screen_bonus_gbp':round(sum(x['bonus'] for x in screen_comp if x['currency']=='GBP'),2),'screen_bonus_usd':round(sum(x['bonus'] for x in screen_comp if x['currency']=='USD'),2),'hours':round(sum(map(hours,studies)),2),'approved_gbp':sumcur(approved,'GBP',True),'approved_usd':sumcur(approved,'USD',True),'earned_gbp':round(sumcur(approved,'GBP',True)+sum(x['bonus'] for x in screen_comp if x['currency']=='GBP'),2),'earned_usd':round(sumcur(approved,'USD',True)+sum(x['bonus'] for x in screen_comp if x['currency']=='USD'),2),'credit_gbp':sumcur(credit,'GBP'),'credit_usd':sumcur(credit,'USD'),'converted_brl':sumcur(converted,'BRL'),'withdrawn_brl':-sumcur(withdrawn,'BRL')}
 events=[]
 for x in studies:
  events.append({'type':'Estudo Prolific','date':x['started'],'name':x['title'],'currency':x['currency'],'value':round(x['reward']+x['bonus'],2) if x['status']=='APPROVED' else round(x['bonus'],2) if x['status']=='SCREENED OUT' and x['bonus']>0 else None,'status':x['status'],'hours':round(hours(x),3),'reference':x['researcher'],'note':'Valor de estudo aprovado; não é data do crédito PayPal.' if x['status']=='APPROVED' else 'Apenas bônus de triagem incluído no total ganho; recompensa anunciada excluída.' if x['status']=='SCREENED OUT' and x['bonus']>0 else 'Não incluído no total ganho.'})
 for x in paypal:
  events.append({'type':'PayPal: '+x['type'],'date':x['dt'],'name':x['name'] or x['type'],'currency':x['currency'],'value':x['total'],'status':x['status'],'hours':None,'reference':x['transaction_id'],'note':'Pendente: não incluído como crédito confirmado.' if x['status']!='Completed' else 'Movimento de saldo; conversão e saque não são novos rendimentos.' if x['type']!='Mass Pay Payment' else 'Crédito concluído.'})
 fx_rows=[]
 for x in credit:
  day=x['dt'][:10];r=rates.get(day)
  usd=x['total'] if x['currency']=='USD' else x['total']*r['gbpusd'] if r else None
  fiscal_rate=fiscal['rate'] if fiscal else None
  fx_rows.append({'day':day,'currency':x['currency'],'value':x['total'],'gbpusd':r['gbpusd'] if r and x['currency']=='GBP' else None,'source':(r['source'] if r else 'sem cotação GBP→USD') if x['currency']=='GBP' else 'USD original','note':r['notes'] if r and x['currency']=='GBP' else '', 'usd_buy':fiscal_rate,'usd_source':fiscal['source'] if fiscal else '', 'approx_brl':round(usd*fiscal_rate,2) if usd is not None and fiscal_rate is not None else None})
 return summary,events,fx_rows

def safe_csv(v):
 s='' if v is None else str(v)
 return "'"+s if s.lstrip().startswith(('=','+','-','@','\t','\r')) and not isinstance(v,(int,float)) else s

def csv_report(c,month):
 summary,events,fx=report_data(c,month);o=io.StringIO();w=csv.writer(o)
 w.writerow(['RELATÓRIO PESSOAL — PROLIFIC + PAYPAL',month]);w.writerow(['Aprovado no Prolific segue data do estudo; crédito segue data PayPal. Não some aprovação, crédito, conversão e saque.'])
 for key,val in summary.items():w.writerow([key,val])
 w.writerow([]);w.writerow(['LANÇAMENTOS']);w.writerow(['Tipo','Data','Nome/estudo','Moeda','Valor','Situação','Horas','Pesquisador/ID','Nota'])
 for x in events:w.writerow([safe_csv(x[k]) for k in ['type','date','name','currency','value','status','hours','reference','note']])
 w.writerow([]);w.writerow(['REFERÊNCIAS DE CÂMBIO — NÃO É DARF']);w.writerow(['Data crédito','Moeda','Valor original','GBP/USD referência','Fonte','Observação','USD compra fiscal','Fonte USD','BRL aproximado'])
 for x in fx:w.writerow([safe_csv(x[k]) for k in ['day','currency','value','gbpusd','source','note','usd_buy','usd_source','approx_brl']])
 w.writerow([]);w.writerow(['Fontes','https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/conversao/2026','https://www.bankofengland.co.uk/boeapps/database/Rates.asp'])
 return '\ufeff'+o.getvalue()

STATUS_PT={'APPROVED':('Aprovado','ok'),'AWAITING REVIEW':('Em análise','wait'),'SCREENED OUT':('Triagem','gray'),'RETURNED':('Devolvido','bad'),'REJECTED':('Rejeitado','bad'),'TIMED-OUT':('Expirado','bad'),'Completed':('Concluído','ok'),'Pending':('Pendente','wait')}
PAYPAL_PT={'Mass Pay Payment':'Crédito Prolific','General Currency Conversion':'Conversão de moeda','User Initiated Withdrawal':'Saque para o banco','Payment Hold':'Retenção','Hold on Balance for Dispute Investigation':'Retenção por disputa'}
def fmt_money(v,cur):
 if v is None:return '—'
 sym={'GBP':'£','USD':'US$','BRL':'R$'}.get(cur,cur);return f'{sym} {v:,.2f}'.replace(',','X').replace('.',',').replace('X','.')
def fmt_hours(h):
 if not h:return '—'
 m=int(round(h*60));return f'{m//60}h{m%60:02d}' if m>=60 else f'{m} min'
def fmt_dt(v):
 if not v:return '—'
 try:return datetime.fromisoformat(v[:19]).strftime('%d/%m %H:%M')
 except Exception:return v
def fmt_day(v):
 try:return datetime.fromisoformat(v[:10]).strftime('%d/%m/%Y')
 except Exception:return v or '—'
def badge(status):
 label,cls=STATUS_PT.get(status,(status,'gray'));return f'<span class="badge {cls}">{escape(label)}</span>'
def conversions(c,month):
 rows=[dict(x) for x in c.execute("SELECT dt,currency,total,fx FROM paypal WHERE substr(dt,1,7)=? AND type='General Currency Conversion' AND status='Completed' ORDER BY dt",(month,))]
 grouped={}
 for x in rows:grouped.setdefault(x['dt'],[]).append(x)
 out=[]
 for dt,items in sorted(grouped.items()):
  brl=[x for x in items if x['currency']=='BRL' and x['total']>0];foreign=[x for x in items if x['currency'] in ('GBP','USD') and x['total']<0]
  if len(brl)==1 and len(foreign)==1:
   f=foreign[0];out.append({'dt':dt,'currency':f['currency'],'foreign':-f['total'],'brl':brl[0]['total'],'rate':brl[0]['total']/-f['total'],'paypal_rate':f['fx']})
  else:
   for x in items:out.append({'dt':dt,'currency':x['currency'],'foreign':-x['total'] if x['currency']!='BRL' else None,'brl':x['total'] if x['currency']=='BRL' else None,'rate':None,'paypal_rate':x['fx']})
 return out
def html_report(c,month):
 summary,events,fx=report_data(c,month);conv=conversions(c,month);h=lambda v:escape('—' if v is None else str(v))
 title_month=datetime.strptime(month,'%Y-%m').strftime('%m/%Y')
 def card(label,value,note=''):return f'<div class="card"><small>{h(label)}</small><strong>{value}</strong>{f"<em>{h(note)}</em>" if note else ""}</div>'
 cards=''.join([card('Estudos iniciados',summary['studies'],f"{summary['approved']} aprovados · {summary['pending']} em análise · {summary['screened']} triagens"),card('Submissões remuneradas',summary['paid_submissions'],'aprovados + triagens com bônus'),card('Horas registradas',fmt_hours(summary['hours']),'estudos com início e fim'),card('Total ganho USD',fmt_money(summary['earned_usd'],'USD'),f"aprovados {fmt_money(summary['approved_usd'],'USD')} + triagens {fmt_money(summary['screen_bonus_usd'],'USD')}"),card('Total ganho GBP',fmt_money(summary['earned_gbp'],'GBP'),f"aprovados {fmt_money(summary['approved_gbp'],'GBP')} + triagens {fmt_money(summary['screen_bonus_gbp'],'GBP')}"),card('PayPal creditado',fmt_money(summary['credit_usd'],'USD')+' · '+fmt_money(summary['credit_gbp'],'GBP'),'créditos Prolific concluídos'),card('Convertido para R$',fmt_money(summary['converted_brl'],'BRL'),'conversões concluídas no mês'),card('Sacado para o banco',fmt_money(summary['withdrawn_brl'],'BRL'),'saídas em R$')])
 def table(headers,rows,foot=None,cls=''):
  body=''.join('<tr>'+''.join(f'<td class="{c}">{v}</td>' for v,c in row)+'</tr>' for row in rows) or f'<tr><td colspan="{len(headers)}" class="empty">Nenhum registro no mês.</td></tr>'
  ft=('<tfoot><tr>'+''.join(f'<td class="{c}">{v}</td>' for v,c in foot)+'</tr></tfoot>') if foot else ''
  return f'<table class="{cls}"><thead><tr>'+''.join(f'<th class="{c}">{h(v)}</th>' for v,c in headers)+'</tr></thead><tbody>'+body+'</tbody>'+ft+'</table>'
 studies=[x for x in events if x['type']=='Estudo Prolific'];payments=[x for x in events if x['type']!='Estudo Prolific']
 st_rows=[[(fmt_dt(x['date']),''),(h(x['name']),'wrap'),(h(x['reference']),''),(badge(x['status']),''),(fmt_money(x['value'],x['currency']) if x['value'] is not None else '<span class="muted">—</span>','num'),(fmt_hours(x['hours']),'num'),(fmt_money(x['value']/x['hours'],x['currency']) if x['value'] and x['hours'] else '—','num')] for x in studies]
 st_foot=[(f"{len(studies)} estudos",''),('',''),('',''),('',''),(fmt_money(summary['earned_usd'],'USD')+'<br>'+fmt_money(summary['earned_gbp'],'GBP'),'num'),(fmt_hours(summary['hours']),'num'),((fmt_money(summary['earned_usd']/summary['hours'],'USD')+'/h médio') if summary['hours'] else '—','num')]
 study_table=table([('Início',''),('Estudo','wrap'),('Pesquisador',''),('Situação',''),('Valor no total','num'),('Tempo','num'),('Por hora','num')],st_rows,st_foot)
 pay_rows=[[(fmt_dt(x['date']),''),(h(PAYPAL_PT.get(x['type'].replace('PayPal: ',''),x['type'].replace('PayPal: ',''))),''),(fmt_money(x['value'],x['currency']),'num'),(badge(x['status']),''),(f'<code>{h(x["reference"])}</code>','')] for x in payments]
 pay_table=table([('Data',''),('Tipo',''),('Valor','num'),('Situação',''),('ID da transação','')],pay_rows)
 conv_rows=[[(fmt_dt(x['dt']),''),(fmt_money(x['foreign'],x['currency']) if x['foreign'] is not None else '—','num'),(fmt_money(x['brl'],'BRL') if x['brl'] is not None else '—','num'),(f"{x['rate']:.4f}".replace('.',',') if x['rate'] else '—','num'),(f"{x['paypal_rate']:.4f}".replace('.',',') if x['paypal_rate'] else '—','num')] for x in conv]
 tot_brl=sum(x['brl'] or 0 for x in conv);conv_foot=[(f"{len(conv)} conversões",''),('',''),(fmt_money(tot_brl,'BRL'),'num'),('',''),('','')]
 conv_table=table([('Data',''),('Moeda convertida','num'),('R$ recebidos','num'),('Taxa efetiva (R$ por unidade)','num'),('Taxa informada pelo PayPal','num')],conv_rows,conv_foot)
 fx_rows=[[(fmt_day(x['day']),''),(fmt_money(x['value'],x['currency']),'num'),((f"{x['gbpusd']:.4f}".replace('.',',') if x['gbpusd'] else '<span class="warn">pendente</span>') if x['currency']=='GBP' else '—','num'),((f"{x['usd_buy']:.4f}".replace('.',',')) if x['usd_buy'] else '<span class="warn">pendente</span>','num'),(fmt_money(x['approx_brl'],'BRL') if x['approx_brl'] is not None else '<span class="warn">pendente</span>','num'),(h((x['note'] or '') if x['currency']=='GBP' else ''),'wrap small')] for x in fx]
 base_total=sum(x['approx_brl'] or 0 for x in fx);missing=sum(x['approx_brl'] is None for x in fx)
 fx_foot=[(f"{len(fx)} créditos",''),(fmt_money(sum(x['value'] for x in fx if x['currency']=='USD'),'USD')+'<br>'+fmt_money(sum(x['value'] for x in fx if x['currency']=='GBP'),'GBP'),'num'),('',''),('',''),(fmt_money(base_total,'BRL')+(f'<br><span class="warn">{missing} pendente(s)</span>' if missing else ''),'num'),('','')]
 fx_table=table([('Crédito',''),('Valor creditado','num'),('GBP→USD','num'),('Dólar compra fiscal','num'),('Base em R$','num'),('Observação','wrap small')],fx_rows,fx_foot)
 usd_src=next((x['usd_source'] for x in fx if x['usd_source']),'');gbp_src=sorted({x['source'] for x in fx if x['currency']=='GBP' and x['gbpusd']})
 sources=' · '.join(filter(None,[usd_src and f'Dólar compra fiscal: {h(usd_src)}',gbp_src and 'GBP→USD: '+h(', '.join(gbp_src))]))
 return f'''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Prolific + PayPal — Relatório {h(title_month)}</title><style>
:root{{--navy:#16324b;--teal:#087f8c;--muted:#697e8b;--line:#dde7ed}}body{{font:13px system-ui,sans-serif;color:#183247;max-width:1120px;margin:25px auto;padding:0 20px}}h1{{color:var(--navy);margin:0 0 4px}}h2{{border-bottom:2px solid var(--teal);padding-bottom:6px;margin:34px 0 10px;font-size:17px}}.sub{{color:var(--muted);margin:0 0 16px}}.grid{{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}}.card{{border:1px solid var(--line);padding:11px 13px;border-radius:8px}}.card small{{display:block;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.03em}}.card strong{{display:block;font-size:17px;margin:3px 0}}.card em{{display:block;font-style:normal;color:var(--muted);font-size:11px}}table{{width:100%;border-collapse:collapse;font-size:11.5px}}th,td{{border-bottom:1px solid var(--line);padding:6px 7px;text-align:left;vertical-align:top}}th{{background:#e9f5f5;font-weight:600}}td.num,th.num{{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}}td.wrap{{max-width:360px}}td.small{{font-size:10.5px;color:var(--muted)}}tfoot td{{font-weight:700;background:#f4f8fa;border-top:2px solid #c9d9e0}}td.empty{{text-align:center;color:var(--muted);padding:16px}}.badge{{display:inline-block;padding:2px 7px;border-radius:9px;font-size:10.5px;font-weight:600;white-space:nowrap}}.badge.ok{{background:#e3f5ea;color:#1b6b3a}}.badge.wait{{background:#fff4d6;color:#8a6410}}.badge.gray{{background:#edf1f4;color:#55697a}}.badge.bad{{background:#fde8e8;color:#9b2c2c}}.muted{{color:var(--muted)}}.warn{{color:#9b6b00;font-weight:600}}code{{font-size:10.5px}}.note{{padding:10px 13px;background:#fff8e8;border:1px solid #efdfb3;border-radius:8px;font-size:12px;line-height:1.5}}.lead{{font-size:12px;color:var(--muted);margin:0 0 8px;line-height:1.5}}button{{background:var(--teal);color:white;border:0;border-radius:7px;padding:10px 16px;cursor:pointer;margin-bottom:14px}}.tip{{font-size:12px;color:#5a4a1e;background:#fff8e8;border:1px solid #efdfb3;border-radius:8px;padding:9px 12px;margin:-4px 0 16px;line-height:1.5}}footer{{margin-top:36px;padding-top:12px;border-top:1px solid var(--line);font-size:11px;color:var(--muted);line-height:1.6}}
@page{{size:A4;margin:14mm 12mm 16mm}}@media print{{button,.tip{{display:none}}body{{max-width:none;margin:0;padding:0;font-size:11px}}table{{font-size:9.5px}}thead{{display:table-header-group}}tfoot{{display:table-footer-group}}tr{{break-inside:avoid}}h2{{break-after:avoid}}.grid{{grid-template-columns:repeat(4,1fr)}}.card strong{{font-size:14px}}a{{color:inherit;text-decoration:none}}}}
</style></head><body><button onclick="window.print()">Imprimir / Salvar em PDF</button><div class="tip"><b>Para o PDF sair limpo (sem título, endereço e data nas bordas):</b> na janela de impressão do Firefox abra <b>Mais configurações</b> e desmarque <b>“Imprimir cabeçalhos e rodapés”</b>. O Firefox lembra a escolha nas próximas vezes. Esses textos são adicionados pelo navegador, não pelo relatório; o endereço 127.0.0.1 é o “este computador” padrão de qualquer máquina e não identifica você.</div>
<h1>Prolific + PayPal · Relatório de {h(title_month)}</h1><p class="sub">Gerado em {h(datetime.now().strftime('%d/%m/%Y %H:%M'))} · dados locais · estudos pela data de início, PayPal pela data da transação</p>
<div class="grid">{cards}</div>
<h2>Estudos Prolific</h2><p class="lead">“Valor no total” = recompensa + bônus dos aprovados e só o bônus das triagens. Devolvidos e em análise não entram no total.</p>{study_table}
<h2>Movimentos PayPal</h2><p class="lead">Crédito, conversão e saque são etapas do mesmo dinheiro; não devem ser somados entre si.</p>{pay_table}
<h2>Dinheiro que virou R$ (conversões do PayPal)</h2><p class="lead">Quanto efetivamente entrou em reais e a taxa que o PayPal aplicou (já inclui o spread dele). É o valor de caixa, não a base fiscal.</p>{conv_table}
<h2>Base fiscal estimada (Carnê-Leão)</h2><p class="lead">Regra: crédito em moeda estrangeira → dólar pela cotação do dia do crédito (GBP) → reais pelo dólar compra do Banco Central do último dia útil da 1ª quinzena do mês anterior. Estimativa de rendimento, não imposto devido: outras rendas, deduções e faixa de isenção não entram.</p>{fx_table}
<div class="note" style="margin-top:12px"><b>Não é DARF.</b> Base fiscal ≠ valor que caiu na conta: a diferença entre {fmt_money(base_total,'BRL')} (base) e {fmt_money(tot_brl,'BRL')} (convertido) vem do câmbio oficial × spread do PayPal e de créditos ainda não convertidos. Confirme com um contador antes de recolher.</div>
<footer><b>Fontes:</b> {sources or 'cotações ainda não registradas'}.<br>Referências: <a href="https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/conversao/2026">tabela de conversão da Receita Federal</a> · <a href="https://www.bcb.gov.br/estabilidadefinanceira/historicocotacoes">PTAX do Banco Central</a>.<br>Relatório gerado pelo painel local Prolific + PayPal; nenhum dado foi enviado para fora deste computador.</footer></body></html>'''
