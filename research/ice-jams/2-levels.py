import json,random,subprocess,datetime as D,concurrent.futures as cf,os
A=json.load(open('fl.json'));J=[x for x in A if x['hvtec_cause']=='IJ'];S=sorted({x['hvtec_nwsli'] for x in J})
T=lambda s:D.datetime.fromisoformat(s)
win=lambda t:t.year if t.month<=6 else t.year+1
random.seed(4);Q={}
for g in S:
  ys={win(T(x['utc_issue'])) for x in J if x['hvtec_nwsli']==g}
  o=random.sample([y for y in range(2008,2023) if y not in ys],2)
  for y in sorted(ys)+o:Q[f'{g} winter {y}']=(g,f'{y-1}-12-01',f'{y}-04-01','jam' if y in ys else 'other')
for x in A:
  g=x['hvtec_nwsli'];t=T(x['utc_issue'])
  if g in S and (x in J or (x['hvtec_cause'] in('ER','RS','SM') and t.month in(12,1,2,3))):
    s=T(x['utc_prodissue']) if x['utc_prodissue'] else t
    Q[f"{g} {x['hvtec_cause']} {x['vtec_year']}-{x['eventid']}"]=(g,(s-D.timedelta(hours=73)).strftime('%Y-%m-%dT%H'),(s+D.timedelta(hours=25)).strftime('%Y-%m-%dT%H'),x['hvtec_cause'])
for g,s,e in(('MONV1','2018-01-10','2018-01-16'),('GAYC3','2018-01-10','2018-01-20'),('SWFC2','2018-01-10','2018-01-20')):Q[f'{g} famous']=(g,s,e,'famous')
os.makedirs('d',exist_ok=True)
def f(k):
  g,s,e,_=Q[k];p='d/'+k.replace(' ','_')+'.csv'
  if os.path.exists(p) and os.path.getsize(p)>10:return True
  z=lambda a:a+('T00:00Z' if len(a)==10 else ':00Z')
  for _ in range(4):
    r=subprocess.run(['curl','-s','-m','120','--fail',f'https://mesonet.agron.iastate.edu/cgi-bin/request/hads.py?stations={g}&sts={z(s)}&ets={z(e)}&what=txt&delim=comma'],capture_output=True,text=True)
    if r.returncode==0:open(p,'w').write(r.stdout or 'none\n');return True
  return False
with cf.ThreadPoolExecutor(4) as ex:R=list(ex.map(f,Q))
json.dump(Q,open('q.json','w'));print(len(Q),'failed',R.count(False))
